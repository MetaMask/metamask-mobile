import {
  defaultShouldDehydrateQuery,
  hydrate,
  type DehydratedState,
  type QueryClient,
  type QueryKey,
} from '@tanstack/react-query';
import {
  persistQueryClientSubscribe,
  type PersistedClient,
  type Persister,
} from '@tanstack/react-query-persist-client';

import StorageWrapper from '../../store/storage-wrapper';
import Logger from '../../util/Logger';

export const QUERY_CACHE_STORAGE_KEY = '@MetaMask:reactQueryCache';
export const QUERY_CACHE_VERSION = 1;
export const QUERY_CACHE_BUSTER = String(QUERY_CACHE_VERSION);
export const QUERY_CACHE_TTL_MS = 1000 * 60 * 60 * 24;
const CLOCK_SKEW_TOLERANCE_MS = 1000 * 60 * 5;

/**
 * Per-query persistence configuration, attached through TanStack's `meta`.
 *
 * - `persist` opts the query into the on-disk cache.
 * - `persistTransform` shapes the cached data before it is written so wallet
 * fields (balances, fiat values) never reach disk while profile-level data
 * does.
 * - `persistHoldMutationKey` keeps the last persisted payload while a matching
 * mutation is in flight, preventing optimistic data from being persisted.
 */
// A type alias (not an interface) is required for TanStack's `QueryMeta`
// conditional type to infer this shape across `useQuery({ meta })` calls.
// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
export type PersistedQueryMeta = {
  persist?: boolean;
  persistTransform?: (data: unknown) => unknown;
  persistHoldMutationKey?: QueryKey;
};

type DehydratedQuery = DehydratedState['queries'][number];

export interface QueryCacheStorage {
  read(): string | null;
  write(value: string): void;
  remove(): void;
}

export interface QueryCachePersistence {
  /**
   * Synchronously restores previously persisted queries, so the first frame
   * after launch can render cached data.
   */
  hydrate(queryClient: QueryClient): void;
  /** Persists opted-in queries on every cache change until `stop()`. */
  start(queryClient: QueryClient): void;
  stop(): void;
  clear(queryClient: QueryClient): void;
  purge(queryClient: QueryClient): void;
}

export interface QueryCachePersistenceOptions {
  storage?: QueryCacheStorage;
  now?: () => number;
  logger?: (message: string, ...args: unknown[]) => void;
}

const log = (message: string, ...args: unknown[]) => {
  Logger.log(message, ...args);
};

const defaultStorage: QueryCacheStorage = {
  read: () => StorageWrapper.getItemSync(QUERY_CACHE_STORAGE_KEY),
  write: (value) =>
    StorageWrapper.setItem(QUERY_CACHE_STORAGE_KEY, value, {
      emitEvent: false,
    }),
  remove: () => StorageWrapper.removeItem(QUERY_CACHE_STORAGE_KEY),
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

const isDehydratedQuery = (value: unknown): value is DehydratedQuery =>
  isRecord(value) &&
  typeof value.queryHash === 'string' &&
  Array.isArray(value.queryKey) &&
  value.queryKey.length > 0 &&
  isRecord(value.state) &&
  value.state.data !== undefined &&
  value.state.status === 'success' &&
  isFiniteNumber(value.state.dataUpdatedAt);

/**
 * Parses the document written by `@tanstack/react-query-persist-client` and
 * drops entries that do not carry the state required to restore them.
 */
const parsePersistedClient = (raw: string): PersistedClient | undefined => {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed) || !isRecord(parsed.clientState)) {
      return undefined;
    }
    const { clientState } = parsed;
    if (!Array.isArray(clientState.queries)) {
      return undefined;
    }
    return {
      timestamp: isFiniteNumber(parsed.timestamp) ? parsed.timestamp : 0,
      buster: typeof parsed.buster === 'string' ? parsed.buster : '',
      clientState: {
        mutations: [],
        queries: clientState.queries.filter(isDehydratedQuery),
      },
    };
  } catch {
    return undefined;
  }
};

