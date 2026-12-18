import {
  Box,
  SectionDivider,
  Text,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { useIsFocused } from '@react-navigation/native';
import {
  FlashList,
  type FlashListProps,
  type FlashListRef,
  type ListRenderItemInfo,
  type ViewToken,
} from '@shopify/flash-list';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { View, ViewStyle } from 'react-native';
import { useFloatingTabBarInset } from '../../../../component-library/components/Navigation/TabBarFloating/FloatingTabBarInsetContext';
import { PullToRefresh } from '../../../../component-library/components-temp/PullToRefresh';
import Animated, {
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useComposedEventHandler,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useNetworkTier } from '../../../../hooks/useNetworkTier';
import { getHardwareTier } from '../../../../util/deviceCapability';
import type { SocialContentState } from '#app/components/UI/SocialLeaderboard/socialPerformance';
import { useSocialProfileId } from '#app/components/UI/SocialLeaderboard/hooks/useSocialProfileId';
import { usePendingPostsOverlay } from '../../../Views/SocialLeaderboard/pendingPosts/usePendingPostsOverlay';
import { useSocialTabFirstContentTrace } from '../../../Views/SocialLeaderboard/SocialV1View/performance/useSocialTabFirstContentTrace';
import type { SocialFeedQuery } from '#app/core/Social';
import { SOCIAL_FEED_REVEAL_BATCH_SIZE } from '../data/feedRows';
import { useSocialFeed } from '../data/useSocialFeed';
import { useSocialLivePrices } from '../live/SocialLivePricesContext';
import { SocialFeedSurfaceProvider } from '../SocialFeedSurface';
import {
  useSocialFeedScreenView,
  useSocialFeedSessionAnalytics,
} from '../socialFeedTracking';
import type { SocialV1FeedPost } from '../types';
import {
  buildSocialFeedListItems,
  getSocialFeedListItemKey,
  type SocialFeedListItem,
} from '../utils/buildSocialFeedListItems';
import { getFeedItemId } from '../utils/feedItemId';
import { getSocialFeedListState } from '../utils/getSocialFeedListState';
import {
  createFeedItemEntryScheduler,
  FEED_ITEM_ENTRY_DURATION_MS,
  FEED_ROW_SLIDE_MS_LOW,
} from './FeedItemEntryAnimation';
import { useSocialEntryModeration } from './SocialEntryOptionsBottomSheet';
import type {
  SocialFeedInlineRow,
  SocialFeedVirtualizedProps,
} from './SocialFeed.types';
import {
  SocialFeedFooter,
  SocialFeedPlaceholder,
} from './SocialFeedListStates';
import PendingPostsButton from './SocialFeedRealtime/PendingPostsButton';
import {
  SocialFeedRealtimeContext,
  type SocialFeedRealtimeContextValue,
} from './SocialFeedRealtime/SocialFeedRealtimeContext';
import SocialFeedRow from './SocialFeedRow';
import { getSocialV1FeedEntryDividerTestId } from './SocialV1FeedPostList.testIds';

/** Scroll offset under which the list counts as at the top. */
const NEAR_TOP_OFFSET_PX = 4;

/** Hold the refresh spinner for a beat so a fast refetch does not flicker. */
export const REFRESH_MIN_DURATION_MS = 1000;

/** Skeleton rows when the device or network is constrained. */
const CONSTRAINED_SKELETON_COUNT = 2;

const LIST_DRAW_DISTANCE = {
  default: 400,
  low: 200,
} as const;

/**
 * Cap loaded pages on unbounded global feeds (Live, Perps: `scope: 'all'`;
 * Trending: `scope: 'trending'`) so deep scrolling does not grow memory
 * without bound. Profile and following feeds stay uncapped.
 */
const SOCIAL_GLOBAL_FEED_SCOPES: ReadonlySet<string> = new Set([
  'all',
  'trending',
]);

const MAINTAIN_VISIBLE_CONTENT_POSITION = { disabled: true } as const;

const FeedCellSlideDurationContext = createContext(FEED_ITEM_ENTRY_DURATION_MS);

export const shouldSlideFeedCell = (
  indexDelta: number,
  topDelta: number,
): boolean => indexDelta <= SOCIAL_FEED_REVEAL_BATCH_SIZE && topDelta > 0.5;

const FeedFlashListCell = React.forwardRef<
  View,
  React.PropsWithChildren<{ index: number; style?: ViewStyle }>
>(({ index, style, children, ...rest }, ref) => {
  const duration = useContext(FeedCellSlideDurationContext);
  const { top: layoutTop, ...cellStyle } = style ?? {};
  const targetTop = typeof layoutTop === 'number' ? layoutTop : 0;
  const top = useSharedValue(targetTop);
  const placedRef = useRef(false);
  const previousIndexRef = useRef(index);

  useLayoutEffect(() => {
    const indexDelta = Math.abs(index - previousIndexRef.current);
    const topDelta = Math.abs(targetTop - top.value);
    previousIndexRef.current = index;
    if (!placedRef.current) {
      placedRef.current = true;
      top.value = targetTop;
      return;
    }
    top.value = shouldSlideFeedCell(indexDelta, topDelta)
      ? withSpring(targetTop, { duration, dampingRatio: 1 })
      : targetTop;
  }, [duration, index, targetTop, top]);

  const animatedPosition = useAnimatedStyle(() => ({ top: top.value }));

  return (
    <Animated.View ref={ref} {...rest} style={[cellStyle, animatedPosition]}>
      {children}
    </Animated.View>
  );
});

FeedFlashListCell.displayName = 'FeedFlashListCell';

const NO_INLINE_ROWS: readonly SocialFeedInlineRow[] = [];
const NO_LIST_ITEMS: SocialFeedListItem[] = [];

type SocialFeedFlashListProps = FlashListProps<SocialFeedListItem> & {
  ref?: React.Ref<FlashListRef<SocialFeedListItem>>;
};

/**
 * A GIF only decodes while its row is actually on screen. FlashList's draw
 * distance keeps extra rows mounted; those must not hold decoded frames.
 */
const GIF_VIEWABILITY_CONFIG = {
  itemVisiblePercentThreshold: 1,
  minimumViewTime: 32,
};

export const viewablePostIds = (
  viewableItems: readonly ViewToken<SocialFeedListItem>[],
): ReadonlySet<string> => {
  const ids = new Set<string>();
  for (const token of viewableItems) {
    if (!token.isViewable || token.item.kind !== 'post') {
      continue;
    }
    ids.add(token.item.post.id);
  }
  return ids;
};

const sameStringSet = (
  left: ReadonlySet<string>,
  right: ReadonlySet<string>,
): boolean => {
  if (left.size !== right.size) {
    return false;
  }
  for (const id of left) {
    if (!right.has(id)) {
      return false;
    }
  }
  return true;
};

const AnimatedFlashList = Animated.createAnimatedComponent(
  FlashList as unknown as React.ComponentType<SocialFeedFlashListProps>,
) as unknown as React.ComponentType<SocialFeedFlashListProps>;

export const getSocialFeedListItemType = (item: SocialFeedListItem): string => {
  switch (item.kind) {
    case 'post':
      return `post-${item.post.item.variant}`;
    case 'inline':
      return `inline-${item.row.key}`;
    case 'placeholder':
      return 'placeholder';
    default:
      return item satisfies never;
  }
};

interface ScrollContext extends Record<string, unknown> {
  nearTop?: boolean;
}

const waitForMinimumRefresh = () =>
  new Promise<void>((resolve) => setTimeout(resolve, REFRESH_MIN_DURATION_MS));

/** A host row, with the same divider rhythm as a post. */
const SocialFeedInlineRowItem: React.FC<{
  row: SocialFeedInlineRow;
  dividerTestID?: string;
}> = ({ row, dividerTestID }) => (
  <Box>
    {row.render()}
    {row.withDivider !== false && dividerTestID ? (
      <SectionDivider marginVertical={1} testID={dividerTestID} />
    ) : null}
  </Box>
);

/** Times a Social V1 tab's first content. Renders nothing. */
const SocialFeedFirstContentTrace: React.FC<
  Parameters<typeof useSocialTabFirstContentTrace>[0]
> = (options) => {
  useSocialTabFirstContentTrace(options);
  return null;
};

/**
 * The feed as its own virtualized list, for full-screen tabs. Fetches only
 * while focused and online, streams posts in when `realtime` is set, and
 * scales its render window and entrances to the device.
 */
const SocialFeedVirtualized: React.FC<SocialFeedVirtualizedProps> = ({
  scope,
  chains,
  assetIds,
  profileId,
  commentedOnly,
  location,
  analyticsSource,
  analyticsEnabled,
  showMockedFields,
  isActive,
  title,
  renderHeader,
  filterPost,
  emptyState,
  realtime = false,
  paused = false,
  pendingPostsSurface,
  comparePosts,
  inlineRows = NO_INLINE_ROWS,
  prepareRefresh,
  onRefresh,
  onListStateChange,
  performance,
  onScroll,
  enabled = true,
  refreshProgressViewOffset,
  contentTopInset = 0,
  indicatorBottomInset,
  pendingPostsTopOffset = 0,
  pageRef,
  onAuthorPress,
  onCopyTrade,
  onPositionPress,
  userLanguage,
  testID,
  scrollTestID,
}) => {
  const tw = useTailwind();
  // Perps uses `enabled` for its visible tab and `isActive={false}` to
  // keep the native refresh control even while that tab is visible.
  const activeTab = location === 'perps_market_details' || isActive !== false;
  const floatingTabBarInset = useFloatingTabBarInset();
  const isFocused = useIsFocused();
  const networkTier = useNetworkTier();
  const hardwareTier = getHardwareTier();
  const { profileId: viewerProfileId } = useSocialProfileId();
  const livePrices = useSocialLivePrices();
  const { isEntryHidden } = useSocialEntryModeration();
  const listRef = useRef<FlashListRef<SocialFeedListItem>>(null);
  const [nearTop, setNearTop] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [gifVisibleIds, setGifVisibleIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const firstVisiblePostKeyRef = useRef<string | null>(null);
  const onGifViewableItemsChanged = useRef(
    ({ viewableItems }: { viewableItems: ViewToken<SocialFeedListItem>[] }) => {
      const next = viewablePostIds(viewableItems);
      const firstPost = viewableItems.find(
        (token) => token.isViewable && token.item.kind === 'post',
      );
      firstVisiblePostKeyRef.current = firstPost
        ? getSocialFeedListItemKey(firstPost.item)
        : null;
      setGifVisibleIds((current) =>
        sameStringSet(current, next) ? current : next,
      );
    },
  ).current;
  const scheduleEntryDelay = useMemo(() => createFeedItemEntryScheduler(), []);

  const isLowHardware = hardwareTier === 'LOW';
  const isOffline = networkTier === 'NONE';
  const drawDistance = isLowHardware
    ? LIST_DRAW_DISTANCE.low
    : LIST_DRAW_DISTANCE.default;

  const query = useMemo(
    (): SocialFeedQuery => ({
      scope,
      chains,
      assetIds,
      profileId,
      commentedOnly,
    }),
    [assetIds, chains, commentedOnly, profileId, scope],
  );

  const performanceTab = performance?.tab;
  const isPerformanceEnabled = performance?.context.enabled === true;
  const fetchPerformance = useMemo(
    () =>
      performanceTab && isPerformanceEnabled
        ? { tab: performanceTab }
        : undefined,
    [isPerformanceEnabled, performanceTab],
  );

  const windowed =
    SOCIAL_GLOBAL_FEED_SCOPES.has(scope) && profileId === undefined;

  const {
    posts,
    isLoading,
    isFetchingNextPage,
    loadMore,
    hasPreviousPage,
    loadPrevious,
    error,
    refresh,
    dataUpdatedAt,
    realtime: live,
  } = useSocialFeed(query, {
    enabled: isFocused && !isOffline && enabled && activeTab,
    realtime,
    paused,
    nearTop,
    holdNewPosts: networkTier === 'SLOW_CELLULAR',
    filterPost,
    performance: fetchPerformance,
    windowed,
  });
  // A disabled query (offline, locked) reports not loading and no error.
  // That is not an empty feed; wait until a fetch has settled.
  const offlineWithoutData = isOffline && dataUpdatedAt === undefined;
  const awaitingResult =
    dataUpdatedAt === undefined && !error && posts.length === 0;
  useSocialFeedScreenView(
    location,
    analyticsSource,
    [isLoading || awaitingResult, Boolean(error), posts.length > 0],
    isActive,
  );
  // `PerpsMarketDetailsView` passes `isActive={false}` to keep the native
  // refresh control and toggles feed visibility via `enabled`.
  const isFeedVisible =
    isFocused &&
    enabled &&
    (location === 'perps_market_details' || (isActive ?? true));
  const { recordScroll: recordFeedScroll } = useSocialFeedSessionAnalytics(
    location,
    analyticsSource,
    {
      enabled: analyticsEnabled !== false,
      isActive: isFeedVisible,
    },
  );
  const handleScrollBeginDrag = useCallback(() => {
    recordFeedScroll();
  }, [recordFeedScroll]);

  // The socket brings the post in, so this feed never polls for it. A feed
  // without a pending surface passes its posts through (Following pins none).
  const pendingOverlay = usePendingPostsOverlay({
    surface: pendingPostsSurface ?? 'following',
    ownerProfileId: pendingPostsSurface ? viewerProfileId : undefined,
    serverPosts: posts,
    refetch: refresh,
    isActive,
    refetchUntilServed: false,
  });
  const { pinnedPosts, refresh: refreshWithPendingPosts } = pendingOverlay;
  const overlaidPosts = pendingOverlay.posts;
  // Pinned posts stay on top; only the feed's own posts are reordered.
  const visiblePosts = useMemo(() => {
    const isShown = (post: SocialV1FeedPost) =>
      !isEntryHidden({
        postId: post.id,
        authorId: post.item.author.id,
        authorHandle: post.authorHandle,
        commentId: post.commentId,
      });
    const shownPinned = (
      filterPost ? pinnedPosts.filter(filterPost) : pinnedPosts
    ).filter(isShown);
    const shown = overlaidPosts.filter(isShown);
    return [
      ...shownPinned,
      ...(comparePosts ? shown.sort(comparePosts) : shown),
    ];
  }, [comparePosts, filterPost, isEntryHidden, overlaidPosts, pinnedPosts]);
  const { showSkeleton, showEmpty, showRetry } = getSocialFeedListState({
    postCount: visiblePosts.length,
    isLoading: !isOffline && isLoading,
    error: isOffline ? null : error,
  });
  const state = useMemo(
    () => ({ showSkeleton, showEmpty, showRetry }),
    [showEmpty, showRetry, showSkeleton],
  );
  useEffect(() => {
    onListStateChange?.(state);
  }, [onListStateChange, state]);

  const firstPageSettled = dataUpdatedAt !== undefined || Boolean(error);
  const showInlineRows =
    !showSkeleton && (visiblePosts.length > 0 || firstPageSettled);
  const listItems = useMemo(
    () =>
      buildSocialFeedListItems(
        visiblePosts,
        showInlineRows ? inlineRows : NO_INLINE_ROWS,
      ),
    [inlineRows, showInlineRows, visiblePosts],
  );

  // When `maxPages` evicts or `loadPrevious` prepends a page, keep the reader
  // on the same post without toggling FlashList's MVCP prop. `hasPreviousPage`
  // is true only while a newer page was dropped, so a refresh or a realtime
  // reveal at the top (where no page was dropped) does not scroll the reader
  // past the new posts. A prepend clears the flag in the same render as the
  // new rows, so the previous flag is what shows the restore is still due.
  // Small realtime inserts stay under {@link SOCIAL_FEED_REVEAL_BATCH_SIZE}
  // and are ignored.
  const previousListItemsRef = useRef<SocialFeedListItem[]>(listItems);
  const hadPreviousPageRef = useRef(hasPreviousPage);
  useLayoutEffect(() => {
    const previousItems = previousListItemsRef.current;
    previousListItemsRef.current = listItems;
    const wasWindowedBelowTop = hadPreviousPageRef.current;
    hadPreviousPageRef.current = hasPreviousPage;
    if (!windowed || !wasWindowedBelowTop) {
      return;
    }
    const anchorKey = firstVisiblePostKeyRef.current;
    if (!anchorKey) {
      return;
    }
    const previousIndex = previousItems.findIndex(
      (item) => getSocialFeedListItemKey(item) === anchorKey,
    );
    const nextIndex = listItems.findIndex(
      (item) => getSocialFeedListItemKey(item) === anchorKey,
    );
    if (
      previousIndex >= 0 &&
      nextIndex >= 0 &&
      Math.abs(nextIndex - previousIndex) > SOCIAL_FEED_REVEAL_BATCH_SIZE
    ) {
      const list = listRef.current;
      const previousLayout = list?.getLayout?.(previousIndex);
      const firstItemOffset = list?.getFirstItemOffset?.() ?? 0;
      const scrollOffset = list?.getAbsoluteLastScrollOffset?.();
      const viewOffset =
        previousLayout !== undefined && scrollOffset !== undefined
          ? previousLayout.y + firstItemOffset - scrollOffset
          : undefined;
      list
        ?.scrollToIndex({
          index: nextIndex,
          animated: false,
          ...(viewOffset !== undefined ? { viewOffset } : {}),
        })
        .catch(() => undefined);
    }
  }, [hasPreviousPage, listItems, windowed]);

  const firstContentState: SocialContentState | null =
    visiblePosts.length > 0
      ? 'content'
      : error
        ? 'error'
        : !isLoading && dataUpdatedAt !== undefined
          ? 'empty'
          : null;

  const scrollY = useSharedValue(0);
  const setNearTopFromScroll = useCallback((value: boolean) => {
    setNearTop(value);
  }, []);
  const nearTopHandler = useAnimatedScrollHandler<ScrollContext>(
    {
      onScroll: (event, context) => {
        scrollY.value = event.contentOffset.y;
        const nextNearTop = event.contentOffset.y <= NEAR_TOP_OFFSET_PX;
        if (context.nearTop !== nextNearTop) {
          context.nearTop = nextNearTop;
          scheduleOnRN(setNearTopFromScroll, nextNearTop);
        }
      },
    },
    [scrollY, setNearTopFromScroll],
  );
  const scrollHandler = useComposedEventHandler([
    onScroll ?? null,
    nearTopHandler,
  ]);

  useImperativeHandle(
    pageRef,
    () => ({
      scrollToOffset: (offset: number, animated = false) => {
        listRef.current?.scrollToOffset({ offset, animated });
      },
    }),
    [],
  );

  // Notify the host after the pages settle so it can leave a held empty
  // state once the refreshed feed is the one on screen.
  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    // The minimum overlaps the cache drop and the one reload. Starting it
    // after prepareRefresh would hold the spinner for a second past that reload.
    const minimumRefresh = waitForMinimumRefresh();
    try {
      if (prepareRefresh) {
        await prepareRefresh();
      }
      await Promise.all([
        enabled ? refreshWithPendingPosts() : undefined,
        minimumRefresh,
      ]);
      void onRefresh?.();
    } finally {
      setRefreshing(false);
    }
  }, [enabled, onRefresh, prepareRefresh, refreshWithPendingPosts]);

  const revealPending = live?.revealPending;
  const handleRevealPending = useCallback(async () => {
    if (!revealPending) {
      return;
    }
    setNearTop(true);
    revealPending();
    listRef.current?.scrollToOffset({ offset: 0, animated: true });
    await refresh();
  }, [refresh, revealPending]);

  const wasPausedRef = useRef(paused);
  useEffect(() => {
    if (wasPausedRef.current && !paused) {
      handleRevealPending().catch(() => undefined);
    }
    wasPausedRef.current = paused;
  }, [handleRevealPending, paused]);

  const handleScrollSettled = useCallback(() => {
    livePrices?.requestVisibilityCheck();
  }, [livePrices]);

  // Read at tap time so the row callback stays stable across socket updates.
  // A post held behind the pill (paused, or scrolled away from the top) shows
  // an older copy than the socket already sent.
  const liveRef = useRef(live);
  liveRef.current = live;
  const handlePositionPress = useMemo(
    () =>
      onPositionPress
        ? (post: SocialV1FeedPost) => {
            const current = liveRef.current;
            const feedItemId = post.position
              ? getFeedItemId(post.position)
              : undefined;
            onPositionPress(post, {
              isSnapshotLive: Boolean(
                current && feedItemId && !current.hasPendingUpdate(feedItemId),
              ),
            });
          }
        : undefined,
    [onPositionPress],
  );

  const entrances = live?.entrances;
  const lastIndex = listItems.length - 1;
  const renderItem = useCallback(
    ({ item, index }: ListRenderItemInfo<SocialFeedListItem>) => {
      const itemKey = getSocialFeedListItemKey(item);
      const dividerTestID =
        index < lastIndex
          ? getSocialV1FeedEntryDividerTestId(`${location}-${itemKey}`)
          : undefined;
      switch (item.kind) {
        case 'post':
          return (
            <SocialFeedRow
              post={item.post}
              dividerTestID={dividerTestID}
              entrances={entrances}
              scheduleEntryDelay={scheduleEntryDelay}
              reducedMotion={isLowHardware}
              onAuthorPress={onAuthorPress}
              onCopyTrade={onCopyTrade}
              onPositionPress={handlePositionPress}
              viewerProfileId={viewerProfileId}
              gifVisible={gifVisibleIds.has(item.post.id)}
              userLanguage={userLanguage}
            />
          );
        case 'inline':
          return (
            <SocialFeedInlineRowItem
              row={item.row}
              dividerTestID={dividerTestID}
            />
          );
        case 'placeholder':
          return (
            <SocialFeedPlaceholder
              state={state}
              offline={offlineWithoutData}
              emptyState={emptyState}
            />
          );
        default:
          return item satisfies never;
      }
    },
    [
      emptyState,
      entrances,
      isLowHardware,
      lastIndex,
      location,
      offlineWithoutData,
      onAuthorPress,
      onCopyTrade,
      handlePositionPress,
      scheduleEntryDelay,
      state,
      userLanguage,
      viewerProfileId,
      gifVisibleIds,
    ],
  );

  const pendingNewCount = live?.pendingNewCount ?? 0;
  const realtimeState = useMemo<SocialFeedRealtimeContextValue>(
    () => ({ paused, pendingNewCount }),
    [paused, pendingNewCount],
  );
  const listContentStyle = useMemo(
    () => [
      tw.style('flex-grow', {
        paddingBottom: 24 + floatingTabBarInset,
      }),
      contentTopInset > 0 ? { paddingTop: contentTopInset } : undefined,
    ],
    [contentTopInset, floatingTabBarInset, tw],
  );
  const pendingPostsOverlayStyle = useAnimatedStyle(() => {
    const top =
      typeof pendingPostsTopOffset === 'number'
        ? pendingPostsTopOffset
        : pendingPostsTopOffset.value;
    return top > 0 ? { top } : {};
  });
  const listExtraData = useMemo(
    () => ({ gifVisibleIds, userLanguage }),
    [gifVisibleIds, userLanguage],
  );
  const header = (
    <>
      {title ? (
        <Box className="px-4">
          <Text variant={TextVariant.HeadingSm}>{title}</Text>
        </Box>
      ) : null}
      {renderHeader?.()}
    </>
  );

  return (
    <SocialFeedSurfaceProvider
      location={location}
      analyticsSource={analyticsSource}
      analyticsEnabled={analyticsEnabled}
      showMockedFields={showMockedFields}
    >
      <SocialFeedRealtimeContext.Provider value={realtimeState}>
        <Box className="flex-1 bg-default" testID={testID}>
          {performance ? (
            <SocialFeedFirstContentTrace
              tab={performance.tab}
              contentState={firstContentState}
              hasUsableData={dataUpdatedAt !== undefined}
              performance={performance.context}
            />
          ) : null}
          <FeedCellSlideDurationContext.Provider
            value={
              isLowHardware
                ? FEED_ROW_SLIDE_MS_LOW
                : FEED_ITEM_ENTRY_DURATION_MS
            }
          >
            <PullToRefresh
              refreshing={refreshing}
              onRefresh={handleRefresh}
              isActive={isFocused && (isActive ?? true)}
              scrollY={scrollY}
              indicatorTopInset={refreshProgressViewOffset ?? 0}
              refreshControlTopInset={refreshProgressViewOffset ?? 0}
              indicatorBottomInset={
                indicatorBottomInset ??
                Math.max(0, contentTopInset - (refreshProgressViewOffset ?? 0))
              }
            >
              {({ scrollProps, refreshControl, renderScrollComponent }) => (
                <AnimatedFlashList
                  ref={listRef}
                  data={enabled ? listItems : NO_LIST_ITEMS}
                  renderItem={renderItem}
                  keyExtractor={getSocialFeedListItemKey}
                  CellRendererComponent={FeedFlashListCell}
                  getItemType={getSocialFeedListItemType}
                  style={tw.style('flex-1')}
                  contentContainerStyle={listContentStyle}
                  showsVerticalScrollIndicator={false}
                  drawDistance={drawDistance}
                  maintainVisibleContentPosition={
                    MAINTAIN_VISIBLE_CONTENT_POSITION
                  }
                  {...scrollProps}
                  renderScrollComponent={renderScrollComponent}
                  onScroll={scrollHandler}
                  scrollEventThrottle={16}
                  onMomentumScrollEnd={handleScrollSettled}
                  onScrollBeginDrag={handleScrollBeginDrag}
                  onScrollEndDrag={handleScrollSettled}
                  onStartReached={
                    enabled && hasPreviousPage ? loadPrevious : undefined
                  }
                  onStartReachedThreshold={0.5}
                  onEndReached={enabled ? loadMore : undefined}
                  onEndReachedThreshold={0.5}
                  extraData={listExtraData}
                  onViewableItemsChanged={onGifViewableItemsChanged}
                  viewabilityConfig={GIF_VIEWABILITY_CONFIG}
                  refreshControl={refreshControl}
                  ListHeaderComponent={header}
                  ListEmptyComponent={
                    enabled ? (
                      <SocialFeedPlaceholder
                        state={state}
                        offline={offlineWithoutData}
                        skeletonCount={
                          isLowHardware || networkTier === 'SLOW_CELLULAR'
                            ? CONSTRAINED_SKELETON_COUNT
                            : undefined
                        }
                        emptyState={emptyState}
                      />
                    ) : null
                  }
                  ListFooterComponent={
                    enabled ? (
                      <SocialFeedFooter
                        state={state}
                        isFetchingNextPage={isFetchingNextPage}
                        onRetry={() => refresh()}
                      />
                    ) : null
                  }
                  testID={scrollTestID}
                />
              )}
            </PullToRefresh>
          </FeedCellSlideDurationContext.Provider>
          <Animated.View
            pointerEvents="box-none"
            style={[
              tw.style('absolute top-0 left-0 right-0 items-center pt-4 pb-4'),
              pendingPostsOverlayStyle,
            ]}
          >
            <PendingPostsButton
              pendingNewCount={pendingNewCount}
              onPress={handleRevealPending}
            />
          </Animated.View>
        </Box>
      </SocialFeedRealtimeContext.Provider>
    </SocialFeedSurfaceProvider>
  );
};

export default SocialFeedVirtualized;
