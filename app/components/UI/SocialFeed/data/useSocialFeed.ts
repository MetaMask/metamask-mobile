import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useSelector } from 'react-redux';
import {
  hashKey,
  useInfiniteQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useNetworkTier } from '#app/hooks/useNetworkTier';
import { selectIsUnlocked } from '../../../../selectors/keyringController';
import type { TraderFeedRow, SocialV1FeedPost } from '../types';
import { mapFeedItem } from '../utils/mapFeedItem';
import { toSocialFeedPosts } from '../utils/toSocialFeedPosts';
import {
  pruneStableFeedPosts,
  retainStableFeedPost,
  type StableFeedPostEntry,
} from './stableFeedPost';
import { getRowSortTimestamp } from './feedRows';
import {
  FEED_PAGE_LIMIT,
  getSocialScope,
  isTraderDataUnavailable,
  socialFeedOptions,
  toSocialFeedItemMatcher,
  toSocialFeedRealtimeScope,
  toSocialFeedRequest,
  useSocialRealtimeActive,
  useSocialScope,
  type SocialFeedSource,
} from '#app/core/Social';
import {
  useSocialFeedRealtime,
  type SocialFeedRealtimeState,
} from './useSocialFeedRealtime';
import {
  measureSocialDataFetch,
  type SocialDataFetchTab,
} from '#app/components/UI/SocialLeaderboard/socialPerformance';

export interface UseSocialFeedOptions {
  /** Gate the query (defaults to enabled). Always additionally gated on unlock. */
  enabled?: boolean;
  /** Items per page. Part of the cache key. */
  pageSize?: number;
  /**
   * Keeps only matching posts. With realtime, also drops non-matching new
   * posts before they are held or counted. Memoize it.
   */
  filterPost?: (post: SocialV1FeedPost) => boolean;
  /** Streams socket events in. Ignored for sources without a socket channel. */
  realtime?: boolean;
  /** Holds new posts behind `realtime.pendingNewCount`. */
  paused?: boolean;
  /** Whether the list is at the top. Holding also applies when false. */
  nearTop?: boolean;
  /** Holds new posts even at the top; catch-up refreshes still run there. */
  holdNewPosts?: boolean;
  /** Social V1-only tracing for the first real initial-page request. */
  performance?: Readonly<{ tab: SocialDataFetchTab }>;
  /** Only lists with scroll anchoring and a loadPrevious handler can evict. */
  windowed?: boolean;
}

export interface SocialFeedState {
  /** Loaded posts, newest first, in the card model `SocialFeedPostShell` renders. */
  posts: SocialV1FeedPost[];
  /** Server rows behind `posts`, before realtime merging and `filterPost`. */
  rows: TraderFeedRow[];
  /** True during the first fetch only (never for a disabled or unsupported source). */
  isLoading: boolean;
  /** True while a follow-up page is being fetched. */
  isFetchingNextPage: boolean;
  /** True when another page can be requested. */
  hasNextPage: boolean;
  /** Request the next page; no-op if none remain, one is in flight, or errored. */
  loadMore: () => void;
  /**
   * True once `maxPages` dropped newer pages: the top row loaded is not the
   * newest post.
   */
  hasPreviousPage?: boolean;
  /** True while a dropped newer page is being fetched again. */
  isFetchingPreviousPage?: boolean;
  /** Fetch the newer page `maxPages` dropped; no-op otherwise. */
  loadPrevious?: () => void;
  /** Normalised error message, or `null`. */
  error: string | null;
  /** Reset to the first page and refetch -- also the recovery path after an error. */
  refresh: () => Promise<void>;
  /** When the loaded pages were fetched, or `undefined` before the first success. */
  dataUpdatedAt: number | undefined;
  /** Present only while realtime streams this source. */
  realtime?: SocialFeedRealtimeState;
}

const EMPTY_ROWS: TraderFeedRow[] = [];

/** Newest event first. Stable for equal timestamps (preserves API order). */
const byTimestampDesc = (a: TraderFeedRow, b: TraderFeedRow): number =>
  getRowSortTimestamp(b) - getRowSortTimestamp(a);

/**
 * Social feed for any {@link SocialFeedSource}: a `fetchFeed` query (scope,
 * chains, assets, trader), or a legacy token, perp or trader route.
 *
 * Owns the whole data path so a surface only has to say which feed it wants:
 * identifier normalisation, the unlock gate, cursor pagination, refresh to the
 * first page, performance tracing, and mapping rows into feed posts. A `null`
 * source, or one with no feed (unsupported chain, native asset), stays idle
 * and reports an empty, non-loading feed.
 */
