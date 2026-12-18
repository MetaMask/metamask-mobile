import { renderHook, act } from '@testing-library/react-hooks';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useSelector } from 'react-redux';
import { apiClient } from '../../../core/apiClient';
import {
  useFetchNextVisiblePage,
  useTransactionsQuery,
} from './useTransactionsQuery';

jest.mock('react-redux', () => ({
  useSelector: jest.fn(),
}));

jest.mock('@tanstack/react-query', () => ({
  useInfiniteQuery: jest.fn((options) => options),
}));

jest.mock('../../../core/apiClient', () => ({
  apiClient: {
    accounts: {
      getV5MultiAccountTransactionsInfiniteQueryOptions: jest.fn(() => ({
        queryKey: ['transactions'],
        queryFn: jest.fn(),
      })),
    },
  },
}));

jest.mock('./helpers/transformations', () => ({
  selectApiEvmTransactions: jest.fn((args) => ({ selectorArgs: args })),
}));

const mockUseSelector = useSelector as unknown as jest.Mock;
const mockUseInfiniteQuery = useInfiniteQuery as unknown as jest.Mock;

type PagingQuery = Parameters<typeof useFetchNextVisiblePage>[0];
const asQueryResult = (query: object) => query as PagingQuery;

function mockQuerySelectors({
  networks = ['eip155:1', 'eip155:137'],
}: {
  networks?: string[];
} = {}) {
  mockUseSelector
    .mockReturnValueOnce({ address: '0xGroupAddress' })
    .mockReturnValueOnce('0xGlobalAddress')
    .mockReturnValueOnce(networks)
    .mockReturnValueOnce(new Set());
}

