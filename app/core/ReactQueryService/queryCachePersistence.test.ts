import { QueryClient } from '@tanstack/react-query';

import {
  createQueryCachePersistence,
  QUERY_CACHE_STORAGE_KEY,
  QUERY_CACHE_TTL_MS,
  QUERY_CACHE_VERSION,
  type PersistedQueryMeta,
  type QueryCacheStorage,
} from './queryCachePersistence';

const WATCHLIST_KEY = ['tokenWatchlist', 'hydrated'] as const;
const OTHER_KEY = ['tokenWatchlist', 'suggested', 'base'] as const;
const MUTATION_KEY = ['tokenWatchlist'] as const;

const TOKENS = [
  {
    assetId: 'eip155:1/slip44:60',
    symbol: 'ETH',
    name: 'Ethereum',
    decimals: 18,
  },
];

type TestStorage = QueryCacheStorage & {
  value: () => string | null;
};

const createStorage = (initial: string | null = null): TestStorage => {
  let value = initial;
  return {
    read: jest.fn(() => value),
    write: jest.fn((next: string) => {
      value = next;
    }),
    remove: jest.fn(() => {
      value = null;
    }),
    value: () => value,
  };
};

let queryClients: QueryClient[] = [];

const createQueryClient = (): QueryClient => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  queryClients.push(queryClient);
  return queryClient;
};

const flushMicrotasks = async (): Promise<void> => {
  for (let index = 0; index < 5; index += 1) {
    await Promise.resolve();
  }
};

const registerPersistedQuery = (
  queryClient: QueryClient,
  queryKey: readonly unknown[],
  meta: PersistedQueryMeta = { persist: true },
): void => {
  queryClient.getQueryCache().build(queryClient, {
    queryKey,
    meta: meta as Record<string, unknown>,
  });
};

const findEntry = (storage: TestStorage, queryKey: readonly unknown[]) => {
  const payload = JSON.parse(storage.value() ?? '{"entries":[]}') as {
    entries: { queryKey: unknown; data: unknown; updatedAt: number }[];
  };
  return payload.entries.find(
    (entry) => JSON.stringify(entry.queryKey) === JSON.stringify(queryKey),
  );
};

