import type {
  FeedItem as CoreFeedItem,
  SocialFeedEvent,
  SocialFeedRealtimeScope,
} from '@metamask/social-controllers';
import {
  startTransition,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import Engine from '../../../../core/Engine';
import type { SocialV1FeedPost, TraderFeedRow } from '../types';
import { toSocialFeedPosts } from '../utils/toSocialFeedPosts';
import {
  pruneStableFeedPosts,
  retainStableFeedPost,
  retainStableFeedPosts,
  type StableFeedPostEntry,
} from './stableFeedPost';
import {
  createSocialFeedEntrances,
  type SocialFeedEntrances,
} from './socialFeedEntrances';
import { acquireSocialRealtime } from './socialRealtimeLease';
import {
  SOCIAL_FEED_REALTIME_BUFFER_SIZE,
  SOCIAL_FEED_REVEAL_BATCH_SIZE,
  SOCIAL_FEED_REVEAL_INTERVAL_MS,
  applyRealtimeEventToRow,
  countPendingNewPosts,
  foldRealtimeRows,
  getRowFeedItemId,
  getVisiblePendingNewCount,
  mergeRealtimeRows,
  pinRealtimeRows,
  rememberEvictedRevision,
  rememberWindowEvictedRevisions,
  toRealtimeEventPost,
  type PendingRealtimeEvent,
  type SocialFeedRow,
} from './socialFeedRealtime';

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
   * since the channel carries its whole scope. Posts already shown take every
   * revision. Memoize it.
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
  /** Posts known only from the socket, newest first. */
  socketRows: SocialFeedRow[];
  /** Socket revisions of server-loaded posts, by feed item id. */
  revisedRows: Map<string, SocialFeedRow>;
  /** Held-back events, by feed item id, in arrival order. Never mutated. */
  pending: Map<string, PendingRealtimeEvent>;
  /** Socket-only posts dropped from the list, with their last revision. */
  evicted: Map<string, number>;
}

