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

const createStorage = (initial: string | null = null) => {
  let value = initial;
  const storage: WatchlistQueryCacheStorage & { value: () => string | null } = {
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

const createQueryClient = () =>
  new QueryClient({ defaultOptions: { queries: { retry: false } } });

const flushMicrotasks = async (): Promise<void> => {
  await Promise.resolve();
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
  });
});

describe('createWatchlistQueryCache', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('hydrates fresh account-scoped entries and skips expired ones', () => {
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

    expect(
      queryClient.getQueryData(
        tokenWatchlistQueryKeys.hydratedFor(ACCOUNT_GROUP_ID),
      ),
    ).toStrictEqual(TOKENS);
    expect(
      queryClient.getQueryState(
        tokenWatchlistQueryKeys.hydratedFor(ACCOUNT_GROUP_ID),
      )?.dataUpdatedAt,
    ).toStrictEqual(0);
    expect(
      queryClient.getQueryData(
        tokenWatchlistQueryKeys.hydratedFor('other-account'),
      ),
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

  it('writes only account-scoped entries and reports the account', async () => {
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
      TOKENS,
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
    expect(logger).toHaveBeenCalledWith(
      `[watchlist-query-cache] write account=${ACCOUNT_GROUP_ID} entries=1`,
    );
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

  it('uses the token watchlist storage key', () => {
    expect(WATCHLIST_QUERY_CACHE_STORAGE_KEY).toStrictEqual(
      '@MetaMask:tokenWatchlistQueryCache',
    );
  });
});
