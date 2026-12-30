import { useCallback, useEffect, useReducer, useState } from 'react';
import { AppState } from 'react-native';
import { useCollectiblesPacks } from '#app/features/Collectibles/hooks/collectibles-api/useCollectiblesPacks';
import { useCollectiblesQueryOptions } from '#app/features/Collectibles/hooks/collectibles-api/useCollectiblesQueryOptions';
import { hashKey } from '@tanstack/react-query';
import { useNetworkTier } from '#app/hooks/useNetworkTier';
import { openingsFrom } from '#app/features/Collectibles/utils/packOpenings';
import { openedPacksQuery } from '#app/features/Collectibles/services/data-services/collectiblesQueryKeys';
import type {
  OpenedPack,
  RecentOpeningsRequest,
} from '#app/features/Collectibles/services/clients/CollectiblesApi.types';

export interface JustOpenedOptions {
  /** Only enable while the screen/section is visible. */
  enabled?: boolean;
  /** Freeze the display while continuing to poll and queue new openings. */
  pauseInsertion?: boolean;
  /** Maximum displayed AND queued openings. Default: 20. */
  listLimit?: number;
  /** Delay between snapshot reads in milliseconds. Default: 1000. */
  pollIntervalMs?: number;
  /** Minimum delay between insertions in milliseconds. Default: 1000. */
  insertIntervalMs?: number;
}

const justOpenedDefaults = {
  listLimit: 20,
  pollIntervalMs: 1_000,
  insertIntervalMs: 1_000,
} as const;

/**
 * Opening snapshots merged by event ID, newest first and bounded by limit.
 * The latest API observation replaces the previous one without merging server fields.
 *
 * @param previous - Openings already shown.
 * @param incoming - Newer openings.
 * @param limit - Maximum result size.
 * @returns The merged openings.
 */
const mergeOpenings = (
  previous: readonly OpenedPack[],
  incoming: readonly OpenedPack[],
  limit: number,
): OpenedPack[] => {
  const events = new Map(
    [...previous, ...incoming].map((opening) => [opening.packId, opening]),
  );
  return [...events.values()]
    .sort(
      (a, b) =>
        Date.parse(b.opening.occurredAt) - Date.parse(a.opening.occurredAt),
    )
    .slice(0, limit);
};

interface FeedState {
  key: string;
  data?: OpenedPack[];
  queue: OpenedPack[];
  /** Bounded latest snapshot IDs plus a watermark prevent replaying old wins. */
  seen: string[];
  newestAt: number;
}

type FeedAction =
  | {
      type: 'snapshot';
      key: string;
      openings: OpenedPack[];
      limit: number;
    }
  | { type: 'insert'; key: string; limit: number };

const initialFeed: FeedState = {
  key: '',
  queue: [],
  seen: [],
  newestAt: -Infinity,
};

const reduceFeed = (state: FeedState, action: FeedAction): FeedState => {
  if (action.type === 'insert') {
    if (state.key !== action.key || !state.queue.length) return state;
    const queue = state.queue.slice();
    const next = queue.pop();
    return {
      ...state,
      queue,
      data: mergeOpenings(state.data ?? [], next ? [next] : [], action.limit),
    };
  }
  const { key, openings, limit } = action;
  const newestAt = Math.max(
    state.key === key ? state.newestAt : -Infinity,
    ...openings.map((opening) => Date.parse(opening.opening.occurredAt)),
  );
  const seen = openings.map((opening) => opening.packId);
  // Populate an empty row even while insertion is paused. No card can shift.
  if (state.key !== key || !state.data?.length) {
    return {
      key,
      data: mergeOpenings([], openings, limit),
      queue: [],
      seen,
      newestAt,
    };
  }
  const known = new Set([
    ...state.seen,
    ...state.data.map(({ packId }) => packId),
    ...state.queue.map(({ packId }) => packId),
  ]);
  const incoming = openings.filter(
    ({ packId, opening }) =>
      !known.has(packId) && Date.parse(opening.occurredAt) >= state.newestAt,
  );
  return {
    ...state,
    data: state.data.slice(0, limit),
    queue: mergeOpenings(state.queue, incoming, limit),
    seen,
    newestAt,
  };
};

interface JustOpenedResult {
  data: OpenedPack[] | undefined;
  isPending: boolean;
  isRefetching: boolean;
  isError: boolean;
  isPaused: boolean;
  pendingCount: number;
  pause: () => void;
  resume: () => void;
  refresh: () => void;
}