describe('useTransactionsQuery', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseInfiniteQuery.mockImplementation((options) => options);
  });

  it('uses the selected account-group EVM address and configured networks', () => {
    const excludedTxHashes = new Set(['0xskip']);
    mockUseSelector
      .mockReturnValueOnce({ address: '0xGroupAddress' })
      .mockReturnValueOnce('0xGlobalAddress')
      .mockReturnValueOnce(['eip155:1'])
      .mockReturnValueOnce(excludedTxHashes);

    renderHook(() => useTransactionsQuery());

    expect(
      apiClient.accounts.getV5MultiAccountTransactionsInfiniteQueryOptions,
    ).toHaveBeenCalledWith({
      accountIds: ['eip155:0:0xGroupAddress'],
      networks: ['eip155:1'],
      includeTxMetadata: true,
    });
    expect(useInfiniteQuery).toHaveBeenCalledWith(
      expect.objectContaining({
        enabled: true,
        retry: false,
        select: {
          selectorArgs: {
            address: '0xGroupAddress',
            excludedTxHashes,
          },
        },
      }),
    );
  });

  it('falls back to the global EVM address and disables the query without networks', () => {
    mockUseSelector
      .mockReturnValueOnce(undefined)
      .mockReturnValueOnce('0xGlobalAddress')
      .mockReturnValueOnce([])
      .mockReturnValueOnce(new Set());

    renderHook(() => useTransactionsQuery());

    expect(
      apiClient.accounts.getV5MultiAccountTransactionsInfiniteQueryOptions,
    ).toHaveBeenCalledWith({
      accountIds: ['eip155:0:0xGlobalAddress'],
      networks: [],
      includeTxMetadata: true,
    });
    expect(useInfiniteQuery).toHaveBeenCalledWith(
      expect.objectContaining({
        enabled: false,
      }),
    );
  });

  it('does not request account addresses when no EVM address exists', () => {
    mockUseSelector
      .mockReturnValueOnce(undefined)
      .mockReturnValueOnce(undefined)
      .mockReturnValueOnce(['eip155:1'])
      .mockReturnValueOnce(new Set());

    renderHook(() => useTransactionsQuery());

    expect(
      apiClient.accounts.getV5MultiAccountTransactionsInfiniteQueryOptions,
    ).toHaveBeenCalledWith({
      accountIds: [],
      networks: ['eip155:1'],
      includeTxMetadata: true,
    });
    expect(useInfiniteQuery).toHaveBeenCalledWith(
      expect.objectContaining({
        enabled: false,
      }),
    );
  });

  it('stays disabled when the caller has no asset to show', () => {
    mockQuerySelectors();

    renderHook(() => useTransactionsQuery({ enabled: false }));

    expect(useInfiniteQuery).toHaveBeenCalledWith(
      expect.objectContaining({
        enabled: false,
      }),
    );
  });

  it('requests only the asset chain when an asset id is set', () => {
    mockQuerySelectors();

    renderHook(() =>
      useTransactionsQuery({ assetId: 'eip155:137/erc20:0xabc' }),
    );

    expect(
      apiClient.accounts.getV5MultiAccountTransactionsInfiniteQueryOptions,
    ).toHaveBeenCalledWith({
      accountIds: ['eip155:0:0xGroupAddress'],
      networks: ['eip155:137'],
      assetIds: ['eip155:137/erc20:0xabc'],
      includeTxMetadata: true,
    });
  });

  it('filters native assets on device instead of sending assetIds', () => {
    mockQuerySelectors();

    renderHook(() =>
      useTransactionsQuery({ assetId: 'eip155:137/slip44:966' }),
    );

    expect(
      apiClient.accounts.getV5MultiAccountTransactionsInfiniteQueryOptions,
    ).toHaveBeenCalledWith(expect.objectContaining({ assetIds: undefined }));
  });

  it('returns the query result without copying it', () => {
    const queryResult = { data: undefined };
    mockUseInfiniteQuery.mockReturnValue(queryResult);
    mockQuerySelectors();

    const { result } = renderHook(() => useTransactionsQuery());

    // A copy would read every tracked field and re-render on all of them.
    expect(result.current).toBe(queryResult);
  });

  it('keeps paging past a matching page until the requested row count', async () => {
    const pages = [
      { data: [] },
      { data: [{ hash: '0x1' }] },
      { data: [] },
      { data: [{ hash: '0x2' }, { hash: '0x3' }] },
    ];
    let pageIndex = 1;
    const fetchNextPage = jest.fn(async () => {
      pageIndex += 1;
      return {
        hasNextPage: pageIndex < pages.length,
        data: { pages: pages.slice(0, pageIndex) },
      };
    });
    const query = {
      data: { pages: pages.slice(0, 1) },
      hasNextPage: true,
      isFetchingNextPage: false,
      fetchNextPage,
    };

    const { result } = renderHook(() =>
      useFetchNextVisiblePage(asQueryResult(query)),
    );

    await act(async () => {
      await result.current({ minVisibleItems: 3 });
    });

    expect(fetchNextPage).toHaveBeenCalledTimes(3);
    expect(fetchNextPage).toHaveBeenCalledWith({ cancelRefetch: false });
  });

  it('stops paging when a fetch adds no page', async () => {
    const fetchNextPage = jest.fn(async () => ({
      hasNextPage: true,
      data: { pages: [{ data: [] }] },
    }));
    const query = {
      data: { pages: [{ data: [] }] },
      hasNextPage: true,
      isFetchingNextPage: false,
      fetchNextPage,
    };

    const { result } = renderHook(() =>
      useFetchNextVisiblePage(asQueryResult(query)),
    );

    await act(async () => {
      await result.current({ minVisibleItems: 3 });
    });

    expect(fetchNextPage).toHaveBeenCalledTimes(1);
  });

  it('waits for a running refresh, then loads the next page', async () => {
    const refreshedPages = [{ data: [] }];
    const fetchNextPage = jest
      .fn()
      .mockResolvedValueOnce({
        hasNextPage: true,
        data: { pages: refreshedPages },
      })
      .mockResolvedValueOnce({
        hasNextPage: true,
        data: { pages: [...refreshedPages, { data: [{ hash: '0x1' }] }] },
      });
    const query = {
      data: { pages: [{ data: [] }] },
      hasNextPage: true,
      isFetching: true,
      fetchNextPage,
    };

    const { result } = renderHook(() =>
      useFetchNextVisiblePage(asQueryResult(query)),
    );

    await act(async () => {
      await result.current({ minVisibleItems: 1 });
    });

    // The first call joins the refresh, the second loads the older page.
    expect(fetchNextPage).toHaveBeenCalledTimes(2);
    expect(fetchNextPage).toHaveBeenNthCalledWith(1, { cancelRefetch: false });
  });

  it('stops after a running refresh that has no older pages', async () => {
    const fetchNextPage = jest.fn().mockResolvedValue({
      hasNextPage: false,
      data: { pages: [{ data: [] }] },
    });
    const query = {
      data: { pages: [{ data: [] }] },
      hasNextPage: true,
      isFetching: true,
      fetchNextPage,
    };

    const { result } = renderHook(() =>
      useFetchNextVisiblePage(asQueryResult(query)),
    );

    await act(async () => {
      await result.current({ minVisibleItems: 1 });
    });

    expect(fetchNextPage).toHaveBeenCalledTimes(1);
  });

  it('counts visible items with the caller counter', async () => {
    const pages = [
      { data: [{ hash: '0xlocal' }] },
      { data: [{ hash: '0xlocal' }, { hash: '0xnew' }] },
    ];
    const fetchNextPage = jest.fn(async () => ({
      hasNextPage: true,
      data: { pages },
    }));
    const query = {
      data: { pages: pages.slice(0, 1) },
      hasNextPage: true,
      isFetchingNextPage: false,
      fetchNextPage,
    };

    const { result } = renderHook(() =>
      useFetchNextVisiblePage(asQueryResult(query)),
    );

    await act(async () => {
      await result.current({
        minVisibleItems: 1,
        countVisibleItems: (items) =>
          items.filter((item) => item.hash !== '0xlocal').length,
      });
    });

    // Without the counter, the existing 0xlocal item would satisfy the request.
    expect(fetchNextPage).toHaveBeenCalledTimes(1);
  });
});
