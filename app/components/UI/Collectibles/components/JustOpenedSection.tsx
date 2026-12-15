import React, { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Box } from '@metamask/design-system-react-native';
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

/** Present the existing bounded queue; scrolling pauses insertion, never polling. */
const JustOpenedFeed = (): React.JSX.Element => {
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
  const { data, pause, resume } = useJustOpened(
    {},
    {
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
        <CollectiblesCarouselSkeleton />
      )}
    </LandingSection>
  );
};

/** Remount on return so the initial snapshot replaces the previous visit's queue. */
export const JustOpenedSection = ({
  isActive = true,
}: Readonly<{
  isActive?: boolean;
}>): React.JSX.Element | null => {
  // All Collectibles tabs share one route, so isActive stops polling when Popular is hidden.
  const focused = useIsFocused();
  return isActive && focused ? <JustOpenedFeed /> : null;
};
