import {
  acquireSocialRealtime,
  observeRealtimeFeed,
  useSocialRealtimeActive,
  useSocialScope,
  type FeedWindow,
  type FeedItem as CoreFeedItem,
  type SocialFeedEvent,
  type SocialFeedRealtimeScope,
} from '#app/core/Social';
import { useQueryClient } from '@tanstack/react-query';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import type { SocialV1FeedPost, TraderFeedRow } from '../types';
import {
  confirmPendingPosts,
  usePendingPostPins,
} from '#app/components/Views/SocialLeaderboard/pendingPosts/pendingPostsStore';
import { toSocialFeedPosts } from '../utils/toSocialFeedPosts';
import {
  pruneStableFeedPosts,
  retainStableFeedPost,
  type StableFeedPostEntry,
} from './stableFeedPost';
import {
  createSocialFeedEntrances,
  type SocialFeedEntrances,
} from './socialFeedEntrances';
import {
  applyRealtimeEventToRow,
  countPendingNewPosts,
  getRowFeedItemId,
  getVisiblePendingNewCount,
  mergeRealtimeRows,
  pinRealtimeRows,
  SOCIAL_FEED_REVEAL_BATCH_SIZE,
  toRealtimeEventPost,
  type SocialFeedRow,
} from './feedRows';

export interface SocialFeedRealtimeState {
  /** New posts waiting behind the pill; 0 while they flow straight in. */
  pendingNewCount: number;
  /** Applies every held-back post at once. */
  revealPending: () => void;
  /** True while an update to this post is held back, so the shown copy is stale. */
  hasPendingUpdate: (feedItemId: string) => boolean;
  entrances: SocialFeedEntrances;
}

export interface UseSocialFeedRealtimeInput {
  /** Server rows, newest first. */
  rows: TraderFeedRow[];
  dataUpdatedAt: number | undefined;
  newest?: FeedWindow;
  unavailable?: boolean;
  /** Reloads the first server page. */
  refresh: () => Promise<void>;
}

export interface UseSocialFeedRealtimeOptions {
  /** `null` turns realtime off and passes nothing through. */
  realtimeScope: SocialFeedRealtimeScope | null;
  /** False while the feed is disabled (unfocused, offline, locked). */
  active: boolean;
  paused: boolean;
  nearTop: boolean;
  /** Holds new posts behind the pill even at the top. */
  holdNewPosts: boolean;
  filterPost?: (post: SocialV1FeedPost) => boolean;
  /**
   * Keeps posts the list does not show yet to the streamed request's slice,
   * since the channel carries its whole scope. Memoize it.
   */
  matchesItem?: ((item: CoreFeedItem) => boolean) | null;
  /**
   * Identifies the request being streamed. A change on the same channel drops
   * what the previous request streamed, then catches up.
   */
  streamKey?: string;
}

export interface UseSocialFeedRealtimeResult {
  /** Merged and filtered posts. Posts of socket rows carry `realtimeEventId`. */
  posts: SocialV1FeedPost[];
  realtime: SocialFeedRealtimeState;
}

/** The sort keys rows were shown at, for the request they were streamed for. */
interface RowPlacement {
  stream: string | null;
  placed: ReadonlyMap<string, number>;
}

const SOCIAL_FEED_REVEAL_INTERVAL_MS = 16;
const EMPTY_POSTS: SocialV1FeedPost[] = [];
const EMPTY_ROWS_BY_ID: ReadonlyMap<string, TraderFeedRow> = new Map();
const noop = () => undefined;

/**
 * Merges socket events into the server rows of `useSocialFeed`.
 *
 * New posts flow in at the top while the list sits there and is live, and are
 * held behind `pendingNewCount` otherwise. Updates to posts already shown apply
 * in place wherever the list is scrolled and whether or not it is paused.
 * Overflowing the realtime buffer, a reconnect,
 * or becoming active again schedules a catch-up refresh, run once the list is
 * at the top and live. Rows survive while inactive. A shown row keeps its
 * place; posts the list did not show yet only enter above it.
 */
