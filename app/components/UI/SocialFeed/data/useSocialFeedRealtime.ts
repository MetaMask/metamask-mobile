import {
  acquireSocialRealtime,
  cachePolicy,
  feedWindowContains,
  foldRealtimeRows,
  rememberEvictedRevision,
  rememberWindowEvictedRevisions,
  SOCIAL_FEED_REALTIME_BUFFER_SIZE,
  SOCIAL_FEED_REVEAL_BATCH_SIZE,
  SOCIAL_FEED_REVEAL_INTERVAL_MS,
  useSocialRealtimeActive,
  useSocialScope,
  type PendingRealtimeEvent,
  type FeedWindow,
  type FeedItem as CoreFeedItem,
  type SocialFeedEvent,
  type SocialFeedRealtimeScope,
} from '#app/core/Social';
import { QueryObserver, useQueryClient } from '@tanstack/react-query';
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

interface RealtimeStore {
  reconciledAt?: number;
  /** Posts known only from the socket, newest first. */
  socketRows: SocialFeedRow[];
  /** Socket revisions of server-loaded posts, by feed item id. */
  revisedRows: Map<string, SocialFeedRow>;
  /** Held-back events, by feed item id, in arrival order. */
  pending: Map<string, PendingRealtimeEvent>;
  /** Socket-only posts dropped from the list, with their last revision. */
  evicted: Map<string, number>;
}

/** The sort keys rows were shown at, for the request they were streamed for. */
interface RowPlacement {
  stream: string | null;
  placed: ReadonlyMap<string, number>;
}

const createStore = (): RealtimeStore => ({
  socketRows: [],
  revisedRows: new Map(),
  pending: new Map(),
  evicted: new Map(),
});

const EMPTY_POSTS: SocialV1FeedPost[] = [];
const EMPTY_VIEW = createStore();
const EMPTY_ROWS_BY_ID: ReadonlyMap<string, TraderFeedRow> = new Map();
const noop = () => undefined;

