import React from 'react';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import {
  QueryClient,
  QueryClientProvider,
  type UseMutationResult,
} from '@tanstack/react-query';
import { notifyManager } from '@tanstack/query-core';
import type { CaipAssetType } from '@metamask/utils';

import {
  EMPTY_BLOB,
  readFromTokenWatchList,
  type WatchlistBlob,
  writeToTokenWatchList,
} from '../storage';
import { tokenWatchlistQueryKeys } from '../../../../../core/ReactQueryService/watchlistQueryKeys';
import { clearWatchlistQueryCache } from '../../../../../core/ReactQueryService/watchlistQueryPersistence';
import type { WatchlistTokenMetadata } from '../utils/getTokens';
import {
  tokenWatchlistBatcher,
  useTokenWatchlistAddItemMutation,
  useTokenWatchlistRemoveItemMutation,
  useTokenWatchlistUpdateListMutation,
} from './useTokenWatchlistMutations';
import { syncPriceAlertsWatchlistMirror } from '../../PriceAlerts/syncWatchlistMirror';

const drainBatcher = () => tokenWatchlistBatcher.flush();

const mockedSyncMirror = syncPriceAlertsWatchlistMirror as jest.MockedFunction<
  typeof syncPriceAlertsWatchlistMirror
>;

// Override React Query's batch notify function to prevent teardown crashes.
// The default uses react-native's unstable_batchedUpdates which tries to
// require() internal modules after the Jest environment is torn down.
notifyManager.setBatchNotifyFunction((callback: () => void) => {
  callback();
});

// The global test setup at `app/util/test/testSetup.js` freezes
// `Date.now()` to a constant, which breaks lodash's `debounce` (it
// tracks elapsed time via `Date.now()`). Restore the real clock for
// every test in this suite.
const frozenDateNow = Date.now;
beforeAll(() => {
  Date.now = () => new Date().getTime();
});
afterAll(() => {
  Date.now = frozenDateNow;
});

jest.mock('../storage', () => ({
  __esModule: true,
  EMPTY_BLOB: { assets: [], version: 1 },
  readFromTokenWatchList: jest.fn(),
  writeToTokenWatchList: jest.fn(),
}));

jest.mock('../../PriceAlerts/syncWatchlistMirror', () => ({
  syncPriceAlertsWatchlistMirror: jest.fn().mockResolvedValue(undefined),
}));

let mockAccountGroupId = 'account-group-1';

jest.mock('react-redux', () => {
  const actual = jest.requireActual('react-redux');
  return {
    ...actual,
    useSelector: (selector: unknown) => {
      const { selectSelectedAccountGroupId: accountGroupSelector } =
        jest.requireActual(
          '../../../../../selectors/multichainAccounts/accountTreeController',
        );
      if (selector === accountGroupSelector) {
        return mockAccountGroupId;
      }
      return undefined;
    },
  };
});

const mockedRead = readFromTokenWatchList as jest.MockedFunction<
  typeof readFromTokenWatchList
>;
const mockedWrite = writeToTokenWatchList as jest.MockedFunction<
  typeof writeToTokenWatchList
>;

const ASSET_A = 'eip155:1/erc20:0xaaa' as CaipAssetType;
const ASSET_B = 'eip155:1/erc20:0xbbb' as CaipAssetType;
const ASSET_C = 'eip155:1/erc20:0xccc' as CaipAssetType;

const tokenFor = (assetId: CaipAssetType): WatchlistTokenMetadata => ({
  assetId,
  symbol: assetId.slice(-3).toUpperCase(),
  name: `Token ${assetId.slice(-3)}`,
  decimals: 18,
});

const hydratedFor = (
  assetIds: readonly CaipAssetType[],
): WatchlistTokenMetadata[] => assetIds.map(tokenFor);

let activeQueryClient: QueryClient | null = null;

const createWrapper = () => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: Infinity },
      mutations: { retry: false },
    },
  });
  activeQueryClient = queryClient;
  const Wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return { Wrapper, queryClient };
};

