import { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { usePerpsMarkets, type PerpsMarketRow } from './usePerpsMarkets';
import { usePerpsSearch } from './usePerpsSearch';
import { usePerpsSorting } from './usePerpsSorting';
import {
  MARKET_SORTING_CONFIG,
  MARKET_CATEGORIES,
  resolveSavedPerpsMarkets,
  selectIsWatchlistMarket,
  sortMarkets,
  type PerpsMarketData,
  type MarketTypeFilter,
  type SortField,
  type SortDirection,
  type SortOptionId,
  type PerpsProviderType,
} from '@metamask/perps-controller';
import {
  isHip3Filter,
  isMemecoinMarket,
  filterMarketsByCategory,
} from '../utils/marketCategoryMapping';
import { isRecentlyListed } from '../utils/time';
import { useNowOnScreenFocus } from './useNowOnScreenFocus';
import {
  selectPerpsWatchlistMarkets,
  selectPerpsRecentlyViewedMarkets,
  selectPerpsMarketFilterPreferences,
  selectPerpsDefaultProvider,
  selectPerpsControllerState,
} from '../selectors/perpsController';
import {
  selectAvailableProviderIds,
  selectPerpsMarketListPreferences,
} from '../selectors/marketListPreferences';
import { setPerpsMarketListPreferences } from '../../../../actions/settings';
import Engine from '../../../../core/Engine';
import { getSuggestedWatchlistMarkets } from '../utils/marketUtils';

/**
 * The mutually-exclusive category and watchlist filters, persisted together in
 * `settings.perpsMarketListPreferences` when the user changes them.
 */
interface MarketListFilters {
  marketTypeFilter: MarketTypeFilter;
  showFavoritesOnly: boolean;
}

interface UsePerpsMarketListViewParams {
  /**
   * Enable polling for markets data
   * @default false
   */
  enablePolling?: boolean;
  /**
   * Show only watchlist markets initially.
   * `undefined` restores the last persisted watchlist filter (TAT-3706).
   */
  showWatchlistOnly?: boolean;
  /**
   * Initial market type filter.
   * `undefined` restores the last persisted category (TAT-3736).
   */
  defaultMarketTypeFilter?: MarketTypeFilter;
  /**
   * Initial sort option ID — overrides the persisted user preference when provided.
   * @default undefined (falls back to saved user preference)
   */
  defaultSortOptionId?: SortOptionId;
  /**
   * Initial sort direction — overrides the persisted user preference when provided.
   * @default undefined (falls back to saved user preference/default override behavior)
   */
  defaultSortDirection?: SortDirection;
  /**
   * Show markets with $0.00 volume
   * @default false
   */
  showZeroVolume?: boolean;
  /**
   * Show markets with $0.00 or missing open interest
   * @default showZeroVolume
   */
  showZeroOpenInterest?: boolean;
}

interface UsePerpsMarketListViewReturn {
  /**
   * Final filtered and sorted markets ready for display
   */
  markets: PerpsMarketData[];
  /**
   * Search state and controls
   */
  searchState: {
    searchQuery: string;
    setSearchQuery: (query: string) => void;
    clearSearch: () => void;
    searchResultCount: number;
  };
  /** TAT-4407: venue filter state for the markets list. */
  exchangeFilterState: {
    isVisible: boolean;
    selectedProviderIds: PerpsProviderType[];
    onSave: (providerIds: PerpsProviderType[]) => void;
    availableProviderIds: PerpsProviderType[];
  };
  /**
   * Sort state and controls
   */
  sortState: {
    selectedOptionId: SortOptionId;
    sortBy: SortField;
    direction: SortDirection;
    handleOptionChange: (
      optionId: SortOptionId,
      field: SortField,
      direction: SortDirection,
    ) => void;
  };
  /**
   * Favorites filter state
   */
  favoritesState: {
    showFavoritesOnly: boolean;
    setShowFavoritesOnly: (show: boolean) => void;
    /** True when the user has at least one market on their watchlist */
    hasWatchlistMarkets: boolean;
    /** Full market data objects for each watchlisted market */
    watchlistMarketObjects: PerpsMarketData[];
    /** Top suggested markets to show when the watchlist is empty */
    suggestedMarkets: PerpsMarketData[];
  };
  /**
   * Market type filter state (persisted across sessions)
   */
  marketTypeFilterState: {
    marketTypeFilter: MarketTypeFilter;
    setMarketTypeFilter: (filter: MarketTypeFilter) => void;
  };
  /**
   * Recently viewed markets state
   */
  recentlyViewedState: {
    /**
     * Full market data objects for recently viewed symbols, newest-first.
     * Symbols with no matching (tradable) market are dropped.
     */
    recentlyViewedMarketObjects: PerpsMarketData[];
  };
  /**
   * Market counts by type (for hiding empty tabs/pills)
   */
  marketCounts: Record<Exclude<MarketTypeFilter, 'all'>, number>;
  /**
   * Loading state
   */
  isLoading: boolean;
  /**
   * Error state
   */
  error: string | null;
}

/**
 * Hook for managing Perps Market List View business logic
 *
 * Responsibilities:
 * - Fetches and filters markets data
 * - Manages search state and filtering
 * - Manages sorting state and filtering
 * - Filters markets by volume and open interest validity
 * - Filters markets by watchlist (favorites)
 * - Saves sort preferences to PerpsController
 * - Exposes combined filtered markets ready for display
 *
 * This hook follows the pattern established by usePerpsHomeData,
 * extracting all business logic from the view component.
 *
 * @example
 * ```tsx
 * const {
 *   markets,
 *   searchState,
 *   sortState,
 *   favoritesState,
 *   isLoading,
 *   error,
 * } = usePerpsMarketListView({
 *   enablePolling: false,
 * });
 * ```
 */
export const usePerpsMarketListView = ({
  enablePolling = false,
  showWatchlistOnly,
  defaultMarketTypeFilter,
  defaultSortOptionId,
  defaultSortDirection,
  showZeroVolume = false,
  showZeroOpenInterest = showZeroVolume,
}: UsePerpsMarketListViewParams = {}): UsePerpsMarketListViewReturn => {
  // Venue filter local to this list (not persisted). `undefined` means all
  // venues; the effective filter is the selection ∩ available venues, falling
  // back to all available venues, and the trigger only shows when more than
  // one venue is available.
  const availableProviderIds = useSelector(selectAvailableProviderIds);
  const isExchangeFilterVisible = availableProviderIds.length > 1;
  const [selectedVenueIds, setSelectedVenueIds] = useState<
    PerpsProviderType[] | undefined
  >(undefined);
  const effectiveVenueFilter = useMemo(() => {
    const effective = (selectedVenueIds ?? []).filter((id) =>
      availableProviderIds.includes(id),
    );
    return effective.length > 0 ? effective : availableProviderIds;
  }, [selectedVenueIds, availableProviderIds]);

  // Fetch markets data
  // Market activity filtering is handled at the data layer in usePerpsMarkets
  const {
    markets: allMarkets,
    catalog = [],
    isLoading: isLoadingMarkets,
    error,
  } = usePerpsMarkets({
    enablePolling,
    showZeroVolume,
    showZeroOpenInterest,
    selectedProviderIds: effectiveVenueFilter,
  });

  // `usePerpsMarkets` is a cached REST snapshot with no continuous updates, so
  // the 'new' filter and count below use `now` from useNowOnScreenFocus
  // (refreshed when this screen regains focus) rather than reading Date.now()
  // directly in the memos — otherwise a mounted screen could keep showing a
  // stale "new" result past the 30-day boundary.
  const now = useNowOnScreenFocus();

  // Get Redux state
  const watchlistMarkets = useSelector(selectPerpsWatchlistMarkets);
  const recentlyViewedSymbols = useSelector(selectPerpsRecentlyViewedMarkets);
  const defaultProvider =
    useSelector(selectPerpsDefaultProvider) ?? 'hyperliquid';
  const perpsControllerState = useSelector(selectPerpsControllerState);
  const savedSortPreference = useSelector(selectPerpsMarketFilterPreferences);
  const persistedListPreferences = useSelector(
    selectPerpsMarketListPreferences,
  );
  const dispatch = useDispatch();

  // The category and watchlist filters are mutually exclusive, so they live in
  // one state atom: callers change them through two separate setters within a
  // single handler (see `handleCategorySelect` in PerpsMarketListView), and
  // independent `useState`s would make the second call clobber the first with
  // its stale render-scope value.
  // For each filter an explicit route/prop wins; otherwise restore last choice.
  // An explicit category clears a saved watchlist filter — the two are mutually
  // exclusive, and Products/Related Markets/Home/deep links pass a category
  // without intending to keep watchlist-only mode active.
  const [filters, setFilters] = useState<MarketListFilters>(() => {
    if (showWatchlistOnly !== undefined) {
      return {
        marketTypeFilter: showWatchlistOnly
          ? 'all'
          : (defaultMarketTypeFilter ??
            persistedListPreferences.marketTypeFilter),
        showFavoritesOnly: showWatchlistOnly,
      };
    }
    if (defaultMarketTypeFilter !== undefined) {
      return {
        marketTypeFilter: defaultMarketTypeFilter,
        showFavoritesOnly: false,
      };
    }
    return {
      marketTypeFilter: persistedListPreferences.marketTypeFilter,
      showFavoritesOnly: persistedListPreferences.showFavoritesOnly,
    };
  });
  const { marketTypeFilter, showFavoritesOnly } = filters;

  // Mirrors `filters` so back-to-back setter calls in one handler read the
  // pending value rather than the one captured at render.
  const filtersRef = useRef(filters);

  const handleExchangeFilterSave = useCallback(
    (providerIds: PerpsProviderType[]) => {
      if (providerIds.length === 0) {
        // Never keep an empty venue selection.
        return;
      }
      setSelectedVenueIds(providerIds);
    },
    [],
  );

  const applyFilters = useCallback((next: MarketListFilters) => {
    filtersRef.current = next;
    setFilters(next);
  }, []);

  // Sync favorites filter when route params change (useState ignores new initials
  // if the screen is already mounted, e.g. navigating from home watchlist header).
  // Watchlist and category filters are mutually exclusive: activating the watchlist
  // filter clears any active category so all watchlisted markets are visible.
  // Only apply when the caller passed an explicit boolean so a missing param
  // does not wipe a restored watchlist preference.
  useEffect(() => {
    if (showWatchlistOnly === undefined) {
      return;
    }
    applyFilters({
      marketTypeFilter: showWatchlistOnly
        ? 'all'
        : filtersRef.current.marketTypeFilter,
      showFavoritesOnly: showWatchlistOnly,
    });
  }, [applyFilters, showWatchlistOnly]);

  // Sync filter when route params change (e.g. navigating from PerpsProducts
  // to an already-mounted market list screen — useState ignores new initials).
  useEffect(() => {
    if (defaultMarketTypeFilter === undefined) {
      return;
    }
    applyFilters({
      marketTypeFilter: defaultMarketTypeFilter,
      showFavoritesOnly: false,
    });
  }, [applyFilters, defaultMarketTypeFilter]);

  // Only the user's own filter choices are persisted, so this writes from the
  // setters below rather than from an effect on the current filter state. Most
  // entry points (Lite home, Products, related markets, Explore, deep links)
  // pass a hardcoded `defaultMarketTypeFilter`/`showWatchlistOnly`; an effect
  // would write those one-off route overrides back over the category the user
  // last picked, and the next visit from a market header would then restore
  // the override instead of their choice (TAT-3736).
  const applyUserFilters = useCallback(
    (next: MarketListFilters) => {
      applyFilters(next);
      if (
        next.marketTypeFilter === persistedListPreferences.marketTypeFilter &&
        next.showFavoritesOnly === persistedListPreferences.showFavoritesOnly
      ) {
        return;
      }
      dispatch(setPerpsMarketListPreferences(next));
    },
    [
      applyFilters,
      dispatch,
      persistedListPreferences.marketTypeFilter,
      persistedListPreferences.showFavoritesOnly,
    ],
  );

  // Wrapped setters that enforce mutual exclusivity between watchlist and category
  // filters: turning on the watchlist clears the category, and selecting a category
  // turns off the watchlist.
  const handleSetShowFavoritesOnly = useCallback(
    (show: boolean) => {
      applyUserFilters({
        marketTypeFilter: show ? 'all' : filtersRef.current.marketTypeFilter,
        showFavoritesOnly: show,
      });
    },
    [applyUserFilters],
  );

  const handleSetMarketTypeFilter = useCallback(
    (filter: MarketTypeFilter) => {
      applyUserFilters({
        marketTypeFilter: filter,
        showFavoritesOnly:
          filter === 'all' ? filtersRef.current.showFavoritesOnly : false,
      });
    },
    [applyUserFilters],
  );

  // Use search hook for search state and filtering (search bar always visible in UI)
  const searchHook = usePerpsSearch({ markets: allMarkets });

  const { filteredMarkets: searchedMarkets } = searchHook;

  // Apply market type filter to search results (search + category work together)
  // `filterMarketsByCategory`'s own 'new' bucket is the controller's concept
  // of uncategorised HIP-3 markets; mobile's "New" means markets listed
  // within the last 30 days instead (same criterion as the home "Recently
  // added" rail and the "New" pill/badge gated by useHasNewMarkets — see
  // `relatedMarkets.ts` for the same distinction). `listedAt` is only
  // populated when the Terminal backend flag is on (see useHasNewMarkets); a
  // caller that reaches this filter directly (e.g. a deep link or restored
  // navigation state) while that flag is off will simply see an empty list
  // rather than an error, since every market's `listedAt` will be undefined.
  const marketTypeFilteredMarkets = useMemo(() => {
    if (marketTypeFilter === 'new') {
      return searchedMarkets.filter((market) =>
        isRecentlyListed(market.listedAt, now),
      );
    }
    return filterMarketsByCategory(searchedMarkets, marketTypeFilter);
  }, [searchedMarkets, marketTypeFilter, now]);

  // Use sorting hook for sort state and sorting logic.
  // defaultSortOptionId (from navigation params) takes precedence over the saved user
  // preference. A route-provided direction also takes precedence so Explore can
  // open the market list with the same ordering as the source section.
  // Without an explicit direction, reset changed sort options to the default
  // direction; otherwise carry the saved direction.
  const isOptionOverridden =
    defaultSortOptionId !== undefined &&
    defaultSortOptionId !== savedSortPreference.optionId;
  const sortingHook = usePerpsSorting({
    initialOptionId: (defaultSortOptionId ??
      savedSortPreference.optionId) as SortOptionId,
    initialDirection:
      defaultSortDirection ??
      (isOptionOverridden
        ? MARKET_SORTING_CONFIG.DefaultDirection
        : savedSortPreference.direction),
  });

  // Wrap handleOptionChange to save preference to PerpsController
  const handleOptionChange = useCallback(
    (optionId: SortOptionId, field: SortField, direction: SortDirection) => {
      // Save preference to controller
      Engine.context.PerpsController.saveMarketFilterPreferences(
        optionId,
        direction,
      );
      // Update local state
      sortingHook.handleOptionChange(optionId, field, direction);
    },
    [sortingHook],
  );

  const isMarketWatchlisted = useCallback(
    (market: PerpsMarketData) => {
      if (!perpsControllerState) {
        return false;
      }
      const row = market as PerpsMarketRow;
      return selectIsWatchlistMarket(
        perpsControllerState,
        market.symbol,
        market.marketKey,
        row.venues,
      );
    },
    [perpsControllerState],
  );

  // Apply favorites filter if enabled
  const favoritesFilteredMarkets = useMemo(() => {
    if (!showFavoritesOnly) {
      return marketTypeFilteredMarkets;
    }
    return marketTypeFilteredMarkets.filter((market) =>
      isMarketWatchlisted(market),
    );
  }, [marketTypeFilteredMarkets, showFavoritesOnly, isMarketWatchlisted]);

  // Full market objects for watchlisted symbols (unaffected by search/category filters)
  // The raw venue catalog is the lookup source. Tests and any caller that
  // only supplies grouped rows still resolve saved symbols against those rows.
  const savedMarketCatalog = catalog.length > 0 ? catalog : allMarkets;

  const watchlistMarketObjects = useMemo(
    () =>
      resolveSavedPerpsMarkets(
        watchlistMarkets,
        savedMarketCatalog,
        defaultProvider,
      ),
    [defaultProvider, savedMarketCatalog, watchlistMarkets],
  );

  // Top suggested markets (excludes already-watchlisted) for the empty watchlist state
  const suggestedMarkets = useMemo(
    () =>
      getSuggestedWatchlistMarkets(
        allMarkets,
        watchlistMarkets,
        undefined,
        isMarketWatchlisted,
      ),
    [allMarkets, watchlistMarkets, isMarketWatchlisted],
  );

  // Full market objects for recently viewed symbols, in newest-first order,
  // filtered by the active category so the rail only shows markets relevant
  // to the current product filter. Symbols with no matching entry in
  // allMarkets (e.g. delisted) are dropped.
  //
  // 'new' is special-cased the same way as `marketTypeFilteredMarkets` above,
  // so the rail agrees with the main list on what "New" means.
  //
  // On the watchlist tab the rail is also intersected with the user's
  // watchlist so it only shows recently viewed markets that are favorited.
  const recentlyViewedMarketObjects = useMemo(() => {
    const orderedMarkets = resolveSavedPerpsMarkets(
      recentlyViewedSymbols,
      savedMarketCatalog,
      defaultProvider,
    );
    const categoryFiltered =
      marketTypeFilter === 'new'
        ? orderedMarkets.filter((market) =>
            isRecentlyListed(market.listedAt, now),
          )
        : filterMarketsByCategory(orderedMarkets, marketTypeFilter);

    if (!showFavoritesOnly) {
      return categoryFiltered;
    }
    return categoryFiltered.filter((market) => isMarketWatchlisted(market));
  }, [
    defaultProvider,
    savedMarketCatalog,
    recentlyViewedSymbols,
    marketTypeFilter,
    now,
    showFavoritesOnly,
    isMarketWatchlisted,
  ]);

  // Apply sorting to searched and favorites-filtered markets
  // Use useMemo to ensure sorting is applied with current sortBy/direction when markets change
  const finalMarkets = useMemo(
    () =>
      sortMarkets({
        markets: favoritesFilteredMarkets,
        sortBy: sortingHook.sortBy,
        direction: sortingHook.direction,
      }),
    [favoritesFilteredMarkets, sortingHook.sortBy, sortingHook.direction],
  );

  // Calculate market counts per category (for hiding empty pills/tabs).
  // 'new' is seeded explicitly — it is a UI sentinel, not a MARKET_CATEGORIES
  // entry. Memecoin is already in MARKET_CATEGORIES.
  const marketCounts = useMemo(() => {
    const seededKeys = [...MARKET_CATEGORIES, 'new' as const];
    const counts = Object.fromEntries(
      [...new Set(seededKeys)].map((category) => [category, 0]),
    ) as Record<Exclude<MarketTypeFilter, 'all'>, number>;

    allMarkets.forEach((market) => {
      if (isRecentlyListed(market.listedAt, now)) {
        counts.new++;
      }
      if (!market.isHip3) {
        counts.crypto++;
        // Memecoin overlaps with crypto — count independently so its pill
        // is not hidden when memecoin-tagged markets are present.
        if (isMemecoinMarket(market)) {
          counts.memecoin++;
        }
      } else if (market.marketType) {
        if (isHip3Filter(market.marketType) && market.marketType in counts) {
          counts[market.marketType]++;
        }
      }
    });
    return counts;
  }, [allMarkets, now]);

  return {
    markets: finalMarkets,
    searchState: {
      searchQuery: searchHook.searchQuery,
      setSearchQuery: searchHook.setSearchQuery,
      clearSearch: searchHook.clearSearch,
      searchResultCount: searchHook.filteredMarkets.length,
    },
    sortState: {
      selectedOptionId: sortingHook.selectedOptionId,
      sortBy: sortingHook.sortBy,
      direction: sortingHook.direction,
      handleOptionChange,
    },
    favoritesState: {
      showFavoritesOnly,
      setShowFavoritesOnly: handleSetShowFavoritesOnly,
      hasWatchlistMarkets: watchlistMarkets.length > 0,
      watchlistMarketObjects,
      suggestedMarkets,
    },
    marketTypeFilterState: {
      marketTypeFilter,
      setMarketTypeFilter: handleSetMarketTypeFilter,
    },
    recentlyViewedState: {
      recentlyViewedMarketObjects,
    },
    marketCounts,
    isLoading: isLoadingMarkets,
    error,
    exchangeFilterState: {
      isVisible: isExchangeFilterVisible,
      selectedProviderIds: effectiveVenueFilter,
      onSave: handleExchangeFilterSave,
      availableProviderIds,
    },
  };
};
