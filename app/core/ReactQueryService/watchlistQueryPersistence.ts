import type { QueryClient, QueryKey } from '@tanstack/react-query';

import StorageWrapper from '../../store/storage-wrapper';
import Logger from '../../util/Logger';
import {
  NO_ACCOUNT_GROUP_CACHE_ID,
  TOKEN_WATCHLIST_QUERY_ROOT,
  tokenWatchlistQueryKeys,
} from './watchlistQueryKeys';

export const WATCHLIST_QUERY_CACHE_STORAGE_KEY =
  '@MetaMask:tokenWatchlistQueryCache';
export const WATCHLIST_QUERY_CACHE_VERSION = 2;
export const WATCHLIST_QUERY_CACHE_TTL_MS = 1000 * 60 * 60 * 24;
const CLOCK_SKEW_TOLERANCE_MS = 1000 * 60 * 5;

const PERSISTED_QUERY_KINDS: Record<string, true> = {
  hydrated: true,
  suggested: true,
};
const SUGGESTED_KEY_VARIANTS: Record<string, true> = {
  base: true,
  'with-spacex': true,
};

/**
 * The only token fields written to disk. Balances, fiat values and ownership
 * flags are wallet state layered on after the query resolves, so they must
 * never be serialized into the snapshot.
 */
interface PersistedWatchlistToken {
  assetId: string;
  symbol: string;
  name: string;
  decimals: number;
  iconUrl?: string;
  marketData?: Record<string, unknown>;
  rwaData?: Record<string, unknown>;
  securityData?: Record<string, unknown>;
}

interface StoredWatchlistQueryCacheEntry {
  queryKey: QueryKey;
  data: unknown;
  updatedAt: number;
}

interface PersistedWatchlistQueryCacheEntry {
  queryKey: QueryKey;
  data: PersistedWatchlistToken[];
  updatedAt: number;
}

interface WatchlistQueryCacheDocument {
  version: number;
  entries: PersistedWatchlistQueryCacheEntry[];
}

export interface WatchlistQueryCacheStorage {
  read(): string | null;
  write(value: string): void;
  remove(): void;
}

const defaultStorage: WatchlistQueryCacheStorage = {
  read: () => StorageWrapper.getItemSync(WATCHLIST_QUERY_CACHE_STORAGE_KEY),
  write: (value) => {
    Promise.resolve(
      StorageWrapper.setItem(WATCHLIST_QUERY_CACHE_STORAGE_KEY, value, {
        emitEvent: false,
      }),
    ).catch(() => undefined);
  },
  remove: () => {
    Promise.resolve(
      StorageWrapper.removeItem(WATCHLIST_QUERY_CACHE_STORAGE_KEY),
    ).catch(() => undefined);
  },
};

