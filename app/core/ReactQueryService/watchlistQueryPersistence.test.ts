import { QueryClient } from '@tanstack/react-query';

import {
  createWatchlistQueryCache,
  isPersistableWatchlistQueryKey,
  WATCHLIST_QUERY_CACHE_STORAGE_KEY,
  WATCHLIST_QUERY_CACHE_TTL_MS,
  WATCHLIST_QUERY_CACHE_VERSION,
  type WatchlistQueryCacheStorage,
} from './watchlistQueryPersistence';
import {
  NO_ACCOUNT_GROUP_CACHE_ID,
  tokenWatchlistQueryKeys,
} from './watchlistQueryKeys';

const ACCOUNT_GROUP_ID = 'entropy:wallet/0';
const TOKENS = [
  {
    assetId: 'eip155:1/slip44:60',
    symbol: 'ETH',
    name: 'Ethereum',
    decimals: 18,
  },
];

type TestStorage = WatchlistQueryCacheStorage & {
  value: () => string | null;
};

const createStorage = (initial: string | null = null) => {
  let value = initial;
  const storage: TestStorage = {
    read: jest.fn(() => value),
    write: jest.fn((next: string) => {
      value = next;
    }),
    remove: jest.fn(() => {
      value = null;
    }),
    value: () => value,
  };
  return storage;
};

let queryClients: QueryClient[] = [];