describe('createQueryCachePersistence', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => {
    for (const queryClient of queryClients) {
      queryClient.clear();
    }
    queryClients = [];
  });

  it('hydrates fresh entries, preserves their timestamp and marks them stale', () => {
    const now = 1_000_000;
    const queryClient = createQueryClient();
    const storage = createStorage(
      JSON.stringify({
        version: QUERY_CACHE_VERSION,
        entries: [
          {
            queryKey: WATCHLIST_KEY,
            data: TOKENS,
            updatedAt: now - 1000,
          },
          {
            queryKey: OTHER_KEY,
            data: TOKENS,
            updatedAt: now - QUERY_CACHE_TTL_MS - 1,
          },
        ],
      }),
    );
    const cache = createQueryCachePersistence({
      storage,
      now: () => now,
      logger: jest.fn(),
    });

    cache.hydrate(queryClient);

    expect(queryClient.getQueryData(WATCHLIST_KEY)).toStrictEqual(TOKENS);
    const restoredState = queryClient.getQueryState(WATCHLIST_KEY);
    expect(restoredState?.dataUpdatedAt).toStrictEqual(now - 1000);
    expect(restoredState?.isInvalidated).toBe(true);
    expect(queryClient.getQueryData(OTHER_KEY)).toBeUndefined();
  });

  it('skips malformed entries without blocking valid ones', () => {
    const now = 1_000_000;
    const queryClient = createQueryClient();
    const storage = createStorage(
      JSON.stringify({
        version: QUERY_CACHE_VERSION,
        entries: [
          {
            queryKey: [],
            data: TOKENS,
            updatedAt: now - 1000,
          },
          {
            queryKey: ['bad-timestamp'],
            data: TOKENS,
            updatedAt: '1000',
          },
          {
            queryKey: WATCHLIST_KEY,
            data: TOKENS,
            updatedAt: now - 1000,
          },
        ],
      }),
    );
    const cache = createQueryCachePersistence({
      storage,
      now: () => now,
      logger: jest.fn(),
    });

    cache.hydrate(queryClient);

    expect(queryClient.getQueryData(WATCHLIST_KEY)).toStrictEqual(TOKENS);
    expect(queryClient.getQueryData(['bad-timestamp'])).toBeUndefined();
  });

  it('ignores documents written under a different cache version', () => {
    const queryClient = createQueryClient();
    const storage = createStorage(
      JSON.stringify({
        version: QUERY_CACHE_VERSION + 1,
        entries: [
          {
            queryKey: WATCHLIST_KEY,
            data: TOKENS,
            updatedAt: Date.now(),
          },
        ],
      }),
    );
    const cache = createQueryCachePersistence({
      storage,
      logger: jest.fn(),
    });

    cache.hydrate(queryClient);

    expect(queryClient.getQueryData(WATCHLIST_KEY)).toBeUndefined();
  });

  it('rejects entries with timestamps far in the future', () => {
    const now = 1_000_000;
    const queryClient = createQueryClient();
    const storage = createStorage(
      JSON.stringify({
        version: QUERY_CACHE_VERSION,
        entries: [
          {
            queryKey: WATCHLIST_KEY,
            data: TOKENS,
            updatedAt: now + 60 * 60 * 1000,
          },
        ],
      }),
    );
    const cache = createQueryCachePersistence({
      storage,
      now: () => now,
      logger: jest.fn(),
    });

    cache.hydrate(queryClient);

    expect(queryClient.getQueryData(WATCHLIST_KEY)).toBeUndefined();
  });

  it('falls back to a cache miss when storage.read throws during hydrate', () => {
    const queryClient = createQueryClient();
    const storage = createStorage();
    (storage.read as jest.Mock).mockImplementation(() => {
      throw new Error('MMKV init failed');
    });
    const cache = createQueryCachePersistence({
      storage,
      logger: jest.fn(),
    });

    expect(() => cache.hydrate(queryClient)).not.toThrow();
    expect(queryClient.getQueryData(WATCHLIST_KEY)).toBeUndefined();
  });

  it('persists only queries opted in via meta.persist and applies persistTransform', async () => {
    const queryClient = createQueryClient();
    const storage = createStorage();
    const logger = jest.fn();
    const cache = createQueryCachePersistence({
      storage,
      logger,
    });
    cache.start(queryClient);

    registerPersistedQuery(queryClient, WATCHLIST_KEY, {
      persist: true,
      persistTransform: (data) =>
        Array.isArray(data)
          ? data.map(({ assetId, symbol, name, decimals }) => ({
              assetId,
              symbol,
              name,
              decimals,
            }))
          : undefined,
    });

    queryClient.setQueryData(WATCHLIST_KEY, [
      { ...TOKENS[0], balance: '1.5', isInWallet: true },
    ]);
    queryClient.setQueryData(['unpersisted', 'query'], { secret: true });
    await flushMicrotasks();

    const payload = JSON.parse(storage.value() ?? '{}') as {
      version: number;
      entries: { queryKey: unknown; data: unknown }[];
    };
    expect(payload.version).toStrictEqual(QUERY_CACHE_VERSION);
    expect(payload.entries).toHaveLength(1);
    expect(payload.entries[0]?.queryKey).toStrictEqual(WATCHLIST_KEY);
    expect(payload.entries[0]?.data).toStrictEqual(TOKENS);
    expect(logger).toHaveBeenCalledWith(
      '[query-cache-persistence] write entries=1',
    );
    cache.stop();
  });

  it('preserves a restored timestamp across later writes', async () => {
    const now = 5 * QUERY_CACHE_TTL_MS;
    const restoredUpdatedAt = now - 5000;
    const queryClient = createQueryClient();
    const storage = createStorage(
      JSON.stringify({
        version: QUERY_CACHE_VERSION,
        entries: [
          {
            queryKey: WATCHLIST_KEY,
            data: TOKENS,
            updatedAt: restoredUpdatedAt,
          },
        ],
      }),
    );
    const cache = createQueryCachePersistence({
      storage,
      now: () => now,
      logger: jest.fn(),
    });

    cache.hydrate(queryClient);
    cache.start(queryClient);
    registerPersistedQuery(queryClient, OTHER_KEY);
    queryClient.setQueryData(OTHER_KEY, TOKENS, { updatedAt: now - 1000 });
    await flushMicrotasks();

    expect(findEntry(storage, WATCHLIST_KEY)?.updatedAt).toStrictEqual(
      restoredUpdatedAt,
    );
    cache.stop();
  });

  it('does not invent an update time for a resident query without one', async () => {
    const queryClient = createQueryClient();
    const storage = createStorage('previous-snapshot');
    const cache = createQueryCachePersistence({
      storage,
      logger: jest.fn(),
    });

    cache.start(queryClient);
    registerPersistedQuery(queryClient, WATCHLIST_KEY);
    queryClient.setQueryData(WATCHLIST_KEY, TOKENS, { updatedAt: 0 });
    await flushMicrotasks();

    expect(storage.write).not.toHaveBeenCalled();
    expect(storage.remove).not.toHaveBeenCalled();
    expect(storage.value()).toStrictEqual('previous-snapshot');
    cache.stop();
  });

  it('does not persist entries whose data updated more than a day ago', async () => {
    const now = 10 * QUERY_CACHE_TTL_MS;
    const queryClient = createQueryClient();
    const storage = createStorage();
    const cache = createQueryCachePersistence({
      storage,
      now: () => now,
      logger: jest.fn(),
    });

    cache.start(queryClient);
    registerPersistedQuery(queryClient, WATCHLIST_KEY);
    queryClient.setQueryData(WATCHLIST_KEY, TOKENS, {
      updatedAt: now - QUERY_CACHE_TTL_MS - 1,
    });
    await flushMicrotasks();

    expect(storage.write).not.toHaveBeenCalled();
    cache.stop();
  });

  it('keeps the last confirmed snapshot while a matching mutation is in flight and persists once it settles', async () => {
    const queryClient = createQueryClient();
    const storage = createStorage();
    const cache = createQueryCachePersistence({
      storage,
      logger: jest.fn(),
    });
    cache.start(queryClient);

    registerPersistedQuery(queryClient, WATCHLIST_KEY, {
      persist: true,
      persistHoldMutationKey: MUTATION_KEY,
    });
    registerPersistedQuery(queryClient, OTHER_KEY);

    queryClient.setQueryData(WATCHLIST_KEY, TOKENS);
    await flushMicrotasks();

    let resolveMutation!: () => void;
    const mutation = queryClient.getMutationCache().build(queryClient, {
      mutationKey: MUTATION_KEY,
      mutationFn: async () =>
        new Promise<void>((resolve) => {
          resolveMutation = resolve;
        }),
    });
    const mutationPromise = mutation.execute(undefined);

    queryClient.setQueryData(WATCHLIST_KEY, []);
    queryClient.setQueryData(OTHER_KEY, TOKENS);
    await flushMicrotasks();

    expect(findEntry(storage, WATCHLIST_KEY)?.data).toStrictEqual(TOKENS);
    expect(findEntry(storage, OTHER_KEY)?.data).toStrictEqual(TOKENS);

    resolveMutation();
    await mutationPromise;
    await flushMicrotasks();

    expect(findEntry(storage, WATCHLIST_KEY)?.data).toStrictEqual([]);
    cache.stop();
  });

  it('omits malformed entries without blocking sibling queries', async () => {
    const queryClient = createQueryClient();
    const storage = createStorage();
    const cache = createQueryCachePersistence({
      storage,
      logger: jest.fn(),
    });
    cache.start(queryClient);

    registerPersistedQuery(queryClient, WATCHLIST_KEY, {
      persist: true,
      persistTransform: () => undefined,
    });
    registerPersistedQuery(queryClient, OTHER_KEY);

    queryClient.setQueryData(WATCHLIST_KEY, [{ broken: true }]);
    queryClient.setQueryData(OTHER_KEY, TOKENS);
    await flushMicrotasks();

    expect(findEntry(storage, OTHER_KEY)?.data).toStrictEqual(TOKENS);
    expect(findEntry(storage, WATCHLIST_KEY)).toBeUndefined();
    cache.stop();
  });

  it('does not write on non-data query events such as invalidate', async () => {
    const now = 5 * QUERY_CACHE_TTL_MS;
    const queryClient = createQueryClient();
    const storage = createStorage();
    const cache = createQueryCachePersistence({
      storage,
      now: () => now,
      logger: jest.fn(),
    });
    cache.start(queryClient);

    registerPersistedQuery(queryClient, WATCHLIST_KEY);
    queryClient.setQueryData(WATCHLIST_KEY, TOKENS, { updatedAt: now - 1000 });
    await flushMicrotasks();
    expect(storage.write).toHaveBeenCalledTimes(1);

    await queryClient.invalidateQueries({
      queryKey: WATCHLIST_KEY,
      exact: true,
      refetchType: 'none',
    });
    await flushMicrotasks();

    expect(storage.write).toHaveBeenCalledTimes(1);
    cache.stop();
  });

  it('does not rewrite an identical serialized payload', async () => {
    const now = 5 * QUERY_CACHE_TTL_MS;
    const queryClient = createQueryClient();
    const storage = createStorage();
    const cache = createQueryCachePersistence({
      storage,
      now: () => now,
      logger: jest.fn(),
    });
    cache.start(queryClient);

    registerPersistedQuery(queryClient, WATCHLIST_KEY);
    queryClient.setQueryData(WATCHLIST_KEY, TOKENS, { updatedAt: now - 1000 });
    await flushMicrotasks();
    expect(storage.write).toHaveBeenCalledTimes(1);

    queryClient.setQueryData(WATCHLIST_KEY, TOKENS, { updatedAt: now - 1000 });
    await flushMicrotasks();

    expect(storage.write).toHaveBeenCalledTimes(1);
    cache.stop();
  });

  it('does not remove the persisted document when stop() and clear() run with a pending write', async () => {
    const queryClient = createQueryClient();
    const storage = createStorage('existing-snapshot');
    const cache = createQueryCachePersistence({
      storage,
      logger: jest.fn(),
    });
    cache.start(queryClient);

    registerPersistedQuery(queryClient, WATCHLIST_KEY);
    queryClient.setQueryData(WATCHLIST_KEY, TOKENS);
    cache.stop();
    queryClient.clear();
    await flushMicrotasks();

    expect(storage.write).not.toHaveBeenCalled();
    expect(storage.remove).not.toHaveBeenCalled();
    expect(storage.value()).toStrictEqual('existing-snapshot');
  });

  it('drops a scheduled write after the session is cleared', async () => {
    const queryClient = createQueryClient();
    const storage = createStorage();
    const cache = createQueryCachePersistence({
      storage,
      logger: jest.fn(),
    });
    cache.start(queryClient);

    registerPersistedQuery(queryClient, WATCHLIST_KEY);
    queryClient.setQueryData(WATCHLIST_KEY, TOKENS);
    cache.clear(queryClient);
    await flushMicrotasks();

    expect(storage.write).not.toHaveBeenCalled();
    expect(storage.remove).toHaveBeenCalled();
    expect(queryClient.getQueryData(WATCHLIST_KEY)).toBeUndefined();
    cache.stop();
  });

  it('purges only persisted queries and leaves unrelated queries intact', () => {
    const queryClient = createQueryClient();
    const storage = createStorage('stored');
    const cache = createQueryCachePersistence({
      storage,
      logger: jest.fn(),
    });

    registerPersistedQuery(queryClient, WATCHLIST_KEY);
    queryClient.setQueryData(WATCHLIST_KEY, TOKENS);
    queryClient.setQueryData(['unrelated', 'query'], { keep: true });

    cache.purge(queryClient);

    expect(queryClient.getQueryData(WATCHLIST_KEY)).toBeUndefined();
    expect(queryClient.getQueryData(['unrelated', 'query'])).toStrictEqual({
      keep: true,
    });
    expect(storage.remove).toHaveBeenCalled();
  });

  it('uses the react query cache storage key', () => {
    expect(QUERY_CACHE_STORAGE_KEY).toStrictEqual('@MetaMask:reactQueryCache');
  });
});
