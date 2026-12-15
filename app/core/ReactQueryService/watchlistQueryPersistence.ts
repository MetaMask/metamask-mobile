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
export const WATCHLIST_QUERY_CACHE_VERSION = 1;
export const WATCHLIST_QUERY_CACHE_TTL_MS = 1000 * 60 * 60 * 24;

const PERSISTED_QUERY_KINDS = new Set(['hydrated', 'suggested']);

interface WatchlistQueryCacheEntry {
  queryKey: QueryKey;
  data: unknown;
  updatedAt: number;
}

interface WatchlistQueryCacheDocument {
  version: number;
  entries: WatchlistQueryCacheEntry[];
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
  if (typeof kind !== 'string' || !PERSISTED_QUERY_KINDS.has(kind)) {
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
  return queryKey.length === tokenWatchlistQueryKeys.suggestedFor(false).length;
};

const isCacheEntry = (value: unknown): value is WatchlistQueryCacheEntry => {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const entry = value as Partial<WatchlistQueryCacheEntry>;
  return (
    Array.isArray(entry.queryKey) &&
    entry.data !== undefined &&
    typeof entry.updatedAt === 'number'
  );
};

const parseDocument = (raw: string | null): WatchlistQueryCacheEntry[] => {
  if (!raw) {
    return [];
  }
  try {
    const parsed = JSON.parse(raw) as Partial<WatchlistQueryCacheDocument>;
    if (parsed.version !== WATCHLIST_QUERY_CACHE_VERSION) {
      return [];
    }
    return Array.isArray(parsed.entries)
      ? parsed.entries.filter(isCacheEntry)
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
  clear(queryClient: QueryClient): void;
}

export const createWatchlistQueryCache = ({
  storage = defaultStorage,
  now = Date.now,
  logger = log,
}: WatchlistQueryCacheOptions = {}): WatchlistQueryCache => {
  let unsubscribe: (() => void) | undefined;
  let scheduled = false;

  const isFresh = (entry: WatchlistQueryCacheEntry): boolean =>
    now() - entry.updatedAt < WATCHLIST_QUERY_CACHE_TTL_MS;

  const collectEntries = (
    queryClient: QueryClient,
  ): WatchlistQueryCacheEntry[] => {
    // Hydrated queries carry `dataUpdatedAt: 0` until their forced refetch
    // lands. Keep the timestamp we restored them from, otherwise an unrelated
    // watchlist write would reset the 24h expiry without any fresh data.
    const persistedUpdatedAt = new Map(
      parseDocument(storage.read()).map((entry) => [
        JSON.stringify(entry.queryKey),
        entry.updatedAt,
      ]),
    );
    return queryClient
      .getQueryCache()
      .getAll()
      .filter(
        (query) =>
          isPersistableWatchlistQueryKey(query.queryKey) &&
          query.state.data !== undefined,
      )
      .map((query) => ({
        queryKey: query.queryKey,
        data: query.state.data,
        updatedAt:
          query.state.dataUpdatedAt ||
          (persistedUpdatedAt.get(JSON.stringify(query.queryKey)) ?? now()),
      }));
  };

  const write = (queryClient: QueryClient): void => {
    scheduled = false;
    const entries = collectEntries(queryClient).filter(isFresh);
    if (!entries.length) {
      storage.remove();
      return;
    }
    const payload: WatchlistQueryCacheDocument = {
      version: WATCHLIST_QUERY_CACHE_VERSION,
      entries,
    };
    try {
      storage.write(JSON.stringify(payload));
    } catch {
      return;
    }
    const entriesPerAccount = new Map<string, number>();
    for (const entry of entries) {
      const accountGroupId = entry.queryKey[entry.queryKey.length - 1];
      const account = String(accountGroupId);
      entriesPerAccount.set(account, (entriesPerAccount.get(account) ?? 0) + 1);
    }
    for (const [account, count] of entriesPerAccount) {
      logger(
        `[watchlist-query-cache] write account=${account} entries=${count}`,
      );
    }
  };

  const scheduleWrite = (queryClient: QueryClient): void => {
    if (scheduled) {
      return;
    }
    scheduled = true;
    Promise.resolve()
      .then(() => write(queryClient))
      .catch(() => undefined);
  };

  return {
    hydrate(queryClient) {
      const entries = parseDocument(storage.read()).filter(
        (entry) =>
          isCacheEntry(entry) &&
          isPersistableWatchlistQueryKey(entry.queryKey) &&
          isFresh(entry),
      );
      for (const entry of entries) {
        if (queryClient.getQueryData(entry.queryKey) === undefined) {
          // Show the cached value immediately, but force the normal mount
          // refetch so fresh data replaces it as soon as it lands.
          queryClient.setQueryData(entry.queryKey, entry.data, {
            updatedAt: 0,
          });
        }
      }
      logger(`[watchlist-query-cache] hydrated count=${entries.length}`);
    },
    start(queryClient) {
      if (unsubscribe) {
        return;
      }
      unsubscribe = queryClient.getQueryCache().subscribe((event) => {
        const query = event.query;
        if (
          isPersistableWatchlistQueryKey(query.queryKey) &&
          query.state.data !== undefined
        ) {
          scheduleWrite(queryClient);
        }
      });
    },
    stop() {
      unsubscribe?.();
      unsubscribe = undefined;
    },
    clear(queryClient) {
      storage.remove();
      queryClient.clear();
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
