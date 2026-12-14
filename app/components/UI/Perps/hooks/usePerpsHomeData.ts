import { useCallback, useMemo } from 'react';
import { useSelector } from 'react-redux';
import { usePerpsLivePositions, usePerpsLiveOrders } from './stream';
import { usePerpsMarkets } from './usePerpsMarkets';
import {
  MARKET_SORTING_CONFIG,
  MarketCategory,
  sortMarkets,
  type Position,
  type Order,
  type PerpsMarketData,
  type SortField,
} from '@metamask/perps-controller';

import { HOME_SCREEN_CONFIG } from '../constants/perpsConfig';
import { selectPerpsWatchlistMarkets } from '../selectors/perpsController';
import { getSuggestedWatchlistMarkets } from '../utils/marketUtils';
import { usePerpsIsMarketWatchlisted } from './usePerpsIsMarketWatchlisted';
import { filterMarketsByCategory } from '../utils/marketCategoryMapping';
import { isRecentlyListed } from '../utils/time';
import { useNowOnScreenFocus } from './useNowOnScreenFocus';

interface UsePerpsHomeDataParams {
  positionsLimit?: number;
  ordersLimit?: number;
  trendingLimit?: number;
  searchQuery?: string;
}

interface UsePerpsHomeDataReturn {
  positions: Position[];
  orders: Order[];
  watchlistMarkets: PerpsMarketData[];
  /** Top 5 markets by 24h volume, used as suggestions when watchlist is empty */
  suggestedWatchlistMarkets: PerpsMarketData[];
  perpsMarkets: PerpsMarketData[]; // Crypto markets (renamed from trending)
  stocksMarkets: PerpsMarketData[]; // Equity markets
  commoditiesMarkets: PerpsMarketData[]; // Commodity markets
  stocksAndCommoditiesMarkets: PerpsMarketData[]; // Combined stocks & commodities markets
  forexMarkets: PerpsMarketData[]; // Forex markets
  /** Markets listed within the last 30 days, sorted newest first. Empty when no markets qualify. */
  recentlyAddedMarkets: PerpsMarketData[];
  /**
   * True when the raw (unfiltered) market list is non-empty. Reflects the
   * full set that PerpsTopMoversSection ranks, including HIP-3 and any market
   * type not bucketed into the home-screen explore slices.
   */
  hasMarkets: boolean;
  sortBy: SortField;
  isLoading: {
    positions: boolean;
    orders: boolean;
    markets: boolean;
  };
  refresh: () => Promise<void>;
  ordersError?: Error | null;
  retryOrders: () => void;
}

/**
 * Combined hook for Perps home screen data using WebSocket live hooks
 * Real-time updates for positions, orders, and fills via WebSocket
 * Uses object parameters pattern for maintainability
 */
