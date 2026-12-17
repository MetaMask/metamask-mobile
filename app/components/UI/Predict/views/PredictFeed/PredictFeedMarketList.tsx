import React, { useState } from 'react';
import { Platform } from 'react-native';
import { FlashList, type FlashListProps } from '@shopify/flash-list';
import Animated, {
  useAnimatedScrollHandler,
  useComposedEventHandler,
  useSharedValue,
  type ScrollHandlerProcessed,
} from 'react-native-reanimated';
import { PullToRefresh } from '../../../../../component-library/components-temp/PullToRefresh';
import type { PredictMarket } from '../../types';

type MarketListProps = FlashListProps<PredictMarket>;

const AnimatedFlashList = Animated.createAnimatedComponent(
  FlashList as unknown as React.ComponentType<MarketListProps>,
) as unknown as React.ComponentType<MarketListProps>;

interface PredictFeedMarketListProps
  extends Omit<MarketListProps, 'onRefresh'> {
  isActive: boolean;
  refreshing: boolean;
  onRefresh: () => Promise<void>;
  scrollHandler: ScrollHandlerProcessed;
  contentInsetTop: number;
  visibleHeaderHeight: number;
}

const PredictFeedMarketList = ({
  isActive,
  refreshing,
  onRefresh,
  scrollHandler,
  contentInsetTop,
  visibleHeaderHeight,
  ...listProps
}: PredictFeedMarketListProps) => {
  // iOS treats changes to contentOffset as scroll commands. Keep the initial
  // position for this mounted list, including during refresh-wrapper renders.
  const [initialContentOffset] = useState(() =>
    Platform.select({ ios: { x: 0, y: -visibleHeaderHeight } }),
  );
  const scrollY = useSharedValue(initialContentOffset?.y ?? 0);
  const scrollYHandler = useAnimatedScrollHandler({
    onScroll: (event) => {
      scrollY.value = event.contentOffset.y;
    },
  });
  const composedScrollHandler = useComposedEventHandler([
    isActive ? scrollHandler : null,
    scrollYHandler,
  ]);

  return (
    <PullToRefresh
      refreshing={refreshing}
      onRefresh={onRefresh}
      isActive={isActive}
      scrollY={scrollY}
      topScrollOffset={Platform.OS === 'ios' ? -contentInsetTop : 0}
      indicatorTopInset={visibleHeaderHeight}
    >
      {({ scrollProps, refreshControl, renderScrollComponent }) => (
        <AnimatedFlashList
          {...listProps}
          {...scrollProps}
          renderScrollComponent={renderScrollComponent}
          onScroll={composedScrollHandler}
          contentInset={Platform.select({ ios: { top: contentInsetTop } })}
          contentOffset={initialContentOffset}
          refreshControl={refreshControl}
        />
      )}
    </PullToRefresh>
  );
};

export default PredictFeedMarketList;
