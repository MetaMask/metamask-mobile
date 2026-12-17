import React, {
  useCallback,
  useDeferredValue,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import {
  ActivityIndicator,
  FlatList,
  type LayoutChangeEvent,
  type ListRenderItemInfo,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ViewToken,
} from 'react-native';
import {
  type RouteProp,
  useIsFocused,
  useNavigation,
  useRoute,
} from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  Box,
  Button,
  ButtonVariant,
  FontWeight,
  Text,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import {
  focusManager,
  useQueryClient,
  type InfiniteData,
} from '@tanstack/react-query';
import { getFeedQueryOptions, useFeed } from '../../hooks/useFeed';
import type { GetFeedResult } from '../../queries/marketDataQueries';
import { useNetworkTierState } from '../../../../../hooks/useNetworkTier';
import { getHardwareTier } from '../../../../../util/deviceCapability';
import { useEventsWithLiveData } from '../../hooks/useEventsWithLiveData';
import { usePredictNextMeasurement } from '../../hooks/usePredictNextMeasurement';
import { usePredictOrderFlow } from '../PredictOrderFlow';
import {
  getFeedScreen,
  getFeedScreenTab,
  getKnownFeedScreenTitle,
  type FeedScreenDefinition,
  type FeedScreenTab,
} from '../../navigation/feedScreens';
import { useVenueCapabilities } from '../../capabilities';
import { PredictNextRoutes } from '../../navigation/routes';
import type { PredictNextStackParamList } from '../../navigation/types';
import { PredictEventCard } from '../../events/cards';
import { LiveWindowVisibilityProvider } from '../../events/window/liveWindowVisibility';
import { useLiveWindowCardEvents } from '../../hooks/useLiveWindowCardEvents';
import type {
  PredictEntityId,
  PredictEvent,
  PredictFeedId,
  PredictVenueId,
} from '../../types';
import { TraceName } from '../../../../../util/trace';
import { useTrackVenueUnavailable } from '../../analytics/useVenueEvents';
import type { PredictVenueUnavailableReport } from '../../analytics/venueEvents';
import { FeedScreenTabs } from './internal/FeedScreenTabs';
import { PredictFeedScreenTestIds } from './PredictFeedScreen.testIds';
import { useSelector } from 'react-redux';
import { MetaMetricsEvents } from '../../../../../core/Analytics';
import { usePredictAnalytics } from '../../analytics';
import { markPredictSessionView } from '../../analytics/predictSession';
import type { PredictEventOwnProperties } from '../../analytics/sharedProperties';
import { useTrackFeedInteraction } from '../PredictHome/internal/useHomeAnalytics';
import HeaderStandardGlass from '../../../../../component-library/components-temp/HeaderStandardGlass';
import { selectPredictBrandRefreshEnabled } from '../../../../../selectors/featureFlagController/predictBrandRefresh';

const FEED_PAGE_LIMIT = 20;
const FEED_PARAMS = { limit: FEED_PAGE_LIMIT };
const CATEGORY_PREFETCH_LIMIT = 2;
const isAppFocused = (): boolean => focusManager.isFocused();
const subscribeToAppFocus = (listener: () => void): (() => void) =>
  focusManager.subscribe(listener);
/**
 * Featured cards mounted per batch: about one screenful. A cached tab mounts
 * synchronously, so a full page (20 cards) would hold the frame for half a
 * second on a mid-range phone.
 */
export const FEED_RENDER_BATCH = 4;

const NO_EVENT_IDS: readonly PredictEntityId[] = [];

const getEventKey = (event: PredictEvent) => `${event.venueId}-${event.id}`;

/**
 * The Feed cards to hold live data for: the rows FlatList reports viewable.
 * Until the list has reported anything (first layout, or right after a tab
 * switch) the first page stands in, so the initial render is live too.
 */
const getFeedVisibleEventIds = (
  feedEvents: readonly PredictEvent[],
  viewableEventIds: readonly PredictEntityId[],
): PredictEntityId[] => {
  const fallbackIds = feedEvents
    .slice(0, FEED_PAGE_LIMIT)
    .map((event) => event.id);
  if (viewableEventIds.length === 0) {
    return fallbackIds;
  }

  const presentIds = new Set(feedEvents.map((event) => event.id));
  const visibleInFeed = viewableEventIds.filter((eventId) =>
    presentIds.has(eventId),
  );
  return visibleInFeed.length > 0 ? visibleInFeed : fallbackIds;
};

interface PredictFeedContentProps {
  venueId: PredictVenueId;
  definition: FeedScreenDefinition;
  /** The supported tabs; never empty. */
  tabs: readonly FeedScreenTab[];
  initialTab: FeedScreenTab;
  /** True when the route explicitly named a tab outside a Category chip. */
  hasExplicitTab: boolean;
  /** The Home Category chip's Feed key, when one opened the screen. */
  categoryFeedId?: string;
  isCategoryScreen: boolean;
  onBack: () => void;
  onOpenEvent: (event: PredictEvent) => void;
}

/** Opens an Event from the Feed; `position` is its row, from 0, or
 * undefined for a live card above the list. */
type OpenFeedEvent = (event: PredictEvent, position?: number) => void;

interface FeedEventRowProps {
  event: PredictEvent;
  position?: number;
  onOpenEvent: OpenFeedEvent;
}

const EventSeparator = () => <Box className="h-3" />;

const FeedEventRow = React.memo(
  ({ event, position, onOpenEvent }: FeedEventRowProps) => {
    const { openBuyOrder } = usePredictOrderFlow();

    return (
      <PredictEventCard
        event={event}
        variant="featured"
        onPress={() => onOpenEvent(event, position)}
        onOrder={(orderEvent, market, outcome) =>
          openBuyOrder(orderEvent, market, outcome, 'feed_card')
        }
      />
    );
  },
);

const FeedLoading = () => (
  <Box testID={PredictFeedScreenTestIds.LOADING} className="gap-3 px-3 pt-2">
    <Box className="h-40 rounded-2xl bg-muted" />
    <Box className="h-40 rounded-2xl bg-muted" />
  </Box>
);

const FeedError = ({ onRetry }: { onRetry: () => void }) => (
  <Box
    testID={PredictFeedScreenTestIds.ERROR}
    className="items-start gap-2 px-4 py-6"
  >
    <Text>Events couldn’t be loaded.</Text>
    <Button
      testID={PredictFeedScreenTestIds.RETRY}
      variant={ButtonVariant.Tertiary}
      onPress={onRetry}
    >
      Retry
    </Button>
  </Box>
);

const FeedScreenFrame = ({
  definition,
  onBack,
  children,
}: {
  /** While the catalog loads or fails, only the title the app knows. */
  definition: Pick<FeedScreenDefinition, 'title' | 'selectionLabel'>;
  onBack: () => void;
  children: React.ReactNode;
}) => {
  const isGlassHeader = useSelector(selectPredictBrandRefreshEnabled) === true;
  return (
    <Box testID={PredictFeedScreenTestIds.VIEW} className="flex-1 bg-default">
      <HeaderStandardGlass
        isGlass={isGlassHeader}
        isFloating={false}
        title={definition.title}
        onBack={onBack}
        includesTopInset
        testID={PredictFeedScreenTestIds.HEADER}
        backButtonProps={{ testID: PredictFeedScreenTestIds.BACK }}
      />
      <Box className="flex-1">
        {definition.selectionLabel ? (
          <Box className="px-4 pb-5 pt-1">
            <Text variant={TextVariant.BodyMd} fontWeight={FontWeight.Bold}>
              {definition.selectionLabel}
            </Text>
          </Box>
        ) : null}
        {children}
      </Box>
    </Box>
  );
};

/**
 * Predict Feed Viewed for a Feed Screen that shows no tab: the catalog
 * failed (`error`), or the link or route names a screen or tab the Venue no
 * longer has (`unavailable`). Once per screen opening.
 */
const useFeedScreenStateViewed = (
  viewState: 'error' | 'unavailable' | undefined,
  feedScreenId: string,
  selectedTabId: string | undefined,
  categoryFeedId: string | undefined,
) => {
  const { trackEvent } = usePredictAnalytics();
  const reportedRef = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!viewState || reportedRef.current === viewState) {
      return;
    }
    reportedRef.current = viewState;
    trackEvent(MetaMetricsEvents.PREDICT_FEED_VIEWED, {
      feed_screen_id: feedScreenId,
      tab_id: selectedTabId,
      category_feed_id: categoryFeedId,
      events_loaded_count: 0,
      view_state: viewState,
      is_session_start: markPredictSessionView(),
    });
  }, [categoryFeedId, feedScreenId, selectedTabId, trackEvent, viewState]);
};