export const useSocialFeed = (
  source: SocialFeedSource | null,
  options: UseSocialFeedOptions = {},
): SocialFeedState => {
  const {
    enabled = true,
    pageSize = FEED_PAGE_LIMIT,
    filterPost,
    realtime = false,
    paused = false,
    nearTop = true,
    holdNewPosts = false,
    performance,
    windowed = false,
  } = options;
  const isUnlocked = useSelector(selectIsUnlocked);
  const scope = useSocialScope();
  const available = useSocialRealtimeActive();
  const network = useNetworkTier();
  const queryClient = useQueryClient();
  const initialRequestAccountedForRef = useRef(false);

  const request = useMemo(
    () => (source ? toSocialFeedRequest(source) : null),
    [source],
  );
  const realtimeScope = useMemo(
    () => (realtime ? toSocialFeedRealtimeScope(request) : null),
    [realtime, request],
  );
  const matchesItem = useMemo(
    () => (realtimeScope ? toSocialFeedItemMatcher(request) : null),
    [realtimeScope, request],
  );
  const active =
    Boolean(request) &&
    enabled &&
    Boolean(isUnlocked) &&
    available &&
    network !== 'NONE';
  const feed = useMemo(
    () => socialFeedOptions(request, pageSize, scope, { windowed }),
    [pageSize, request, scope, windowed],
  );
  const { queryKey } = feed;
  const streamKey = hashKey(queryKey);

  const query = useInfiniteQuery({
    ...feed,
    // Allow a cold load anywhere. Once loaded, defer automatic reads (including
    // invalidation) until replacing the newest window cannot move the reader.
    // After paging back to the top the first param is still a newerThan cursor.
    enabled: ({ state }) =>
      active &&
      (!state.data?.pages.length ||
        (!paused &&
          nearTop &&
          feed.getPreviousPageParam?.(
            state.data.pages[0],
            state.data.pages,
            state.data.pageParams[0],
          ) === undefined)),
    refetchOnMount: !realtimeScope,
    queryFn: (context) => {
      const fetchPage = () => feed.queryFn(context);

      if (
        context.pageParam !== undefined ||
        !performance ||
        initialRequestAccountedForRef.current
      ) {
        return fetchPage();
      }

      initialRequestAccountedForRef.current = true;
      return measureSocialDataFetch({
        tab: performance.tab,
        cacheState:
          queryClient.getQueryData(queryKey) === undefined ? 'cold' : 'warm',
        request: fetchPage,
      });
    },
  });

  useEffect(() => {
    if (
      performance &&
      !realtimeScope &&
      query.data !== undefined &&
      !query.isFetching &&
      !initialRequestAccountedForRef.current
    ) {
      initialRequestAccountedForRef.current = true;
    }
  }, [query.data, query.isFetching, performance, realtimeScope]);

  // A denied read clears the stored window before TanStack reports the error.
  // A successful empty feed still contains one page with an empty items list.
  const unavailable =
    isTraderDataUnavailable(query.error) || query.data?.pages.length === 0;
  const pages = unavailable ? undefined : query.data?.pages;
  const isGlobalFeed = request?.action === 'fetchFeed';

  const rows = useMemo(() => {
    if (!request || !pages || pages.length === 0) {
      return EMPTY_ROWS;
    }
    const mapped = pages
      .flatMap((page) => page.items ?? [])
      .map((core) => {
        const item = mapFeedItem(core);
        return item ? { item, core } : null;
      })
      .filter((row): row is TraderFeedRow => row !== null);
    // The global feed splices notable positions in out of chronological
    // order, and its cursor is only the last item's timestamp, so a later page
    // can hold newer events. The scoped routes are already newest first.
    return isGlobalFeed ? mapped.sort(byTimestampDesc) : mapped;
  }, [isGlobalFeed, pages, request]);

  const dataUpdatedAt = query.dataUpdatedAt || undefined;
  // A new page rebuilds every row wrapper. The cache keeps a post whose
  // position reference did not change, so the fetch time is not a new post.
  const postCache = useRef(new Map<string, StableFeedPostEntry>());
  const posts = useMemo(() => {
    const activeIds = new Set<string>();
    const next = rows.map((row) => {
      activeIds.add(row.item.id);
      return retainStableFeedPost(
        postCache.current,
        row.item.id,
        row.core,
        undefined,
        () => {
          const [post] = toSocialFeedPosts([row]);
          return post;
        },
      );
    });
    pruneStableFeedPosts(postCache.current, activeIds);
    return next;
  }, [rows]);

  const {
    hasNextPage,
    hasPreviousPage,
    isFetchingNextPage,
    isFetchingPreviousPage,
    fetchNextPage,
    fetchPreviousPage,
    isError,
    refetch,
  } = query;
  const isWindowedBelowTop = windowed && hasPreviousPage;

  // TanStack clears invalidation on any successful page. A cursor read does
  // not reconcile the head, so leave it invalidated until a reader can do so.
  const pageWithDeferredRefresh = useCallback(
    async (fetchPage: typeof fetchNextPage) => {
      const state = queryClient.getQueryState(queryKey);
      const deferred = state?.isInvalidated && state.fetchStatus === 'idle';
      const result = await fetchPage({ cancelRefetch: false });
      if (deferred && result.isSuccess && scope === getSocialScope()) {
        await queryClient.invalidateQueries(
          { queryKey, exact: true },
          { cancelRefetch: false },
        );
      }
    },
    [queryClient, queryKey, scope],
  );

  const loadMore = useCallback(() => {
    if (active && hasNextPage && !isFetchingNextPage && !isError) {
      pageWithDeferredRefresh(fetchNextPage).catch(() => undefined);
    }
  }, [
    active,
    fetchNextPage,
    hasNextPage,
    isError,
    isFetchingNextPage,
    pageWithDeferredRefresh,
  ]);

  const loadPrevious = useCallback(() => {
    if (
      active &&
      isWindowedBelowTop &&
      !isFetchingPreviousPage &&
      !isFetchingNextPage &&
      !isError
    ) {
      pageWithDeferredRefresh(fetchPreviousPage).catch(() => undefined);
    }
  }, [
    active,
    fetchPreviousPage,
    isError,
    isFetchingNextPage,
    isFetchingPreviousPage,
    isWindowedBelowTop,
    pageWithDeferredRefresh,
  ]);

  const refresh = useCallback(async () => {
    if (!active || !request || scope !== getSocialScope()) {
      return;
    }
    if (!pages?.length) {
      await refetch({ cancelRefetch: false });
      return;
    }
    await queryClient.cancelQueries({ queryKey, exact: true });
    await queryClient.invalidateQueries({
      queryKey,
      exact: true,
      refetchType: 'none',
    });
    if (scope === getSocialScope()) {
      await queryClient
        .infiniteQuery(
          socialFeedOptions(request, pageSize, scope, {
            reset: true,
            windowed,
          }),
        )
        .catch(() => undefined);
    }
  }, [
    active,
    pageSize,
    pages?.length,
    queryClient,
    queryKey,
    refetch,
    request,
    scope,
    windowed,
  ]);

  const reconcile = useCallback(async () => {
    if (active && scope === getSocialScope()) {
      await refetch({ cancelRefetch: false });
    }
  }, [active, refetch, scope]);

  const live = useSocialFeedRealtime(
    {
      rows,
      dataUpdatedAt,
      refresh: reconcile,
      newest: !isWindowedBelowTop ? pages?.[0] : undefined,
      unavailable,
    },
    {
      realtimeScope,
      active: active && !unavailable,
      paused,
      // New posts go above the newest post, which is not loaded.
      nearTop: nearTop && !isWindowedBelowTop,
      holdNewPosts,
      filterPost,
      matchesItem,
      streamKey,
    },
  );
  const filteredPosts = useMemo(
    () => (filterPost ? posts.filter(filterPost) : posts),
    [filterPost, posts],
  );

  const hasRequest = Boolean(request);
  return {
    posts: !unavailable && live ? live.posts : filteredPosts,
    rows,
    isLoading: hasRequest && query.isLoading,
    isFetchingNextPage: hasRequest && isFetchingNextPage,
    hasNextPage: hasRequest && hasNextPage === true && !isError,
    loadMore,
    hasPreviousPage: hasRequest && isWindowedBelowTop && !isError,
    isFetchingPreviousPage: hasRequest && isFetchingPreviousPage,
    loadPrevious,
    error: hasRequest && isError ? 'Feed unavailable' : null,
    refresh,
    dataUpdatedAt,
    ...(live ? { realtime: live.realtime } : {}),
  };
};