const seedCache = (queryClient: QueryClient, blob: WatchlistBlob) =>
  queryClient.setQueryData<WatchlistBlob>(tokenWatchlistQueryKeys.blob, blob);

const seedHydratedCache = (
  queryClient: QueryClient,
  tokens: WatchlistTokenMetadata[],
  accountGroupId = mockAccountGroupId,
) =>
  queryClient.setQueryData<WatchlistTokenMetadata[]>(
    tokenWatchlistQueryKeys.hydratedFor(accountGroupId),
    tokens,
  );

const readCache = (queryClient: QueryClient) =>
  queryClient.getQueryData<WatchlistBlob>(tokenWatchlistQueryKeys.blob);

const readHydratedCache = (
  queryClient: QueryClient,
  accountGroupId = mockAccountGroupId,
) =>
  queryClient.getQueryData<WatchlistTokenMetadata[]>(
    tokenWatchlistQueryKeys.hydratedFor(accountGroupId),
  );

const baseBeforeEach = (initialStorage: WatchlistBlob = EMPTY_BLOB) => {
  // Reset any leaked client from a prior test that skipped afterEach (J9).
  if (activeQueryClient) {
    activeQueryClient.getMutationCache().clear();
    activeQueryClient.getQueryCache().clear();
    activeQueryClient.clear();
    activeQueryClient = null;
  }
  jest.clearAllMocks();
  mockAccountGroupId = 'account-group-1';
  mockedRead.mockResolvedValue(initialStorage);
  mockedWrite.mockResolvedValue(undefined);
};

const baseAfterEach = async () => {
  jest.restoreAllMocks();
  // Drain any pending batch left over from the test so it cannot fire
  // against the next test's mocks. `flush()` is a no-op when the queue
  // is empty.
  await drainBatcher().catch(() => undefined);
  if (activeQueryClient) {
    activeQueryClient.getMutationCache().clear();
    activeQueryClient.getQueryCache().clear();
    activeQueryClient.clear();
    activeQueryClient = null;
  }
};

interface MutationScenario<TInput> {
  name: string;
  useHook: () => UseMutationResult<void, Error, TInput, unknown>;
  initialCache: WatchlistBlob;
  initialHydrated: WatchlistTokenMetadata[];
  initialStorage: WatchlistBlob;
  input: TInput;
  expectedOptimisticAssets: string[];
  expectedOptimisticHydrated: WatchlistTokenMetadata[];
  expectedWrittenAssets: string[];
  expectedInvalidateOnSettled: InvalidateOnSettledOptions;
}

interface InvalidateOnSettledOptions {
  blob?: boolean;
  hydrated?: boolean;
}

const scenarios: MutationScenario<unknown>[] = [
  {
    name: 'add',
    useHook: useTokenWatchlistAddItemMutation,
    initialCache: { assets: [ASSET_A], version: 1 },
    initialHydrated: hydratedFor([ASSET_A]),
    initialStorage: { assets: [ASSET_A], version: 1 },
    input: ASSET_B,
    expectedOptimisticAssets: [ASSET_A, ASSET_B],
    expectedOptimisticHydrated: hydratedFor([ASSET_A]),
    expectedWrittenAssets: [ASSET_A, ASSET_B],
    expectedInvalidateOnSettled: { blob: false, hydrated: true },
  } as MutationScenario<unknown>,
  {
    name: 'remove',
    useHook: useTokenWatchlistRemoveItemMutation,
    initialCache: { assets: [ASSET_A, ASSET_B, ASSET_C], version: 1 },
    initialHydrated: hydratedFor([ASSET_A, ASSET_B, ASSET_C]),
    initialStorage: { assets: [ASSET_A, ASSET_B, ASSET_C], version: 1 },
    input: ASSET_B,
    expectedOptimisticAssets: [ASSET_A, ASSET_C],
    expectedOptimisticHydrated: hydratedFor([ASSET_A, ASSET_C]),
    expectedWrittenAssets: [ASSET_A, ASSET_C],
    expectedInvalidateOnSettled: { blob: false, hydrated: false },
  } as MutationScenario<unknown>,
  {
    name: 'update',
    useHook: useTokenWatchlistUpdateListMutation,
    initialCache: { assets: [ASSET_A, ASSET_B, ASSET_C], version: 1 },
    initialHydrated: hydratedFor([ASSET_A, ASSET_B, ASSET_C]),
    initialStorage: { assets: [ASSET_A, ASSET_B, ASSET_C], version: 1 },
    input: [ASSET_C, ASSET_A, ASSET_B],
    expectedOptimisticAssets: [ASSET_C, ASSET_A, ASSET_B],
    expectedOptimisticHydrated: hydratedFor([ASSET_C, ASSET_A, ASSET_B]),
    expectedWrittenAssets: [ASSET_C, ASSET_A, ASSET_B],
    expectedInvalidateOnSettled: { blob: false, hydrated: false },
  } as MutationScenario<unknown>,
];

