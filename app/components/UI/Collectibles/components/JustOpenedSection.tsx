import React, { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Box, Skeleton } from '@metamask/design-system-react-native';
import { typography } from '@metamask/design-tokens';
import { strings } from '../../../../../locales/i18n';
import { useNetworkTier } from '../../../../hooks/useNetworkTier';
import { getHardwareTier } from '../../../../util/deviceCapability';
import { FlashList } from '../../primitives/FlashList';
import { collectiblesTestIds } from '../Collectibles.testIds';
import { slabAspectRatio } from '../Collectibles.constants';
import { useCollectiblesOpenings } from '../hooks/presentation/useCollectiblesOpenings';
import {
  collectiblesRoutes,
  type CollectiblesStackParamList,
} from '../routeNames';
import type { OpenedPack } from '../services/clients/CollectiblesApi.types';
import { CardTile } from './CardTile';
import { TileGap } from './CollectiblesCarousel';
import { LandingSection } from './LandingSection';
import { packTileWidth } from './PackTile';

/** Use the card footprint for loading, empty and initial-error states. */
const JustOpenedSkeleton = (): React.JSX.Element => (
  <Box
    className="flex-row gap-4 overflow-hidden px-4 pt-2"
    testID={collectiblesTestIds.justOpenedSkeleton}
  >
    {[0, 1, 2].map((key) => (
      <Box key={key} style={{ width: packTileWidth }} className="gap-2">
        <Box className="rounded-xl border border-muted p-3">
          <Skeleton
            className="w-full rounded-lg"
            style={{ aspectRatio: slabAspectRatio }}
          />
        </Box>
        <Box className="gap-0.5">
          <Skeleton
            className="w-full"
            style={{ height: typography.sBodySM.lineHeight }}
          />
          <Skeleton
            className="w-3/4"
            style={{ height: typography.sBodyXS.lineHeight }}
          />
          <Skeleton
            className="w-1/2"
            style={{ height: typography.sBodyXS.lineHeight }}
          />
        </Box>
      </Box>
    ))}
  </Box>
);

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
  const { data, pause, resume } = useCollectiblesOpenings(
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
        <JustOpenedSkeleton />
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
  const focused = useIsFocused();
  return isActive && focused ? <JustOpenedFeed /> : null;
};
