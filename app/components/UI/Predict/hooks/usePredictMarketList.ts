import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import Engine from '../../../../core/Engine';
import {
  isPolymarketUnavailable,
  PolymarketUnavailableError,
  subscribePolymarketEdgeBlocked,
} from '../providers/polymarket/edgeBlock';
import { useInfiniteQuery } from '@tanstack/react-query';
import { usePredictEdgeBlocked } from './usePredictEdgeBlocked';
import { PREDICT_CONSTANTS } from '../constants/errors';
import { reportPredictError } from '../utils/predictErrorHandler';
import { filterStandaloneMarkets } from '../utils/feed';
import { getVisiblePredictMarkets } from '../utils/marketStaleness';
import { predictQueries } from '../queries';
import type {
  PredictMarket,
  PredictMarketListParams,
  PredictMarketListResponse,
} from '../types';

export interface UsePredictMarketListOptions {
  /** When false, skips fetching (e.g. section mounted while flag/feature off). */
  enabled?: boolean;
  /** Enables stricter game-card filtering for sports feed pages. */
  filterStaleGameMarkets?: boolean;
  /**
   * Optional client-side minimum outcome volume for game-card filtering.
   * When set, markets below this volume are hidden. When absent, no volume filter.
   */
  filterByVolume?: number;
}

export interface UsePredictMarketListResult {
  markets: PredictMarket[];
  isLoading: boolean;
  isFetching: boolean;
  isFetchingNextPage: boolean;
  error: Error | null;
  hasNextPage: boolean;
  refetch: () => Promise<unknown>;
  fetchNextPage: () => Promise<unknown>;
}

/**
 * React Query (infinite) market-list hook for the redesigned Predict feed.
 *
 * Drives the generic, category-free `PredictController.listMarkets` API with
 * explicit params (tags/series/order/status/live/search/limit) and cursor
 * pagination. Applies the universal feed hygiene only — `filterStandaloneMarkets`,
 * cross-page dedupe by id, and `getVisiblePredictMarkets`. Section-specific
 * curation (e.g. Up/Down series collapsing, Live Now interleaving) is the
 * caller's responsibility and intentionally lives outside this generic hook.
 *
 * This is additive: the legacy `usePredictMarketData` (category/`getMarkets`)
 * remains the fallback path and is unaffected.
 */
export const usePredictMarketList = (
  params: PredictMarketListParams = {},
  options: UsePredictMarketListOptions = {},
): UsePredictMarketListResult => {
  const {
    enabled = true,
    filterStaleGameMarkets = false,
    filterByVolume,
  } = options;

  const unavailable = useSyncExternalStore(
    subscribePolymarketEdgeBlocked,
    isPolymarketUnavailable,
  );
  const paused = usePredictEdgeBlocked();
  const queryResult = useInfiniteQuery({
    ...predictQueries.marketList.options(params),
    enabled: enabled && !paused,
  });
  const { refetch } = queryResult;
  // Predict home's Try again must retry the probe, not a blocked data read.
  // A successful probe re-enables all mounted lists, including Live Now.
  const retry = useCallback(
    async () =>
      isPolymarketUnavailable()
        ? Engine.context.PredictController.refreshEligibility()
        : refetch(),
    [refetch],
  );
  const outageError = useMemo(
    () => (enabled && unavailable ? new PolymarketUnavailableError() : null),
    [enabled, unavailable],
  );

  const markets = useMemo(() => {
    const pages = queryResult.data?.pages ?? [];

    // Rank visibility/staleness PER PAGE, then append, so loading more pages
    // never re-orders markets already on screen. `getVisiblePredictMarkets`
    // scores by `(list.length - index) * penalty`, so ranking the full
    // cross-page list would let a growing length flip the order of earlier
    // items. Matches `usePredictMarketData`'s per-page append behavior.
    const seenIds = new Set<string>();
    const accumulated: PredictMarket[] = [];

    for (const page of pages) {
      const visible = getVisiblePredictMarkets(
        filterStandaloneMarkets(page.markets),
        { filterStaleGameMarkets, filterByVolume },
      );

      for (const market of visible) {
        if (seenIds.has(market.id)) {
          continue;
        }
        seenIds.add(market.id);
        accumulated.push(market);
      }
    }

    return accumulated;
  }, [filterByVolume, filterStaleGameMarkets, queryResult.data]);

  useEffect(() => {
    if (!queryResult.error) {
      return;
    }

    reportPredictError(queryResult.error, {
      tags: {
        feature: PREDICT_CONSTANTS.FEATURE_NAME,
        component: 'usePredictMarketList',
      },
      context: {
        name: 'usePredictMarketList',
        data: {
          method: 'queryFn',
          action: 'market_list_load',
          operation: 'data_fetching',
        },
      },
    });
  }, [queryResult.error]);

  return {
    markets,
    // isInitialLoading (not isLoading) so a disabled query (enabled: false)
    // reports false instead of being stuck "loading": React Query v4 keeps a
    // never-fetched query in `status: 'loading'`, which would otherwise leave a
    // feature-gated section showing a permanent skeleton.
    isLoading: queryResult.isInitialLoading,
    isFetching: queryResult.isFetching,
    isFetchingNextPage: queryResult.isFetchingNextPage,
    error: outageError ?? queryResult.error ?? null,
    hasNextPage: queryResult.hasNextPage ?? false,
    refetch: retry,
    fetchNextPage: queryResult.fetchNextPage,
  };
};