/**
 * Public openings: REST polling and bounded presentation queue, owned by the
 * visible screen. Visits are short and already need an initial HTTP snapshot;
 * polling avoids a socket/auth lifecycle and an extra realtime dependency.
 * TanStack Query deduplicates reads, and the DataService owns server data. The
 * feed shows the first non-empty snapshot, then prepends one queued opening per
 * insert interval. The list and queue each retain at most `listLimit` openings.
 * A burst larger than the queue retains only its newest wins (not an indexer).
 *
 * `pause`/`resume` suspend insertions, never polling: wire them to scrolling away
 * from/back to the start. Disabled, locked, background and offline states stop both
 * clocks. Changing filters starts a separate feed; old responses cannot enter it.
 * The API sorts indexed openings by opening time, newest first.
 * Defaults are 20 items / 1000 ms poll / 1000 ms insert, overridable per view.
 *
 * @param filters - Indexed opening filters; omit packType to read every pack.
 * @param options - Visibility, list bound and independent polling/insertion delays.
 * @returns Bounded openings, query state and pause/resume/refresh actions.
 */
export const useJustOpened = (
  filters: RecentOpeningsRequest = {},
  options: JustOpenedOptions = {},
): JustOpenedResult => {
  const {
    enabled = true,
    pauseInsertion = false,
    listLimit = justOpenedDefaults.listLimit,
    pollIntervalMs = justOpenedDefaults.pollIntervalMs,
    insertIntervalMs = justOpenedDefaults.insertIntervalMs,
  } = options;
  for (const value of [listLimit, pollIntervalMs, insertIntervalMs]) {
    if (!Number.isSafeInteger(value) || value <= 0) {
      throw new RangeError(
        'Openings limits and intervals must be positive integers',
      );
    }
  }
  const networkTier = useNetworkTier();
  const [foreground, setForeground] = useState(
    AppState.currentState !== 'background' &&
      AppState.currentState !== 'inactive',
  );
  const [pausedKey, setPausedKey] = useState<string>();
  const { enabled: active } = useCollectiblesQueryOptions(
    enabled && foreground && networkTier !== 'NONE',
  );
  const request = {
    ...filters,
    limit: filters.limit ?? Math.min(listLimit, 100),
    sort: 'openedAt' as const,
    order: 'desc' as const,
  };
  const key = hashKey(openedPacksQuery(request).queryKey);
  const query = useCollectiblesPacks(request, {
    enabled: active,
    refetchInterval: pollIntervalMs,
  });
  const [feed, dispatch] = useReducer(reduceFeed, initialFeed);
  const isPaused = pauseInsertion || pausedKey === key;

  useEffect((): (() => void) | undefined => {
    const subscription = AppState.addEventListener('change', (status) => {
      setForeground(status === 'active');
    });
    return () => subscription.remove();
  }, []);

  useEffect((): void => {
    setPausedKey(undefined);
  }, [key]);

  useEffect((): void => {
    // On remount, wait for a fresh snapshot instead of queueing behind stale cached data.
    if (active && query.data && query.isFetchedAfterMount && !query.isError) {
      dispatch({
        type: 'snapshot',
        key,
        openings: openingsFrom(query.data),
        limit: listLimit,
      });
    }
  }, [
    active,
    key,
    query.data,
    query.isFetchedAfterMount,
    query.isError,
    listLimit,
  ]);

  useEffect((): (() => void) | undefined => {
    if (!active || isPaused) return undefined;
    const timer = setInterval(
      () => dispatch({ type: 'insert', key, limit: listLimit }),
      insertIntervalMs,
    );
    return () => clearInterval(timer);
  }, [active, isPaused, key, listLimit, insertIntervalMs]);

  const pause = useCallback(() => setPausedKey(key), [key]);
  const resume = useCallback(() => setPausedKey(undefined), []);
  const { refetch } = query;
  const refresh = useCallback(() => {
    if (active) refetch().catch(() => undefined);
  }, [active, refetch]);
  const data = feed.key === key ? feed.data : undefined;
  return {
    data,
    isPending: data === undefined && !query.isError,
    isRefetching: Boolean(data) && query.isFetching,
    isError: query.isError && !data?.length,
    isPaused,
    pendingCount: feed.key === key ? feed.queue.length : 0,
    pause,
    resume,
    refresh,
  };
};
