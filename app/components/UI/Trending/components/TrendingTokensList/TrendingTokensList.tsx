import React, { useCallback } from 'react';
import {
  ActivityIndicator,
  type RefreshControlProps,
  type ScrollViewProps,
} from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { TrendingAsset } from '@metamask/assets-controllers';
import type { PullToRefreshScrollProps } from '../../../../../component-library/components-temp/PullToRefresh';
import TrendingTokenRowItem from '../TrendingTokenRowItem/TrendingTokenRowItem';
import { TimeOption, PriceChangeOption } from '../TrendingTokensBottomSheet';
import { TokenDetailsSource } from '../../../TokenDetails/constants/constants';

/**
 * Filter context for analytics tracking
 */
export interface TrendingFilterContext {
  /** Active time filter (e.g., '24h', '6h', '1h', '5m') */
  timeFilter: TimeOption;
  /** Active sort option */
  sortOption: PriceChangeOption | undefined;
  /** Active network filter (chain ID or 'all') */
  networkFilter: string;
  /** Whether results are from search */
  isSearchResult: boolean;
}

export interface TrendingTokensListProps {
  /**
   * Trending tokens to display
   */
  trendingTokens: TrendingAsset[];
  /**
   * Selected time option to determine which price change field to display
   */
  selectedTimeOption: TimeOption;
  /**
   * Refresh control for pull-to-refresh functionality
   */
  refreshControl?: React.ReactElement<RefreshControlProps>;
  /**
   * Scrollable props injected by `PullToRefresh` when using the Fox Rive gesture.
   */
  pullToRefreshScrollProps?: PullToRefreshScrollProps;
  /**
   * Scroll component injected by `PullToRefresh` so `FlashList`'s inner
   * `ScrollView` coordinates simultaneously with the pull pan gesture.
   */
  renderScrollComponent?: (props: ScrollViewProps) => React.ReactElement;
  /**
   * Filter context for analytics tracking
   */
  filterContext?: TrendingFilterContext;
  /**
   * Called when the user scrolls near the end of the list to fetch the next page.
   */
  onLoadMore?: () => void;
  /**
   * Whether a pagination request is in flight. Shows a spinner in the list footer.
   */
  isLoadingMore?: boolean;
  /**
   * When provided, shows a Quick Trade flash button on each row.
   */
  onQuickTrade?: (token: TrendingAsset) => void;
  /**
   * Token Details analytics source for row taps.
   */
  tokenDetailsSource?: TokenDetailsSource;
}

/**
 * Optimized list component to prevent unnecessary re-renders
 * - React.memo: Prevents re-render when props haven't changed
 * - useCallback: Provides stable function references for FlashList
 * (renderItem and keyExtractor) to avoid recreating them on every render
 */
const TrendingTokensList: React.FC<TrendingTokensListProps> = React.memo(
  ({
    trendingTokens,
    selectedTimeOption,
    refreshControl,
    pullToRefreshScrollProps,
    renderScrollComponent,
    filterContext,
    onLoadMore,
    isLoadingMore,
    onQuickTrade,
    tokenDetailsSource,
  }) => {
    const tw = useTailwind();

    const renderItem = useCallback(
      ({ item, index }: { item: TrendingAsset; index: number }) => (
        <TrendingTokenRowItem
          token={item}
          selectedTimeOption={selectedTimeOption}
          position={index}
          filterContext={filterContext}
          endAction={
            onQuickTrade
              ? { type: 'quick-trade', onPress: onQuickTrade }
              : undefined
          }
          tokenDetailsSource={tokenDetailsSource}
        />
      ),
      [selectedTimeOption, filterContext, onQuickTrade, tokenDetailsSource],
    );

    const keyExtractor = useCallback(
      (item: TrendingAsset, index: number) => `${item.assetId}-${index}`,
      [],
    );

    return (
      <FlashList
        data={trendingTokens}
        renderItem={renderItem}
        keyExtractor={keyExtractor}
        style={tw.style('flex-1')}
        alwaysBounceVertical
        keyboardShouldPersistTaps="handled"
        {...pullToRefreshScrollProps}
        renderScrollComponent={renderScrollComponent}
        refreshControl={refreshControl}
        onEndReached={onLoadMore}
        onEndReachedThreshold={0.5}
        ListFooterComponent={
          isLoadingMore ? <ActivityIndicator size="small" /> : null
        }
        testID="trending-tokens-list"
      />
    );
  },
);

TrendingTokensList.displayName = 'TrendingTokensList';

export default TrendingTokensList;