type RealtimeView = Omit<RealtimeStore, 'evicted'> & {
  /** The request the rows were streamed for. */
  stream: string | null;
};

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
const EMPTY_VIEW: RealtimeView = {
  socketRows: [],
  revisedRows: new Map(),
  pending: new Map(),
  stream: null,
};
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
  { rows, dataUpdatedAt, refresh }: UseSocialFeedRealtimeInput,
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
  const isLive = realtimeScope !== null && active;
  const stream =
    realtimeScope === null ? null : `${realtimeScope}:${streamKey}`;
  const streamRef = useRef(stream);
  streamRef.current = stream;
  const storeRef = useRef<RealtimeStore>(createStore());
  const [publishedView, setView] = useState<RealtimeView>(() => ({
    socketRows: [],
    revisedRows: new Map(),
    pending: new Map(),
    stream,
  }));
  // The store resets after the render that changes the request, so that
  // render must not show what was streamed for the previous one.
  const view = publishedView.stream === stream ? publishedView : EMPTY_VIEW;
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

  const publish = useCallback(() => {
    const { socketRows, revisedRows, pending } = storeRef.current;
    setView({
      socketRows,
      revisedRows,
      pending,
      stream: streamRef.current,
    });
  }, []);

  const catchUpPendingRef = useRef(false);
  const refreshingRef = useRef(false);
  const markCatchUp = useCallback(() => {
    if (catchUpPendingRef.current) {
      return;
    }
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
    (event: SocialFeedEvent, animate: boolean): boolean => {
      const store = storeRef.current;
      const { feedItemId } = event;
      const serverRow = serverRowsByIdRef.current.get(feedItemId);

      if (serverRow) {
        store.evicted.delete(feedItemId);
        const previous = store.revisedRows.get(feedItemId);
        const knownRevision = previous?.revision ?? serverRow.core.revision;
        if (knownRevision !== undefined && knownRevision >= event.revision) {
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

  const pendingNewCountRef = useRef(0);
  const queuePending = useCallback(
    (event: SocialFeedEvent, isNew: boolean) => {
      const store = storeRef.current;
      const previous = store.pending.get(event.feedItemId);
      if (previous && previous.event.revision >= event.revision) {
        return;
      }
      const pending = new Map(store.pending);
      pending.set(event.feedItemId, {
        event,
        isNew: previous?.isNew === true || isNew,
      });

      const newIds = Array.from(pending.entries())
        .filter(([, held]) => held.isNew)
        .map(([feedItemId]) => feedItemId);
      const overflow = newIds.length - SOCIAL_FEED_REALTIME_BUFFER_SIZE;
      if (overflow > 0) {
        newIds
          .slice(0, overflow)
          .forEach((feedItemId) => pending.delete(feedItemId));
        markCatchUp();
      }
      store.pending = pending;

      // The list does not show a held post, so only the pill can change.
      const pendingNewCount = countPendingNewPosts(
        pending,
        filterPostRef.current,
        dataUpdatedAtRef.current ?? Date.now(),
      );
      if (pendingNewCount !== pendingNewCountRef.current) {
        publish();
      }
    },
    [markCatchUp, publish],
  );

  const handleEvent = useCallback(
    (event: SocialFeedEvent, eventScope: SocialFeedRealtimeScope) => {
      if (eventScope !== scopeRef.current) {
        return;
      }
      const store = storeRef.current;
      const { feedItemId } = event;
      const isKnown =
        serverRowsByIdRef.current.has(feedItemId) ||
        store.socketRows.some((row) => row.feedItemId === feedItemId);

      if (!isKnown && store.evicted.has(feedItemId)) {
        rememberEvictedRevision(store.evicted, feedItemId, event.revision);
        return;
      }

      const matches = matchesItemRef.current;
      if (!isKnown && matches && !matches(event.data)) {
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
        queuePending(event, !isKnown);
        return;
      }

      if (applyEvent(event, !isKnown)) {
        publish();
      }
    },
    [applyEvent, publish, queuePending],
  );

  // Socket rows and held events belong to the request that streamed them. A
  // cached page of the next request is never stale-refetched while streaming,
  // so it catches up on what the socket brought while it was not shown.
  const lastStreamRef = useRef<string | null>(null);
  const previousServerRowsByIdRef =
    useRef<ReadonlyMap<string, TraderFeedRow>>(EMPTY_ROWS_BY_ID);
  useEffect(() => {
    if (stream === null) {
      return;
    }
    if (lastStreamRef.current !== null && lastStreamRef.current !== stream) {
      storeRef.current = createStore();
      previousServerRowsByIdRef.current = EMPTY_ROWS_BY_ID;
      publish();
      if (dataUpdatedAtRef.current !== undefined) {
        markCatchUp();
      }
    }
    lastStreamRef.current = stream;
  }, [markCatchUp, publish, stream]);

  useEffect(() => {
    if (!realtimeScope || !active) {
      return undefined;
    }
    const realtimeService = Engine.context.SocialRealtimeService;
    if (!realtimeService) {
      return undefined;
    }

    const removeListener = realtimeService.addListener(handleEvent);
    const removeReconnectListener =
      realtimeService.addReconnectListener(markCatchUp);
    const release = acquireSocialRealtime(realtimeScope);
    return () => {
      removeListener();
      removeReconnectListener();
      release();
    };
  }, [active, handleEvent, markCatchUp, realtimeScope]);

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
      previousServerRowsByIdRef.current = EMPTY_ROWS_BY_ID;
      return;
    }
    const store = storeRef.current;
    // Remember rows dropped from the loaded server window (e.g. by `maxPages`)
    // so later realtime updates for them are ignored instead of being queued as
    // brand-new posts behind the pill. Newest-first maps are reversed inside
    // `rememberWindowEvictedRevisions` so the ledger keeps the newest live posts.
    const droppedFromWindow: { feedItemId: string; revision: number }[] = [];
    previousServerRowsByIdRef.current.forEach((row, feedItemId) => {
      if (!serverRowsById.has(feedItemId)) {
        droppedFromWindow.push({
          feedItemId,
          revision:
            store.revisedRows.get(feedItemId)?.revision ??
            row.core.revision ??
            0,
        });
      }
    });
    rememberWindowEvictedRevisions(store.evicted, droppedFromWindow);
    previousServerRowsByIdRef.current = serverRowsById;

    serverRowsById.forEach((_row, feedItemId) =>
      store.evicted.delete(feedItemId),
    );
    const folded = foldRealtimeRows(
      store.socketRows,
      store.revisedRows,
      serverRowsById,
    );
    if (!folded.changed) {
      return;
    }
    store.socketRows = folded.socketRows;
    store.revisedRows = folded.revisedRows;
    publish();
  }, [publish, realtimeScope, serverRowsById]);

  useEffect(() => {
    if (!realtimeScope) {
      return undefined;
    }
    const pending = new Map(storeRef.current.pending);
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
        held.event,
        revealRequested ? index === animatedRevealIndex : held.isNew,
      );
      pending.delete(feedItemId);
    });
    storeRef.current.pending = pending;

    if (revealRequested) {
      // Both updates share the transition: clearing the request before the
      // view lands would count the revealed posts behind the pill again.
      startTransition(() => {
        publish();
        setRevealRequested(false);
      });
      return undefined;
    }
    publish();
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
    drainVersion,
    holdNewPosts,
    nearTop,
    paused,
    publish,
    realtimeScope,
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

  // Held events that leave the pill unchanged are not published, so a render
  // for another reason reads them from the store.
  const heldPending =
    view === publishedView ? storeRef.current.pending : view.pending;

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
      pending: heldPending,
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
    heldPending,
    realtimeScope,
    rows,
    serverRowsById,
    stream,
    view.revisedRows,
    view.socketRows,
  ]);

  const postsRef = useRef(EMPTY_POSTS);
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

    // A new array re-renders the whole list, even with the same posts in it.
    postsRef.current = retainStableFeedPosts(
      postsRef.current,
      filterPost ? nextPosts.filter(filterPost) : nextPosts,
    );
    return postsRef.current;
  }, [filterPost, mergedRows, realtimeScope]);

  const pendingNewCount = useMemo(
    () =>
      countPendingNewPosts(
        heldPending,
        filterPost,
        dataUpdatedAt ?? Date.now(),
      ),
    [dataUpdatedAt, filterPost, heldPending],
  );
  pendingNewCountRef.current = pendingNewCount;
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
    (feedItemId: string) => storeRef.current.pending.has(feedItemId),
    [],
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
