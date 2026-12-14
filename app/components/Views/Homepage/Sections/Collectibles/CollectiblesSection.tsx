import React, {
  ComponentRef,
  useCallback,
  useImperativeHandle,
  useRef,
  type Ref,
} from 'react';
import { useFocusEffect, useLinkProps } from '@react-navigation/native';
import {
  SectionDivider,
  SectionHeader,
} from '@metamask/design-system-react-native';
import { View } from '../../../../UI/primitives/View';
import { Pressable } from '../../../../UI/primitives/Pressable';
import CapsuleGlass from '../../../../../component-library/components-temp/CapsuleGlass';
import { strings } from '../../../../../../locales/i18n';
import type { SectionRefreshHandle } from '../../types';
import useHomeViewedEvent, {
  HomeSectionNames,
} from '../../hooks/useHomeViewedEvent';
import { useSectionPerformance } from '../../hooks/useSectionPerformance';
import { homepageSectionTitleTestId } from '../../Homepage.testIds';
import { useHomePacks } from '../../../../UI/Collectibles/hooks/useHomePacks';
import { useFormatters } from '../../../../hooks/useFormatters';
import type { HomePack } from '../../../../UI/Collectibles/types/packs';
import { PackTile } from '../../../../UI/Collectibles/components/PackTile';
import { FlameCounter } from '../../../../UI/Collectibles/components/FlameCounter';
import { trendingPackOpensThreshold } from '../../../../UI/Collectibles/Collectibles.constants';
import {
  collectiblesRoutes,
  type CollectiblesParamList,
} from '../../../../UI/Collectibles/routeNames';
import {
  CollectiblesCarousel,
  CollectiblesCarouselEmpty,
  CollectiblesCarouselSkeleton,
} from '../../../../UI/Collectibles/components/CollectiblesCarousel';
import { collectiblesTestIds } from '../../../../UI/Collectibles/Collectibles.testIds';
import { ErrorState } from '../../../../UI/Collectibles/components/ErrorState';

interface Props {
  ref?: Ref<SectionRefreshHandle>;
  sectionIndex: number;
  totalSectionsLoaded: number;
}

function HomePackTile({ pack }: { pack: HomePack }) {
  const { formatCurrency } = useFormatters();

  const packDetailLink = useLinkProps<CollectiblesParamList>({
    screen: collectiblesRoutes.root,
    params: {
      screen: collectiblesRoutes.packDetail,
      params: { packType: pack.code },
    },
  });

  return (
    <Pressable accessibilityRole="link" onPress={packDetailLink.onPress}>
      <PackTile
        pack={pack}
        caption={formatCurrency(pack.priceUsd, 'USD')}
        badge={
          <CapsuleGlass className="h-6 px-2">
            <FlameCounter
              compact
              value={pack.openedCount}
              thresholds={[trendingPackOpensThreshold]}
              testID={collectiblesTestIds.flame(pack.code)}
              accessibilityLabel={(formattedCount) =>
                strings(
                  pack.openedCount >= trendingPackOpensThreshold
                    ? 'collectibles.home.opens_trending'
                    : 'collectibles.home.opens',
                  { count: pack.openedCount, formattedCount },
                )
              }
            />
          </CapsuleGlass>
        }
      />
    </Pressable>
  );
}

const renderPack = ({ item }: { item: HomePack }) => (
  <HomePackTile pack={item} />
);

/**
 * Home "Collectibles" section: header plus a carousel of packs.
 * Homepage mounts it only while the flag is on.
 */
export function CollectiblesSection({
  ref,
  sectionIndex,
  totalSectionsLoaded,
}: Props) {
  const sectionViewRef = useRef<ComponentRef<typeof View>>(null);
  const { data: packs, isLoading, refetch } = useHomePacks();

  const collectiblesLink = useLinkProps<CollectiblesParamList>({
    screen: collectiblesRoutes.root,
  });
  // A failed refetch keeps cached packs, so only hide when there's nothing to show.
  const isEmpty = !packs?.length;
  const isFirstFocus = useRef(true);

  // Refetch when Home regains focus, so a pack that reopened shows again.
  // useFocusEffect needs a stable callback.
  useFocusEffect(
    useCallback(() => {
      if (isFirstFocus.current) {
        isFirstFocus.current = false;
        return;
      }
      void refetch();
    }, [refetch]),
  );

  // Pull-to-refresh on Home refetches the packs.
  useImperativeHandle(ref, () => ({
    refresh: async () => {
      await refetch();
    },
  }));

  const { onLayout } = useHomeViewedEvent({
    sectionRef: sectionViewRef,
    isLoading,
    sectionName: HomeSectionNames.COLLECTIBLES,
    sectionIndex,
    totalSectionsLoaded,
    isEmpty,
    itemCount: packs?.length ?? 0,
    fireImmediateWhenNoView: false,
  });

  useSectionPerformance({
    sectionId: HomeSectionNames.COLLECTIBLES,
    contentReady: !isLoading,
    isEmpty,
    demandStarted: isLoading || Boolean(packs?.length),
    isLoading,
  });

  return (
    <View
      ref={sectionViewRef}
      className="pb-3"
      testID={collectiblesTestIds.homeSection}
      onLayout={onLayout}
    >
      <SectionDivider />
      <SectionHeader
        title={strings('collectibles.title')}
        isInteractive
        {...collectiblesLink}
        testID={homepageSectionTitleTestId(HomeSectionNames.COLLECTIBLES)}
      />
      {packs?.length ? (
        <CollectiblesCarousel packs={packs} renderItem={renderPack} />
      ) : isLoading ? (
        <CollectiblesCarouselSkeleton />
      ) : !packs ? (
        <ErrorState onRetry={refetch} />
      ) : (
        <CollectiblesCarouselEmpty />
      )}
    </View>
  );
}
