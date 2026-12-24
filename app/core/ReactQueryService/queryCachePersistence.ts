import type { Query, QueryClient, QueryKey } from '@tanstack/react-query';

import StorageWrapper from '../../store/storage-wrapper';
import Logger from '../../util/Logger';

export const QUERY_CACHE_STORAGE_KEY = '@MetaMask:reactQueryCache';
export const QUERY_CACHE_VERSION = 1;
export const QUERY_CACHE_TTL_MS = 1000 * 60 * 60 * 24;
const CLOCK_SKEW_TOLERANCE_MS = 1000 * 60 * 5;

/**
 * Opt-in persistence metadata attached to `useQuery({ meta: ... })`.
 * Any query with `persist: true` is written to on-device storage and restored
 * synchronously at startup before surfaces mount.
 */
export interface PersistedQueryMeta {
  persist?: boolean;
  /**
   * Optional sanitizer/validator applied before writing. Return `undefined` to
   * reject malformed data instead of persisting it.
   */
  persistTransform?: (data: unknown) => unknown;
  /**
   * Optional `mutationKey` prefix. While any matching mutation is in flight,
   * persistence keeps the query's last confirmed snapshot instead of writing
   * speculative optimistic data.
   */
  persistHoldMutationKey?: QueryKey;
}

interface StoredQueryCacheEntry {
  queryKey: QueryKey;
  data: unknown;
  updatedAt: number;
}

interface QueryCacheDocument {
  version: number;
  entries: StoredQueryCacheEntry[];
}

export interface QueryCacheStorage {
  read(): string | null;
  write(value: string): void;
  remove(): void;
}

const defaultStorage: QueryCacheStorage = {
  read: () => StorageWrapper.getItemSync(QUERY_CACHE_STORAGE_KEY),
  write: (value) => {
    Promise.resolve(
      StorageWrapper.setItem(QUERY_CACHE_STORAGE_KEY, value, {
        emitEvent: false,
      }),
    ).catch(() => undefined);
  },
  remove: () => {
    Promise.resolve(StorageWrapper.removeItem(QUERY_CACHE_STORAGE_KEY)).catch(
      () => undefined,
    );
  },
};