const FeedUnavailable = ({ onBack }: { onBack: () => void }) => (
  <Box
    testID={PredictFeedScreenTestIds.UNAVAILABLE}
    className="flex-1 gap-6 p-4 pt-12"
  >
    <Button
      testID={PredictFeedScreenTestIds.BACK}
      variant={ButtonVariant.Tertiary}
      onPress={onBack}
    >
      Back
    </Button>
    <Text>This feed is unavailable.</Text>
  </Box>
);

const PredictFeedContent = ({
  venueId,
  definition,
  tabs,
  initialTab,
  hasExplicitTab,
  categoryFeedId,
  isCategoryScreen,
  onBack,
  onOpenEvent,
}: PredictFeedContentProps) => {
  const tw = useTailwind();
  const isFocused = useIsFocused();
  const isForeground = useSyncExternalStore(subscribeToAppFocus, isAppFocused);
  const queryClient = useQueryClient();
  const { tier: networkTier, isResolved: isNetworkResolved } =
    useNetworkTierState();
  const isOfflineRef = useRef(false);
  isOfflineRef.current = isNetworkResolved && networkTier === 'NONE';
  const [hardwareTier] = useState(getHardwareTier);
  const prefetch = useRef<{
    attempted: Set<PredictFeedId>;
    pending?: Promise<unknown>;
  }>({ attempted: new Set() });
  const listContentContainerStyle = useMemo(() => tw.style('px-3 pb-6'), [tw]);
  const listSwitchingStyle = useMemo(() => tw.style('opacity-50'), [tw]);
  const [selectedTabId, setSelectedTabId] = useState(initialTab.id);
  const [fallbackState, setFallbackState] = useState<
    'idle' | 'probing' | 'done'
  >(() => (tabs.length > 1 && !hasExplicitTab ? 'idle' : 'done'));
  const [fallbackTargetTabId, setFallbackTargetTabId] = useState<
    string | undefined
  >(undefined);
  const userSelectedTabRef = useRef(false);
  // The tabs follow the press at once; the Feed below follows in a
  // non-blocking render, so mounting a cached tab's cards never holds the
  // highlight back.
  const activeTabId = useDeferredValue(selectedTabId);
  const selectedTab = getFeedScreenTab(tabs, selectedTabId) ?? initialTab;
  const activeTab = getFeedScreenTab(tabs, activeTabId) ?? initialTab;
  const isSwitchingTab = selectedTab.id !== activeTab.id;
  const {
    data,
    fetchNextPage,
    hasNextPage,
    isError,
    isFetching,
    isFetchingNextPage,
    isLoading,
    refetch,
  } = useFeed(venueId, activeTab.feedId, FEED_PARAMS);

  const activeTabIdRef = useRef(activeTab.id);
  // The live block is the list's header, so it stays mounted when it
  // scrolls out of view. Its cards release their live odds, index watch and
  // Feed reads while no part of it is on screen. Like the viewable rows, the
  // visibility belongs to the tab whose list reported it: each tab's list
  // opens at the top, so its live block starts visible.
  const [liveBlock, setLiveBlock] = useState({
    tabId: initialTab.id,
    isVisible: true,
  });
  const isLiveBlockVisible =
    liveBlock.tabId === activeTab.id ? liveBlock.isVisible : true;
  const liveBlockScrollRef = useRef({ height: 0, offsetY: 0 });
  const updateLiveBlockVisibility = useCallback(() => {
    const scroll = liveBlockScrollRef.current;
    const tabId = activeTabIdRef.current;
    const isVisible = scroll.offsetY < scroll.height;
    // Same value most of the time: returning the same state skips the render.
    setLiveBlock((current) =>
      current.tabId === tabId && current.isVisible === isVisible
        ? current
        : { tabId, isVisible },
    );
  }, []);
  const handleLiveBlockLayout = useCallback(
    (event: LayoutChangeEvent) => {
      liveBlockScrollRef.current.height = event.nativeEvent.layout.height;
      updateLiveBlockVisibility();
    },
    [updateLiveBlockVisibility],
  );
  const handleListScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      liveBlockScrollRef.current.offsetY = event.nativeEvent.contentOffset.y;
      updateLiveBlockVisibility();
    },
    [updateLiveBlockVisibility],
  );
  // Live Up/Down cards above the list, when the active tab has them (flag on
  // and the Venue catalog serves their Feed key).
  const { events: liveWindowEvents, isLoading: isLiveWindowsLoading } =
    useLiveWindowCardEvents(venueId, activeTab.liveFeedId, {
      isBlockVisible: isLiveBlockVisible,
    });
  // The standard Crypto Feed can list the windows the live block shows. An
  // Event shows once: in the live block, with its one pair of watches.
  // Keyed on the ids, not the array: a live quote makes a new array several
  // times a second, and the standard list must not rebuild each time.
  const liveWindowIds = liveWindowEvents.map((event) => event.id).join('|');
  const feedEvents = useMemo(() => {
    const liveIds = new Set(liveWindowIds ? liveWindowIds.split('|') : []);
    return (
      data?.pages
        .flatMap((page) => page.events)
        .filter((event) => !liveIds.has(event.id)) ?? []
    );
  }, [data, liveWindowIds]);
  // Viewable rows belong to the tab whose list reported them, so a switch
  // starts from the first-page fallback without resetting state on the press.
  const [viewable, setViewable] = useState<{
    tabId: string;
    eventIds: readonly PredictEntityId[];
  }>({ tabId: initialTab.id, eventIds: NO_EVENT_IDS });
  const viewableEventIds =
    viewable.tabId === activeTab.id ? viewable.eventIds : NO_EVENT_IDS;
  const feedEventIdsRef = useRef<ReadonlySet<PredictEntityId>>(new Set());
  // A deferred render can be discarded, so the refs only take what committed.
  useLayoutEffect(() => {
    activeTabIdRef.current = activeTab.id;
    feedEventIdsRef.current = new Set(feedEvents.map((event) => event.id));
  }, [activeTab.id, feedEvents]);
  // The committed tab's list is a new one, scrolled to the top.
  useLayoutEffect(() => {
    liveBlockScrollRef.current.offsetY = 0;
  }, [activeTab.id]);
  const viewabilityConfig = useRef({
    itemVisiblePercentThreshold: 10,
  }).current;
  const onViewableItemsChanged = useRef(
    ({ viewableItems }: { viewableItems: ViewToken[] }) => {
      const presentIds = feedEventIdsRef.current;
      const nextViewableEventIds = viewableItems.flatMap((token) => {
        const event = token.item as PredictEvent | undefined;
        return event?.id && presentIds.has(event.id) ? [event.id] : [];
      });
      // A fling, bounce, or delayed callback from the previous tab can report
      // nothing that belongs to this Feed. Keep the last measured rows so live
      // watches stay on them instead of falling back to the first page — or,
      // after a tab switch, so the first-page fallback is not replaced with
      // ids the new Feed does not contain.
      if (nextViewableEventIds.length === 0) {
        return;
      }

      setViewable({
        tabId: activeTabIdRef.current,
        eventIds: nextViewableEventIds,
      });
    },
  ).current;
  const visibleEventIds = useMemo(
    () => getFeedVisibleEventIds(feedEvents, viewableEventIds),
    [feedEvents, viewableEventIds],
  );
  const events = useEventsWithLiveData(venueId, feedEvents, {
    visibleEventIds,
    isVisible: isFocused,
    marketScope: 'card',
  });
  const hasInitialError = isError && events.length === 0;
  const isOnInitialTab = activeTab.id === initialTab.id && !isSwitchingTab;
  const hasInitialTabEvents =
    isOnInitialTab && (events.length > 0 || liveWindowEvents.length > 0);
  // A cached page can be refreshing in the background (`isLoading` is false
  // then), so the opening tab only counts as settled once that refresh ends:
  // an empty cached page must not send the screen to another tab when the
  // refresh brings Events.
  const isInitialTabSettled =
    isOnInitialTab && !isLoading && !isFetching && !isLiveWindowsLoading;
  const isInitialTabEmpty =
    isOnInitialTab && !hasInitialError && !hasInitialTabEvents;
  const isFindingNonEmptyTab =
    fallbackState === 'probing' ||
    (fallbackState === 'idle' && isInitialTabEmpty) ||
    (fallbackTargetTabId !== undefined && activeTab.id !== fallbackTargetTabId);

  useEffect(() => {
    if (fallbackState !== 'idle' || !isInitialTabSettled) {
      return;
    }
    setFallbackState(isInitialTabEmpty ? 'probing' : 'done');
  }, [fallbackState, isInitialTabEmpty, isInitialTabSettled]);

  // The opening tab gained Events while the other tabs were being probed:
  // stay on it. Leaving `probing` cancels the pending probe below.
  useEffect(() => {
    if (fallbackState === 'probing' && hasInitialTabEvents) {
      setFallbackState('done');
    }
  }, [fallbackState, hasInitialTabEvents]);

  // When a multi-tab screen opens onto an empty default tab (for example a
  // league with no scheduled matches), walk the remaining tabs in catalog
  // order and select the first one with Events. A user tap always cancels it.
  useEffect(() => {
    if (fallbackState !== 'probing') {
      return;
    }
    let cancelled = false;
    const findFirstPopulatedTab = async (): Promise<void> => {
      for (const tab of tabs) {
        if (tab.id === initialTab.id) {
          continue;
        }
        if (cancelled || userSelectedTabRef.current) {
          return;
        }
        const options = getFeedQueryOptions(venueId, tab.feedId, FEED_PARAMS);
        try {
          const result: InfiniteData<GetFeedResult> | undefined =
            isOfflineRef.current
              ? queryClient.getQueryData<InfiniteData<GetFeedResult>>(
                  options.queryKey,
                )
              : await queryClient.infiniteQuery<
                  GetFeedResult,
                  Error,
                  InfiniteData<GetFeedResult>,
                  typeof options.queryKey,
                  string | undefined
                >({
                  ...options,
                  pages: 1,
                  retry: false,
                });
          const hasEvents =
            result?.pages.some((page) => page.events.length > 0) ?? false;
          if (hasEvents) {
            if (!cancelled && !userSelectedTabRef.current) {
              setFallbackTargetTabId(tab.id);
              setSelectedTabId(tab.id);
              setFallbackState('done');
            }
            return;
          }
        } catch {
          // Skip a failing tab during fallback probing; tapping it still loads
          // and shows its error state.
        }
      }
      if (!cancelled && !userSelectedTabRef.current) {
        setFallbackState('done');
      }
    };
    findFirstPopulatedTab().catch(() => undefined);

    return (): void => {
      cancelled = true;
    };
  }, [fallbackState, initialTab.id, queryClient, tabs, venueId]);

  const canPrefetchCategoryTabs =
    isCategoryScreen &&
    tabs.length > 1 &&
    isFocused &&
    isForeground &&
    !isSwitchingTab &&
    !isFindingNonEmptyTab &&
    data !== undefined &&
    !isError &&
    isNetworkResolved &&
    networkTier !== 'NONE' &&
    networkTier !== 'SLOW_CELLULAR' &&
    hardwareTier !== 'LOW';

  useEffect(() => {
    if (!canPrefetchCategoryTabs) {
      return;
    }

    // Warm at most two uncached first pages per screen. This keeps speculative
    // pages from crowding the service's list-event snapshot cache. The feed
    // service keeps its transport retry policy; the UI doesn't retry a failed
    // prefetch. Opening the tab still fetches normally.
    let stopped = false;
    const state = prefetch.current;
    const warmTabs = async (): Promise<void> => {
      // An earlier pass can still be finishing after a tab or focus change.
      if (state.pending) {
        await state.pending;
      }
      for (const tab of tabs) {
        if (
          stopped ||
          !isAppFocused() ||
          state.attempted.size >= CATEGORY_PREFETCH_LIMIT
        ) {
          break;
        }
        const options = getFeedQueryOptions(venueId, tab.feedId, FEED_PARAMS);
        const query = queryClient.getQueryState(options.queryKey);
        if (
          tab.feedId !== activeTab.feedId &&
          !state.attempted.has(tab.feedId) &&
          query?.data === undefined &&
          query?.status !== 'error'
        ) {
          state.attempted.add(tab.feedId);
          state.pending = queryClient
            .infiniteQuery({ ...options, pages: 1, retry: false })
            .catch(() => undefined);
          await state.pending;
          state.pending = undefined;
        }
      }
    };
    warmTabs().catch(() => undefined);

    return (): void => {
      // Stop scheduling more tabs. A pending read may now be visible, so let
      // the shared query finish.
      stopped = true;
    };
  }, [activeTab.feedId, canPrefetchCategoryTabs, queryClient, tabs, venueId]);

  // Predict Feed Viewed: once for the opening tab and once per tab change,
  // when the tab's first read has settled.
  const { trackEvent } = usePredictAnalytics();
  const trackFeedInteraction = useTrackFeedInteraction();
  const feedProperties = useMemo<PredictEventOwnProperties>(
    () => ({
      feed_screen_id: definition.id,
      tab_id: activeTab.id,
      feed_id: activeTab.feedKey,
      venue_feed_id: activeTab.feedId,
      category_feed_id: categoryFeedId,
    }),
    [activeTab, categoryFeedId, definition.id],
  );
  const viewedTabIdRef = useRef<string | undefined>(undefined);
  // Both reads must land: until the live Feed does, its windows still sit in
  // the standard list, and a windows-only tab would read as empty.
  const isFeedSettled =
    !isLoading &&
    !isLiveWindowsLoading &&
    !isSwitchingTab &&
    !isFindingNonEmptyTab;
  const feedViewRef = useRef({
    eventsLoaded: events.length,
    liveWindows: liveWindowEvents.length,
    hasInitialError,
  });
  feedViewRef.current = {
    eventsLoaded: events.length,
    liveWindows: liveWindowEvents.length,
    hasInitialError,
  };
  useEffect(() => {
    if (!isFeedSettled || viewedTabIdRef.current === activeTab.id) {
      return;
    }
    viewedTabIdRef.current = activeTab.id;
    const view = feedViewRef.current;
    let viewState = 'empty';
    if (view.hasInitialError) {
      viewState = 'error';
    } else if (view.eventsLoaded > 0 || view.liveWindows > 0) {
      viewState = 'content';
    }
    trackEvent(MetaMetricsEvents.PREDICT_FEED_VIEWED, {
      ...feedProperties,
      events_loaded_count: view.eventsLoaded,
      live_window_count: view.liveWindows,
      view_state: viewState,
      is_session_start: markPredictSessionView(),
    });
  }, [activeTab.id, feedProperties, isFeedSettled, trackEvent]);
  const feedPropertiesRef = useRef(feedProperties);
  feedPropertiesRef.current = feedProperties;
  const handleOpenFeedEvent = useCallback<OpenFeedEvent>(
    (event, position) => {
      trackFeedInteraction('section_item_clicked', {
        ...feedPropertiesRef.current,
        ...(position === undefined
          ? { section_kind: 'live_windows' }
          : { item_position: position }),
        event_id: event.id,
      });
      onOpenEvent(event);
    },
    [onOpenEvent, trackFeedInteraction],
  );

  usePredictNextMeasurement({
    traceName: TraceName.PredictNextFeedView,
    conditions: [!isLoading && !isFindingNonEmptyTab],
    debugContext: {
      feedId: activeTab.feedId,
      eventCount: events.length,
      error: isError,
    },
  });

  const handleEndReached = useCallback(() => {
    if (!hasNextPage || isFetchingNextPage) {
      return;
    }

    fetchNextPage().catch(() => undefined);
  }, [fetchNextPage, hasNextPage, isFetchingNextPage]);

  const handleRetry = useCallback(() => {
    trackFeedInteraction('retry_clicked', {
      ...feedPropertiesRef.current,
      retry_target: 'feed',
    });
    refetch().catch(() => undefined);
  }, [refetch, trackFeedInteraction]);

  const handleTabSelect = useCallback(
    (tabId: string) => {
      userSelectedTabRef.current = true;
      setFallbackState('done');
      setFallbackTargetTabId(undefined);
      if (tabId !== selectedTabId) {
        const tab = getFeedScreenTab(tabs, tabId);
        trackFeedInteraction('tab_changed', {
          feed_screen_id: definition.id,
          tab_id: tabId,
          feed_id: tab?.feedKey,
          category_feed_id: categoryFeedId,
        });
        setSelectedTabId(tabId);
      }
    },
    [categoryFeedId, definition.id, selectedTabId, tabs, trackFeedInteraction],
  );

  const renderItem = useCallback(
    ({ item, index }: ListRenderItemInfo<PredictEvent>) => (
      <FeedEventRow
        event={item}
        position={index}
        onOpenEvent={handleOpenFeedEvent}
      />
    ),
    [handleOpenFeedEvent],
  );

  // An element, not a render function: FlatList mounts a function as a
  // component type, so a new function on each live quote would remount the
  // cards (their chart, timers and `index` watch). An element keeps them.
  const liveWindowsHeader = useMemo(
    () =>
      liveWindowEvents.length > 0 ? (
        <LiveWindowVisibilityProvider isVisible={isLiveBlockVisible}>
          <Box
            testID={PredictFeedScreenTestIds.LIVE_WINDOWS}
            className="gap-3 pb-3"
            onLayout={handleLiveBlockLayout}
          >
            {liveWindowEvents.map((event) => (
              <FeedEventRow
                key={getEventKey(event)}
                event={event}
                onOpenEvent={handleOpenFeedEvent}
              />
            ))}
          </Box>
        </LiveWindowVisibilityProvider>
      ) : null,
    [
      handleLiveBlockLayout,
      handleOpenFeedEvent,
      isLiveBlockVisible,
      liveWindowEvents,
    ],
  );

  const renderEmpty = useCallback(
    () => (
      <Box
        testID={PredictFeedScreenTestIds.EMPTY}
        className="items-center px-4 py-8"
      >
        <Text>No events available.</Text>
      </Box>
    ),
    [],
  );

  const renderFooter = useCallback(() => {
    if (isFetchingNextPage) {
      return (
        <Box
          testID={PredictFeedScreenTestIds.NEXT_PAGE_LOADING}
          className="items-center py-4"
        >
          <ActivityIndicator />
        </Box>
      );
    }

    return null;
  }, [isFetchingNextPage]);

  // Loading and error show in the list, under the live block, so a slow or
  // failed standard Feed never hides the live cards. With no live cards the
  // loader and the error fill the screen, as they did.
  const isContentLoading = isLoading || isFindingNonEmptyTab;
  const hasLiveWindows = liveWindowEvents.length > 0;
  let listEmpty: React.ReactElement | null = hasLiveWindows
    ? null
    : renderEmpty();
  if (isContentLoading) {
    listEmpty = <FeedLoading />;
  } else if (hasInitialError) {
    listEmpty = <FeedError onRetry={handleRetry} />;
  }
  const feedContent =
    (isContentLoading || hasInitialError) && !hasLiveWindows ? (
      listEmpty
    ) : (
      <FlatList
        // One list per tab: a reused list keeps the previous tab's render
        // window and scroll offset, so every cached card would mount at once.
        key={activeTab.id}
        testID={PredictFeedScreenTestIds.LIST}
        // Until the selected tab's Feed renders, the previous tab's cards stay
        // on screen: dimmed, and a press can't open the wrong tab's Event.
        style={isSwitchingTab ? listSwitchingStyle : undefined}
        pointerEvents={isSwitchingTab ? 'none' : 'auto'}
        data={events}
        initialNumToRender={FEED_RENDER_BATCH}
        maxToRenderPerBatch={FEED_RENDER_BATCH}
        renderItem={renderItem}
        keyExtractor={getEventKey}
        ItemSeparatorComponent={EventSeparator}
        ListHeaderComponent={liveWindowsHeader}
        ListEmptyComponent={listEmpty}
        ListFooterComponent={renderFooter}
        contentContainerStyle={listContentContainerStyle}
        onEndReached={handleEndReached}
        onEndReachedThreshold={0.6}
        onViewableItemsChanged={onViewableItemsChanged}
        viewabilityConfig={viewabilityConfig}
        onScroll={handleListScroll}
        scrollEventThrottle={100}
        showsVerticalScrollIndicator={false}
      />
    );

  return (
    <FeedScreenFrame definition={definition} onBack={onBack}>
      <FeedScreenTabs
        tabs={tabs}
        selectedTabId={selectedTab.id}
        onTabSelect={handleTabSelect}
      />
      {feedContent}
    </FeedScreenFrame>
  );
};

