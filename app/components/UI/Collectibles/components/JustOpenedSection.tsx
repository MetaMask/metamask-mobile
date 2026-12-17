import React, { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Box, TabEmptyState } from '@metamask/design-system-react-native';
import { strings } from '../../../../../locales/i18n';
import { useNetworkTier } from '../../../../hooks/useNetworkTier';
import { getHardwareTier } from '../../../../util/deviceCapability';
import { FlashList } from '../../primitives/FlashList';
import { collectiblesTestIds } from '../Collectibles.testIds';
import { useJustOpened } from '../hooks/presentation/useJustOpened';
import {
  collectiblesRoutes,
  type CollectiblesStackParamList,
} from '../routeNames';
import type { OpenedPack } from '../services/clients/CollectiblesApi.types';
import { CardTile } from './CardTile';
import { CollectiblesCarouselSkeleton, TileGap } from './CollectiblesCarousel';
import { LandingSection } from './LandingSection';
import { packTileWidth } from './PackTile';

const justOpenedCardsLimit = 10;

/** Present the existing bounded queue; scrolling pauses insertion, never polling. */
export const JustOpenedSection = ({
  isActive = true,
  packType,
}: Readonly<{
  isActive?: boolean;
  packType?: string;
}>): React.JSX.Element => {
  const focused = useIsFocused();
  const navigation =
    useNavigation<NativeStackNavigationProp<CollectiblesStackParamList>>();
  const hardware = getHardwareTier();
  const network = useNetworkTier();
  const [screenReaderEnabled, setScreenReaderEnabled] = useState(true);
  useEffect(() => {
    let acceptInitialValue = true;
    const subscription = AccessibilityInfo.addEventListener(
      'screenReaderChanged',
      (enabled) => {
        acceptInitialValue = false;
        setScreenReaderEnabled(enabled);
      },
    );
    AccessibilityInfo.isScreenReaderEnabled()
      .then((enabled) => {
        if (acceptInitialValue) setScreenReaderEnabled(enabled);
      })
      .catch(() => undefined);
    return (): void => {
      acceptInitialValue = false;
      subscription.remove();
    };
  }, []);

  // Unknown tiers retain the one-second default.
  const slowPollIntervalMs = hardware === 'LOW' ? 10_000 : 5_000;
  const { data, isError, pause, resume } = useJustOpened(
    packType ? { packType } : {},
    {
      // All Collectibles tabs share a route, so focus alone cannot identify Popular.
      enabled: isActive && focused,
      listLimit: justOpenedCardsLimit,
      pollIntervalMs: network === 'SLOW_CELLULAR' ? slowPollIntervalMs : 1_000,
      pauseInsertion: screenReaderEnabled,
    },
  );
  const offset = useRef(0);
  const dragging = useRef(false);
  const release = (): void => {
    if (!dragging.current && Math.abs(offset.current) < 4) resume();
  };
  const finishScroll = ({
    nativeEvent,
  }: NativeSyntheticEvent<NativeScrollEvent>): void => {
    offset.current = nativeEvent.contentOffset.x;
    dragging.current = false;
    release();
  };
  const renderItem = ({ item }: { item: OpenedPack }): React.JSX.Element => (
    <Box
      style={{ width: packTileWidth }}
      testID={collectiblesTestIds.openingTile(item.packId)}
    >
      {/* GAC-124 owns the back-of-slab arrival flip. Keep a static tile until its handoff. */}
      <CardTile
        card={item.card}
        onPress={() =>
          navigation.navigate(collectiblesRoutes.card, {
            cardId: item.card.cardId,
          })
        }
      />
    </Box>
  );

  function renderFallback() {
    if (packType && isError) {
      return (
        <TabEmptyState
          description={strings('collectibles.pack_detail.just_opened_error')}
          className="px-4 py-6"
          testID={collectiblesTestIds.justOpenedError}
        />
      );
    }

    if (packType && data?.length === 0) {
      return (
        <TabEmptyState
          description={strings('collectibles.pack_detail.just_opened_empty')}
          className="px-4 py-6"
          testID={collectiblesTestIds.justOpenedEmpty}
        />
      );
    }

    return <CollectiblesCarouselSkeleton />;
  }

  return (
    <LandingSection
      name="just-opened"
      title={strings('collectibles.landing.just_opened')}
    >
      {data?.length ? (
        <FlashList
          horizontal
          data={data}
          renderItem={renderItem}
          keyExtractor={({ packId }) => packId}
          ItemSeparatorComponent={TileGap}
          maintainVisibleContentPosition={{ disabled: true }}
          drawDistance={hardware === 'LOW' ? packTileWidth : undefined}
          directionalLockEnabled
          showsHorizontalScrollIndicator={false}
          contentContainerClassName="px-4 pt-2"
          testID={collectiblesTestIds.justOpenedList}
          onTouchStart={pause}
          onTouchEnd={release}
          onTouchCancel={release}
          onScrollBeginDrag={() => {
            dragging.current = true;
            pause();
          }}
          onScroll={({ nativeEvent }) => {
            offset.current = nativeEvent.contentOffset.x;
            if (Math.abs(offset.current) >= 4) pause();
          }}
          onScrollEndDrag={finishScroll}
          onMomentumScrollEnd={finishScroll}
          scrollEventThrottle={16}
        />
      ) : (
        renderFallback()
      )}
    </LandingSection>
  );
};
