import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react-native';

import { readFromTokenWatchList } from '../storage';
import { getTokens } from '../utils/getTokens';
import { tokenWatchlistQueryKeys } from '../../../../../core/ReactQueryService/watchlistQueryKeys';
import {
  useTokenWatchlistQuery,
  WATCHLIST_QUERY_STALE_TIME_MS,
} from './useTokenWatchlistQuery';

jest.mock('../storage', () => ({
  readFromTokenWatchList: jest.fn(),
}));

jest.mock('../utils/getTokens', () => ({
  getTokens: jest.fn(),
}));

jest.mock('./useWatchlistTimeToContent', () => ({
  useWatchlistTimeToContent: jest.fn(),
}));

let mockAssetsByChain: Record<string, unknown[]> = {};
let mockIsWatchlistEnabled = true;
let mockAccountGroupId = 'account-group-1';

jest.mock('react-redux', () => {
  const actual = jest.requireActual('react-redux');
  return {
    ...actual,
    useSelector: (selector: unknown) => {
      // Lazy-require the selectors here (inside the factory) so jest's mock
      // hoisting can resolve them. Comparing by reference is robust to
      // selector renaming because both call sites import the same symbol.
      const { selectTokenWatchlistEnabled: enabledSelector } =
        jest.requireActual('../../../Assets/selectors/featureFlags');
      const { selectAssetsBySelectedAccountGroup: assetsSelector } =
        jest.requireActual('../../../../../selectors/assets/assets-list');
      const { selectSelectedAccountGroupId: accountGroupSelector } =
        jest.requireActual(
          '../../../../../selectors/multichainAccounts/accountTreeController',
        );
      if (selector === enabledSelector) {
        return mockIsWatchlistEnabled;
      }
      if (selector === assetsSelector) {
        return mockAssetsByChain;
      }
      if (selector === accountGroupSelector) {
        return mockAccountGroupId;
      }
      return undefined;
    },
  };
});

const mockedReadFromTokenWatchList =
  readFromTokenWatchList as jest.MockedFunction<typeof readFromTokenWatchList>;
const mockedGetTokens = getTokens as jest.MockedFunction<typeof getTokens>;

const createWrapper = () => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const Wrapper = ({ children }: { children: React.ReactNode }) =>
    React.createElement(QueryClientProvider, { client: queryClient }, children);
  return { Wrapper, queryClient };
};