const log = (message: string, ...args: unknown[]): void => {
  Logger.log(message, ...args);
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

/**
 * A concrete persisted key is `<root>/<kind>/...<account group id>`. Prefix
 * keys and keys scoped to no account group are deliberately not persisted.
 */
export const isPersistableWatchlistQueryKey = (queryKey: QueryKey): boolean => {
  if (!Array.isArray(queryKey)) {
    return false;
  }
  if (queryKey[0] !== TOKEN_WATCHLIST_QUERY_ROOT) {
    return false;
  }
  const kind = queryKey[1];
  if (typeof kind !== 'string' || !Object.hasOwn(PERSISTED_QUERY_KINDS, kind)) {
    return false;
  }
  const accountGroupId = queryKey[queryKey.length - 1];
  if (typeof accountGroupId !== 'string') {
    return false;
  }
  if (accountGroupId === NO_ACCOUNT_GROUP_CACHE_ID) {
    return false;
  }
  if (kind === 'hydrated') {
    return queryKey.length === tokenWatchlistQueryKeys.hydratedFor().length;
  }
  const variant = queryKey[2];
  return (
    queryKey.length === tokenWatchlistQueryKeys.suggestedFor(false).length &&
    typeof variant === 'string' &&
    Object.hasOwn(SUGGESTED_KEY_VARIANTS, variant)
  );
};

const isPersistedToken = (value: unknown): value is PersistedWatchlistToken =>
  isObject(value) &&
  typeof value.assetId === 'string' &&
  value.assetId.length > 0 &&
  typeof value.symbol === 'string' &&
  typeof value.name === 'string' &&
  isFiniteNumber(value.decimals) &&
  (value.iconUrl === undefined || typeof value.iconUrl === 'string') &&
  (value.marketData === undefined || isObject(value.marketData)) &&
  (value.rwaData === undefined || isObject(value.rwaData)) &&
  (value.securityData === undefined || isObject(value.securityData));

/** Copies only the allowlisted fields, dropping wallet state from the input. */
const toPersistedToken = (
  value: unknown,
): PersistedWatchlistToken | undefined => {
  if (!isPersistedToken(value)) {
    return undefined;
  }
  return {
    assetId: value.assetId,
    symbol: value.symbol,
    name: value.name,
    decimals: value.decimals,
    ...(value.iconUrl !== undefined ? { iconUrl: value.iconUrl } : {}),
    ...(value.marketData !== undefined ? { marketData: value.marketData } : {}),
    ...(value.rwaData !== undefined ? { rwaData: value.rwaData } : {}),
    ...(value.securityData !== undefined
      ? { securityData: value.securityData }
      : {}),
  };
};

/**
 * Returns `undefined` when the payload is not a token list, so a malformed or
 * partially written snapshot becomes a cache miss instead of typed query data
 * the consumers cannot render.
 */
const toPersistedTokens = (
  value: unknown,
): PersistedWatchlistToken[] | undefined => {
  if (!Array.isArray(value)) {
    return undefined;
  }
  const tokens: PersistedWatchlistToken[] = [];
  for (const item of value) {
    const token = toPersistedToken(item);
    if (!token) {
      return undefined;
    }
    tokens.push(token);
  }
  return tokens;
};

const isStoredEntry = (
  value: unknown,
): value is StoredWatchlistQueryCacheEntry => {
  if (!isObject(value)) {
    return false;
  }
  return Array.isArray(value.queryKey) && isFiniteNumber(value.updatedAt);
};

const parseDocument = (
  raw: string | null,
): StoredWatchlistQueryCacheEntry[] => {
  if (!raw) {
    return [];
  }
  try {
    const parsed = JSON.parse(raw) as Partial<WatchlistQueryCacheDocument>;
    if (parsed.version !== WATCHLIST_QUERY_CACHE_VERSION) {
      return [];
    }
    return Array.isArray(parsed.entries)
      ? parsed.entries.filter(isStoredEntry)
      : [];
  } catch {
    return [];
  }
};

export interface WatchlistQueryCacheOptions {
  storage?: WatchlistQueryCacheStorage;
  now?: () => number;
  logger?: (message: string, ...args: unknown[]) => void;
}

export interface WatchlistQueryCache {
  hydrate(queryClient: QueryClient): void;
  start(queryClient: QueryClient): void;
  stop(): void;
  /** Full app-wide clear. Only for wallet reset, where every cache is stale. */
  clear(queryClient: QueryClient): void;
  /** Watchlist-only purge. Explicit logout must not clear unrelated features. */
  purge(queryClient: QueryClient): void;
  getGeneration(): number;
  /**
   * Withholds persistence for keys with an unconfirmed optimistic edit. The
   * last confirmed snapshot stays on disk until {@link release}.
   */
  hold(queryKeys: readonly QueryKey[]): void;
  /** Releases held keys and persists the now-settled cache state. */
  release(queryClient: QueryClient, queryKeys: readonly QueryKey[]): void;
}

export const createWatchlistQueryCache = ({
  storage = defaultStorage,
  now = Date.now,
  logger = log,
}: WatchlistQueryCacheOptions = {}): WatchlistQueryCache => {
  let unsubscribe: (() => void) | undefined;
  let scheduled = false;
  let generation = 0;
  let lastWrittenPayload: string | null = null;
  // Counted, not a Set: batches can overlap, so one mutation settling must not
  // un-hold a key another mutation is still optimistically editing.
  const heldKeyCounts = new Map<string, number>();
  // Last confirmed snapshot per query key hash, so a held or temporarily
  // invalid key preserves its confirmed disk copy without blocking other keys.
  const persistedEntries = new Map<string, PersistedWatchlistQueryCacheEntry>();

  const isFresh = (updatedAt: number): boolean => {
    if (!(updatedAt > 0)) {
      return false;
    }
    const age = now() - updatedAt;
    return (
      age >= -CLOCK_SKEW_TOLERANCE_MS && age < WATCHLIST_QUERY_CACHE_TTL_MS
    );
  };

  const resetSession = (): void => {
    generation += 1;
    heldKeyCounts.clear();
    persistedEntries.clear();
    lastWrittenPayload = null;
  };

  const collectEntries = (
    queryClient: QueryClient,
  ): {
    entries: PersistedWatchlistQueryCacheEntry[];
    skippedUnconfirmed: boolean;
  } => {
    const entries: PersistedWatchlistQueryCacheEntry[] = [];
    let skippedUnconfirmed = false;
    for (const query of queryClient.getQueryCache().getAll()) {
      if (!isPersistableWatchlistQueryKey(query.queryKey)) {
        continue;
      }
      const hash = JSON.stringify(query.queryKey);
      if (heldKeyCounts.has(hash)) {
        // The query holds speculative data; keep its last confirmed snapshot
        // on disk without blocking unrelated keys from persisting.
        const previous = persistedEntries.get(hash);
        if (previous) {
          entries.push(previous);
        } else {
          skippedUnconfirmed = true;
        }
        continue;
      }
      if (query.state.data === undefined) {
        continue;
      }
      // Never invent freshness. A zero timestamp means no confirmed read has
      // been recorded for this query yet, so it is not a persistable snapshot.
      if (!(query.state.dataUpdatedAt > 0)) {
        const previous = persistedEntries.get(hash);
        if (previous) {
          entries.push(previous);
        } else {
          skippedUnconfirmed = true;
        }
        continue;
      }
      const tokens = toPersistedTokens(query.state.data);
      if (!tokens) {
        const previous = persistedEntries.get(hash);
        if (previous) {
          entries.push(previous);
        } else {
          skippedUnconfirmed = true;
        }
        continue;
      }
      entries.push({
        queryKey: query.queryKey,
        data: tokens,
        updatedAt: query.state.dataUpdatedAt,
      });
    }
    return { entries, skippedUnconfirmed };
  };

  const write = (queryClient: QueryClient, writeGeneration: number): void => {
    scheduled = false;
    if (!unsubscribe || writeGeneration !== generation) {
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
    const payload: WatchlistQueryCacheDocument = {
      version: WATCHLIST_QUERY_CACHE_VERSION,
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
    logger(`[watchlist-query-cache] write entries=${freshEntries.length}`);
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
      let restored = 0;
      for (const entry of parseDocument(storage.read())) {
        if (!isPersistableWatchlistQueryKey(entry.queryKey)) {
          continue;
        }
        if (!isFresh(entry.updatedAt)) {
          continue;
        }
        if (queryClient.getQueryData(entry.queryKey) !== undefined) {
          continue;
        }
        const tokens = toPersistedTokens(entry.data);
        if (!tokens) {
          continue;
        }
        // Keep the real read time: the entry must not look newer than it is,
        // and a later write must not renew its 24h lifetime.
        queryClient.setQueryData(entry.queryKey, tokens, {
          updatedAt: entry.updatedAt,
        });
        persistedEntries.set(JSON.stringify(entry.queryKey), {
          queryKey: entry.queryKey,
          data: tokens,
          updatedAt: entry.updatedAt,
        });
        // Render cached rows immediately, then let the next enabled observer
        // refresh them. No refetch here: hydration runs before mount.
        void queryClient.invalidateQueries({
          queryKey: entry.queryKey,
          exact: true,
          refetchType: 'none',
        });
        restored += 1;
      }
      logger(`[watchlist-query-cache] hydrated count=${restored}`);
    },
    start(queryClient) {
      if (unsubscribe) {
        return;
      }
      unsubscribe = queryClient.getQueryCache().subscribe((event) => {
        if (
          event.type === 'updated' &&
          (event.action.type === 'success' ||
            event.action.type === 'setState') &&
          isPersistableWatchlistQueryKey(event.query.queryKey) &&
          event.query.state.data !== undefined
        ) {
          scheduleWrite(queryClient);
        }
      });
    },
    stop() {
      generation += 1;
      unsubscribe?.();
      unsubscribe = undefined;
    },
    clear(queryClient) {
      resetSession();
      storage.remove();
      queryClient.clear();
    },
    purge(queryClient) {
      resetSession();
      storage.remove();
      queryClient.removeQueries({ queryKey: tokenWatchlistQueryKeys.all });
    },
    getGeneration: () => generation,
    hold(queryKeys) {
      for (const queryKey of queryKeys) {
        const hash = JSON.stringify(queryKey);
        heldKeyCounts.set(hash, (heldKeyCounts.get(hash) ?? 0) + 1);
      }
    },
    release(queryClient, queryKeys) {
      for (const queryKey of queryKeys) {
        const hash = JSON.stringify(queryKey);
        const remaining = (heldKeyCounts.get(hash) ?? 0) - 1;
        if (remaining > 0) {
          heldKeyCounts.set(hash, remaining);
        } else {
          heldKeyCounts.delete(hash);
        }
      }
      if (!unsubscribe) {
        return;
      }
      scheduleWrite(queryClient);
    },
  };
};

const watchlistQueryCache = createWatchlistQueryCache();

export const hydrateWatchlistQueryCache = (queryClient: QueryClient): void => {
  watchlistQueryCache.hydrate(queryClient);
};

export const startWatchlistQueryCachePersistence = (
  queryClient: QueryClient,
): void => {
  watchlistQueryCache.start(queryClient);
};

export const stopWatchlistQueryCachePersistence = (): void => {
  watchlistQueryCache.stop();
};

export const clearWatchlistQueryCache = (queryClient: QueryClient): void => {
  watchlistQueryCache.clear(queryClient);
};

export const purgeWatchlistQueryCache = (queryClient: QueryClient): void => {
  watchlistQueryCache.purge(queryClient);
};

export const getWatchlistQueryCacheGeneration = (): number =>
  watchlistQueryCache.getGeneration();

export const holdWatchlistQueryCacheWrites = (
  queryKeys: readonly QueryKey[],
): void => {
  watchlistQueryCache.hold(queryKeys);
};

export const releaseWatchlistQueryCacheWrites = (
  queryClient: QueryClient,
  queryKeys: readonly QueryKey[],
): void => {
  watchlistQueryCache.release(queryClient, queryKeys);
};