const createQueryClient = () => {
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

const findEntry = (storage: TestStorage, queryKey: unknown) => {
  const payload = JSON.parse(storage.value() ?? '{"entries":[]}') as {
    entries: { queryKey: unknown; updatedAt: number }[];
  };
  return payload.entries.find(
    (entry) => JSON.stringify(entry.queryKey) === JSON.stringify(queryKey),
  );
};

describe('isPersistableWatchlistQueryKey', () => {
  it('accepts only account-scoped watchlist and suggested keys', () => {
    expect(
      isPersistableWatchlistQueryKey(
        tokenWatchlistQueryKeys.hydratedFor(ACCOUNT_GROUP_ID),
      ),
    ).toBe(true);
    expect(
      isPersistableWatchlistQueryKey(
        tokenWatchlistQueryKeys.suggestedFor(true, ACCOUNT_GROUP_ID),
      ),
    ).toBe(true);

    expect(
      isPersistableWatchlistQueryKey(tokenWatchlistQueryKeys.hydrated),
    ).toBe(false);
    expect(
      isPersistableWatchlistQueryKey(
        tokenWatchlistQueryKeys.hydratedFor(NO_ACCOUNT_GROUP_CACHE_ID),
      ),
    ).toBe(false);
    expect(isPersistableWatchlistQueryKey(tokenWatchlistQueryKeys.blob)).toBe(
      false,
    );
    expect(
      isPersistableWatchlistQueryKey([
        'tokenWatchlist',
        'suggested',
        'unknown-variant',
        ACCOUNT_GROUP_ID,
      ]),
    ).toBe(false);
  });
});

describe('createWatchlistQueryCache', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => {
    for (const queryClient of queryClients) {
      queryClient.clear();
    }
    queryClients = [];
  });

  it('hydrates fresh account-scoped entries, keeps their timestamp and marks them stale', () => {
    const now = 1_000_000;
    const queryClient = createQueryClient();
    const storage = createStorage(
      JSON.stringify({
        version: WATCHLIST_QUERY_CACHE_VERSION,
        entries: [
          {
            queryKey: tokenWatchlistQueryKeys.hydratedFor(ACCOUNT_GROUP_ID),
            data: TOKENS,
            updatedAt: now - 1000,
          },
          {
            queryKey: tokenWatchlistQueryKeys.hydratedFor('other-account'),
            data: TOKENS,
            updatedAt: now - WATCHLIST_QUERY_CACHE_TTL_MS - 1,
          },
        ],
      }),
    );
    const cache = createWatchlistQueryCache({
      storage,
      now: () => now,
      logger: jest.fn(),
    });

    cache.hydrate(queryClient);

    const restoredKey = tokenWatchlistQueryKeys.hydratedFor(ACCOUNT_GROUP_ID);
    expect(queryClient.getQueryData(restoredKey)).toStrictEqual(TOKENS);
    const restoredState = queryClient.getQueryState(restoredKey);
    expect(restoredState?.dataUpdatedAt).toStrictEqual(now - 1000);
    expect(restoredState?.isInvalidated).toBe(true);
    expect(
      queryClient.getQueryData(
        tokenWatchlistQueryKeys.hydratedFor('other-account'),
      ),
    ).toBeUndefined();
  });

  it('skips malformed entries without blocking valid ones', () => {
    const now = 1_000_000;
    const queryClient = createQueryClient();
    const storage = createStorage(
      JSON.stringify({
        version: WATCHLIST_QUERY_CACHE_VERSION,
        entries: [
          {
            queryKey: tokenWatchlistQueryKeys.hydratedFor('null-data'),
            data: null,
            updatedAt: now - 1000,
          },
          {
            queryKey: tokenWatchlistQueryKeys.hydratedFor('bad-token'),
            data: [{ symbol: 'ETH' }],
            updatedAt: now - 1000,
          },
          {
            queryKey: tokenWatchlistQueryKeys.hydratedFor('bad-timestamp'),
            data: TOKENS,
            updatedAt: '1000',
          },
          {
            queryKey: ['tokenWatchlist', 'hydrated', 'extra', ACCOUNT_GROUP_ID],
            data: TOKENS,
            updatedAt: now - 1000,
          },
          {
            queryKey: tokenWatchlistQueryKeys.hydratedFor(ACCOUNT_GROUP_ID),
            data: TOKENS,
            updatedAt: now - 1000,
          },
        ],
      }),
    );
    const cache = createWatchlistQueryCache({
      storage,
      now: () => now,
      logger: jest.fn(),
    });

    cache.hydrate(queryClient);

    expect(
      queryClient.getQueryData(
        tokenWatchlistQueryKeys.hydratedFor(ACCOUNT_GROUP_ID),
      ),
    ).toStrictEqual(TOKENS);
    for (const accountGroupId of ['null-data', 'bad-token', 'bad-timestamp']) {
      expect(
        queryClient.getQueryData(
          tokenWatchlistQueryKeys.hydratedFor(accountGroupId),
        ),
      ).toBeUndefined();
    }
    expect(
      queryClient.getQueryData([
        'tokenWatchlist',
        'hydrated',
        'extra',
        ACCOUNT_GROUP_ID,
      ]),
    ).toBeUndefined();
  });

  it('ignores documents written under a different cache version', () => {
    const queryClient = createQueryClient();
    const storage = createStorage(
      JSON.stringify({
        version: WATCHLIST_QUERY_CACHE_VERSION + 1,
        entries: [
          {
            queryKey: tokenWatchlistQueryKeys.hydratedFor(ACCOUNT_GROUP_ID),
            data: TOKENS,
            updatedAt: Date.now(),
          },
        ],
      }),
    );
    const cache = createWatchlistQueryCache({
      storage,
      logger: jest.fn(),
    });

    cache.hydrate(queryClient);

    expect(
      queryClient.getQueryData(
        tokenWatchlistQueryKeys.hydratedFor(ACCOUNT_GROUP_ID),
      ),
    ).toBeUndefined();
  });

  it('writes only account-scoped, metadata-only entries and reports a count', async () => {
    const queryClient = createQueryClient();
    const storage = createStorage();
    const logger = jest.fn();
    const cache = createWatchlistQueryCache({
      storage,
      logger,
    });
    cache.start(queryClient);

    queryClient.setQueryData(
      tokenWatchlistQueryKeys.hydratedFor(ACCOUNT_GROUP_ID),
      [
        {
          ...TOKENS[0],
          balance: '1.5',
          balanceFiat: '10',
          fiatCurrency: 'USD',
          isInWallet: true,
        },
      ],
    );
    queryClient.setQueryData(tokenWatchlistQueryKeys.blob, {
      assets: ['eip155:1/slip44:60'],
      version: 1,
    });
    await flushMicrotasks();

    const payload = JSON.parse(storage.value() ?? '{}');
    expect(payload.version).toStrictEqual(WATCHLIST_QUERY_CACHE_VERSION);
    expect(payload.entries).toHaveLength(1);
    expect(payload.entries[0].queryKey).toStrictEqual(
      tokenWatchlistQueryKeys.hydratedFor(ACCOUNT_GROUP_ID),
    );
    expect(payload.entries[0].data).toStrictEqual(TOKENS);
    expect(logger).toHaveBeenCalledWith(
      '[watchlist-query-cache] write entries=1',
    );
    expect(logger).not.toHaveBeenCalledWith(
      expect.stringContaining(ACCOUNT_GROUP_ID),
    );
    cache.stop();
  });

  it('preserves a restored timestamp across later writes', async () => {
    const now = 5 * WATCHLIST_QUERY_CACHE_TTL_MS;
    const restoredUpdatedAt = now - 5000;
    const queryClient = createQueryClient();
    const storage = createStorage(
      JSON.stringify({
        version: WATCHLIST_QUERY_CACHE_VERSION,
        entries: [
          {
            queryKey: tokenWatchlistQueryKeys.hydratedFor(ACCOUNT_GROUP_ID),
            data: TOKENS,
            updatedAt: restoredUpdatedAt,
          },
        ],
      }),
    );
    const cache = createWatchlistQueryCache({
      storage,
      now: () => now,
      logger: jest.fn(),
    });

    cache.hydrate(queryClient);
    cache.start(queryClient);
    queryClient.setQueryData(
      tokenWatchlistQueryKeys.hydratedFor('other-account'),
      TOKENS,
    );
    await flushMicrotasks();

    const restored = findEntry(
      storage,
      tokenWatchlistQueryKeys.hydratedFor(ACCOUNT_GROUP_ID),
    );
    expect(restored?.updatedAt).toStrictEqual(restoredUpdatedAt);
    cache.stop();
  });

  it('does not invent an update time for a resident query without one', async () => {
    const queryClient = createQueryClient();
    const storage = createStorage('previous-snapshot');
    const cache = createWatchlistQueryCache({
      storage,
      logger: jest.fn(),
    });

    cache.start(queryClient);
    queryClient.setQueryData(
      tokenWatchlistQueryKeys.hydratedFor(ACCOUNT_GROUP_ID),
      TOKENS,
      { updatedAt: 0 },
    );
    await flushMicrotasks();

    expect(storage.write).not.toHaveBeenCalled();
    expect(storage.remove).not.toHaveBeenCalled();
    expect(storage.value()).toStrictEqual('previous-snapshot');
    cache.stop();
  });

  it('does not persist entries whose data updated more than a day ago', async () => {
    const now = 10 * WATCHLIST_QUERY_CACHE_TTL_MS;
    const queryClient = createQueryClient();
    const storage = createStorage();
    const cache = createWatchlistQueryCache({
      storage,
      now: () => now,
      logger: jest.fn(),
    });

    cache.start(queryClient);
    queryClient.setQueryData(
      tokenWatchlistQueryKeys.hydratedFor(ACCOUNT_GROUP_ID),
      TOKENS,
      { updatedAt: now - WATCHLIST_QUERY_CACHE_TTL_MS - 1 },
    );
    await flushMicrotasks();

    expect(storage.write).not.toHaveBeenCalled();
    cache.stop();
  });

  it('withholds writes while an optimistic edit is pending', async () => {
    const queryClient = createQueryClient();
    const storage = createStorage();
    const queryKey = tokenWatchlistQueryKeys.hydratedFor(ACCOUNT_GROUP_ID);
    const cache = createWatchlistQueryCache({
      storage,
      logger: jest.fn(),
    });
    cache.start(queryClient);

    cache.hold([queryKey]);
    queryClient.setQueryData(queryKey, TOKENS);
    await flushMicrotasks();

    expect(storage.write).not.toHaveBeenCalled();

    cache.release(queryClient, [queryKey]);
    await flushMicrotasks();

    expect(storage.write).toHaveBeenCalledTimes(1);
    cache.stop();
  });

  it('keeps a key held until every overlapping edit releases it', async () => {
    const queryClient = createQueryClient();
    const storage = createStorage();
    const queryKey = tokenWatchlistQueryKeys.hydratedFor(ACCOUNT_GROUP_ID);
    const cache = createWatchlistQueryCache({
      storage,
      logger: jest.fn(),
    });
    cache.start(queryClient);

    cache.hold([queryKey]);
    cache.hold([queryKey]);
    queryClient.setQueryData(queryKey, TOKENS);
    await flushMicrotasks();

    cache.release(queryClient, [queryKey]);
    await flushMicrotasks();

    expect(storage.write).not.toHaveBeenCalled();

    cache.release(queryClient, [queryKey]);
    await flushMicrotasks();

    expect(storage.write).toHaveBeenCalledTimes(1);
    cache.stop();
  });

  it('drops a scheduled write after the session is cleared', async () => {
    const queryClient = createQueryClient();
    const storage = createStorage();
    const cache = createWatchlistQueryCache({
      storage,
      logger: jest.fn(),
    });
    cache.start(queryClient);
    const generation = cache.getGeneration();

    queryClient.setQueryData(
      tokenWatchlistQueryKeys.hydratedFor(ACCOUNT_GROUP_ID),
      TOKENS,
    );
    cache.clear(queryClient);
    await flushMicrotasks();

    expect(cache.getGeneration()).toStrictEqual(generation + 1);
    expect(storage.write).not.toHaveBeenCalled();
    cache.stop();
  });

  it('clears both the persisted document and the query cache', () => {
    const queryClient = createQueryClient();
    const storage = createStorage('stored');
    const cache = createWatchlistQueryCache({
      storage,
      logger: jest.fn(),
    });
    queryClient.setQueryData(
      tokenWatchlistQueryKeys.hydratedFor(ACCOUNT_GROUP_ID),
      TOKENS,
    );

    cache.clear(queryClient);

    expect(storage.remove).toHaveBeenCalled();
    expect(
      queryClient.getQueryData(
        tokenWatchlistQueryKeys.hydratedFor(ACCOUNT_GROUP_ID),
      ),
    ).toBeUndefined();
  });

  it('purges only watchlist queries', () => {
    const queryClient = createQueryClient();
    const storage = createStorage('stored');
    const cache = createWatchlistQueryCache({
      storage,
      logger: jest.fn(),
    });
    queryClient.setQueryData(
      tokenWatchlistQueryKeys.hydratedFor(ACCOUNT_GROUP_ID),
      TOKENS,
    );
    queryClient.setQueryData(['unrelated', 'query'], { keep: true });

    cache.purge(queryClient);

    expect(
      queryClient.getQueryData(
        tokenWatchlistQueryKeys.hydratedFor(ACCOUNT_GROUP_ID),
      ),
    ).toBeUndefined();
    expect(queryClient.getQueryData(['unrelated', 'query'])).toStrictEqual({
      keep: true,
    });
    expect(storage.remove).toHaveBeenCalled();
  });

  it('uses the token watchlist storage key', () => {
    expect(WATCHLIST_QUERY_CACHE_STORAGE_KEY).toStrictEqual(
      '@MetaMask:tokenWatchlistQueryCache',
    );
  });

  it('keeps persisting other accounts when one key is held or malformed', async () => {
    const queryClient = createQueryClient();
    const storage = createStorage();
    const cache = createWatchlistQueryCache({
      storage,
      logger: jest.fn(),
    });
    cache.start(queryClient);

    const heldKey = tokenWatchlistQueryKeys.hydratedFor(ACCOUNT_GROUP_ID);
    const otherKey = tokenWatchlistQueryKeys.hydratedFor('other-account');
    const badKey = tokenWatchlistQueryKeys.suggestedFor(false, 'bad-account');

    queryClient.setQueryData(heldKey, TOKENS);
    await flushMicrotasks();

    cache.hold([heldKey]);
    queryClient.setQueryData(heldKey, []);
    queryClient.setQueryData(badKey, [{ symbol: 'BROKEN' }]);
    queryClient.setQueryData(otherKey, TOKENS);
    await flushMicrotasks();

    expect(findEntry(storage, otherKey)).toBeDefined();
    expect(findEntry(storage, heldKey)).toBeDefined();
    const payload = JSON.parse(storage.value() ?? '{"entries":[]}') as {
      entries: { queryKey: unknown; data: unknown[] }[];
    };
    const storedHeld = payload.entries.find(
      (entry) => JSON.stringify(entry.queryKey) === JSON.stringify(heldKey),
    );
    expect(storedHeld?.data).toStrictEqual(TOKENS);
    expect(findEntry(storage, badKey)).toBeUndefined();
    cache.stop();
  });

  it('does not remove the persisted document when stop() and clear() run with a pending write', async () => {
    const queryClient = createQueryClient();
    const storage = createStorage('existing-snapshot');
    const cache = createWatchlistQueryCache({
      storage,
      logger: jest.fn(),
    });
    cache.start(queryClient);

    queryClient.setQueryData(
      tokenWatchlistQueryKeys.hydratedFor(ACCOUNT_GROUP_ID),
      TOKENS,
    );
    cache.stop();
    queryClient.clear();
    await flushMicrotasks();

    expect(storage.write).not.toHaveBeenCalled();
    expect(storage.remove).not.toHaveBeenCalled();
    expect(storage.value()).toStrictEqual('existing-snapshot');
  });

  it('skips redundant disk writes on non-data query events and identical payloads', async () => {
    const now = 5 * WATCHLIST_QUERY_CACHE_TTL_MS;
    const queryClient = createQueryClient();
    const storage = createStorage();
    const cache = createWatchlistQueryCache({
      storage,
      now: () => now,
      logger: jest.fn(),
    });
    cache.start(queryClient);

    const key = tokenWatchlistQueryKeys.hydratedFor(ACCOUNT_GROUP_ID);
    queryClient.setQueryData(key, TOKENS, { updatedAt: now - 1000 });
    await flushMicrotasks();
    expect(storage.write).toHaveBeenCalledTimes(1);

    await queryClient.invalidateQueries({
      queryKey: key,
      exact: true,
      refetchType: 'none',
    });
    await flushMicrotasks();
    expect(storage.write).toHaveBeenCalledTimes(1);

    queryClient.setQueryData(key, TOKENS, { updatedAt: now - 1000 });
    await flushMicrotasks();
    expect(storage.write).toHaveBeenCalledTimes(1);
    cache.stop();
  });

  it('rejects entries with timestamps far in the future', () => {
    const now = 1_000_000;
    const queryClient = createQueryClient();
    const storage = createStorage(
      JSON.stringify({
        version: WATCHLIST_QUERY_CACHE_VERSION,
        entries: [
          {
            queryKey: tokenWatchlistQueryKeys.hydratedFor(ACCOUNT_GROUP_ID),
            data: TOKENS,
            updatedAt: now + 60 * 60 * 1000,
          },
        ],
      }),
    );
    const cache = createWatchlistQueryCache({
      storage,
      now: () => now,
      logger: jest.fn(),
    });

    cache.hydrate(queryClient);

    expect(
      queryClient.getQueryData(
        tokenWatchlistQueryKeys.hydratedFor(ACCOUNT_GROUP_ID),
      ),
    ).toBeUndefined();
  });
});