describe.each(scenarios)('useTokenWatchlist $name mutation', (scenario) => {
  beforeEach(() => baseBeforeEach(scenario.initialStorage));
  afterEach(baseAfterEach);

  it('writes the expected blob to storage', async () => {
    const { Wrapper, queryClient } = createWrapper();
    seedCache(queryClient, scenario.initialCache);
    seedHydratedCache(queryClient, scenario.initialHydrated);

    const { result } = renderHook(() => scenario.useHook(), {
      wrapper: Wrapper,
    });

    await act(async () => {
      const pending = result.current.mutateAsync(scenario.input);
      await drainBatcher();
      await pending;
    });

    expect(mockedWrite).toHaveBeenCalledTimes(1);
    expect(mockedWrite).toHaveBeenCalledWith({
      assets: scenario.expectedWrittenAssets,
      version: 1,
    });
    expect(mockedSyncMirror).toHaveBeenCalledWith(
      scenario.initialStorage.assets,
      scenario.expectedWrittenAssets,
    );
  });

  it('optimistically updates the blob cache before the storage write completes', async () => {
    let resolveWrite: (() => void) | null = null;
    mockedWrite.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          resolveWrite = () => resolve();
        }),
    );

    const { Wrapper, queryClient } = createWrapper();
    seedCache(queryClient, scenario.initialCache);
    seedHydratedCache(queryClient, scenario.initialHydrated);

    const { result } = renderHook(() => scenario.useHook(), {
      wrapper: Wrapper,
    });

    act(() => {
      result.current.mutate(scenario.input);
    });

    await waitFor(() =>
      expect(readCache(queryClient)).toStrictEqual({
        assets: scenario.expectedOptimisticAssets,
        version: 1,
      }),
    );
    await waitFor(() =>
      expect(readHydratedCache(queryClient)).toStrictEqual(
        scenario.expectedOptimisticHydrated,
      ),
    );
    expect(mockedWrite).not.toHaveBeenCalled();

    const flushPromise = drainBatcher();
    await waitFor(() => expect(mockedWrite).toHaveBeenCalledTimes(1));
    expect(resolveWrite).not.toBeNull();

    await act(async () => {
      (resolveWrite as () => void)();
      await flushPromise;
      await waitFor(() => expect(result.current.isSuccess).toBe(true));
    });
  });

  it('rolls back the optimistic cache update when the storage write fails', async () => {
    const failure = new Error('write failed');
    mockedWrite.mockRejectedValue(failure);

    const { Wrapper, queryClient } = createWrapper();
    seedCache(queryClient, scenario.initialCache);
    seedHydratedCache(queryClient, scenario.initialHydrated);

    const { result } = renderHook(() => scenario.useHook(), {
      wrapper: Wrapper,
    });

    await act(async () => {
      const pending = result.current.mutateAsync(scenario.input);
      await drainBatcher().catch(() => undefined);
      await expect(pending).rejects.toBe(failure);
    });

    expect(readCache(queryClient)).toStrictEqual(scenario.initialCache);
    expect(readHydratedCache(queryClient)).toStrictEqual(
      scenario.initialHydrated,
    );
  });

  it('does not roll back after the wallet session is cleared mid-write', async () => {
    mockedWrite.mockRejectedValue(new Error('write failed'));

    const { Wrapper, queryClient } = createWrapper();
    seedCache(queryClient, scenario.initialCache);
    seedHydratedCache(queryClient, scenario.initialHydrated);

    const { result } = renderHook(() => scenario.useHook(), {
      wrapper: Wrapper,
    });

    act(() => {
      result.current.mutate(scenario.input);
    });
    await waitFor(() =>
      expect(readCache(queryClient)).toStrictEqual({
        assets: scenario.expectedOptimisticAssets,
        version: 1,
      }),
    );

    clearWatchlistQueryCache(queryClient);
    await act(async () => {
      await drainBatcher().catch(() => undefined);
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(readCache(queryClient)).toBeUndefined();
    expect(readHydratedCache(queryClient)).toBeUndefined();
  });

  it('invalidates the expected watchlist queries once the batcher drains', async () => {
    const { Wrapper, queryClient } = createWrapper();
    seedCache(queryClient, scenario.initialCache);
    seedHydratedCache(queryClient, scenario.initialHydrated);
    const invalidateSpy = jest.spyOn(queryClient, 'invalidateQueries');

    const { result } = renderHook(() => scenario.useHook(), {
      wrapper: Wrapper,
    });

    await act(async () => {
      const pending = result.current.mutateAsync(scenario.input);
      await drainBatcher();
      await pending;
    });

    const { expectedInvalidateOnSettled } = scenario;

    if (expectedInvalidateOnSettled.blob !== false) {
      expect(invalidateSpy).toHaveBeenCalledWith({
        queryKey: tokenWatchlistQueryKeys.blob,
      });
    } else {
      expect(invalidateSpy).not.toHaveBeenCalledWith({
        queryKey: tokenWatchlistQueryKeys.blob,
      });
    }

    if (expectedInvalidateOnSettled.hydrated !== false) {
      expect(invalidateSpy).toHaveBeenCalledWith({
        queryKey: tokenWatchlistQueryKeys.hydrated,
      });
    } else {
      expect(invalidateSpy).not.toHaveBeenCalledWith({
        queryKey: tokenWatchlistQueryKeys.hydrated,
      });
    }
  });
});