export const PredictFeedScreen = () => {
  const navigation =
    useNavigation<NativeStackNavigationProp<PredictNextStackParamList>>();
  const { venueId, feedScreenId, selectedTabId, categoryFeedId } =
    useRoute<RouteProp<PredictNextStackParamList, 'PredictNextFeed'>>().params;
  const capabilities = useVenueCapabilities(venueId);
  // The screen, its tabs and their labels come from the Venue catalog, so a
  // link or a stale route can name a screen the catalog no longer has.
  const definition = useMemo(
    () => getFeedScreen(feedScreenId, capabilities),
    [feedScreenId, capabilities],
  );
  const pendingDefinition = useMemo(
    () => ({ title: getKnownFeedScreenTitle(feedScreenId) }),
    [feedScreenId],
  );

  const handleBack = useCallback(
    () =>
      navigation.canGoBack()
        ? navigation.goBack()
        : navigation.navigate(PredictNextRoutes.HOME),
    [navigation],
  );

  const handleOpenEvent = useCallback(
    (event: PredictEvent) =>
      navigation.navigate(PredictNextRoutes.EVENT, {
        venueId: event.venueId,
        eventId: event.id,
        titleSnapshot: event.title,
      }),
    [navigation],
  );

  // Unknown Venue, invalid catalog, a screen the catalog lacks, or no
  // supported tab: nothing to show, and never another Venue's Feed.
  const initialTab = definition
    ? getFeedScreenTab(definition.tabs, selectedTabId)
    : undefined;
  const isCatalogError =
    capabilities.status === 'unavailable' && capabilities.reason === 'error';
  let stateViewed: 'error' | 'unavailable' | undefined;
  if (isCatalogError) {
    stateViewed = 'error';
  } else if (capabilities.status !== 'loading' && !initialTab) {
    stateViewed = 'unavailable';
  }
  useFeedScreenStateViewed(
    stateViewed,
    feedScreenId,
    selectedTabId,
    categoryFeedId,
  );
  let unavailable: PredictVenueUnavailableReport | undefined;
  if (capabilities.status === 'unavailable') {
    unavailable = {
      venueId,
      reason: 'catalog_unavailable',
      catalogReason: capabilities.reason,
      attemptedAction: 'browse',
    };
  } else if (capabilities.status === 'ready' && !initialTab) {
    unavailable = {
      venueId,
      reason: 'feed_screen_unavailable',
      attemptedAction: 'browse',
    };
  }
  useTrackVenueUnavailable(unavailable);

  if (capabilities.status === 'loading') {
    return (
      <FeedScreenFrame definition={pendingDefinition} onBack={handleBack}>
        <FeedLoading />
      </FeedScreenFrame>
    );
  }
  if (isCatalogError) {
    return (
      <FeedScreenFrame definition={pendingDefinition} onBack={handleBack}>
        <FeedError onRetry={capabilities.retry} />
      </FeedScreenFrame>
    );
  }
  if (!definition || !initialTab) {
    return <FeedUnavailable onBack={handleBack} />;
  }

  return (
    <PredictFeedContent
      // A changed tab set restarts the tab selection.
      key={`${venueId}:${definition.tabs.map(({ id }) => id).join()}`}
      venueId={venueId}
      definition={definition}
      tabs={definition.tabs}
      initialTab={initialTab}
      hasExplicitTab={
        selectedTabId !== undefined && categoryFeedId === undefined
      }
      categoryFeedId={categoryFeedId}
      isCategoryScreen={
        capabilities.status === 'ready' &&
        capabilities.descriptor.categories.some((id) => id === definition.id)
      }
      onBack={handleBack}
      onOpenEvent={handleOpenEvent}
    />
  );
};