/**
 * Merges socket events into the server rows of `useSocialFeed`.
 *
 * New posts flow in at the top while the list sits there and is live, and are
 * held behind `pendingNewCount` otherwise. Updates to posts already shown apply
 * in place wherever the list is scrolled and whether or not it is paused.
 * Socket-only posts are capped at
 * {@link SOCIAL_FEED_REALTIME_BUFFER_SIZE}; going over the cap, a reconnect,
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
    realtimeScope === null ? null : `${scope[1]}:${realtimeScope}:${streamKey}`;
  const client = useQueryClient();
  // Observe synchronously so a batch of events folds against the latest
  // revision, not the previous render. No socket write touches HTTP freshness.
  const observer = useMemo(
    () =>
      stream
        ? new QueryObserver<RealtimeStore>(client, {
            queryKey: [...scope, 'feedRealtime', stream],
            ...cachePolicy.feed,
            enabled: false,
            structuralSharing: false,
            initialData: createStore,
          })
        : undefined,
    [client, scope, stream],
  );
  const subscribe = useCallback(
    (notify: () => void) => observer?.subscribe(notify) ?? noop,
    [observer],
  );
  const snapshot = useCallback(
    () => observer?.getCurrentQuery().state.data ?? EMPTY_VIEW,
    [observer],
  );
  const view = useSyncExternalStore(subscribe, snapshot);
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
  const draft = useCallback((): RealtimeStore => {
    const current = snapshot();
    return {
      ...current,
      pending: new Map(current.pending),
      evicted: new Map(current.evicted),
    };
  }, [snapshot]);
  const publish = useCallback(
    (store: RealtimeStore) => {
      if (observer) observer.getCurrentQuery().setData(store, { manual: true });
    },
    [observer],
  );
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

  /** Applies one event to the store. Returns whether the rows changed. */
  const applyEvent = useCallback(
    (
      store: RealtimeStore,
      event: SocialFeedEvent,
      animate: boolean,
    ): boolean => {
      const { feedItemId } = event;
      const serverRow = serverRowsByIdRef.current.get(feedItemId);

      if (serverRow) {
        store.evicted.delete(feedItemId);
        const previous = store.revisedRows.get(feedItemId);
        const knownRevision = Math.max(
          previous?.revision ?? -1,
          serverRow.core.revision ?? -1,
        );
        if (knownRevision >= event.revision) {
          return false;
        }
        const next = applyRealtimeEventToRow(
          serverRow,
          event,
          previous,
          animate,
        );
        if (!next) {
          return false;
        }
        store.revisedRows = new Map(store.revisedRows).set(feedItemId, next);
        return true;
      }

      const socketIndex = store.socketRows.findIndex(
        (row) => row.feedItemId === feedItemId,
      );
      if (socketIndex >= 0) {
        const previous = store.socketRows[socketIndex];
        if (
          previous.revision !== undefined &&
          previous.revision >= event.revision
        ) {
          return false;
        }
        const next = applyRealtimeEventToRow(
          undefined,
          event,
          previous,
          animate,
        );
        if (!next) {
          return false;
        }
        store.socketRows = store.socketRows.map((row, index) =>
          index === socketIndex ? next : row,
        );
        return true;
      }

      if (store.evicted.has(feedItemId)) {
        rememberEvictedRevision(store.evicted, feedItemId, event.revision);
        return false;
      }

      const next = applyRealtimeEventToRow(
        undefined,
        event,
        undefined,
        animate,
      );
      if (!next) {
        return false;
      }
      const socketRows = [next, ...store.socketRows];
      if (socketRows.length > SOCIAL_FEED_REALTIME_BUFFER_SIZE) {
        socketRows
          .slice(SOCIAL_FEED_REALTIME_BUFFER_SIZE)
          .forEach((dropped) => {
            if (dropped.revision !== undefined) {
              rememberEvictedRevision(
                store.evicted,
                dropped.feedItemId,
                dropped.revision,
              );
            }
          });
        markCatchUp();
      }
      store.socketRows = socketRows.slice(0, SOCIAL_FEED_REALTIME_BUFFER_SIZE);
      return true;
    },
    [markCatchUp],
  );

  const queuePending = useCallback(
    (store: RealtimeStore, event: SocialFeedEvent, isNew: boolean) => {
      const { pending } = store;
      const previous = pending.get(event.feedItemId);
      if (previous && previous.event.revision >= event.revision) {
        return;
      }
      pending.set(event.feedItemId, {
        event,
        isNew: previous?.isNew === true || isNew,
      });

      const newIds = Array.from(pending.entries())
        .filter(([, held]) => held.isNew)
        .map(([feedItemId]) => feedItemId);
      const overflow = newIds.length - SOCIAL_FEED_REALTIME_BUFFER_SIZE;
      if (overflow > 0) {
        newIds.slice(0, overflow).forEach((feedItemId) => {
          rememberEvictedRevision(
            store.evicted,
            feedItemId,
            pending.get(feedItemId)?.event.revision ?? 0,
          );
          pending.delete(feedItemId);
        });
        markCatchUp();
      }
      publish(store);
    },
    [markCatchUp, publish],
  );

  const handleEvent = useCallback(
    (event: SocialFeedEvent, eventScope: SocialFeedRealtimeScope) => {
      if (eventScope !== scopeRef.current) {
        return;
      }
      const store = draft();
      const { feedItemId } = event;
      const isKnown =
        serverRowsByIdRef.current.has(feedItemId) ||
        store.socketRows.some((row) => row.feedItemId === feedItemId);

      if (!isKnown && store.evicted.has(feedItemId)) {
        rememberEvictedRevision(store.evicted, feedItemId, event.revision);
        publish(store);
        return;
      }

      const matches = matchesItemRef.current;
      if (matches && !matches(event.data)) {
        return;
      }

      const filter = filterPostRef.current;
      if (!isKnown && filter) {
        const post = toRealtimeEventPost(
          event,
          dataUpdatedAtRef.current ?? Date.now(),
        );
        if (!post || !filter(post)) {
          return;
        }
      }

      // Only a post the list does not show yet waits: a post still held as new
      // stays behind the pill even once its server copy loads.
      const isNew = !isKnown || store.pending.get(feedItemId)?.isNew === true;
      if (
        isNew &&
        (pausedRef.current || !nearTopRef.current || holdNewPostsRef.current)
      ) {
        queuePending(store, event, !isKnown);
        return;
      }

      if (applyEvent(store, event, !isKnown)) {
        publish(store);
      }
    },
    [applyEvent, draft, publish, queuePending],
  );

  // Never transfer eviction metadata or a deferred refresh across requests.
  const lastStreamRef = useRef<string | null>(null);
  const previousServerRowsByIdRef = useRef<ReadonlyMap<string, number>>(
    new Map(),
  );
  useEffect(() => {
    if (lastStreamRef.current !== stream) {
      previousServerRowsByIdRef.current = new Map();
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
    if (!realtimeScope) {
      previousServerRowsByIdRef.current = new Map();
      return;
    }
    if (unavailable) {
      publish(createStore());
      return;
    }
    const store = draft();
    // Remember rows dropped from the loaded server window (e.g. by `maxPages`)
    // so later realtime updates for them are ignored instead of being queued as
    // brand-new posts behind the pill. Newest-first maps are reversed inside
    // `rememberWindowEvictedRevisions` so the ledger keeps the newest live posts.
    const droppedFromWindow: { feedItemId: string; revision: number }[] = [];
    previousServerRowsByIdRef.current.forEach((revision, feedItemId) => {
      if (!serverRowsById.has(feedItemId)) {
        droppedFromWindow.push({
          feedItemId,
          revision: store.revisedRows.get(feedItemId)?.revision ?? revision,
        });
        store.pending.delete(feedItemId);
      }
    });
    rememberWindowEvictedRevisions(store.evicted, droppedFromWindow);
    previousServerRowsByIdRef.current = new Map(
      Array.from(serverRowsById, ([id, row]) => [id, row.core.revision ?? 0]),
    );

    const priorSize = store.evicted.size;
    serverRowsById.forEach((_row, feedItemId) =>
      store.evicted.delete(feedItemId),
    );
    // An HTTP window is authoritative only between its returned boundaries.
    // Newer events and posts pushed beyond page one remain eligible.
    const freshWindow = newest && newest.reconciledAt !== store.reconciledAt;
    if (freshWindow) {
      store.reconciledAt = newest.reconciledAt;
      const covered = feedWindowContains(newest);
      const excluded = (id: string, timestamp: number, revision: number) => {
        if (serverRowsById.has(id) || !covered(timestamp)) return false;
        rememberEvictedRevision(store.evicted, id, revision);
        return true;
      };
      store.socketRows = store.socketRows.filter(
        (row) =>
          !excluded(row.feedItemId, row.sortTimestamp, row.revision ?? 0),
      );
      store.pending.forEach(({ event }, id) => {
        if (excluded(id, Date.parse(event.occurredAt), event.revision))
          store.pending.delete(id);
      });
    }
    const folded = foldRealtimeRows(
      store.socketRows,
      store.revisedRows,
      serverRowsById,
    );
    if (
      !folded.changed &&
      !freshWindow &&
      !droppedFromWindow.length &&
      priorSize === store.evicted.size
    ) {
      return;
    }
    store.socketRows = folded.socketRows;
    store.revisedRows = folded.revisedRows;
    publish(store);
  }, [draft, newest, publish, realtimeScope, serverRowsById, unavailable]);

  useEffect(() => {
    const store = draft();
    const { pending } = store;
    if (!isLive) {
      return undefined;
    }
    const canDrain = revealRequested || (!paused && nearTop);
    const drainNew = revealRequested || !holdNewPosts;
    const drainable = canDrain
      ? Array.from(pending.entries()).filter(
          ([, held]) => drainNew || !held.isNew,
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
    const animatedRevealIndex = revealRequested
      ? batch.reduce(
          (lastIndex, [, held], index) => (held.isNew ? index : lastIndex),
          -1,
        )
      : -1;
    batch.forEach(([feedItemId, held], index) => {
      applyEvent(
        store,
        held.event,
        revealRequested ? index === animatedRevealIndex : held.isNew,
      );
      pending.delete(feedItemId);
    });

    if (revealRequested) {
      publish(store);
      setRevealRequested(false);
      return undefined;
    }
    publish(store);
    if (drainable.length <= batch.length) {
      return undefined;
    }
    const nextBatchTimer = setTimeout(
      () => setDrainVersion((version) => version + 1),
      SOCIAL_FEED_REVEAL_INTERVAL_MS,
    );
    return () => clearTimeout(nextBatchTimer);
  }, [
    applyEvent,
    draft,
    drainVersion,
    holdNewPosts,
    nearTop,
    paused,
    publish,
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
    (feedItemId: string) => snapshot().pending.has(feedItemId),
    [snapshot],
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
