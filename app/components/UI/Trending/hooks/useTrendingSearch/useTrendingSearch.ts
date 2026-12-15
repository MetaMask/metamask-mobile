import { useMemo, useState, useEffect, useRef } from 'react';
import type { CaipChainId } from '@metamask/utils';
import { SortTrendingBy, TrendingAsset } from '@metamask/assets-controllers';
import { useSearchRequest } from '../useSearchRequest/useSearchRequest';
import { useTrendingRequest } from '../useTrendingRequest/useTrendingRequest';
import { sortTrendingTokens } from '../../utils/sortTrendingTokens';
import {
  PriceChangeOption,
  SortDirection,
  TimeOption,
} from '../../components/TrendingTokensBottomSheet';
import { isEqual } from 'lodash';
import { filterArcExcludedSearchAssets } from '../../../../../enablement/assets/arc';
import type { SearchRequestPerformance } from '../../../../../util/searchPerformance';

const useStableReference = <T>(value: T) => {
  const [stableValue, setStableValue] = useState(value);

  useEffect(() => {
    if (!isEqual(stableValue, value)) {
      setStableValue(value);
    }
  }, [value, stableValue]);

  return stableValue;
};

/**
 * Hook for trending tokens search with optional debouncing.
 *
 * @param searchQuery - Search query string
 * @param sortBy - Sort option for trending tokens
 * @param chainIds - Chain IDs to filter by
 * @param enableDebounce - Whether to debounce (default: true)
 * @param includeStocks - When true, items with rwaData are included in results (default: false)
 * @returns Trending/search results, loading state, and refetch function
 */
export const useTrendingSearch = (opts?: {
  searchQuery?: string;
  sortBy?: SortTrendingBy;
  chainIds?: CaipChainId[] | null;
  enabled?: boolean;
  enableDebounce?: boolean;
  includeMarketData?: boolean;
  includeStocks?: boolean;
  filterLowQuality?: boolean;
  performance?: SearchRequestPerformance;
  sortTrendingTokensOptions?: {
    option: PriceChangeOption;
    direction: SortDirection;
    timeOption?: TimeOption;
  };
}) => {
  const {
    searchQuery,
    sortBy,
    chainIds,
    enabled = true,
    enableDebounce = true,
    includeMarketData = true,
    includeStocks = false,
    filterLowQuality = false,
    performance,
    sortTrendingTokensOptions = {
      option: PriceChangeOption.PriceChange,
      direction: SortDirection.Descending,
    },
  } = useStableReference(opts ?? {});

  const [debouncedQuery, setDebouncedQuery] = useState(searchQuery);
  const searchRequestQuery = debouncedQuery?.trim().replace(/^\$/, '') ?? '';

  // Debounce the search query
  useEffect(() => {
    if (!enableDebounce) {
      setDebouncedQuery(searchQuery);
      return;
    }
    const timer = setTimeout(() => setDebouncedQuery(searchQuery), 200);
    return () => clearTimeout(timer);
  }, [searchQuery, enableDebounce]);

  // There is a chance you will get 0 results
  const {
    results: searchResults,
    isLoading: isSearchLoading,
    loadMore,
    isLoadingMore,
    hasNextPage,
    totalCount,
    search,
  } = useSearchRequest({
    query: searchRequestQuery,
    limit: 20,
    chainIds: chainIds ?? undefined,
    includeMarketData,
    enabled,
    performance,
  });

  const {
    results: trendingResults,
    isLoading: isTrendingLoading,
    fetch: fetchTrendingTokens,
  } = useTrendingRequest({
    sort: sortBy,
    chainIds: chainIds ?? undefined,
    enabled,
    filterLowQuality,
  });

  const data = useMemo(() => {
    if (!searchRequestQuery) {
      return sortTrendingTokens(
        filterArcExcludedSearchAssets(trendingResults),
        sortTrendingTokensOptions.option,
        sortTrendingTokensOptions.direction,
        sortTrendingTokensOptions.timeOption,
      );
    }

    const seen = new Set<string>();
    return filterArcExcludedSearchAssets(searchResults)
      .filter((item) => {
        if (seen.has(item.assetId)) {
          return false;
        }
        seen.add(item.assetId);
        return includeStocks || !item.rwaData;
      })
      .map((asset) => ({
        assetId: asset.assetId,
        symbol: asset.symbol,
        name: asset.name,
        decimals: asset.decimals,
        price: asset.price,
        aggregatedUsdVolume: asset.aggregatedUsdVolume,
        marketCap: asset.marketCap,
        priceChangePct: {
          h24: asset.pricePercentChange1d,
        },
        rwaData: asset.rwaData as unknown as
          | TrendingAsset['rwaData']
          | undefined,
        securityData: asset.securityData,
      }));
  }, [
    searchRequestQuery,
    searchResults,
    trendingResults,
    sortTrendingTokensOptions,
    includeStocks,
  ]);

  // Loading state: show loading while waiting for results
  const prevDebouncedQuery = useRef(debouncedQuery);
  useEffect(() => {
    prevDebouncedQuery.current = debouncedQuery;
  });

  const isLoading =
    enabled &&
    (searchRequestQuery
      ? searchQuery !== debouncedQuery ||
        prevDebouncedQuery.current !== debouncedQuery ||
        isSearchLoading
      : isTrendingLoading);

  return {
    data,
    isLoading,
    refetch: searchRequestQuery ? search : fetchTrendingTokens,
    loadMore,
    isLoadingMore,
    hasNextPage,
    totalCount: searchRequestQuery ? totalCount : undefined,
  };
};