describe('useTokenWatchlistQuery', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAssetsByChain = {};
    mockIsWatchlistEnabled = true;
    mockAccountGroupId = 'account-group-1';
  });

  it('exposes a 60s stale time matching the tech spec', () => {
    expect(WATCHLIST_QUERY_STALE_TIME_MS).toStrictEqual(60_000);
  });

  it('uses the structured `tokenWatchlist/blob` query key', async () => {
    const { Wrapper, queryClient } = createWrapper();
    mockedReadFromTokenWatchList.mockResolvedValue({
      assets: [],
      version: 1,
    });
    mockedGetTokens.mockResolvedValue([]);

    const { result } = renderHook(() => useTokenWatchlistQuery(), {
      wrapper: Wrapper,
    });

    await waitFor(() => {
      expect(result.current.isSuccess).toStrictEqual(true);
    });

    expect(
      queryClient.getQueryData(
        tokenWatchlistQueryKeys.hydratedFor(mockAccountGroupId),
      ),
    ).toStrictEqual([]);
  });

  it('returns an empty list and skips the network when storage is empty', async () => {
    const { Wrapper } = createWrapper();
    mockedReadFromTokenWatchList.mockResolvedValue({
      assets: [],
      version: 1,
    });
    mockedGetTokens.mockResolvedValue([]);

    const { result } = renderHook(() => useTokenWatchlistQuery(), {
      wrapper: Wrapper,
    });

    await waitFor(() => {
      expect(result.current.isSuccess).toStrictEqual(true);
    });

    expect(mockedGetTokens).not.toHaveBeenCalled();
    expect(result.current.data).toStrictEqual([]);
  });

  it('hydrates storage IDs into tokens via getTokens', async () => {
    const { Wrapper } = createWrapper();
    mockedReadFromTokenWatchList.mockResolvedValue({
      assets: ['eip155:1/slip44:60'],
      version: 1,
    });
    mockedGetTokens.mockResolvedValue([
      {
        assetId: 'eip155:1/slip44:60',
        symbol: 'ETH',
        name: 'Ethereum',
        decimals: 18,
      },
    ]);

    const { result } = renderHook(() => useTokenWatchlistQuery(), {
      wrapper: Wrapper,
    });

    await waitFor(() => {
      expect(result.current.isSuccess).toStrictEqual(true);
    });

    expect(mockedGetTokens).toHaveBeenCalledWith(['eip155:1/slip44:60']);
    expect(result.current.data).toStrictEqual([
      {
        assetId: 'eip155:1/slip44:60',
        symbol: 'ETH',
        name: 'Ethereum',
        decimals: 18,
        balance: '0',
        balanceFiat: undefined,
        fiatCurrency: undefined,
        isInWallet: false,
      },
    ]);
  });

  it('drops tokens removed from the optimistic blob while getTokens is in flight', async () => {
    const { Wrapper, queryClient } = createWrapper();
    mockedReadFromTokenWatchList.mockResolvedValue({
      assets: ['eip155:1/slip44:60', 'eip155:1/erc20:0xbbb'],
      version: 1,
    });

    interface TokenFixture {
      assetId: string;
      symbol: string;
      name: string;
      decimals: number;
    }
    let resolveGetTokens!: (value: TokenFixture[]) => void;
    mockedGetTokens.mockImplementation(
      () =>
        new Promise<TokenFixture[]>((resolve) => {
          resolveGetTokens = resolve;
        }),
    );

    const { result } = renderHook(() => useTokenWatchlistQuery(), {
      wrapper: Wrapper,
    });

    await waitFor(() => {
      expect(mockedGetTokens).toHaveBeenCalled();
    });

    // Simulate remove winning while Token API hydration is still pending.
    queryClient.setQueryData(tokenWatchlistQueryKeys.blob, {
      assets: ['eip155:1/slip44:60'],
      version: 1,
    });

    resolveGetTokens([
      {
        assetId: 'eip155:1/slip44:60',
        symbol: 'ETH',
        name: 'Ethereum',
        decimals: 18,
      },
      {
        assetId: 'eip155:1/erc20:0xbbb',
        symbol: 'BBB',
        name: 'Token BBB',
        decimals: 18,
      },
    ]);

    await waitFor(() => {
      expect(result.current.isSuccess).toStrictEqual(true);
    });

    expect(result.current.data?.map((token) => token.assetId)).toStrictEqual([
      'eip155:1/slip44:60',
    ]);
  });

  it('hydrates the user balance from controller state for watched tokens held by the wallet', async () => {
    mockAssetsByChain = {
      'eip155:1': [
        {
          assetId: 'eip155:1/slip44:60',
          balance: '1.234',
          fiat: { balance: 2468, currency: 'usd' },
        },
      ],
    };
    const { Wrapper } = createWrapper();
    mockedReadFromTokenWatchList.mockResolvedValue({
      assets: ['eip155:1/slip44:60'],
      version: 1,
    });
    mockedGetTokens.mockResolvedValue([
      {
        assetId: 'eip155:1/slip44:60',
        symbol: 'ETH',
        name: 'Ethereum',
        decimals: 18,
      },
    ]);

    const { result } = renderHook(() => useTokenWatchlistQuery(), {
      wrapper: Wrapper,
    });

    await waitFor(() => {
      expect(result.current.isSuccess).toStrictEqual(true);
    });

    expect(result.current.data).toStrictEqual([
      {
        assetId: 'eip155:1/slip44:60',
        symbol: 'ETH',
        name: 'Ethereum',
        decimals: 18,
        balance: '1.234',
        balanceFiat: 2468,
        fiatCurrency: 'usd',
        isInWallet: true,
      },
    ]);
  });

  it('surfaces storage errors through the query error state', async () => {
    const { Wrapper } = createWrapper();
    mockedReadFromTokenWatchList.mockRejectedValue(new Error('storage boom'));

    const { result } = renderHook(() => useTokenWatchlistQuery(), {
      wrapper: Wrapper,
    });

    await waitFor(() => {
      expect(result.current.isError).toStrictEqual(true);
    });

    expect(result.current.error).toStrictEqual(new Error('storage boom'));
  });

  it('does not carry cached data into another account', () => {
    const { Wrapper, queryClient } = createWrapper();
    queryClient.setQueryData(
      tokenWatchlistQueryKeys.hydratedFor(mockAccountGroupId),
      [
        {
          assetId: 'eip155:1/slip44:60',
          symbol: 'ETH',
          name: 'Ethereum',
          decimals: 18,
        },
      ],
    );

    const { result, rerender } = renderHook(
      () => useTokenWatchlistQuery({ skipRemoteFetch: true }),
      { wrapper: Wrapper },
    );
    expect(result.current.data).toHaveLength(1);

    mockAccountGroupId = 'account-group-2';
    rerender(undefined);

    expect(result.current.data).toBeUndefined();
    expect(
      queryClient.getQueryData(
        tokenWatchlistQueryKeys.hydratedFor('account-group-1'),
      ),
    ).toHaveLength(1);
  });

  it('keeps cached data when the mount refresh fails', async () => {
    const { Wrapper, queryClient } = createWrapper();
    queryClient.setQueryData(
      tokenWatchlistQueryKeys.hydratedFor(mockAccountGroupId),
      [
        {
          assetId: 'eip155:1/slip44:60',
          symbol: 'ETH',
          name: 'Ethereum',
          decimals: 18,
        },
      ],
      { updatedAt: 0 },
    );
    mockedReadFromTokenWatchList.mockResolvedValue({
      assets: ['eip155:1/slip44:60'],
      version: 1,
    });
    mockedGetTokens.mockRejectedValue(new Error('offline'));
    await queryClient.invalidateQueries({
      queryKey: tokenWatchlistQueryKeys.hydratedFor(mockAccountGroupId),
      exact: true,
    });

    const { result } = renderHook(() => useTokenWatchlistQuery(), {
      wrapper: Wrapper,
    });

    await waitFor(() => {
      expect(mockedGetTokens).toHaveBeenCalled();
      expect(result.current.isFetching).toStrictEqual(false);
    });

    expect(result.current.data?.[0]?.assetId).toStrictEqual(
      'eip155:1/slip44:60',
    );
    expect(result.current.error).toBeDefined();
  });

  it('uses cached data without remote hydration when requested', () => {
    const { Wrapper, queryClient } = createWrapper();
    queryClient.setQueryData(
      tokenWatchlistQueryKeys.hydratedFor(mockAccountGroupId),
      [
        {
          assetId: 'eip155:1/slip44:60',
          symbol: 'ETH',
          name: 'Ethereum',
          decimals: 18,
        },
      ],
    );

    const { result } = renderHook(
      () => useTokenWatchlistQuery({ skipRemoteFetch: true }),
      { wrapper: Wrapper },
    );

    expect(result.current.data?.[0]?.assetId).toStrictEqual(
      'eip155:1/slip44:60',
    );
    expect(result.current.fetchStatus).toStrictEqual('idle');
    expect(mockedReadFromTokenWatchList).not.toHaveBeenCalled();
    expect(mockedGetTokens).not.toHaveBeenCalled();
  });

  it('reuses the blob cache and skips readFromTokenWatchList when it is already populated', async () => {
    const { Wrapper, queryClient } = createWrapper();
    queryClient.setQueryData(tokenWatchlistQueryKeys.blob, {
      assets: ['eip155:1/slip44:60'],
      version: 1,
    });
    mockedGetTokens.mockResolvedValue([
      {
        assetId: 'eip155:1/slip44:60',
        symbol: 'ETH',
        name: 'Ethereum',
        decimals: 18,
      },
    ]);

    const { result } = renderHook(() => useTokenWatchlistQuery(), {
      wrapper: Wrapper,
    });

    await waitFor(() => {
      expect(result.current.isSuccess).toStrictEqual(true);
    });

    expect(mockedReadFromTokenWatchList).not.toHaveBeenCalled();
    expect(mockedGetTokens).toHaveBeenCalledWith(['eip155:1/slip44:60']);
    expect(result.current.data?.[0]?.assetId).toStrictEqual(
      'eip155:1/slip44:60',
    );
  });

  it('makes only one readFromTokenWatchList call when blob and hydrated queries start simultaneously', async () => {
    const { Wrapper, queryClient } = createWrapper();
    mockedReadFromTokenWatchList.mockResolvedValue({
      assets: ['eip155:1/slip44:60'],
      version: 1,
    });
    mockedGetTokens.mockResolvedValue([
      {
        assetId: 'eip155:1/slip44:60',
        symbol: 'ETH',
        name: 'Ethereum',
        decimals: 18,
      },
    ]);

    // Start the blob fetch; the hydrated query will share the same call.
    // eslint-disable-next-line @typescript-eslint/no-floating-promises -- fire-and-forget prefetch intentional
    queryClient.prefetchQuery({
      queryKey: tokenWatchlistQueryKeys.blob,
      queryFn: async () => readFromTokenWatchList(),
      staleTime: Infinity,
    });

    const { result } = renderHook(() => useTokenWatchlistQuery(), {
      wrapper: Wrapper,
    });

    await waitFor(() => {
      expect(result.current.isSuccess).toStrictEqual(true);
    });

    expect(mockedReadFromTokenWatchList).toHaveBeenCalledTimes(1);
  });

  describe('when the watchlist feature flag is disabled', () => {
    beforeEach(() => {
      mockIsWatchlistEnabled = false;
    });

    it('keeps the query disabled and never reads storage or hits the network', async () => {
      const { Wrapper } = createWrapper();
      mockedReadFromTokenWatchList.mockResolvedValue({
        assets: ['eip155:1/slip44:60'],
        version: 1,
      });
      mockedGetTokens.mockResolvedValue([
        {
          assetId: 'eip155:1/slip44:60',
          symbol: 'ETH',
          name: 'Ethereum',
          decimals: 18,
        },
      ]);

      const { result } = renderHook(() => useTokenWatchlistQuery(), {
        wrapper: Wrapper,
      });

      // TanStack Query v4 reports `status: 'loading'` whenever data is
      // undefined, so the canonical "disabled" signal is `fetchStatus`
      // plus the queryFn never being called.
      expect(result.current.fetchStatus).toStrictEqual('idle');
      expect(result.current.isFetching).toStrictEqual(false);
      expect(result.current.data).toBeUndefined();
      expect(mockedReadFromTokenWatchList).not.toHaveBeenCalled();
      expect(mockedGetTokens).not.toHaveBeenCalled();
    });
  });

  describe('when suggestedTokens is provided', () => {
    const suggestedTokens = [
      'eip155:1/slip44:60',
      'bip122:000000000019d6689c085ae165831e93/slip44:0',
    ] as const;

    it('skips storage and hydrates the provided IDs via getTokens', async () => {
      const { Wrapper } = createWrapper();
      mockedReadFromTokenWatchList.mockResolvedValue({
        assets: ['unused'],
        version: 1,
      });
      mockedGetTokens.mockResolvedValue([
        {
          assetId: 'eip155:1/slip44:60',
          symbol: 'ETH',
          name: 'Ethereum',
          decimals: 18,
        },
        {
          assetId: 'bip122:000000000019d6689c085ae165831e93/slip44:0',
          symbol: 'BTC',
          name: 'Bitcoin',
          decimals: 8,
        },
      ]);

      const { result } = renderHook(
        () => useTokenWatchlistQuery({ suggestedTokens }),
        { wrapper: Wrapper },
      );

      await waitFor(() => {
        expect(result.current.isSuccess).toStrictEqual(true);
      });

      expect(mockedReadFromTokenWatchList).not.toHaveBeenCalled();
      expect(mockedGetTokens).toHaveBeenCalledWith(suggestedTokens);
      expect(result.current.data?.map((t) => t.symbol)).toStrictEqual([
        'ETH',
        'BTC',
      ]);
    });

    it('caches under the structured `tokenWatchlist/suggested` query key', async () => {
      const { Wrapper, queryClient } = createWrapper();
      mockedGetTokens.mockResolvedValue([]);

      const { result } = renderHook(
        () => useTokenWatchlistQuery({ suggestedTokens }),
        { wrapper: Wrapper },
      );

      await waitFor(() => {
        expect(result.current.isSuccess).toStrictEqual(true);
      });

      expect(
        queryClient.getQueryData(
          tokenWatchlistQueryKeys.suggestedFor(false, mockAccountGroupId),
        ),
      ).toStrictEqual([]);
      expect(
        queryClient.getQueryData(
          tokenWatchlistQueryKeys.hydratedFor(mockAccountGroupId),
        ),
      ).toBeUndefined();
    });

    it('still hydrates balance from controller state for held tokens', async () => {
      mockAssetsByChain = {
        'eip155:1': [
          {
            assetId: 'eip155:1/slip44:60',
            balance: '0.5',
            fiat: { balance: 1500, currency: 'usd' },
          },
        ],
      };
      const { Wrapper } = createWrapper();
      mockedGetTokens.mockResolvedValue([
        {
          assetId: 'eip155:1/slip44:60',
          symbol: 'ETH',
          name: 'Ethereum',
          decimals: 18,
        },
      ]);

      const { result } = renderHook(
        () => useTokenWatchlistQuery({ suggestedTokens }),
        { wrapper: Wrapper },
      );

      await waitFor(() => {
        expect(result.current.isSuccess).toStrictEqual(true);
      });

      expect(result.current.data?.[0]).toStrictEqual({
        assetId: 'eip155:1/slip44:60',
        symbol: 'ETH',
        name: 'Ethereum',
        decimals: 18,
        balance: '0.5',
        balanceFiat: 1500,
        fiatCurrency: 'usd',
        isInWallet: true,
      });
    });

    it('stays disabled when the watchlist feature flag is off', () => {
      mockIsWatchlistEnabled = false;
      const { Wrapper } = createWrapper();
      mockedGetTokens.mockResolvedValue([]);

      const { result } = renderHook(
        () => useTokenWatchlistQuery({ suggestedTokens }),
        { wrapper: Wrapper },
      );

      expect(result.current.fetchStatus).toStrictEqual('idle');
      expect(result.current.isFetching).toStrictEqual(false);
      expect(result.current.data).toBeUndefined();
      expect(mockedGetTokens).not.toHaveBeenCalled();
    });
  });
});
