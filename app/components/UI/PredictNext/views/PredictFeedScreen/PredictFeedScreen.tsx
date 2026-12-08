import React, {
  useCallback,
  useDeferredValue,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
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
import { useFeed } from '../../hooks/useFeed';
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
  PredictVenueId,
} from '../../types';
import { TraceName } from '../../../../../util/trace';
import { useTrackVenueUnavailable } from '../../analytics/useVenueEvents';
import type { PredictVenueUnavailableReport } from '../../analytics/venueEvents';
import { FeedScreenTabs } from './internal/FeedScreenTabs';
import { PredictFeedScreenTestIds } from './PredictFeedScreen.testIds';
import { useSelector } from 'react-redux';
import HeaderStandardGlass from '../../../../../component-library/components-temp/HeaderStandardGlass';
import { selectPredictBrandRefreshEnabled } from '../../../../../selectors/featureFlagController/predictBrandRefresh';

const FEED_PAGE_LIMIT = 20;
const FEED_PARAMS = { limit: FEED_PAGE_LIMIT };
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
  onBack: () => void;
  onOpenEvent: (event: PredictEvent) => void;
}

interface FeedEventRowProps {
  event: PredictEvent;
  onOpenEvent: (event: PredictEvent) => void;
}

const EventSeparator = () => <Box className="h-3" />;

const FeedEventRow = React.memo(({ event, onOpenEvent }: FeedEventRowProps) => {
  const { openBuyOrder } = usePredictOrderFlow();

  return (
    <PredictEventCard
      event={event}
      variant="featured"
      onPress={() => onOpenEvent(event)}
      onOrder={(orderEvent, market, outcome) =>
        openBuyOrder(orderEvent, market, outcome, 'feed_card')
      }
    />
  );
});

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
  onBack,
  onOpenEvent,
}: PredictFeedContentProps) => {
  const tw = useTailwind();
  const isFocused = useIsFocused();
  const listContentContainerStyle = useMemo(() => tw.style('px-3 pb-6'), [tw]);
  const listSwitchingStyle = useMemo(() => tw.style('opacity-50'), [tw]);
  const [selectedTabId, setSelectedTabId] = useState(initialTab.id);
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
  const liveWindowEvents = useLiveWindowCardEvents(
    venueId,
    activeTab.liveFeedId,
    { isBlockVisible: isLiveBlockVisible },
  );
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

  usePredictNextMeasurement({
    traceName: TraceName.PredictNextFeedView,
    conditions: [!isLoading],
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
    refetch().catch(() => undefined);
  }, [refetch]);

  const handleTabSelect = useCallback(
    (tabId: string) => {
      if (tabId !== selectedTabId) {
        setSelectedTabId(tabId);
      }
    },
    [selectedTabId],
  );

  const renderItem = useCallback(
    ({ item }: ListRenderItemInfo<PredictEvent>) => (
      <FeedEventRow event={item} onOpenEvent={onOpenEvent} />
    ),
    [onOpenEvent],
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
                onOpenEvent={onOpenEvent}
              />
            ))}
          </Box>
        </LiveWindowVisibilityProvider>
      ) : null,
    [handleLiveBlockLayout, isLiveBlockVisible, liveWindowEvents, onOpenEvent],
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
  const hasLiveWindows = liveWindowEvents.length > 0;
  let listEmpty: React.ReactElement | null = hasLiveWindows
    ? null
    : renderEmpty();
  if (isLoading) {
    listEmpty = <FeedLoading />;
  } else if (hasInitialError) {
    listEmpty = <FeedError onRetry={handleRetry} />;
  }
  const feedContent =
    (isLoading || hasInitialError) && !hasLiveWindows ? (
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
  const { venueId, feedScreenId, selectedTabId } =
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
  if (
    capabilities.status === 'unavailable' &&
    capabilities.reason === 'error'
  ) {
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
      key={definition.tabs.map(({ id }) => id).join()}
      venueId={venueId}
      definition={definition}
      tabs={definition.tabs}
      initialTab={initialTab}
      onBack={handleBack}
      onOpenEvent={handleOpenEvent}
    />
  );
};
