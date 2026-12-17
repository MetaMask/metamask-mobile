import React, {
  useEffect,
  useRef,
  useState,
  useCallback,
  useMemo,
} from 'react';
import {
  ButtonIconSize,
  Icon,
  IconColor,
  IconName,
  IconSize,
  Input,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import {
  View,
  Animated,
  Pressable,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  type TextInput,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useStyles } from '../../../../../component-library/hooks';
import { getHardwareTier } from '../../../../../util/deviceCapability';
import { useNetworkTier } from '../../../../../hooks/useNetworkTier';
import { strings } from '../../../../../../locales/i18n';
import PerpsMarketBalanceActions from '../../components/PerpsMarketBalanceActions';
import PerpsMarketSortFieldBottomSheet from '../../components/PerpsMarketSortFieldBottomSheet';
import PerpsMarketFiltersBar from './components/PerpsMarketFiltersBar';
import PerpsExchangeFilterSheet from '../../components/PerpsExchangeFilterSheet/PerpsExchangeFilterSheet';
import PerpsMarketList from '../../components/PerpsMarketList';
import PerpsWatchlistMarkets from '../../components/PerpsWatchlistMarkets/PerpsWatchlistMarkets';
import PerpsRecentlyViewedRail, {
  RECENTLY_VIEWED_SOURCE_SECTION,
} from '../../components/PerpsRecentlyViewedRail';
import {
  usePerpsMarketListView,
  usePerpsMeasurement,
  usePerpsNavigation,
} from '../../hooks';
import {
  selectPerpsWatchlistEnabledFlag,
  selectPerpsRecentlyViewedEnabledFlag,
} from '../../selectors/featureFlags';
import { usePerpsLivePositions, usePerpsLiveAccount } from '../../hooks/stream';
import PerpsMarketRowSkeleton from './components/PerpsMarketRowSkeleton';
import PerpsMarketListEmptyState from './components/PerpsMarketListEmptyState';
import styleSheet from './PerpsMarketListView.styles';
import { PerpsMarketListViewProps } from './PerpsMarketListView.types';
import {
  PERPS_EVENT_PROPERTY,
  PERPS_EVENT_VALUE,
  PerpsMode,
  sortMarkets,
  type PerpsMarketData,
  type MarketTypeFilter,
  type PerpsProviderType,
} from '@metamask/perps-controller';
import { PerpsMarketListViewSelectorsIDs } from '../../Perps.testIds';
import {
  useRoute,
  RouteProp,
  useNavigation,
  useFocusEffect,
  CommonActions,
  StackActions,
} from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';

import Routes from '../../../../../constants/navigation/Routes';
import { AnimationDuration } from '@metamask/design-tokens';
import { useSelector } from 'react-redux';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TraceName } from '../../../../../util/trace';
import { MetaMetricsEvents } from '../../../../../core/Analytics';
import { useHaptics } from '../../../../../util/haptics';
import { usePerpsEventTracking } from '../../hooks/usePerpsEventTracking';
import { orderPerpsProviderLogoIds } from '../../hooks/usePerpsProviderLogoIds';
import { PerpsNavigationParamList } from '../../types/navigation';
import { normalizeFilterKey } from '../../utils/marketCategoryMapping';
import {
  shouldSubscribeToMarketRowPrices,
  WATCHLIST_LIMIT,
} from '../../utils/marketUtils';
import { preserveHomeDroppedFromHistory } from '../../utils/perpsModeSwitch';
import { usePerpsDroppedHomeBack } from '../../hooks/usePerpsDroppedHomeBack';
import {
  selectPerpsMode,
  selectPerpsWatchlistMarkets,
} from '../../selectors/perpsController';
import ButtonIconGlass from '../../../../../component-library/components-temp/ButtonIconGlass';
import CapsuleGlass from '../../../../../component-library/components-temp/CapsuleGlass';
import HeaderHubGlass from '../../../../../component-library/components-temp/HeaderHubGlass';
import { selectPerpsBrandRefreshEnabled } from '../../../../../selectors/featureFlagController/perpsBrandRefresh';
import Reanimated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { setTradeScrollOffset } from '#app/components/Nav/Main/HomeTabs/tradeScrollOffset';

// Stable empty reference so the always-mounted list header doesn't churn when
// the Recently Viewed rail has nothing to show.
const EMPTY_RECENTLY_VIEWED: PerpsMarketData[] = [];