describe('useTokenWatchlistAddItemMutation (specifics)', () => {
  beforeEach(() => baseBeforeEach(EMPTY_BLOB));
  afterEach(baseAfterEach);

  it('appends multiple asset ids passed as an array and de-duplicates against existing assets', async () => {
    mockedRead.mockResolvedValue({ assets: [ASSET_A], version: 1 });
    const { Wrapper } = createWrapper();
    const { result } = renderHook(() => useTokenWatchlistAddItemMutation(), {
      wrapper: Wrapper,
    });

    await act(async () => {
      const pending = result.current.mutateAsync([ASSET_A, ASSET_B, ASSET_C]);
      await drainBatcher();
      await pending;
    });

    expect(mockedWrite).toHaveBeenCalledWith({
      assets: [ASSET_A, ASSET_B, ASSET_C],
      version: 1,
    });
  });

  it('fires hook-level onSuccess even when the component unmounts before the batch settles', async () => {
    const onSuccess = jest.fn();
    const { Wrapper, queryClient } = createWrapper();
    seedCache(queryClient, { assets: [ASSET_A], version: 1 });

    const { result, unmount } = renderHook(
      () => useTokenWatchlistAddItemMutation({ onSuccess }),
      { wrapper: Wrapper },
    );

    act(() => {
      result.current.mutate(ASSET_B);
    });

    await waitFor(() =>
      expect(readCache(queryClient)).toStrictEqual({
        assets: [ASSET_A, ASSET_B],
        version: 1,
      }),
    );

    unmount();

    await act(async () => {
      await drainBatcher();
    });

    await waitFor(() => {
      expect(onSuccess).toHaveBeenCalledTimes(1);
    });
    expect(onSuccess).toHaveBeenCalledWith(ASSET_B);
  });
});

