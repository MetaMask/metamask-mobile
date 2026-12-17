import { usePredictListPause } from './usePredictEdgeBlocked';
import { useCallback, useEffect, useMemo } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import Engine from '../../../../core/Engine';
import { PREDICT_CONSTANTS } from '../constants/errors';
import { PredictMarket } from '../types';
import { getVisiblePredictMarkets } from '../utils/marketStaleness';
import { reportPredictError } from '../utils/predictErrorHandler';
import { shouldRetryPredictQuery } from '../queries/retry';
import type {
  SearchRequestOutcome,
  SearchRequestPerformance,
} from '../../../../util/searchPerformance';

export interface UsePredictSearchMarketDataOptions {
  q: string;
  pageSize?: number;
  refine?: (markets: PredictMarket[]) => PredictMarket[];
  enabled?: boolean;
  performance?: SearchRequestPerformance;
}

export interface UsePredictSearchMarketDataResult {
  marketData: PredictMarket[];
  totalResults: number;
  isFetching: boolean;
  isFetchingMore: boolean;
  hasMore: boolean;
  fetchMore: () => void;
  error: string | null;
  refetch: () => Promise<void>;
}

interface SearchPage {
  markets: PredictMarket[];
  totalResults: number;
}

export const usePredictSearchMarketData = ({
  q,
  pageSize = 20,
  refine,
  enabled: requested = true,
  performance,
}: UsePredictSearchMarketDataOptions): UsePredictSearchMarketDataResult => {
  const { paused, error: pauseError } = usePredictListPause();
  const enabled = requested && !paused;
  const trimmedQuery = q.trim();

  const {
    data,
    error,
    isFetching,
    isFetchingNextPage,
    hasNextPage,
    fetchNextPage,
    refetch: queryRefetch,
  } = useInfiniteQuery({
    queryKey: ['predict', 'markets', 'search', trimmedQuery, pageSize],
    enabled,
    initialPageParam: 1,
    queryFn: async ({ pageParam }) => {
      const requestHandle =
        pageParam === 1 ? performance?.startRequest(trimmedQuery) : undefined;
      let outcome: SearchRequestOutcome = 'success';

      if (!Engine?.context) {
        requestHandle?.end('error');
        throw new Error('Engine not initialized');
      }

      const controller = Engine.context.PredictController;
      if (!controller) {
        requestHandle?.end('error');
        throw new Error('Predict controller not available');
      }

      try {
        const result = await controller.searchMarkets({
          q: trimmedQuery,
          limit: pageSize,
          page: pageParam as number,
        });
        return result;
      } catch (requestError) {
        outcome = 'error';
        throw requestError;
      } finally {
        requestHandle?.end(outcome);
      }
    },
    getNextPageParam: (lastPage, allPages) => {
      // Compare pages fetched × pageSize against the server total rather than
      // counting client-side filtered markets, which can be fewer than the raw
      // event count and would cause infinite pagination.
      const fetched = allPages.length * pageSize;
      return fetched < lastPage.totalResults ? allPages.length + 1 : undefined;
    },
    retry: shouldRetryPredictQuery,
  });

  useEffect(() => {
    if (!error) return;

    reportPredictError(error, {
      tags: {
        feature: PREDICT_CONSTANTS.FEATURE_NAME,
        component: 'usePredictSearchMarketData',
      },
      context: {
        name: 'usePredictSearchMarketData',
        data: {
          method: 'queryFn',
          action: 'market_search_load',
          operation: 'data_fetching',
          hasSearchQuery: Boolean(trimmedQuery),
          pageSize,
        },
      },
    });
  }, [error, pageSize, trimmedQuery]);

  const marketData = useMemo(() => {
    if (!enabled) return [];
    const flat = data?.pages.flatMap((p) => p.markets) ?? [];
    // For empty-query (trending) results apply staleness filtering so settled
    // markets don't surface on discovery. For active searches, results are
    // already server-ranked by relevance — skip filtering to preserve order.
    const visible = trimmedQuery ? flat : getVisiblePredictMarkets(flat);
    return refine ? refine(visible) : visible;
  }, [enabled, data, refine, trimmedQuery]);

  const refetch = useCallback(async () => {
    if (requested && pauseError) {
      await Engine.context.PredictController.refreshEligibility();
    } else if (enabled) {
      await queryRefetch();
    }
  }, [enabled, requested, pauseError, queryRefetch]);

  const fetchMore = useCallback(() => {
    if (enabled && hasNextPage && !isFetchingNextPage) {
      fetchNextPage();
    }
  }, [enabled, hasNextPage, isFetchingNextPage, fetchNextPage]);

  return {
    marketData,
    totalResults: enabled ? (data?.pages[0]?.totalResults ?? 0) : 0,
    isFetching: enabled ? isFetching && !isFetchingNextPage : false,
    isFetchingMore: enabled ? isFetchingNextPage : false,
    hasMore: enabled ? (hasNextPage ?? false) : false,
    fetchMore,
    error:
      (enabled
        ? error?.message
        : requested && pauseError
          ? pauseError.message
          : null) ?? null,
    refetch,
  };
};