const PerpsMarketListView = ({
  onMarketSelect,
  protocolId: _protocolId,
  variant: propVariant,
  title: propTitle,
  showBalanceActions: propShowBalanceActions,
  showWatchlistOnly: propShowWatchlistOnly,
}: PerpsMarketListViewProps) => {
  const isBrandRefresh = useSelector(selectPerpsBrandRefreshEnabled) === true;
  const { styles, theme } = useStyles(styleSheet, {});
  const insets = useSafeAreaInsets();
  const listContentContainerStyle = useMemo(
    () => ({ paddingBottom: insets.bottom }),
    [insets.bottom],
  );
  const route =
    useRoute<RouteProp<PerpsNavigationParamList, 'PerpsMarketListView'>>();
  const shouldPopFromCenter = route.params?.fromHome === true;
  const popScale = useSharedValue(shouldPopFromCenter ? 0.9 : 1);
  const popOpacity = useSharedValue(shouldPopFromCenter ? 0 : 1);

  useEffect(() => {
    if (!shouldPopFromCenter) {
      return;
    }
    popScale.value = withTiming(1, {
      duration: 240,
      easing: Easing.out(Easing.cubic),
    });
    popOpacity.value = withTiming(1, {
      duration: 180,
      easing: Easing.out(Easing.cubic),
    });
  }, [popOpacity, popScale, shouldPopFromCenter]);

  const popContainerStyle = useAnimatedStyle(() => ({
    opacity: popOpacity.value,
    transform: [{ scale: popScale.value }],
  }));
  const { playSelection } = useHaptics();

  const perpsNavigation = usePerpsNavigation();
  const navigation = useNavigation<AppNavigationProp>();

  const variant = route.params?.variant ?? propVariant ?? 'full';
  const title = route.params?.title ?? propTitle;
  const showBalanceActions =
    route.params?.showBalanceActions ?? propShowBalanceActions ?? true;
  const requestedShowWatchlistOnly =
    route.params?.showWatchlistOnly ?? propShowWatchlistOnly;
  const defaultMarketTypeFilter = route.params?.defaultMarketTypeFilter;
  const defaultSortOptionId = route.params?.defaultSortOptionId;
  const defaultSortDirection = route.params?.defaultSortDirection;
  const transactionActiveAbTests = route.params?.transactionActiveAbTests;
  const replaceOnSelect = route.params?.replaceOnSelect === true;
  const enableHaptics = route.params?.enableHaptics === true;

  const isWatchlistEnabled = useSelector(selectPerpsWatchlistEnabledFlag);
  // Hide a persisted watchlist-only filter while Watchlist V2 is disabled.
  // This is a route override, so it does not erase the stored preference and
  // the preference can be restored if the flag is enabled again.
  const showWatchlistOnly = isWatchlistEnabled
    ? requestedShowWatchlistOnly
    : false;
  const isRecentlyViewedEnabled = useSelector(
    selectPerpsRecentlyViewedEnabledFlag,
  );

  const fadeAnimation = useRef(new Animated.Value(0)).current;
  const searchInputRef = useRef<TextInput>(null);
  const [isSortFieldSheetVisible, setIsSortFieldSheetVisible] = useState(false);

  // Report the Trade tab scroll offset so the floating pill nav hides on
  // scroll down and reveals on scroll up.
  const reportTradeScrollOffset = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      setTradeScrollOffset(event.nativeEvent.contentOffset.y);
    },
    [],
  );

  const {
    markets: filteredMarkets,
    searchState,
    sortState,
    favoritesState,
    marketTypeFilterState,
    recentlyViewedState,
    exchangeFilterState,
    isLoading: isLoadingMarkets,
    error,
  } = usePerpsMarketListView({
    enablePolling: false,
    showWatchlistOnly,
    defaultMarketTypeFilter,
    defaultSortOptionId,
    defaultSortDirection,
    showZeroVolume: __DEV__,
  });

  // TAT-4511: the market count is the exchange selector. The mark(s) left
  // of the count mirror the venue filter selection — one venue selected
  // shows its mark, all venues show both overlapped — and the count row is
  // tappable only while the exchange filter is available (more than one
  // venue). Flag off leaves the plain count, exactly as before. The marks
  // are re-ordered to the canonical stack (Hyperliquid first, Lighter on
  // top) so a saved selection does not flip the overlap versus first load.
  const marketCountLogoIds = exchangeFilterState?.isVisible
    ? orderPerpsProviderLogoIds(exchangeFilterState.selectedProviderIds)
    : undefined;
  const hardwareTier = getHardwareTier();
  const networkTier = useNetworkTier();
  const enableRowLivePrices = shouldSubscribeToMarketRowPrices(
    hardwareTier,
    networkTier,
  );
  const showSingleVenueBadges =
    (exchangeFilterState?.selectedProviderIds.length ?? 0) > 1;

  const { searchQuery, setSearchQuery } = searchState;

  // Destructure sort state for easier access
  const { selectedOptionId, sortBy, direction, handleOptionChange } = sortState;

  // Destructure favorites state for easier access
  const {
    showFavoritesOnly,
    setShowFavoritesOnly,
    hasWatchlistMarkets,
    watchlistMarketObjects,
    suggestedMarkets,
  } = favoritesState;

  // Destructure market type filter state
  const { marketTypeFilter, setMarketTypeFilter } = marketTypeFilterState;

  // TAT-4407: venue filter sheet for the markets list. The trigger is only
  // shown when more than one venue is available, and saving persists the
  // selection across restarts. Positions and orders always show every provider.
  const [isExchangeFilterSheetVisible, setIsExchangeFilterSheetVisible] =
    useState(false);

  const { track } = usePerpsEventTracking();

  // Search-session tracking refs — shared by the debounced query effect and the
  // result-tap handler so time-to-tap / abandonment durations line up.
  const searchResultTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const lastEmittedSearchQueryRef = useRef<string>('');
  // undefined means the count was never settled (e.g. a blur/unmount flush
  // while markets were still loading) — distinct from a settled 0 results.
  const lastEmittedSearchResultsCountRef = useRef<number | undefined>(
    undefined,
  );
  const searchStartTimeRef = useRef<number | null>(null);
  const searchQueryCountRef = useRef<number>(0);
  // query awaiting the debounce (typed but not yet emitted). Flushed
  // on blur/unmount so a mid-debounce exit is never silently lost.
  const pendingSearchQueryRef = useRef<string | null>(null);
  const flushedUnsettledSearchQueryRef = useRef<string | null>(null);
  // set when a search result is tapped so leaving the screen after a
  // tap is not counted as a search abandonment.
  const searchResultTappedRef = useRef(false);
  // Holds the latest flushPendingSearchQuery so handleMarketPress (defined
  // before it) can force the pending query to emit before the result-tap event,
  // keeping the funnel order query → tap. Assigned once the callback exists.
  const flushPendingSearchQueryRef = useRef<() => void>(() => {
    // Assigned below once flushPendingSearchQuery is defined.
  });
  // Destructure recently viewed state
  const { recentlyViewedMarketObjects } = recentlyViewedState;

  // Used to mirror PerpsWatchlistMarketsV2's suggested-section visibility gate
  // (hidden once the watchlist is full) so analytics match what's rendered.
  const watchlistSymbols = useSelector(selectPerpsWatchlistMarkets);

  const trimmedSearchQuery = searchQuery.trim().toLowerCase();

  // On the watchlist tab, only show recently viewed markets that are also
  // watchlisted. Category tabs already get a category-filtered list from the hook.
  const visibleRecentlyViewedMarkets = useMemo(() => {
    if (!showFavoritesOnly) {
      return recentlyViewedMarketObjects;
    }
    return recentlyViewedMarketObjects.filter((market) =>
      watchlistSymbols.includes(market.symbol),
    );
  }, [showFavoritesOnly, recentlyViewedMarketObjects, watchlistSymbols]);

  // Recently viewed sits above count/sort in the scrolling content (FlashList
  // header on the markets tab, ScrollView on watchlist) so it scrolls away
  // with the rows. Count/sort then sticks under the category pills.
  const showRecentlyViewedRail =
    isRecentlyViewedEnabled &&
    !searchQuery.trim() &&
    visibleRecentlyViewedMarkets.length > 0;

  // Watchlist rows visible in watchlist mode, filtered by the active search
  // query then sorted with the same field/direction as the main list.
  const visibleWatchlistMarkets = useMemo(() => {
    const filtered = trimmedSearchQuery
      ? watchlistMarketObjects.filter(
          (m) =>
            m.symbol.toLowerCase().includes(trimmedSearchQuery) ||
            m.name.toLowerCase().includes(trimmedSearchQuery),
        )
      : watchlistMarketObjects;
    return sortMarkets({
      markets: filtered,
      sortBy,
      direction,
    });
  }, [watchlistMarketObjects, trimmedSearchQuery, sortBy, direction]);

  // Suggested markets visible in watchlist mode, filtered by the active
  // search query and hidden once the watchlist is full — mirrors
  // PerpsWatchlistMarketsV2's `hasSuggested && !isWatchlistFull` gate.
  const visibleSuggestedMarkets = useMemo(() => {
    if (watchlistSymbols.length >= WATCHLIST_LIMIT) {
      return [];
    }
    return trimmedSearchQuery
      ? (suggestedMarkets?.filter(
          (m) =>
            m.symbol.toLowerCase().includes(trimmedSearchQuery) ||
            m.name.toLowerCase().includes(trimmedSearchQuery),
        ) ?? [])
      : (suggestedMarkets ?? []);
  }, [suggestedMarkets, trimmedSearchQuery, watchlistSymbols.length]);

  // The collection actually rendered to the user, used to derive search
  // analytics (result rank / count) so tapping a suggested watchlist result
  // reports accurate metrics instead of being computed against filteredMarkets,
  // which excludes suggestions.
  const visibleSearchResults = useMemo(
    () =>
      isWatchlistEnabled && showFavoritesOnly
        ? [...visibleWatchlistMarkets, ...visibleSuggestedMarkets]
        : filteredMarkets,
    [
      isWatchlistEnabled,
      showFavoritesOnly,
      visibleWatchlistMarkets,
      visibleSuggestedMarkets,
      filteredMarkets,
    ],
  );

  // Handler for market press (defined early to avoid use-before-define).
  // Covers FlashList rows, watchlist rows, and recently-viewed tiles.
  const handleMarketPress = useCallback(
    (market: PerpsMarketData, sourceSectionOverride?: string) => {
      if (enableHaptics) {
        playSelection().catch(() => undefined);
      }

      if (onMarketSelect) {
        onMarketSelect(market);
      } else {
        // Compute source_section so asset_details can include it in PERPS_SCREEN_VIEWED.
        // Callers like the Recently Viewed rail pass an explicit override since
        // that section is orthogonal to the current search/watchlist/category state.
        let source_section: string;
        const trimmedQuery = searchQuery.trim();
        if (sourceSectionOverride) {
          source_section = sourceSectionOverride;
        } else if (trimmedQuery) {
          source_section = PERPS_EVENT_VALUE.SOURCE_SECTION.ACTIVE_SEARCH;
          const resultRank =
            visibleSearchResults.findIndex((m) => m.symbol === market.symbol) +
            1;
          const timeToTapMs =
            searchStartTimeRef.current !== null
              ? Date.now() - searchStartTimeRef.current
              : undefined;
          // A fast tap can land before the still-debouncing PERPS_SEARCH_QUERY
          // has fired. Flush it synchronously first so the funnel stream is
          // always query → tap, never tap → query.
          flushPendingSearchQueryRef.current();
          track(MetaMetricsEvents.PERPS_SEARCH_RESULT_TAPPED, {
            [PERPS_EVENT_PROPERTY.SEARCH_QUERY]: trimmedQuery.toLowerCase(),
            [PERPS_EVENT_PROPERTY.RESULTS_COUNT]: visibleSearchResults.length,
            ...(resultRank > 0
              ? { [PERPS_EVENT_PROPERTY.RESULT_RANK]: resultRank }
              : {}),
            ...(timeToTapMs !== undefined
              ? { time_to_tap_ms: timeToTapMs }
              : {}),
            [PERPS_EVENT_PROPERTY.ASSET]: market.symbol,
          });
          searchResultTappedRef.current = true;
        } else if (showFavoritesOnly) {
          source_section = PERPS_EVENT_VALUE.SOURCE_SECTION.WATCHLIST;
        } else if (marketTypeFilter !== 'all') {
          source_section =
            PERPS_EVENT_VALUE.SOURCE_SECTION[
              marketTypeFilter.toUpperCase() as keyof typeof PERPS_EVENT_VALUE.SOURCE_SECTION
            ] ?? marketTypeFilter;
        } else {
          source_section = PERPS_EVENT_VALUE.SOURCE_SECTION.ALL_MARKETS;
        }

        const detailsParams = {
          market,
          source: PERPS_EVENT_VALUE.SOURCE.PERP_MARKETS,
          source_section,
          ...(replaceOnSelect
            ? { detailGenerationTrigger: 'market_switch' as const }
            : {}),
          ...(transactionActiveAbTests?.length
            ? { transactionActiveAbTests }
            : {}),
        };

        if (replaceOnSelect) {
          // Header slide-up picker: dismiss this list and replace the stale
          // MARKET_DETAILS beneath it so Back does not return to the prior market.
          navigation.dispatch((state) => {
            const routes = state.routes.slice(0, -1);
            if (
              routes[routes.length - 1]?.name === Routes.PERPS.MARKET_DETAILS
            ) {
              routes.pop();
            }
            return CommonActions.reset({
              ...state,
              index: routes.length,
              routes: [
                ...routes,
                {
                  name: Routes.PERPS.MARKET_DETAILS,
                  params: preserveHomeDroppedFromHistory(detailsParams, {
                    index: state.index,
                    routes: state.routes,
                  }),
                },
              ],
            });
          });
          return;
        }

        // Use push instead of navigate so that MARKET_LIST is always beneath
        // MARKET_DETAILS in the stack. navigate() can jump to an existing
        // MARKET_DETAILS entry (e.g. one opened from PerpsHome via the watchlist
        // component's ROOT-based navigation), which would skip MARKET_LIST on
        // back and land the user on PERPS_HOME instead.
        navigation.dispatch(
          StackActions.push(
            Routes.PERPS.MARKET_DETAILS,
            preserveHomeDroppedFromHistory(
              detailsParams,
              navigation.getState(),
            ),
          ),
        );
      }
    },
    [
      enableHaptics,
      playSelection,
      onMarketSelect,
      navigation,
      replaceOnSelect,
      transactionActiveAbTests,
      searchQuery,
      showFavoritesOnly,
      marketTypeFilter,
      visibleSearchResults,
      track,
    ],
  );

  // Handle category badge selection — clears watchlist filter (mutual exclusivity)
  const handleCategorySelect = useCallback(
    (category: MarketTypeFilter) => {
      track(MetaMetricsEvents.PERPS_UI_INTERACTION, {
        [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
          PERPS_EVENT_VALUE.INTERACTION_TYPE.MARKET_LIST_FILTER,
        [PERPS_EVENT_PROPERTY.BUTTON_CLICKED]: category,
        [PERPS_EVENT_PROPERTY.BUTTON_LOCATION]:
          PERPS_EVENT_VALUE.BUTTON_LOCATION.MARKET_LIST,
      });
      track(MetaMetricsEvents.PERPS_UI_INTERACTION, {
        [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
          PERPS_EVENT_VALUE.INTERACTION_TYPE.FILTER_APPLIED,
        [PERPS_EVENT_PROPERTY.FILTER_CATEGORY]: category,
      });
      setMarketTypeFilter(category);
      setShowFavoritesOnly(false);
    },
    [setMarketTypeFilter, setShowFavoritesOnly, track],
  );

  // Toggle watchlist-only filter — clears category filter (mutual exclusivity)
  const handleWatchlistToggle = useCallback(() => {
    const willActivate = !showFavoritesOnly;
    track(MetaMetricsEvents.PERPS_UI_INTERACTION, {
      [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
        PERPS_EVENT_VALUE.INTERACTION_TYPE.MARKET_LIST_FILTER,
      [PERPS_EVENT_PROPERTY.BUTTON_CLICKED]:
        PERPS_EVENT_VALUE.BUTTON_CLICKED.WATCHLIST,
      [PERPS_EVENT_PROPERTY.BUTTON_LOCATION]:
        PERPS_EVENT_VALUE.BUTTON_LOCATION.MARKET_LIST,
    });
    // The watchlist toggle is a filter control too, so emit filter_applied
    // alongside category filters for a complete filter funnel — but only when
    // APPLYING the filter, not when toggling it off (which clears the filter).
    if (willActivate) {
      track(MetaMetricsEvents.PERPS_UI_INTERACTION, {
        [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
          PERPS_EVENT_VALUE.INTERACTION_TYPE.FILTER_APPLIED,
        [PERPS_EVENT_PROPERTY.FILTER_CATEGORY]:
          PERPS_EVENT_VALUE.BUTTON_CLICKED.WATCHLIST,
      });
    }
    setShowFavoritesOnly(willActivate);
    if (willActivate) {
      setMarketTypeFilter('all');
    }
  }, [showFavoritesOnly, setShowFavoritesOnly, setMarketTypeFilter, track]);

  // Emit sort interaction, then apply the sort change to the list.
  const handleSortChange = useCallback<typeof handleOptionChange>(
    (optionId, field, sortDirection) => {
      track(MetaMetricsEvents.PERPS_UI_INTERACTION, {
        [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
          PERPS_EVENT_VALUE.INTERACTION_TYPE.SORT_APPLIED,
        [PERPS_EVENT_PROPERTY.SORT_FIELD]: field,
        [PERPS_EVENT_PROPERTY.SORT_DIRECTION]: sortDirection,
      });
      handleOptionChange(optionId, field, sortDirection);
    },
    [handleOptionChange, track],
  );

  useEffect(() => {
    if (!shouldPopFromCenter || isLoadingMarkets || error) {
      return undefined;
    }
    const frame = requestAnimationFrame(() => {
      searchInputRef.current?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [shouldPopFromCenter, isLoadingMarkets, error]);

  useEffect(() => {
    if (filteredMarkets.length > 0) {
      // The fade is gated on markets arriving, so its duration lands on top of
      // however long the list took to load rather than overlapping it. Keep it
      // short enough that it softens the pop-in without reading as latency.
      Animated.timing(fadeAnimation, {
        toValue: 1,
        duration: AnimationDuration.Fast,
        useNativeDriver: true,
      }).start();
    }
  }, [filteredMarkets.length, fadeAnimation]);

  const perpsMode = useSelector(selectPerpsMode);
  const { navigateBack, resetToHome, navigateToWallet, canGoBack } =
    perpsNavigation;

  const leaveViaFallback = useCallback(() => {
    if (perpsMode === PerpsMode.Pro) {
      navigateToWallet();
      return;
    }
    resetToHome(PERPS_EVENT_VALUE.SOURCE.PERP_MARKETS);
  }, [resetToHome, navigateToWallet, perpsMode]);

  const handleBackPressed = usePerpsDroppedHomeBack({
    canGoBack,
    navigateBack,
    navigation,
    leaveViaFallback,
  });

  // emit the search query + results/no-results screen view.
  // Stored in a ref (event-callback pattern) so both the debounce timer and the
  // on-blur flush use the latest result count / filter context.
  const emitSearchQueryRef = useRef<
    (trimmedQuery: string, resultsSettled?: boolean) => void
  >(() => {
    // Assigned on every render below.
  });
  // `resultsSettled` defaults to true (the debounced emit only runs once the
  // markets list has settled). A blur/unmount flush while markets are still
  // loading passes false: the result count is unknown, so the count-dependent
  // props are omitted (never a stale/zero count) and no results screen view is
  // recorded, but the query is still emitted so it is never silently dropped.
  emitSearchQueryRef.current = (
    trimmedQuery: string,
    resultsSettled = true,
  ) => {
    const normalizedQuery = trimmedQuery.toLowerCase();
    const resultCount = visibleSearchResults.length;
    const hasResults = resultCount > 0;
    const activeChips = [
      ...(showFavoritesOnly
        ? [PERPS_EVENT_VALUE.BUTTON_CLICKED.WATCHLIST]
        : []),
      ...(marketTypeFilter !== 'all' ? [marketTypeFilter] : []),
    ];
    // mode: chips/category narrow the set → discovery; a short ticker-like
    // token → intent; free-text or empty context → browse.
    // Interface Lite/Pro uses `perps_mode` (see getPerpsModeAnalyticsProperties).
    const mode = activeChips.length
      ? 'discovery'
      : /^[a-z0-9]{1,6}$/.test(normalizedQuery)
        ? 'intent'
        : 'browse';

    lastEmittedSearchQueryRef.current = normalizedQuery;
    lastEmittedSearchResultsCountRef.current = resultsSettled
      ? resultCount
      : undefined;
    if (resultsSettled) {
      flushedUnsettledSearchQueryRef.current = null;
    }
    searchQueryCountRef.current += 1;

    track(MetaMetricsEvents.PERPS_SEARCH_QUERY, {
      [PERPS_EVENT_PROPERTY.SEARCH_QUERY]: normalizedQuery,
      query_text: normalizedQuery,
      query_length: normalizedQuery.length,
      ...(resultsSettled
        ? {
            [PERPS_EVENT_PROPERTY.RESULTS_COUNT]: resultCount,
            [PERPS_EVENT_PROPERTY.RESULT_COUNT]: resultCount,
            has_results: hasResults,
          }
        : {}),
      [PERPS_EVENT_PROPERTY.MODE]: mode,
      active_chips: activeChips,
      [PERPS_EVENT_PROPERTY.SOURCE]:
        PERPS_EVENT_VALUE.SOURCE.PERP_MARKET_SEARCH,
    });

    // A results/no-results screen view is only meaningful once the counts are
    // known; while loading no such screen has actually been shown yet.
    if (resultsSettled) {
      track(MetaMetricsEvents.PERPS_SCREEN_VIEWED, {
        [PERPS_EVENT_PROPERTY.SCREEN_TYPE]: hasResults
          ? PERPS_EVENT_VALUE.SCREEN_TYPE.SEARCH_RESULTS_SHOWN
          : PERPS_EVENT_VALUE.SCREEN_TYPE.SEARCH_NO_RESULTS,
        [PERPS_EVENT_PROPERTY.SEARCH_QUERY]: normalizedQuery,
        [PERPS_EVENT_PROPERTY.RESULT_COUNT]: resultCount,
      });
    }
  };

  // Latest loading state readable from stable callbacks without dep churn.
  const isLoadingMarketsRef = useRef(isLoadingMarkets);
  isLoadingMarketsRef.current = isLoadingMarkets;

  // Reset the FULL search-session state so a new session never inherits a prior
  // session's start time or query count. Called on every abandonment path
  // (explicit clear, blur, unmount).
  const resetSearchSession = useCallback(() => {
    if (searchResultTimerRef.current) {
      clearTimeout(searchResultTimerRef.current);
      searchResultTimerRef.current = null;
    }
    pendingSearchQueryRef.current = null;
    flushedUnsettledSearchQueryRef.current = null;
    lastEmittedSearchQueryRef.current = '';
    lastEmittedSearchResultsCountRef.current = undefined;
    searchStartTimeRef.current = null;
    searchQueryCountRef.current = 0;
  }, []);

  // Flush a query still awaiting the debounce so a blur/unmount records it
  // before we decide on abandonment — it is never silently lost. When the
  // markets list is still loading, the query is emitted with the count-dependent
  // props omitted (unknown mid-load) rather than dropped or reported with a
  // stale count.
  const flushPendingSearchQuery = useCallback(() => {
    if (searchResultTimerRef.current) {
      clearTimeout(searchResultTimerRef.current);
      searchResultTimerRef.current = null;
    }
    if (pendingSearchQueryRef.current) {
      const resultsSettled = !isLoadingMarketsRef.current;
      emitSearchQueryRef.current(pendingSearchQueryRef.current, resultsSettled);
      flushedUnsettledSearchQueryRef.current = resultsSettled
        ? null
        : pendingSearchQueryRef.current.toLowerCase();
      pendingSearchQueryRef.current = null;
    }
  }, []);
  flushPendingSearchQueryRef.current = flushPendingSearchQuery;

  const emitSearchAbandoned = useCallback(() => {
    if (!lastEmittedSearchQueryRef.current) {
      return;
    }
    track(MetaMetricsEvents.PERPS_SEARCH_ABANDONED, {
      [PERPS_EVENT_PROPERTY.SEARCH_QUERY]: lastEmittedSearchQueryRef.current,
      // Omitted (not 0) when the count never settled — e.g. abandoning while
      // markets were still loading — matching PERPS_SEARCH_QUERY's handling.
      ...(lastEmittedSearchResultsCountRef.current !== undefined
        ? {
            [PERPS_EVENT_PROPERTY.RESULTS_COUNT]:
              lastEmittedSearchResultsCountRef.current,
          }
        : {}),
      query_count: searchQueryCountRef.current,
      ...(searchStartTimeRef.current !== null
        ? { time_in_search_ms: Date.now() - searchStartTimeRef.current }
        : {}),
    });
    lastEmittedSearchQueryRef.current = '';
    lastEmittedSearchResultsCountRef.current = undefined;
  }, [track]);

  // Debounced Search Query tracking — fires ~500ms after the query stabilises.
  // Includes zero-result searches so analysts can measure failure. On an
  // explicit clear, emits SEARCH_ABANDONED for any emitted query and resets the
  // full search session. Emits the controller contract event PERPS_SEARCH_QUERY.
  useEffect(() => {
    const trimmedQuery = searchQuery.trim();
    if (!trimmedQuery) {
      emitSearchAbandoned();
      resetSearchSession();
      return;
    }

    if (searchStartTimeRef.current === null) {
      searchStartTimeRef.current = Date.now();
    }

    if (searchResultTimerRef.current) {
      clearTimeout(searchResultTimerRef.current);
      searchResultTimerRef.current = null;
    }
    const normalizedQuery = trimmedQuery.toLowerCase();
    if (flushedUnsettledSearchQueryRef.current !== normalizedQuery) {
      flushedUnsettledSearchQueryRef.current = null;
    }
    pendingSearchQueryRef.current = trimmedQuery;

    // Wait for results to settle before scheduling the debounced emit so the
    // reported result_count / has_results are never captured from the loading
    // state. This effect re-runs (and reschedules) when loading completes or the
    // result count changes, so the emitted count reflects the settled results.
    if (isLoadingMarkets) {
      return;
    }

    if (flushedUnsettledSearchQueryRef.current === normalizedQuery) {
      pendingSearchQueryRef.current = null;
      return;
    }

    searchResultTimerRef.current = setTimeout(() => {
      emitSearchQueryRef.current(trimmedQuery);
      pendingSearchQueryRef.current = null;
      searchResultTimerRef.current = null;
    }, 500);

    return () => {
      if (searchResultTimerRef.current) {
        clearTimeout(searchResultTimerRef.current);
      }
    };
  }, [
    searchQuery,
    isLoadingMarkets,
    visibleSearchResults.length,
    emitSearchAbandoned,
    resetSearchSession,
  ]);

  // Leaving the list with an emitted (or mid-debounce) un-tapped search query is
  // an abandonment (blur / unmount / tab switch), not only an explicit clear.
  // Flush any pending query first so it is counted, then abandon unless a result
  // was tapped, then reset the full session so the next search starts clean. The
  // suppressor is re-armed on focus so returning to an active search and leaving
  // again still counts.
  useFocusEffect(
    useCallback(() => {
      searchResultTappedRef.current = false;
      return () => {
        flushPendingSearchQuery();
        if (!searchResultTappedRef.current) {
          emitSearchAbandoned();
        }
        resetSearchSession();
      };
    }, [flushPendingSearchQuery, emitSearchAbandoned, resetSearchSession]),
  );

  // Performance tracking: Measure screen load time until market data is displayed
  usePerpsMeasurement({
    traceName: TraceName.PerpsMarketListView,
    conditions: [filteredMarkets.length > 0],
  });

  // Track markets screen viewed event
  const source =
    route.params?.source || PERPS_EVENT_VALUE.SOURCE.MAIN_ACTION_BUTTON;

  // Get perp balance status and provider info for tracking
  const { account: perpsAccount } = usePerpsLiveAccount({ throttleMs: 5000 });
  const livePositions = usePerpsLivePositions({ throttleMs: 5000 });
  const hasPerpBalance =
    livePositions.positions.length > 0 ||
    (!!perpsAccount?.totalBalance && parseFloat(perpsAccount.totalBalance) > 0);

  // Extract button_clicked and button_location from route params
  const buttonClicked = route.params?.button_clicked;
  const buttonLocation = route.params?.button_location;

  usePerpsEventTracking({
    eventName: MetaMetricsEvents.PERPS_SCREEN_VIEWED,
    conditions: [filteredMarkets.length > 0],
    properties: {
      [PERPS_EVENT_PROPERTY.SCREEN_TYPE]:
        PERPS_EVENT_VALUE.SCREEN_TYPE.MARKET_LIST,
      [PERPS_EVENT_PROPERTY.SOURCE]: source,
      [PERPS_EVENT_PROPERTY.HAS_PERP_BALANCE]: hasPerpBalance,
      [PERPS_EVENT_PROPERTY.MARKET_CATEGORY]: showFavoritesOnly
        ? PERPS_EVENT_VALUE.BUTTON_CLICKED.WATCHLIST
        : marketTypeFilter,
      ...(marketTypeFilter !== 'all' && {
        product_filter: normalizeFilterKey(marketTypeFilter),
      }),
      ...(buttonClicked && {
        [PERPS_EVENT_PROPERTY.BUTTON_CLICKED]: buttonClicked,
      }),
      ...(buttonLocation && {
        [PERPS_EVENT_PROPERTY.BUTTON_LOCATION]: buttonLocation,
      }),
    },
  });

  const renderMarketList = () => {
    // Skeleton List - show immediately while loading
    if (isLoadingMarkets) {
      return (
        <View>
          {Array.from({ length: 8 }).map((_, index) => (
            //Using index as key is fine here because the list is static
            // eslint-disable-next-line react/no-array-index-key
            <PerpsMarketRowSkeleton
              key={index}
              testID={PerpsMarketListViewSelectorsIDs.SKELETON_ROW}
            />
          ))}
        </View>
      );
    }

    // Error (Failed to load markets)
    if (error && filteredMarkets.length === 0) {
      return (
        <View style={styles.errorContainer}>
          <Text
            variant={TextVariant.BodyMd}
            color={TextColor.ErrorDefault}
            style={styles.errorText}
          >
            {strings('perps.failed_to_load_market_data')}
          </Text>
          <Text variant={TextVariant.BodyMd} color={TextColor.TextAlternative}>
            {strings('perps.data_updates_automatically')}
          </Text>
        </View>
      );
    }

    // Watchlist filter active — show watchlisted markets plus suggestions.
    // Mirrors PerpsHome behavior, without the collapsible "Show more" toggle.
    // Only reachable when the watchlist flag is enabled (pill is hidden otherwise).
    // When a search query is active both watchlist rows and suggested markets are
    // filtered (via the memoized visibleWatchlistMarkets / visibleSuggestedMarkets
    // above) so the user can find any relevant market by name or symbol, and so
    // search analytics (visibleSearchResults) match what's rendered here.
    // Empty search description is only shown when nothing matches in either section.
    if (isWatchlistEnabled && showFavoritesOnly) {
      if (
        trimmedSearchQuery &&
        visibleWatchlistMarkets.length === 0 &&
        !visibleSuggestedMarkets.length
      ) {
        return (
          <PerpsMarketListEmptyState
            containerTestID={PerpsMarketListViewSelectorsIDs.NO_RESULTS}
            description={strings('perps.no_tokens_found_description', {
              searchQuery,
            })}
            ctaLabel={strings('perps.clear_search')}
            onCtaPress={() => setSearchQuery('')}
            ctaTestID={PerpsMarketListViewSelectorsIDs.EMPTY_STATE_CTA}
          />
        );
      }

      return (
        <ScrollView
          style={styles.watchlistScrollContainer}
          contentContainerStyle={listContentContainerStyle}
          showsVerticalScrollIndicator={false}
          onScroll={reportTradeScrollOffset}
          scrollEventThrottle={16}
          // Always index 1: the rail component is the first ScrollView child
          // even when it returns null, so index 0 would pin an empty slot
          // instead of the count/sort bar.
          stickyHeaderIndices={[1]}
        >
          <PerpsRecentlyViewedRail
            markets={
              showRecentlyViewedRail
                ? visibleRecentlyViewedMarkets
                : EMPTY_RECENTLY_VIEWED
            }
            onMarketPress={(market) =>
              handleMarketPress(market, RECENTLY_VIEWED_SOURCE_SECTION)
            }
          />
          <PerpsMarketFiltersBar
            selectedOptionId={selectedOptionId}
            onSortPress={() => setIsSortFieldSheetVisible(true)}
            sortDirection={direction}
            marketTypeFilter={marketTypeFilter}
            onCategorySelect={handleCategorySelect}
            marketCount={visibleWatchlistMarkets.length}
            providerIds={marketCountLogoIds}
            isWatchlistSelected={showFavoritesOnly}
            showCategoryRow={false}
            onExchangeFilterPress={
              exchangeFilterState?.isVisible
                ? () => setIsExchangeFilterSheetVisible(true)
                : undefined
            }
            testID={`${PerpsMarketListViewSelectorsIDs.SORT_FILTERS}-secondary`}
          />
          <PerpsWatchlistMarkets
            markets={visibleWatchlistMarkets}
            suggestedMarkets={visibleSuggestedMarkets}
            showHeader={false}
            enableShowMore={false}
            onMarketPress={handleMarketPress}
            displayMetric={sortBy}
          />
        </ScrollView>
      );
    }

    const hasSearchQuery = searchQuery.trim().length > 0;
    const hasActiveFilter = marketTypeFilter !== 'all';

    // Search + active filter, no results in this category → "Clear filter".
    // Consistent regardless of whether there are global results; the description
    // tells the user they can also try a different search.
    if (hasSearchQuery && hasActiveFilter && filteredMarkets.length === 0) {
      return (
        <PerpsMarketListEmptyState
          containerTestID={PerpsMarketListViewSelectorsIDs.NO_RESULTS}
          description={strings('perps.no_markets_search_description', {
            searchQuery: searchQuery.trim(),
          })}
          ctaLabel={strings('perps.clear_filter')}
          onCtaPress={() => setMarketTypeFilter('all')}
          ctaTestID={PerpsMarketListViewSelectorsIDs.EMPTY_STATE_CTA}
        />
      );
    }

    // Search-only: search active, no category filter, no results.
    if (hasSearchQuery && filteredMarkets.length === 0) {
      return (
        <PerpsMarketListEmptyState
          containerTestID={PerpsMarketListViewSelectorsIDs.NO_RESULTS}
          description={strings('perps.no_tokens_found_description', {
            searchQuery,
          })}
          ctaLabel={strings('perps.clear_search')}
          onCtaPress={() => setSearchQuery('')}
          ctaTestID={PerpsMarketListViewSelectorsIDs.EMPTY_STATE_CTA}
        />
      );
    }

    // Filter-only: category filter active, no search term, no results.
    if (hasActiveFilter && filteredMarkets.length === 0) {
      return (
        <PerpsMarketListEmptyState
          containerTestID={PerpsMarketListViewSelectorsIDs.NO_RESULTS_FILTER}
          description={strings('perps.no_markets_found_description')}
          ctaLabel={strings('perps.clear_filter')}
          onCtaPress={() => setMarketTypeFilter('all')}
          ctaTestID={PerpsMarketListViewSelectorsIDs.EMPTY_STATE_CTA}
        />
      );
    }

    // Rest order: recently viewed (list header) → count/sort (sticky first
    // row) → market rows. The rail scrolls away with the rows; count/sort
    // pins under the category pills via FlashList stickyHeaderIndices.
    //
    // The header is ALWAYS mounted (never toggled to null): when the rail has
    // nothing to show we hand it an empty list so it self-renders null. FlashList
    // does not reliably recover a header that was swapped out for null, so
    // toggling here would leave the rail permanently hidden after the first
    // empty category (e.g. Stocks) — instead we keep the slot and vary content.
    const listHeader = (
      <PerpsRecentlyViewedRail
        markets={
          showRecentlyViewedRail
            ? visibleRecentlyViewedMarkets
            : EMPTY_RECENTLY_VIEWED
        }
        onMarketPress={(market) =>
          handleMarketPress(market, RECENTLY_VIEWED_SOURCE_SECTION)
        }
      />
    );

    const sortBar = (
      <PerpsMarketFiltersBar
        selectedOptionId={selectedOptionId}
        onSortPress={() => setIsSortFieldSheetVisible(true)}
        sortDirection={direction}
        marketTypeFilter={marketTypeFilter}
        onCategorySelect={handleCategorySelect}
        marketCount={filteredMarkets.length}
        providerIds={marketCountLogoIds}
        isWatchlistSelected={showFavoritesOnly}
        showCategoryRow={false}
        onExchangeFilterPress={
          exchangeFilterState?.isVisible
            ? () => setIsExchangeFilterSheetVisible(true)
            : undefined
        }
        testID={`${PerpsMarketListViewSelectorsIDs.SORT_FILTERS}-secondary`}
      />
    );

    return (
      <Animated.View
        style={[styles.animatedListContainer, { opacity: fadeAnimation }]}
      >
        <PerpsMarketList
          markets={filteredMarkets}
          onMarketPress={handleMarketPress}
          sortBy={sortBy}
          showBadge={false}
          showSingleVenueBadges={showSingleVenueBadges}
          enableLivePrices={enableRowLivePrices}
          filterKey={marketTypeFilter}
          // Reset scroll to the top (revealing the rail) on category change and
          // when search toggles on/off — clearing search keeps the same
          // category, so filterKey alone wouldn't bring the rail back.
          scrollResetKey={`${marketTypeFilter}|${
            searchQuery.trim() ? 'search' : 'browse'
          }`}
          contentContainerStyle={listContentContainerStyle}
          ListHeaderComponent={listHeader}
          stickyHeader={sortBar}
          onScroll={reportTradeScrollOffset}
          scrollEventThrottle={16}
          testID={PerpsMarketListViewSelectorsIDs.MARKET_LIST}
        />
      </Animated.View>
    );
  };

  return (
    <Reanimated.View style={[styles.container, popContainerStyle]}>
      <HeaderHubGlass
        isFloating={false}
        includesTopInset
        title={title || strings('perps.title')}
        titleMode="always"
        leadingItem="avatar"
        endAccessory={
          <ButtonIconGlass
            isCapsule={isBrandRefresh}
            size={ButtonIconSize.Md}
            iconName={IconName.Close}
            onPress={handleBackPressed}
            accessibilityLabel={strings('navigation.close')}
            testID={`${PerpsMarketListViewSelectorsIDs.CLOSE_BUTTON}-back-button`}
          />
        }
        testID={PerpsMarketListViewSelectorsIDs.CLOSE_BUTTON}
      />

      {showBalanceActions && variant === 'full' && (
        <PerpsMarketBalanceActions />
      )}

      {!isLoadingMarkets && !error && (
        <View style={styles.searchBarRow}>
          <CapsuleGlass className="h-11 gap-3 px-4">
            <Icon
              name={IconName.Search}
              size={IconSize.Md}
              color={IconColor.IconDefault}
            />
            <Input
              ref={searchInputRef}
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder={strings('perps.search_by_token_symbol')}
              accessibilityLabel={strings('perps.search_by_token_symbol')}
              autoFocus={shouldPopFromCenter}
              autoComplete="off"
              autoCorrect={false}
              autoCapitalize="none"
              returnKeyType="search"
              isStateStylesDisabled
              className="flex-1 border-0 bg-transparent px-0"
              testID={PerpsMarketListViewSelectorsIDs.SEARCH_BAR}
            />
            {Boolean(searchQuery) && (
              <Pressable
                onPress={() => setSearchQuery('')}
                accessibilityRole="button"
                accessibilityLabel={strings('wallet.clear_search')}
                hitSlop={8}
                testID={PerpsMarketListViewSelectorsIDs.SEARCH_CLEAR_BUTTON}
              >
                <Icon
                  name={IconName.CircleX}
                  size={IconSize.Md}
                  color={IconColor.IconDefault}
                />
              </Pressable>
            )}
          </CapsuleGlass>
        </View>
      )}

      {!isLoadingMarkets && !error && (
        <PerpsMarketFiltersBar
          selectedOptionId={selectedOptionId}
          onSortPress={() => setIsSortFieldSheetVisible(true)}
          sortDirection={direction}
          marketTypeFilter={marketTypeFilter}
          onCategorySelect={handleCategorySelect}
          marketCount={
            showFavoritesOnly
              ? visibleWatchlistMarkets.length
              : filteredMarkets.length
          }
          providerIds={marketCountLogoIds}
          showWatchlistBadge={isWatchlistEnabled}
          isWatchlistSelected={showFavoritesOnly}
          onWatchlistToggle={handleWatchlistToggle}
          showSortRow={false}
          testID={PerpsMarketListViewSelectorsIDs.SORT_FILTERS}
        />
      )}

      {/* Market List - wrapped in KeyboardAvoidingView so empty-state CTAs
          remain visible and tappable when the search keyboard is open */}
      <KeyboardAvoidingView
        style={styles.listContainerWithTabBar}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        {renderMarketList()}
      </KeyboardAvoidingView>

      {/* Sort Field Bottom Sheet */}
      <PerpsMarketSortFieldBottomSheet
        isVisible={isSortFieldSheetVisible}
        onClose={() => setIsSortFieldSheetVisible(false)}
        selectedOptionId={selectedOptionId}
        sortDirection={direction}
        onOptionSelect={handleSortChange}
        testID={`${PerpsMarketListViewSelectorsIDs.SORT_FILTERS}-field-sheet`}
      />

      {/* Exchange (venue) Filter Bottom Sheet — TAT-4407. The sheet opens on
          mount (no isVisible prop), so it is mounted only while the user has
          the trigger open; `isVisible` on the filter state only controls the
          trigger button. */}
      {exchangeFilterState?.isVisible && isExchangeFilterSheetVisible ? (
        <PerpsExchangeFilterSheet
          selectedProviderIds={exchangeFilterState.selectedProviderIds}
          onSave={(providerIds: PerpsProviderType[]) => {
            exchangeFilterState.onSave(providerIds);
            setIsExchangeFilterSheetVisible(false);
          }}
          onClose={() => setIsExchangeFilterSheetVisible(false)}
          testID={PerpsMarketListViewSelectorsIDs.SORT_FILTERS.concat(
            '-exchange-sheet',
          )}
        />
      ) : null}
    </Reanimated.View>
  );
};

export default PerpsMarketListView;