describe('useTokenWatchlistRemoveItemMutation (specifics)', () => {
  const initial: WatchlistBlob = {
    assets: [ASSET_A, ASSET_B, ASSET_C],
    version: 1,
  };

  beforeEach(() => baseBeforeEach(initial));
  afterEach(baseAfterEach);

  it('removes multiple asset ids passed as an array', async () => {
    const { Wrapper, queryClient } = createWrapper();
    seedCache(queryClient, initial);

    const { result } = renderHook(() => useTokenWatchlistRemoveItemMutation(), {
      wrapper: Wrapper,
    });

    await act(async () => {
      const pending = result.current.mutateAsync([ASSET_A, ASSET_C]);
      await drainBatcher();
      await pending;
    });

    expect(mockedWrite).toHaveBeenCalledWith({
      assets: [ASSET_B],
      version: 1,
    });
  });

  it('is a no-op against ids that are not in the persisted blob', async () => {
    const { Wrapper, queryClient } = createWrapper();
    seedCache(queryClient, initial);

    const { result } = renderHook(() => useTokenWatchlistRemoveItemMutation(), {
      wrapper: Wrapper,
    });

    await act(async () => {
      const pending = result.current.mutateAsync(
        'eip155:1/erc20:0xdoesnotexist' as CaipAssetType,
      );
      await drainBatcher();
      await pending;
    });

    expect(mockedWrite).toHaveBeenCalledWith(initial);
  });

  it('optimistically removes from hydrated cache when blob cache is unset', async () => {
    const ASSET_D = 'eip155:8453/slip44:60' as CaipAssetType;
    const { Wrapper, queryClient } = createWrapper();
    seedHydratedCache(
      queryClient,
      hydratedFor([ASSET_A, ASSET_B, ASSET_C, ASSET_D]),
    );

    const { result } = renderHook(() => useTokenWatchlistRemoveItemMutation(), {
      wrapper: Wrapper,
    });

    act(() => {
      result.current.mutate(ASSET_D);
    });

    await waitFor(() =>
      expect(readHydratedCache(queryClient)).toStrictEqual(
        hydratedFor([ASSET_A, ASSET_B, ASSET_C]),
      ),
    );
    expect(readCache(queryClient)).toStrictEqual({
      assets: [ASSET_A, ASSET_B, ASSET_C],
      version: 1,
    });
  });

  it('rolls back blob cache to unset when remove fails with cold blob cache', async () => {
    const failure = new Error('write failed');
    mockedWrite.mockRejectedValue(failure);

    const ASSET_D = 'eip155:8453/slip44:60' as CaipAssetType;
    const { Wrapper, queryClient } = createWrapper();
    seedHydratedCache(
      queryClient,
      hydratedFor([ASSET_A, ASSET_B, ASSET_C, ASSET_D]),
    );

    const { result } = renderHook(() => useTokenWatchlistRemoveItemMutation(), {
      wrapper: Wrapper,
    });

    await act(async () => {
      const pending = result.current.mutateAsync(ASSET_D);
      await drainBatcher().catch(() => undefined);
      await expect(pending).rejects.toBe(failure);
    });

    expect(readCache(queryClient)).toBeUndefined();
    expect(readHydratedCache(queryClient)).toStrictEqual(
      hydratedFor([ASSET_A, ASSET_B, ASSET_C, ASSET_D]),
    );
  });

  it('optimistically removes ids case-insensitively from the hydrated cache', async () => {
    const mixedCaseAsset = 'eip155:1/ERC20:0xbbb' as CaipAssetType;
    const { Wrapper, queryClient } = createWrapper();
    seedCache(queryClient, {
      assets: [ASSET_A, mixedCaseAsset, ASSET_C],
      version: 1,
    });
    seedHydratedCache(
      queryClient,
      hydratedFor([ASSET_A, mixedCaseAsset, ASSET_C]),
    );

    const { result } = renderHook(() => useTokenWatchlistRemoveItemMutation(), {
      wrapper: Wrapper,
    });

    act(() => {
      result.current.mutate(ASSET_B);
    });

    await waitFor(() =>
      expect(readHydratedCache(queryClient)).toStrictEqual(
        hydratedFor([ASSET_A, ASSET_C]),
      ),
    );
  });

  it('removes ids case-insensitively against the persisted blob', async () => {
    mockedRead.mockResolvedValue({
      assets: ['eip155:1/ERC20:0xbbb'],
      version: 1,
    });
    const { Wrapper, queryClient } = createWrapper();
    seedCache(queryClient, {
      assets: ['eip155:1/ERC20:0xbbb'],
      version: 1,
    });

    const { result } = renderHook(() => useTokenWatchlistRemoveItemMutation(), {
      wrapper: Wrapper,
    });

    await act(async () => {
      const pending = result.current.mutateAsync(
        'eip155:1/erc20:0xbbb' as CaipAssetType,
      );
      await drainBatcher();
      await pending;
    });

    expect(mockedWrite).toHaveBeenCalledWith({
      assets: [],
      version: 1,
    });
  });

  it('fires hook-level onSuccess even when the component unmounts before the batch settles', async () => {
    const onSuccess = jest.fn();
    const { Wrapper, queryClient } = createWrapper();
    seedCache(queryClient, initial);

    const { result, unmount } = renderHook(
      () => useTokenWatchlistRemoveItemMutation({ onSuccess }),
      { wrapper: Wrapper },
    );

    act(() => {
      result.current.mutate(ASSET_B);
    });

    await waitFor(() =>
      expect(readCache(queryClient)).toStrictEqual({
        assets: [ASSET_A, ASSET_C],
        version: 1,
      }),
    );

    unmount();

    await act(async () => {
      await drainBatcher();
    });

    await waitFor(() => {
      expect(onSuccess).toHaveBeenCalledTimes(1);
    });
    expect(onSuccess).toHaveBeenCalledWith(ASSET_B);
  });
});