/**
 * Removes values that are meaningless across restarts so identical data
 * serializes identically and does not trigger redundant writes.
 */
const normalizeQuery = (query: DehydratedQuery): DehydratedQuery => ({
  ...query,
  dehydratedAt: query.state.dataUpdatedAt,
  state: {
    ...query.state,
    dataUpdateCount: 0,
    error: null,
    errorUpdateCount: 0,
    errorUpdatedAt: 0,
    fetchFailureCount: 0,
    fetchFailureReason: null,
    fetchMeta: null,
    fetchStatus: 'idle',
    isInvalidated: false,
    status: 'success',
  },
});

export const createQueryCachePersistence = ({
  storage = defaultStorage,
  now = Date.now,
  logger = log,
}: QueryCachePersistenceOptions = {}): QueryCachePersistence => {
  let unsubscribe: (() => void) | undefined;
  let active = false;
  let scheduled = false;
  let pendingClient: PersistedClient | undefined;
  let lastWrittenState: string | null = null;
  let previousClient: PersistedClient | undefined;
  let restoredHashes = new Set<string>();

  const isFresh = (updatedAt: number): boolean => {
    if (!(updatedAt > 0)) {
      return false;
    }
    const age = now() - updatedAt;
    return age >= -CLOCK_SKEW_TOLERANCE_MS && age < QUERY_CACHE_TTL_MS;
  };

  const prepareForSave = (
    client: PersistedClient,
    queryClient: QueryClient,
  ): PersistedClient => {
    const previousByHash = new Map(
      (previousClient?.clientState.queries ?? []).map((query) => [
        query.queryHash,
        query,
      ]),
    );

    const queries = client.clientState.queries.flatMap((query) => {
      const meta = query.meta;
      if (meta?.persist !== true || !isFresh(query.state.dataUpdatedAt)) {
        return [];
      }

      if (
        meta.persistHoldMutationKey &&
        queryClient.isMutating({ mutationKey: meta.persistHoldMutationKey }) > 0
      ) {
        const previous = previousByHash.get(query.queryHash);
        return previous
          ? [
              normalizeQuery({
                ...previous,
                queryKey: query.queryKey,
                queryHash: query.queryHash,
                meta: query.meta,
              }),
            ]
          : [];
      }

      const data = meta.persistTransform
        ? meta.persistTransform(query.state.data)
        : query.state.data;
      if (data === undefined) {
        return [];
      }

      return [normalizeQuery({ ...query, state: { ...query.state, data } })];
    });

    return {
      ...client,
      clientState: {
        mutations: [],
        queries,
      },
    };
  };

  const prepareForHydrate = (client: PersistedClient): PersistedClient => {
    const queries = client.clientState.queries.flatMap((query) =>
      query.meta?.persist === true && isFresh(query.state.dataUpdatedAt)
        ? [normalizeQuery(query)]
        : [],
    );

    return {
      ...client,
      clientState: {
        mutations: [],
        queries,
      },
    };
  };

  const write = (client: PersistedClient, queryClient: QueryClient): void => {
    const prepared = prepareForSave(client, queryClient);

    // Keep the previous document when nothing is persistable right now: cache
    // events can fire before an opted-in query is registered, and deleting
    // here would drop data that was just restored on launch.
    if (!prepared.clientState.queries.length) {
      return;
    }

    const serializedState = JSON.stringify(prepared.clientState);
    if (serializedState === lastWrittenState) {
      return;
    }

    lastWrittenState = serializedState;
    previousClient = prepared;
    const persistedClient: PersistedClient = { ...prepared, timestamp: now() };
    storage.write(JSON.stringify(persistedClient));
    logger(
      `[query-cache-persistence] write entries=${prepared.clientState.queries.length}`,
    );
  };

  const schedule = (
    client: PersistedClient,
    queryClient: QueryClient,
  ): void => {
    if (!active) {
      return;
    }

    pendingClient = client;
    if (scheduled) {
      return;
    }

    scheduled = true;
    Promise.resolve()
      .then(() => {
        scheduled = false;
        const next = pendingClient;
        pendingClient = undefined;
        if (!active || !next) {
          return;
        }
        write(next, queryClient);
      })
      .catch(() => undefined);
  };

  const hydrateCache = (queryClient: QueryClient): void => {
    let client: PersistedClient | undefined;
    try {
      const raw = storage.read();
      client = raw ? parsePersistedClient(raw) : undefined;
    } catch {
      return;
    }

    if (!client) {
      return;
    }

    if (client.buster !== QUERY_CACHE_BUSTER) {
      storage.remove();
      return;
    }

    const prepared = prepareForHydrate(client);
    if (!prepared.clientState.queries.length) {
      storage.remove();
      return;
    }

    hydrate(queryClient, prepared.clientState);

    previousClient = prepared;
    lastWrittenState = JSON.stringify(prepared.clientState);
    restoredHashes = new Set(
      prepared.clientState.queries.map((query) => query.queryHash),
    );

    for (const query of prepared.clientState.queries) {
      void queryClient.invalidateQueries({
        queryKey: query.queryKey,
        exact: true,
        refetchType: 'none',
      });
    }

    logger(
      `[query-cache-persistence] hydrated count=${prepared.clientState.queries.length}`,
    );
  };

  const start = (queryClient: QueryClient): void => {
    if (unsubscribe) {
      return;
    }

    active = true;

    const persister: Persister = {
      persistClient: (client) => schedule(client, queryClient),
      restoreClient: () => {
        try {
          const raw = storage.read();
          return raw ? parsePersistedClient(raw) : undefined;
        } catch {
          return undefined;
        }
      },
      removeClient: () => {
        lastWrittenState = null;
        previousClient = undefined;
        storage.remove();
      },
    };

    unsubscribe = persistQueryClientSubscribe({
      queryClient,
      persister,
      buster: QUERY_CACHE_BUSTER,
      dehydrateOptions: {
        shouldDehydrateMutation: () => false,
        shouldDehydrateQuery: (query) =>
          query.meta?.persist === true &&
          defaultShouldDehydrateQuery(query) &&
          isFresh(query.state.dataUpdatedAt),
      },
    });

    logger('[query-cache-persistence] started');
  };

  const stop = (): void => {
    active = false;
    scheduled = false;
    pendingClient = undefined;
    unsubscribe?.();
    unsubscribe = undefined;
  };

  return {
    hydrate: hydrateCache,
    start,
    stop,
    clear: (queryClient) => {
      pendingClient = undefined;
      scheduled = false;
      lastWrittenState = null;
      previousClient = undefined;
      restoredHashes.clear();
      storage.remove();
      queryClient.clear();
    },
    purge: (queryClient) => {
      const persistedHashes = new Set(restoredHashes);
      pendingClient = undefined;
      scheduled = false;
      lastWrittenState = null;
      previousClient = undefined;
      restoredHashes.clear();
      storage.remove();
      queryClient.removeQueries({
        predicate: (query) =>
          query.meta?.persist === true || persistedHashes.has(query.queryHash),
      });
    },
  };
};

const queryCachePersistence = createQueryCachePersistence();

export const hydrateQueryCache = (queryClient: QueryClient): void =>
  queryCachePersistence.hydrate(queryClient);

export const startQueryCachePersistence = (queryClient: QueryClient): void =>
  queryCachePersistence.start(queryClient);

export const stopQueryCachePersistence = (): void =>
  queryCachePersistence.stop();

export const clearQueryCache = (queryClient: QueryClient): void =>
  queryCachePersistence.clear(queryClient);

export const purgePersistedQueryCache = (queryClient: QueryClient): void =>
  queryCachePersistence.purge(queryClient);