const log = (message: string, ...args: unknown[]): void => {
  Logger.log(message, ...args);
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

const getPersistedMeta = (
  query: Query<unknown, Error, unknown, QueryKey>,
): PersistedQueryMeta | undefined => query.meta;

const isStoredEntry = (value: unknown): value is StoredQueryCacheEntry =>
  isObject(value) &&
  Array.isArray(value.queryKey) &&
  value.queryKey.length > 0 &&
  value.data !== undefined &&
  value.data !== null &&
  isFiniteNumber(value.updatedAt);

const parseDocument = (raw: string | null): StoredQueryCacheEntry[] => {
  if (!raw) {
    return [];
  }
  try {
    const parsed = JSON.parse(raw) as Partial<QueryCacheDocument>;
    if (parsed.version !== QUERY_CACHE_VERSION) {
      return [];
    }
    return Array.isArray(parsed.entries)
      ? parsed.entries.filter(isStoredEntry)
      : [];
  } catch {
    return [];
  }
};

export interface QueryCachePersistenceOptions {
  storage?: QueryCacheStorage;
  now?: () => number;
  logger?: (message: string, ...args: unknown[]) => void;
}

export interface QueryCachePersistence {
  hydrate(queryClient: QueryClient): void;
  start(queryClient: QueryClient): void;
  stop(): void;
  /** Full app-wide clear. Only for wallet reset, where every cache is stale. */
  clear(queryClient: QueryClient): void;
  /** Removes only persisted queries and the disk document (e.g. logout). */
  purge(queryClient: QueryClient): void;
}

export const createQueryCachePersistence = ({
  storage = defaultStorage,
  now = Date.now,
  logger = log,
}: QueryCachePersistenceOptions = {}): QueryCachePersistence => {
  let unsubscribeQueryCache: (() => void) | undefined;
  let unsubscribeMutationCache: (() => void) | undefined;
  let scheduled = false;
  let generation = 0;
  let lastWrittenPayload: string | null = null;
  let hasHeldMutation = false;
  // Last confirmed snapshot per query key hash, so a held or temporarily
  // unconfirmed key preserves its confirmed disk copy without blocking siblings.
  const persistedEntries = new Map<string, StoredQueryCacheEntry>();

  const isFresh = (updatedAt: number): boolean => {
    if (!(updatedAt > 0)) {
      return false;
    }
    const age = now() - updatedAt;
    return age >= -CLOCK_SKEW_TOLERANCE_MS && age < QUERY_CACHE_TTL_MS;
  };

  const resetSession = (): void => {
    generation += 1;
    hasHeldMutation = false;
    persistedEntries.clear();
    lastWrittenPayload = null;
  };

  const isPersistableQuery = (
    query: Query<unknown, Error, unknown, QueryKey>,
  ): boolean => getPersistedMeta(query)?.persist === true;

  const isHeldByMutation = (
    queryClient: QueryClient,
    meta: PersistedQueryMeta | undefined,
  ): boolean => {
    if (!meta?.persistHoldMutationKey) {
      return false;
    }
    return (
      queryClient.isMutating({ mutationKey: meta.persistHoldMutationKey }) > 0
    );
  };

  const collectEntries = (
    queryClient: QueryClient,
  ): {
    entries: StoredQueryCacheEntry[];
    skippedUnconfirmed: boolean;
  } => {
    const entries: StoredQueryCacheEntry[] = [];
    let skippedUnconfirmed = false;
    hasHeldMutation = false;

    const keepPreviousSnapshot = (hash: string): void => {
      const previous = persistedEntries.get(hash);
      if (previous) {
        entries.push(previous);
      } else {
        skippedUnconfirmed = true;
      }
    };

    for (const query of queryClient.getQueryCache().getAll()) {
      const hash = JSON.stringify(query.queryKey);
      const meta = getPersistedMeta(query);
      if (meta?.persist !== true) {
        // A hydrated entry whose observer hasn't mounted yet has no `meta`;
        // keep its confirmed snapshot until the query mounts or expires.
        if (persistedEntries.has(hash)) {
          keepPreviousSnapshot(hash);
        }
        continue;
      }

      if (isHeldByMutation(queryClient, meta)) {
        hasHeldMutation = true;
        keepPreviousSnapshot(hash);
        continue;
      }
      if (query.state.data === undefined) {
        continue;
      }
      // Never invent freshness. A zero timestamp means no confirmed read has
      // been recorded for this query yet, so it is not a persistable snapshot.
      if (!(query.state.dataUpdatedAt > 0)) {
        keepPreviousSnapshot(hash);
        continue;
      }
      const data = meta.persistTransform
        ? meta.persistTransform(query.state.data)
        : query.state.data;
      if (data === undefined) {
        keepPreviousSnapshot(hash);
        continue;
      }
      entries.push({
        queryKey: query.queryKey,
        data,
        updatedAt: query.state.dataUpdatedAt,
      });
    }

    return { entries, skippedUnconfirmed };
  };

  const write = (queryClient: QueryClient, writeGeneration: number): void => {
    scheduled = false;
    if (!unsubscribeQueryCache || writeGeneration !== generation) {
      return;
    }
    const { entries, skippedUnconfirmed } = collectEntries(queryClient);
    const freshEntries = entries.filter((entry) => isFresh(entry.updatedAt));
    if (!freshEntries.length) {
      if (skippedUnconfirmed) {
        return;
      }
      persistedEntries.clear();
      lastWrittenPayload = null;
      storage.remove();
      return;
    }
    const payload: QueryCacheDocument = {
      version: QUERY_CACHE_VERSION,
      entries: freshEntries,
    };
    let serialized: string;
    try {
      serialized = JSON.stringify(payload);
    } catch {
      return;
    }
    if (serialized === lastWrittenPayload) {
      return;
    }
    try {
      storage.write(serialized);
    } catch {
      return;
    }
    lastWrittenPayload = serialized;
    persistedEntries.clear();
    for (const entry of freshEntries) {
      persistedEntries.set(JSON.stringify(entry.queryKey), entry);
    }
    logger(`[query-cache-persistence] write entries=${freshEntries.length}`);
  };

  const scheduleWrite = (queryClient: QueryClient): void => {
    if (scheduled) {
      return;
    }
    scheduled = true;
    const scheduledGeneration = generation;
    Promise.resolve()
      .then(() => write(queryClient, scheduledGeneration))
      .catch(() => undefined);
  };

  return {
    hydrate(queryClient) {
      let raw: string | null = null;
      try {
        raw = storage.read();
      } catch {
        return;
      }
      let restored = 0;
      for (const entry of parseDocument(raw)) {
        if (!isFresh(entry.updatedAt)) {
          continue;
        }
        if (queryClient.getQueryData(entry.queryKey) !== undefined) {
          continue;
        }
        // Keep the real read time: the entry must not look newer than it is,
        // and a later write must not renew its 24h lifetime.
        queryClient.setQueryData(entry.queryKey, entry.data, {
          updatedAt: entry.updatedAt,
        });
        persistedEntries.set(JSON.stringify(entry.queryKey), entry);
        // Render cached rows immediately, then let the next enabled observer
        // refresh them. No refetch here: hydration runs before mount.
        void queryClient.invalidateQueries({
          queryKey: entry.queryKey,
          exact: true,
          refetchType: 'none',
        });
        restored += 1;
      }
      logger(`[query-cache-persistence] hydrated count=${restored}`);
    },
    start(queryClient) {
      if (unsubscribeQueryCache) {
        return;
      }
      unsubscribeQueryCache = queryClient.getQueryCache().subscribe((event) => {
        if (
          event.type === 'updated' &&
          (event.action.type === 'success' ||
            event.action.type === 'setState') &&
          isPersistableQuery(event.query) &&
          event.query.state.data !== undefined
        ) {
          scheduleWrite(queryClient);
        }
      });
      unsubscribeMutationCache = queryClient
        .getMutationCache()
        .subscribe((event) => {
          if (
            hasHeldMutation &&
            event.type === 'updated' &&
            (event.action.type === 'success' || event.action.type === 'error')
          ) {
            scheduleWrite(queryClient);
          }
        });
    },
    stop() {
      generation += 1;
      unsubscribeQueryCache?.();
      unsubscribeQueryCache = undefined;
      unsubscribeMutationCache?.();
      unsubscribeMutationCache = undefined;
    },
    clear(queryClient) {
      resetSession();
      storage.remove();
      queryClient.clear();
    },
    purge(queryClient) {
      const persistedHashes = new Set(persistedEntries.keys());
      resetSession();
      storage.remove();
      queryClient.removeQueries({
        predicate: (query) =>
          isPersistableQuery(query) ||
          persistedHashes.has(JSON.stringify(query.queryKey)),
      });
    },
  };
};

const queryCachePersistence = createQueryCachePersistence();

export const hydrateQueryCache = (queryClient: QueryClient): void => {
  queryCachePersistence.hydrate(queryClient);
};

export const startQueryCachePersistence = (queryClient: QueryClient): void => {
  queryCachePersistence.start(queryClient);
};

export const stopQueryCachePersistence = (): void => {
  queryCachePersistence.stop();
};

export const clearQueryCache = (queryClient: QueryClient): void => {
  queryCachePersistence.clear(queryClient);
};

export const purgePersistedQueryCache = (queryClient: QueryClient): void => {
  queryCachePersistence.purge(queryClient);
};
