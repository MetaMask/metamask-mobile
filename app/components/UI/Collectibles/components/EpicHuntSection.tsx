import React, { useRef } from 'react';
import { useLinkProps } from '@react-navigation/native';
import {
  ButtonIcon,
  ButtonIconSize,
  IconName,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../locales/i18n';
import { collectiblesTestIds } from '../Collectibles.testIds';
import type { EpicHuntPack } from '../types/packs';
import { collectiblesRoutes, type CollectiblesParamList } from '../routeNames';
import { useEpicHuntPacks } from '../hooks/useEpicHuntPacks';
import {
  CollectiblesCarousel,
  CollectiblesCarouselEmpty,
  CollectiblesCarouselSkeleton,
} from './CollectiblesCarousel';
import { EpicOverdueBadge, getEpicOverdueLabel } from './EpicOverdueBadge';
import { EpicHuntInfoSheet } from './EpicHuntInfoSheet';
import type { SheetRef } from './Sheet';
import { LandingSection } from './LandingSection';
import { PackTile } from './PackTile';

function EpicHuntPackTile({ pack }: { pack: EpicHuntPack }) {
  const buySheetLink = useLinkProps<CollectiblesParamList>({
    screen: collectiblesRoutes.buySheet,
    params: { packCode: pack.code, name: pack.name, priceUsd: pack.priceUsd },
  });

  return (
    <PackTile
      pack={pack}
      badge={
        <EpicOverdueBadge
          code={pack.code}
          value={pack.pullsOverAverage}
          ratio={pack.ratio}
        />
      }
      caption={pack.subtitle}
      badgeLabel={getEpicOverdueLabel(pack.pullsOverAverage)}
      ctaLink={buySheetLink}
    />
  );
}

const renderItem = ({ item }: { item: EpicHuntPack }) => (
  <EpicHuntPackTile pack={item} />
);

export function EpicHuntSection() {
  const { data: packs, isPending } = useEpicHuntPacks();

  const infoSheetRef = useRef<SheetRef>(null);
  const openInfo = () => infoSheetRef.current?.present();

  return (
    <LandingSection
      name="epic-hunt"
      title={strings('collectibles.landing.epic_hunt')}
      titleAccessory={
        <ButtonIcon
          iconName={IconName.Info}
          size={ButtonIconSize.Sm}
          hitSlop={12}
          accessibilityLabel={strings('collectibles.epic_hunt.info')}
          onPress={openInfo}
          testID={collectiblesTestIds.epicHuntInfoButton}
        />
      }
    >
      {packs.length ? (
        <CollectiblesCarousel packs={packs} renderItem={renderItem} />
      ) : isPending ? (
        <CollectiblesCarouselSkeleton />
      ) : (
        <CollectiblesCarouselEmpty />
      )}

      <EpicHuntInfoSheet ref={infoSheetRef} />
    </LandingSection>
  );
}