describe('useTokenWatchlistUpdateListMutation (specifics)', () => {
  beforeEach(() => baseBeforeEach(EMPTY_BLOB));
  afterEach(baseAfterEach);

  it('preserves blob fields outside of `assets` when writing the new ordering', async () => {
    mockedRead.mockResolvedValue({ assets: [ASSET_A, ASSET_B], version: 1 });

    const { Wrapper } = createWrapper();
    const { result } = renderHook(() => useTokenWatchlistUpdateListMutation(), {
      wrapper: Wrapper,
    });

    await act(async () => {
      const pending = result.current.mutateAsync([ASSET_B, ASSET_A]);
      await drainBatcher();
      await pending;
    });

    expect(mockedWrite).toHaveBeenCalledWith({
      assets: [ASSET_B, ASSET_A],
      version: 1,
    });
  });
});

describe('shared tokenWatchlistBatcher cross-mutation coalescing', () => {
  beforeEach(() => baseBeforeEach({ assets: [ASSET_A], version: 1 }));
  afterEach(baseAfterEach);

  it('reduces a burst of add/remove/replace ops from different hooks into a single read-modify-write', async () => {
    const { Wrapper, queryClient } = createWrapper();
    seedCache(queryClient, { assets: [ASSET_A], version: 1 });

    const { result: add } = renderHook(
      () => useTokenWatchlistAddItemMutation(),
      { wrapper: Wrapper },
    );
    const { result: remove } = renderHook(
      () => useTokenWatchlistRemoveItemMutation(),
      { wrapper: Wrapper },
    );
    const { result: update } = renderHook(
      () => useTokenWatchlistUpdateListMutation(),
      { wrapper: Wrapper },
    );

    await act(async () => {
      const pending = Promise.all([
        add.current.mutateAsync(ASSET_B),
        remove.current.mutateAsync(ASSET_A),
        add.current.mutateAsync(ASSET_C),
      ]);
      await drainBatcher();
      await pending;
    });

    expect(mockedRead).toHaveBeenCalledTimes(1);
    expect(mockedWrite).toHaveBeenCalledTimes(1);
    // Reduction order: [A] → add(B) → [A,B] → remove(A) → [B] → add(C) → [B,C]
    expect(mockedWrite).toHaveBeenCalledWith({
      assets: [ASSET_B, ASSET_C],
      version: 1,
    });
  });

  it('cancels out a toggle (add then remove of the same id) within the debounce window', async () => {
    const { Wrapper, queryClient } = createWrapper();
    seedCache(queryClient, { assets: [ASSET_A], version: 1 });

    const { result: add } = renderHook(
      () => useTokenWatchlistAddItemMutation(),
      { wrapper: Wrapper },
    );
    const { result: remove } = renderHook(
      () => useTokenWatchlistRemoveItemMutation(),
      { wrapper: Wrapper },
    );

    await act(async () => {
      const pending = Promise.all([
        add.current.mutateAsync(ASSET_B),
        remove.current.mutateAsync(ASSET_B),
      ]);
      await drainBatcher();
      await pending;
    });

    expect(mockedWrite).toHaveBeenCalledTimes(1);
    // add(B) then remove(B) collapse to the original state.
    expect(mockedWrite).toHaveBeenCalledWith({
      assets: [ASSET_A],
      version: 1,
    });
  });

  it('does not invalidate hydrated when add is unwatched before add settles', async () => {
    const { Wrapper, queryClient } = createWrapper();
    seedCache(queryClient, { assets: [ASSET_A], version: 1 });
    seedHydratedCache(queryClient, hydratedFor([ASSET_A]));
    const invalidateSpy = jest.spyOn(queryClient, 'invalidateQueries');

    const { result: add } = renderHook(
      () => useTokenWatchlistAddItemMutation(),
      { wrapper: Wrapper },
    );
    const { result: remove } = renderHook(
      () => useTokenWatchlistRemoveItemMutation(),
      { wrapper: Wrapper },
    );

    await act(async () => {
      const pendingAdd = add.current.mutateAsync(ASSET_B);
      const pendingRemove = remove.current.mutateAsync(ASSET_B);
      await drainBatcher();
      await Promise.all([pendingAdd, pendingRemove]);
    });

    expect(invalidateSpy).not.toHaveBeenCalledWith({
      queryKey: tokenWatchlistQueryKeys.hydrated,
    });
    expect(readCache(queryClient)).toStrictEqual({
      assets: [ASSET_A],
      version: 1,
    });
    expect(readHydratedCache(queryClient)).toStrictEqual(
      hydratedFor([ASSET_A]),
    );
  });

  it('lets a replace op overwrite any add/remove ops submitted before it in the same batch', async () => {
    const { Wrapper, queryClient } = createWrapper();
    seedCache(queryClient, { assets: [ASSET_A], version: 1 });

    const { result: add } = renderHook(
      () => useTokenWatchlistAddItemMutation(),
      { wrapper: Wrapper },
    );
    const { result: update } = renderHook(
      () => useTokenWatchlistUpdateListMutation(),
      { wrapper: Wrapper },
    );

    await act(async () => {
      const pending = Promise.all([
        add.current.mutateAsync(ASSET_B),
        add.current.mutateAsync(ASSET_C),
        update.current.mutateAsync([ASSET_C, ASSET_A]),
      ]);
      await drainBatcher();
      await pending;
    });

    expect(mockedWrite).toHaveBeenCalledTimes(1);
    expect(mockedWrite).toHaveBeenCalledWith({
      assets: [ASSET_C, ASSET_A],
      version: 1,
    });
  });

  it('does not borrow another account hydrated cache when blob is cold', async () => {
    const { Wrapper, queryClient } = createWrapper();
    seedHydratedCache(queryClient, hydratedFor([ASSET_A]), 'account-group-1');
    mockAccountGroupId = 'account-group-2';

    const invalidateSpy = jest.spyOn(queryClient, 'invalidateQueries');
    const { result } = renderHook(() => useTokenWatchlistAddItemMutation(), {
      wrapper: Wrapper,
    });

    await act(async () => {
      const pending = result.current.mutateAsync(ASSET_B);
      await drainBatcher();
      await pending;
    });

    expect(readCache(queryClient)).toStrictEqual({
      assets: [ASSET_B],
      version: 1,
    });
    expect(readHydratedCache(queryClient, 'account-group-1')).toStrictEqual(
      hydratedFor([ASSET_A]),
    );
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: tokenWatchlistQueryKeys.blob,
    });
  });
});