export const usePerpsHomeData = ({
  positionsLimit,
  ordersLimit,
  trendingLimit = HOME_SCREEN_CONFIG.TrendingMarketsLimit,
  searchQuery = '',
}: UsePerpsHomeDataParams = {}): UsePerpsHomeDataReturn => {
  // Fetch positions via WebSocket with throttling for performance
  const { positions, isInitialLoading: isPositionsLoading } =
    usePerpsLivePositions({
      throttleMs: 1000, // Throttle updates to once per second
    });

  // Fetch orders via WebSocket (excluding TP/SL orders)
  const {
    orders: allOrders,
    isInitialLoading: isOrdersLoading,
    error: ordersError,
    retry: retryOrders,
  } = usePerpsLiveOrders({
    throttleMs: 1000,
    hideTpSl: true, // Hide Take Profit and Stop Loss orders from home screen
    // Reduce-only orders (e.g. limit closes) are shown so they appear in the
    // "Your orders" section, matching the portfolio "Perpetuals" section.
  });

  // Fetch markets data for trending section (markets don't need real-time updates)
  // Volume filtering is handled at the data layer in usePerpsMarkets
  const {
    markets: allMarkets,
    isLoading: isMarketsLoading,
    refresh: refreshMarkets,
  } = usePerpsMarkets({
    skipInitialFetch: false,
    showZeroVolume: __DEV__,
  });

  // Get watchlist symbols from Redux
  const watchlistSymbols = useSelector(selectPerpsWatchlistMarkets);

  // Saved references are venue- or market-key-based, so match each grouped
  // row with the shared predicate; the row shows the default exchange's data.
  const isMarketWatchlisted = usePerpsIsMarketWatchlisted();

  // Filter markets that are in watchlist
  const watchlistMarkets = useMemo(
    () => allMarkets.filter(isMarketWatchlisted),
    [allMarkets, isMarketWatchlisted],
  );

  // Top markets by volume — shown as suggestions below the watchlist.
  // Excludes already-watchlisted markets so the list shrinks as items are added.
  const suggestedWatchlistMarkets = useMemo(
    () =>
      getSuggestedWatchlistMarkets(
        allMarkets,
        watchlistSymbols,
        undefined,
        isMarketWatchlisted,
      ),
    [allMarkets, watchlistSymbols, isMarketWatchlisted],
  );

  const sortBy = MARKET_SORTING_CONFIG.SortFields.Volume;
  const direction = MARKET_SORTING_CONFIG.DefaultDirection;

  // Filter and sort markets by type
  // Perps (crypto) - exclude all non-crypto markets
  const perpsMarkets = useMemo(
    () =>
      sortMarkets({
        markets: filterMarketsByCategory(
          allMarkets,
          MarketCategory.CryptoCurrency,
        ),
        sortBy,
        direction,
      }).slice(0, trendingLimit),
    [allMarkets, sortBy, direction, trendingLimit],
  );

  // Stocks - top N by user preference
  const stocksMarkets = useMemo(
    () =>
      sortMarkets({
        markets: allMarkets.filter(
          (market) => market.marketType === MarketCategory.Stock,
        ),
        sortBy,
        direction,
      }).slice(0, trendingLimit),
    [allMarkets, sortBy, direction, trendingLimit],
  );

  // Commodities - top N by user preference
  const commoditiesMarkets = useMemo(
    () =>
      sortMarkets({
        markets: allMarkets.filter(
          (market) => market.marketType === MarketCategory.Commodity,
        ),
        sortBy,
        direction,
      }).slice(0, trendingLimit),
    [allMarkets, sortBy, direction, trendingLimit],
  );

  // Stocks & Commodities combined - top N by user preference
  const stocksAndCommoditiesMarkets = useMemo(
    () =>
      sortMarkets({
        markets: allMarkets.filter(
          (market) =>
            market.marketType === MarketCategory.Stock ||
            market.marketType === MarketCategory.Commodity,
        ),
        sortBy,
        direction,
      }).slice(0, trendingLimit),
    [allMarkets, sortBy, direction, trendingLimit],
  );

  // Forex - top N by user preference
  const forexMarkets = useMemo(
    () =>
      sortMarkets({
        markets: allMarkets.filter(
          (m) => m.marketType === MarketCategory.Forex,
        ),
        sortBy,
        direction,
      }).slice(0, trendingLimit),
    [allMarkets, sortBy, direction, trendingLimit],
  );

  // Markets listed within the last 30 days, sorted newest first (largest listedAt first).
  // Markets without a listedAt timestamp are excluded entirely.
  // `now` comes from useNowOnScreenFocus (rather than Date.now() read directly
  // here) so this stays correct if the home screen remains mounted across the
  // 30-day boundary — it's refreshed on focus instead of via a continuous timer.
  const now = useNowOnScreenFocus();
  const recentlyAddedMarkets = useMemo(
    () =>
      allMarkets
        .filter((m) => isRecentlyListed(m.listedAt, now))
        .sort((a, b) => (b.listedAt as number) - (a.listedAt as number)),
    [allMarkets, now],
  );

  // Refresh markets data (WebSocket data auto-updates, only markets need manual refresh)
  const refresh = useCallback(async () => {
    await refreshMarkets();
  }, [refreshMarkets]);

  // Filter data by search query with type-safe field access
  const filterBySearchQuery = useCallback(
    (query: string) => {
      if (!query.trim()) {
        return {
          positions,
          orders: allOrders,
          watchlistMarkets, // Show all watchlisted markets
          markets: perpsMarkets, // Show top 5 perps (crypto) when no search
        };
      }

      const lowerQuery = query.toLowerCase().trim();

      return {
        // Position has 'symbol' field
        positions: positions.filter((pos: Position) =>
          pos.symbol?.toLowerCase().includes(lowerQuery),
        ),
        // Order only has 'symbol' field (no 'coin')
        orders: allOrders.filter((order: Order) =>
          order.symbol?.toLowerCase().includes(lowerQuery),
        ),
        // Filter watchlist markets by search query
        watchlistMarkets: watchlistMarkets.filter(
          (market: PerpsMarketData) =>
            market.symbol?.toLowerCase().includes(lowerQuery) ||
            market.name?.toLowerCase().includes(lowerQuery),
        ),
        // Market has both 'symbol' and 'name'
        // Search through ALL markets, not just top 5 trending
        markets: allMarkets.filter(
          (market: PerpsMarketData) =>
            market.symbol?.toLowerCase().includes(lowerQuery) ||
            market.name?.toLowerCase().includes(lowerQuery),
        ),
      };
    },
    [positions, allOrders, watchlistMarkets, perpsMarkets, allMarkets],
  );

  // Apply filtering and limits
  const filteredData = useMemo(
    () => filterBySearchQuery(searchQuery),
    [filterBySearchQuery, searchQuery],
  );

  // The Perps home screen renders positions/orders in a vertical ScrollView with
  // no "see all" page, so it must show every open position/order. Only apply a
  // cap when a caller explicitly passes a finite limit (default: no cap).
  const limitedPositions = useMemo(
    () =>
      positionsLimit === undefined
        ? filteredData.positions
        : filteredData.positions.slice(0, positionsLimit),
    [filteredData.positions, positionsLimit],
  );
  const limitedOrders = useMemo(
    () =>
      ordersLimit === undefined
        ? filteredData.orders
        : filteredData.orders.slice(0, ordersLimit),
    [filteredData.orders, ordersLimit],
  );
  const limitedWatchlistMarkets = useMemo(
    () => filteredData.watchlistMarkets,
    [filteredData.watchlistMarkets],
  );

  // When searching, split filtered markets by type
  const searchedPerpsMarkets = useMemo(() => {
    if (!searchQuery.trim()) {
      return perpsMarkets;
    }
    return filterMarketsByCategory(
      filteredData.markets,
      MarketCategory.CryptoCurrency,
    );
  }, [searchQuery, perpsMarkets, filteredData.markets]);

  const searchedStocksMarkets = useMemo(() => {
    if (!searchQuery.trim()) {
      return stocksMarkets;
    }
    return filteredData.markets.filter(
      (market) => market.marketType === MarketCategory.Stock,
    );
  }, [searchQuery, stocksMarkets, filteredData.markets]);

  const searchedCommoditiesMarkets = useMemo(() => {
    if (!searchQuery.trim()) {
      return commoditiesMarkets;
    }
    return filteredData.markets.filter(
      (m) => m.marketType === MarketCategory.Commodity,
    );
  }, [searchQuery, commoditiesMarkets, filteredData.markets]);

  const searchedStocksAndCommoditiesMarkets = useMemo(() => {
    if (!searchQuery.trim()) {
      return stocksAndCommoditiesMarkets;
    }
    return filteredData.markets.filter(
      (market) =>
        market.marketType === MarketCategory.Stock ||
        market.marketType === MarketCategory.Commodity,
    );
  }, [searchQuery, stocksAndCommoditiesMarkets, filteredData.markets]);

  const searchedForexMarkets = useMemo(() => {
    if (!searchQuery.trim()) {
      return forexMarkets;
    }
    return filteredData.markets.filter(
      (m) => m.marketType === MarketCategory.Forex,
    );
  }, [searchQuery, forexMarkets, filteredData.markets]);

  return {
    ordersError,
    retryOrders,
    positions: limitedPositions,
    orders: limitedOrders,
    watchlistMarkets: limitedWatchlistMarkets,
    suggestedWatchlistMarkets,
    perpsMarkets: searchedPerpsMarkets, // Crypto markets (renamed from trendingMarkets)
    stocksMarkets: searchedStocksMarkets,
    commoditiesMarkets: searchedCommoditiesMarkets,
    stocksAndCommoditiesMarkets: searchedStocksAndCommoditiesMarkets,
    forexMarkets: searchedForexMarkets,
    recentlyAddedMarkets,
    hasMarkets: allMarkets.length > 0,
    sortBy,
    // Hooks handle reconnection internally: clearCache() sends null →
    // callback sets isInitialLoading=true. No need to override with
    // isConnecting, which would defeat disk-cache instant display on
    // cold start (isConnecting is true while WS connects, but cached
    // data is already available).
    isLoading: {
      positions: isPositionsLoading,
      orders: isOrdersLoading,
      markets: isMarketsLoading,
    },
    refresh,
  };
};