export const useSocialFeedRealtime = (
  {
    rows,
    dataUpdatedAt,
    refresh,
    newest,
    unavailable,
  }: UseSocialFeedRealtimeInput,
  {
    realtimeScope,
    active,
    paused,
    nearTop,
    holdNewPosts,
    filterPost,
    matchesItem,
    streamKey = '',
  }: UseSocialFeedRealtimeOptions,
): UseSocialFeedRealtimeResult | null => {
  const scope = useSocialScope();
  const available = useSocialRealtimeActive();
  const isLive = realtimeScope !== null && active && available;
  const stream =
    realtimeScope === null
      ? null
      : `${scope.generation}:${realtimeScope}:${streamKey}`;
  const client = useQueryClient();
  const feed = useMemo(
    () =>
      observeRealtimeFeed<TraderFeedRow, SocialFeedRow>(client, scope, stream),
    [client, scope, stream],
  );
  const view = useSyncExternalStore(feed.subscribe, feed.getSnapshot);
  const pins = usePendingPostPins(scope);
  // The event may beat the POST acknowledgement. Reconcile on either change
  // without revealing a held row, moving its cursor, or consuming the pill.
  useEffect(() => {
    if (realtimeScope !== 'trending' || !pins.length || !view.pending.size)
      return;
    const ids = new Set(
      pins
        .filter((pin) => !pin.dismissedOn.trending)
        .map((pin) => pin.commentId),
    );
    const held: SocialV1FeedPost[] = [];
    for (const { event } of view.pending.values()) {
      const uid = event.data.authorComment?.uid;
      if (!uid || !ids.has(uid)) continue;
      const post = toRealtimeEventPost(event, dataUpdatedAt ?? Date.now());
      if (post && (!filterPost || filterPost(post))) held.push(post);
    }
    if (held.length) confirmPendingPosts(client, held, scope, 'trending');
  }, [
    client,
    dataUpdatedAt,
    filterPost,
    pins,
    realtimeScope,
    scope,
    view.pending,
  ]);
  const [drainVersion, setDrainVersion] = useState(0);
  const [revealRequested, setRevealRequested] = useState(false);
  const [catchUpVersion, setCatchUpVersion] = useState(0);
  const [entrances] = useState(createSocialFeedEntrances);
  const postCache = useRef(new Map<string, StableFeedPostEntry>());

  const serverRowsById = useMemo(
    () =>
      realtimeScope
        ? new Map(rows.map((row) => [getRowFeedItemId(row), row]))
        : EMPTY_ROWS_BY_ID,
    [realtimeScope, rows],
  );

  const serverRowsByIdRef = useRef(serverRowsById);
  serverRowsByIdRef.current = serverRowsById;
  const scopeRef = useRef(realtimeScope);
  scopeRef.current = realtimeScope;
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const nearTopRef = useRef(nearTop);
  nearTopRef.current = nearTop;
  const holdNewPostsRef = useRef(holdNewPosts);
  holdNewPostsRef.current = holdNewPosts;
  const filterPostRef = useRef(filterPost);
  filterPostRef.current = filterPost;
  const matchesItemRef = useRef(matchesItem);
  matchesItemRef.current = matchesItem;
  const dataUpdatedAtRef = useRef(dataUpdatedAt);
  dataUpdatedAtRef.current = dataUpdatedAt;

  const catchUpPendingRef = useRef(false);
  const refreshingRef = useRef(false);
  const markCatchUp = useCallback(() => {
    catchUpPendingRef.current = true;
    setCatchUpVersion((version) => version + 1);
  }, []);

  // Events the old filter rejected were dropped, so widening it needs the
  // server rows again.
  const previousFilterPostRef = useRef(filterPost);
  useEffect(() => {
    if (previousFilterPostRef.current === filterPost) {
      return;
    }
    previousFilterPostRef.current = filterPost;
    markCatchUp();
  }, [filterPost, markCatchUp]);

  const handleEvent = useCallback(
    (event: SocialFeedEvent, eventScope: SocialFeedRealtimeScope) => {
      if (eventScope !== scopeRef.current) {
        return;
      }
      const overflow = feed.receive(event, serverRowsByIdRef.current, {
        accept: (isNew) => {
          const matches = matchesItemRef.current;
          if (matches && !matches(event.data)) return false;
          const filter = filterPostRef.current;
          if (!isNew || !filter) return true;
          const post = toRealtimeEventPost(
            event,
            dataUpdatedAtRef.current ?? Date.now(),
          );
          return post !== null && filter(post);
        },
        deferNew:
          pausedRef.current || !nearTopRef.current || holdNewPostsRef.current,
        project: applyRealtimeEventToRow,
      });
      if (overflow) markCatchUp();
    },
    [feed, markCatchUp],
  );

  // Never transfer a deferred refresh across requests.
  const lastStreamRef = useRef<string | null>(null);
  useEffect(() => {
    if (lastStreamRef.current !== stream) {
      catchUpPendingRef.current = false;
      setRevealRequested(false);
      if (stream && dataUpdatedAtRef.current !== undefined) {
        markCatchUp();
      }
    }
    lastStreamRef.current = stream;
  }, [markCatchUp, stream]);

  useEffect(() => {
    if (!realtimeScope || !isLive) {
      return undefined;
    }
    let disposed = false;
    const release = acquireSocialRealtime(realtimeScope, {
      onEvent: (event, channel) => {
        if (!disposed) handleEvent(event, channel);
      },
      onReconnect: () => {
        if (!disposed && !refreshingRef.current) {
          markCatchUp();
        }
      },
    });
    return () => {
      disposed = true;
      release();
    };
  }, [isLive, handleEvent, markCatchUp, realtimeScope, scope]);

  // Coming back (focus, network, remount) with loaded rows: catch up on what
  // the socket missed. A first load without rows fetches on its own.
  const wasLiveRef = useRef(false);
  useEffect(() => {
    if (
      isLive &&
      !wasLiveRef.current &&
      dataUpdatedAtRef.current !== undefined
    ) {
      markCatchUp();
    }
    wasLiveRef.current = isLive;
  }, [isLive, markCatchUp]);

  useEffect(() => {
    if (
      !catchUpPendingRef.current ||
      !isLive ||
      paused ||
      !nearTop ||
      refreshingRef.current
    ) {
      return;
    }
    catchUpPendingRef.current = false;
    refreshingRef.current = true;
    refresh()
      .catch(noop)
      .finally(() => {
        refreshingRef.current = false;
        if (catchUpPendingRef.current) {
          setCatchUpVersion((version) => version + 1);
        }
      });
  }, [catchUpVersion, isLive, nearTop, paused, refresh]);

  useEffect(() => {
    feed.reconcile(serverRowsById, newest, unavailable);
  }, [feed, newest, serverRowsById, unavailable]);

  useEffect(() => {
    if (!isLive) {
      return undefined;
    }
    const canDrain = revealRequested || (!paused && nearTop);
    const drainNew = revealRequested || !holdNewPosts;
    const drainable = canDrain
      ? Array.from(feed.getSnapshot().pending.values()).filter(
          (held) => drainNew || !held.isNew,
        )
      : [];
    if (drainable.length === 0) {
      if (revealRequested) {
        setRevealRequested(false);
      }
      return undefined;
    }

    const batch = revealRequested
      ? drainable
      : drainable.slice(0, SOCIAL_FEED_REVEAL_BATCH_SIZE);
    // A reveal plays one entrance, on the newest new post.
    const animatedReveal = revealRequested
      ? batch.reduce<SocialFeedEvent | undefined>(
          (last, held) => (held.isNew ? held.event : last),
          undefined,
        )
      : undefined;
    const overflow = feed.releasePending(
      batch,
      serverRowsByIdRef.current,
      (server, event, previous, isNew) =>
        applyRealtimeEventToRow(
          server,
          event,
          previous,
          revealRequested ? event === animatedReveal : isNew,
        ),
    );
    if (overflow) markCatchUp();

    if (revealRequested) {
      setRevealRequested(false);
      return undefined;
    }
    if (drainable.length <= batch.length) {
      return undefined;
    }
    const nextBatchTimer = setTimeout(
      () => setDrainVersion((version) => version + 1),
      SOCIAL_FEED_REVEAL_INTERVAL_MS,
    );
    return () => clearTimeout(nextBatchTimer);
  }, [
    drainVersion,
    feed,
    holdNewPosts,
    markCatchUp,
    nearTop,
    paused,
    isLive,
    revealRequested,
  ]);

  // A played entrance only matters while its row stays in the realtime layer.
  useEffect(() => {
    const eventIds = new Set<string>();
    view.socketRows.forEach((row) => {
      if (row.realtimeEventId) {
        eventIds.add(row.realtimeEventId);
      }
    });
    view.revisedRows.forEach((row) => {
      if (row.realtimeEventId) {
        eventIds.add(row.realtimeEventId);
      }
    });
    entrances.retain(eventIds);
  }, [entrances, view.revisedRows, view.socketRows]);

  // Pinning is idempotent for the same rows, so a repeated render (strict
  // mode, a discarded concurrent render) recomputes the same placement.
  const placementRef = useRef<RowPlacement>({ stream, placed: new Map() });
  const mergedRows = useMemo(() => {
    if (!realtimeScope) {
      return [];
    }
    const merged = mergeRealtimeRows({
      serverRows: rows,
      socketRows: view.socketRows,
      revisedRows: view.revisedRows,
      pending: view.pending,
    });
    const previous = placementRef.current;
    const pinned = pinRealtimeRows(
      merged,
      previous.stream === stream ? previous.placed : new Map(),
      serverRowsById,
    );
    placementRef.current = { stream, placed: pinned.placed };
    return pinned.rows;
  }, [
    realtimeScope,
    rows,
    serverRowsById,
    stream,
    view.pending,
    view.revisedRows,
    view.socketRows,
  ]);

  const posts = useMemo(() => {
    if (!realtimeScope) {
      return EMPTY_POSTS;
    }
    const activeIds = new Set(mergedRows.map((row) => row.stableId));
    const nextPosts = mergedRows.map((row) =>
      retainStableFeedPost(
        postCache.current,
        row.stableId,
        row.core,
        row.realtimeEventId,
        () => {
          const [mappedPost] = toSocialFeedPosts([row]);
          // A refresh hands back new objects for rows that did not change, and
          // a new post object re-renders its whole row.
          return row.realtimeEventId
            ? { ...mappedPost, realtimeEventId: row.realtimeEventId }
            : mappedPost;
        },
      ),
    );
    pruneStableFeedPosts(postCache.current, activeIds);

    return filterPost ? nextPosts.filter(filterPost) : nextPosts;
  }, [filterPost, mergedRows, realtimeScope]);

  const pendingNewCount = useMemo(
    () =>
      countPendingNewPosts(
        view.pending,
        filterPost,
        dataUpdatedAt ?? Date.now(),
      ),
    [dataUpdatedAt, filterPost, view.pending],
  );
  const visiblePendingNewCount = getVisiblePendingNewCount(
    pendingNewCount,
    paused || holdNewPosts,
    nearTop,
    revealRequested,
  );

  const revealPending = useCallback(() => {
    setRevealRequested(true);
  }, []);

  const hasPendingUpdate = useCallback(
    (feedItemId: string) => feed.getSnapshot().pending.has(feedItemId),
    [feed],
  );

  const realtime = useMemo<SocialFeedRealtimeState>(
    () => ({
      pendingNewCount: visiblePendingNewCount,
      revealPending,
      hasPendingUpdate,
      entrances,
    }),
    [entrances, hasPendingUpdate, revealPending, visiblePendingNewCount],
  );

  return realtimeScope ? { posts, realtime } : null;
};
