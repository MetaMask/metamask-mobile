import { act, renderHook } from '@testing-library/react-native';
import { useIsFocused } from '@react-navigation/native';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useSelector } from 'react-redux';
import { apiClient } from '../../../../core/apiClient';
import { selectMoneyAccountDisplayAddress } from '../../../../selectors/moneyAccountLifecycleController';
import { selectMoneyCardActivityCashbackMultisendContracts } from '../selectors/featureFlags';
import { parseAccountsApiActivity } from '../utils/accountsApi';
import {
  annotateTrace,
  trace,
  TraceName,
  TraceOperation,
} from '../../../../util/trace';
import {
  readCachedFirstPage,
  writeCachedFirstPage,
} from '../utils/moneyActivityCache';
import { useMoneyActivityValuations } from './useMoneyActivityValuations';
import {
  MONEY_ACTIVITY_FETCH_TIMEOUT_MS,
  useMoneyAccountApiActivity,
} from './useMoneyAccountApiActivity';
import { MUSD_MONEY_ACCOUNT_CHAIN_IDS } from '../../Earn/constants/musd';
import { MINUTE } from '../../../../constants/time';
import type { AccountsApiActivity } from '../types/moneyActivity';

const mockSetQueryData = jest.fn();

jest.mock('@tanstack/react-query', () => ({
  useInfiniteQuery: jest.fn(),
  useQueries: jest.fn(),
  useQueryClient: jest.fn(() => ({ setQueryData: mockSetQueryData })),
}));

jest.mock('./useMoneyActivityValuations', () => ({
  useMoneyActivityValuations: jest.fn(),
}));

jest.mock('react-redux', () => ({
  useSelector: jest.fn(),
}));

jest.mock('@react-navigation/native', () => ({
  useIsFocused: jest.fn(),
}));

jest.mock('../../../../core/apiClient', () => ({
  apiClient: {
    accounts: {
      getV1AccountTransactionsQueryOptions: jest.fn(),
      fetchV1AccountTransactions: jest.fn(),
    },
  },
}));

jest.mock('../../../../selectors/moneyAccountLifecycleController', () => ({
  selectMoneyAccountDisplayAddress: jest.fn(),
}));
jest.mock('../../../../util/trace', () => ({
  annotateTrace: jest.fn(),
  trace: jest.fn((_request, fn) => fn(undefined)),
  TraceName: { MoneyActivityFetch: 'Money Activity Fetch' },
  TraceOperation: { MoneyAccountDataFetch: 'money.account.data_fetch' },
}));
jest.mock('../utils/moneyActivityCache', () => ({
  readCachedFirstPage: jest.fn(),
  writeCachedFirstPage: jest.fn(),
}));
jest.mock('../utils/accountsApi', () => ({
  parseAccountsApiActivity: jest.fn(),
  oldestRawActivityTime: jest.fn(
    (responses: { data?: { timestamp: string }[] }[]) => {
      const times = responses.flatMap((r) =>
        (r.data ?? []).map((row) => new Date(row.timestamp).getTime()),
      );
      return times.length ? Math.min(...times) : Number.POSITIVE_INFINITY;
    },
  ),
}));

const mockUseSelector = jest.mocked(useSelector);
const mockUseIsFocused = jest.mocked(useIsFocused);
const mockUseInfiniteQuery = jest.mocked(useInfiniteQuery);
const mockUseMoneyActivityValuations = jest.mocked(useMoneyActivityValuations);
const mockGetQueryOptions = jest.mocked(
  apiClient.accounts.getV1AccountTransactionsQueryOptions,
);
const mockFetchV1AccountTransactions = jest.mocked(
  apiClient.accounts.fetchV1AccountTransactions,
);
const mockParse = jest.mocked(parseAccountsApiActivity);
const mockTrace = jest.mocked(trace);
const mockAnnotateTrace = jest.mocked(annotateTrace);
const mockReadCachedFirstPage = jest.mocked(readCachedFirstPage);
const mockWriteCachedFirstPage = jest.mocked(writeCachedFirstPage);

const ADDR_A = '0xbF4bC559f929cE3994Ba12D71d564737357bC8C2';
const CASHBACK_MULTISEND_CONTRACTS = [
  '0xC7f1b2228fbf28451c7bf791C4f610111f0f32cb',
];
const QUERY_OPTIONS_MOCK = {
  queryKey: ['accounts', 'transactions', 'v1Account'],
  queryFn: jest.fn(),
};

const CARD: AccountsApiActivity = {
  kind: 'card',
  hash: '0xabc',
  time: 1,
  chainId: '0x8f',
  token: { address: '0xtoken', symbol: 'mUSD', decimals: 6 },
  amount: '5381986',
  paidTo: '0xdef',
};

const PAGE_MOCK = {
  data: [{ hash: '0xabc', timestamp: '2026-06-04T00:00:00.000Z' }],
  pageInfo: { count: 1, hasNextPage: true, cursor: 'cursor-2' },
} as unknown as Awaited<ReturnType<typeof mockFetchV1AccountTransactions>>;

function setupSelectors(
  opts: {
    account?: { address: string } | undefined;
  } = {},
) {
  // Distinguish "not provided" (default account) from an explicit `undefined`.
  const account = 'account' in opts ? opts.account : { address: ADDR_A };
  mockUseSelector.mockImplementation((selector) => {
    if (selector === selectMoneyAccountDisplayAddress) {
      return account?.address;
    }
    if (selector === selectMoneyCardActivityCashbackMultisendContracts) {
      return CASHBACK_MULTISEND_CONTRACTS;
    }
    return undefined;
  });
}

function mockQueryResult(
  overrides: Partial<ReturnType<typeof useInfiniteQuery>> = {},
) {
  mockUseInfiniteQuery.mockReturnValue({
    data: undefined,
    isLoading: false,
    isError: false,
    isFetchingNextPage: false,
    hasNextPage: undefined,
    fetchNextPage: jest.fn(),
    refetch: jest.fn(),
    ...overrides,
  } as unknown as ReturnType<typeof useInfiniteQuery>);
}

beforeEach(() => {
  jest.clearAllMocks();
  setupSelectors();
  mockUseIsFocused.mockReturnValue(true);
  mockGetQueryOptions.mockReturnValue(
    QUERY_OPTIONS_MOCK as unknown as ReturnType<typeof mockGetQueryOptions>,
  );
  mockQueryResult();
  mockParse.mockReturnValue([]);
  mockUseMoneyActivityValuations.mockReturnValue({
    getDisplayAmount: () => undefined,
    isSettling: false,
  });
});

describe('useMoneyAccountApiActivity', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('composes query options from the checksummed money address on Monad', () => {
    renderHook(() => useMoneyAccountApiActivity());

    expect(mockGetQueryOptions).toHaveBeenCalledWith(ADDR_A, {
      chainIds: MUSD_MONEY_ACCOUNT_CHAIN_IDS,
      sortDirection: 'DESC',
    });
  });

  it('delegates to useInfiniteQuery reusing the cursor-free query key', () => {
    renderHook(() => useMoneyAccountApiActivity());

    expect(mockUseInfiniteQuery).toHaveBeenCalledWith(
      expect.objectContaining({
        queryKey: QUERY_OPTIONS_MOCK.queryKey,
        queryFn: expect.any(Function),
        getNextPageParam: expect.any(Function),
        enabled: true,
        staleTime: 5 * MINUTE,
        retry: false,
      }),
    );
  });

  it('composes query options from the MFA address when the display address is the MFA account', () => {
    const mfaAddress = '0x0000000000000000000000000000000000000002';
    setupSelectors({ account: { address: mfaAddress } });

    renderHook(() => useMoneyAccountApiActivity());

    expect(mockGetQueryOptions).toHaveBeenCalledWith(
      mfaAddress,
      expect.anything(),
    );
  });

  it('disables the query and sends an empty address when there is no money account', () => {
    setupSelectors({ account: undefined });

    renderHook(() => useMoneyAccountApiActivity());

    expect(mockGetQueryOptions).toHaveBeenCalledWith('', expect.anything());
    expect(mockUseInfiniteQuery).toHaveBeenCalledWith(
      expect.objectContaining({ enabled: false }),
    );
  });

  it('stays disabled when the caller has no activity to resolve', () => {
    renderHook(() => useMoneyAccountApiActivity({ enabled: false }));

    expect(mockUseInfiniteQuery).toHaveBeenCalledWith(
      expect.objectContaining({ enabled: false }),
    );
    expect(mockReadCachedFirstPage).not.toHaveBeenCalled();
    expect(mockUseMoneyActivityValuations).toHaveBeenCalledWith(
      expect.objectContaining({ enabled: false }),
    );
  });

  it('queryFn fetches the next page using the cursor pageParam', async () => {
    mockFetchV1AccountTransactions.mockResolvedValue(PAGE_MOCK);
    renderHook(() => useMoneyAccountApiActivity());
    const { queryFn } = mockUseInfiniteQuery.mock.calls[0][0] as unknown as {
      queryFn: (ctx: { pageParam?: string }) => Promise<unknown>;
    };

    await queryFn({ pageParam: 'cursor-1' });

    expect(mockFetchV1AccountTransactions).toHaveBeenCalledWith(ADDR_A, {
      chainIds: MUSD_MONEY_ACCOUNT_CHAIN_IDS,
      sortDirection: 'DESC',
      cursor: 'cursor-1',
    });
  });

  it('traces each page fetch, flagging the initial request', async () => {
    mockFetchV1AccountTransactions.mockResolvedValue(PAGE_MOCK);
    renderHook(() => useMoneyAccountApiActivity());
    const { queryFn } = mockUseInfiniteQuery.mock.calls[0][0] as unknown as {
      queryFn: (ctx: { pageParam?: string }) => Promise<unknown>;
    };

    await queryFn({});
    await queryFn({ pageParam: 'cursor-1' });

    expect(mockTrace).toHaveBeenNthCalledWith(
      1,
      {
        name: TraceName.MoneyActivityFetch,
        op: TraceOperation.MoneyAccountDataFetch,
        tags: { is_initial_page: true, surface: 'unknown' },
      },
      expect.any(Function),
    );
    expect(mockTrace).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        tags: { is_initial_page: false, surface: 'unknown' },
      }),
      expect.any(Function),
    );
  });

  it('tags both activity fetch spans with the caller surface', async () => {
    mockFetchV1AccountTransactions.mockResolvedValue(PAGE_MOCK);
    renderHook(() => useMoneyAccountApiActivity({ surface: 'money_home' }));
    const { queryFn } = mockUseInfiniteQuery.mock.calls[0][0] as unknown as {
      queryFn: (ctx: { pageParam?: string }) => Promise<unknown>;
    };

    await queryFn({});

    expect(mockTrace).toHaveBeenCalledWith(
      expect.objectContaining({
        tags: expect.objectContaining({ surface: 'money_home' }),
      }),
      expect.any(Function),
    );
    expect(mockUseMoneyActivityValuations).toHaveBeenCalledWith(
      expect.objectContaining({ surface: 'money_home' }),
    );
  });

  it('annotates the page span with the row count and whether more remain', async () => {
    mockFetchV1AccountTransactions.mockResolvedValue(PAGE_MOCK);
    renderHook(() => useMoneyAccountApiActivity());
    const { queryFn } = mockUseInfiniteQuery.mock.calls[0][0] as unknown as {
      queryFn: (ctx: { pageParam?: string }) => Promise<unknown>;
    };

    await queryFn({});

    expect(mockAnnotateTrace).toHaveBeenCalledWith(undefined, {
      row_count: PAGE_MOCK.data.length,
      has_next_page: true,
    });
  });

  it('times out a stalled page fetch after five seconds', async () => {
    jest.useFakeTimers();
    mockFetchV1AccountTransactions.mockReturnValue(
      new Promise(() => undefined),
    );
    renderHook(() => useMoneyAccountApiActivity());
    const { queryFn } = mockUseInfiniteQuery.mock.calls[0][0] as unknown as {
      queryFn: (ctx: { pageParam?: string }) => Promise<unknown>;
    };

    const request = queryFn({});
    const rejection = request.then(
      () => undefined,
      (error: unknown) => error,
    );

    await act(async () => {
      jest.advanceTimersByTime(MONEY_ACTIVITY_FETCH_TIMEOUT_MS);
    });
    const error = await rejection;

    expect(error).toHaveProperty('message', 'Money activity fetch timed out');
    expect(mockAnnotateTrace).toHaveBeenCalledWith(undefined, {
      timed_out: true,
    });
    expect(mockWriteCachedFirstPage).not.toHaveBeenCalled();
  });

  describe('disk cache', () => {
    it('seeds the query from the cached first page, stamped with its write time', () => {
      mockReadCachedFirstPage.mockReturnValue({
        page: PAGE_MOCK,
        cachedAt: 1_700_000_000_000,
      });

      renderHook(() => useMoneyAccountApiActivity());

      const options = mockUseInfiniteQuery.mock.calls[0][0] as unknown as {
        initialData?: { pages: unknown[]; pageParams: unknown[] };
        initialDataUpdatedAt?: number;
      };
      expect(options.initialData).toEqual({
        pages: [PAGE_MOCK],
        pageParams: [undefined],
      });
      expect(options.initialDataUpdatedAt).toBe(1_700_000_000_000);
    });

    it('leaves the query unseeded when nothing is cached', () => {
      mockReadCachedFirstPage.mockReturnValue(undefined);

      renderHook(() => useMoneyAccountApiActivity());

      const options = mockUseInfiniteQuery.mock.calls[0][0] as unknown as {
        initialData?: unknown;
        initialDataUpdatedAt?: number;
      };
      expect(options.initialData).toBeUndefined();
      expect(options.initialDataUpdatedAt).toBeUndefined();
    });

    it('does not read the cache when there is no money account', () => {
      setupSelectors({ account: undefined });

      renderHook(() => useMoneyAccountApiActivity());

      expect(mockReadCachedFirstPage).not.toHaveBeenCalled();
    });

    it('caches the initial page but not follow-up pages', async () => {
      mockFetchV1AccountTransactions.mockResolvedValue(PAGE_MOCK);
      renderHook(() => useMoneyAccountApiActivity());
      const { queryFn } = mockUseInfiniteQuery.mock.calls[0][0] as unknown as {
        queryFn: (ctx: { pageParam?: string }) => Promise<unknown>;
      };

      await queryFn({});
      await queryFn({ pageParam: 'cursor-1' });

      expect(mockWriteCachedFirstPage).toHaveBeenCalledTimes(1);
      expect(mockWriteCachedFirstPage).toHaveBeenCalledWith(ADDR_A, PAGE_MOCK);
    });
  });

  it('getNextPageParam returns the cursor only while more pages remain', () => {
    renderHook(() => useMoneyAccountApiActivity());
    const { getNextPageParam } = mockUseInfiniteQuery.mock
      .calls[0][0] as unknown as {
      getNextPageParam: (page: unknown) => string | undefined;
    };

    expect(
      getNextPageParam({
        pageInfo: { hasNextPage: true, cursor: 'next' },
      }),
    ).toBe('next');
    expect(
      getNextPageParam({ pageInfo: { hasNextPage: false, cursor: 'next' } }),
    ).toBeUndefined();
  });

  it('getNextPageParam stops on an empty cursor even if hasNextPage is true', () => {
    // react-query only stops on `undefined`; an empty-string cursor would
    // refetch the first page in a loop.
    renderHook(() => useMoneyAccountApiActivity());
    const { getNextPageParam } = mockUseInfiniteQuery.mock
      .calls[0][0] as unknown as {
      getNextPageParam: (page: unknown) => string | undefined;
    };

    expect(
      getNextPageParam({ pageInfo: { hasNextPage: true, cursor: '' } }),
    ).toBeUndefined();
    expect(
      getNextPageParam({ pageInfo: { hasNextPage: true } }),
    ).toBeUndefined();
  });

  it('parses every fetched page through parseAccountsApiActivity and flattens', () => {
    mockParse.mockReturnValueOnce([CARD]).mockReturnValueOnce([]);
    const page1 = { data: [{ timestamp: '2026-06-04T00:00:00.000Z' }] };
    const page2 = { data: [{ timestamp: '2026-06-01T00:00:00.000Z' }] };
    mockQueryResult({
      data: { pages: [page1, page2], pageParams: [] },
      hasNextPage: true,
    });

    const { result } = renderHook(() => useMoneyAccountApiActivity());

    expect(mockParse).toHaveBeenNthCalledWith(
      1,
      page1,
      ADDR_A,
      CASHBACK_MULTISEND_CONTRACTS,
      [],
    );
    expect(mockParse).toHaveBeenNthCalledWith(
      2,
      page2,
      ADDR_A,
      CASHBACK_MULTISEND_CONTRACTS,
      [],
    );
    expect(result.current.activity).toEqual([CARD]);
  });

  it('drops a row repeated across a page boundary (inclusive cursor)', () => {
    const duplicate = { ...CARD };
    mockParse.mockReturnValueOnce([CARD]).mockReturnValueOnce([duplicate]);
    mockQueryResult({
      data: {
        pages: [
          { data: [{ timestamp: '2026-06-04T00:00:00.000Z' }] },
          { data: [{ timestamp: '2026-06-04T00:00:00.000Z' }] },
        ],
        pageParams: [],
      },
      hasNextPage: true,
    });

    const { result } = renderHook(() => useMoneyAccountApiActivity());

    expect(result.current.activity).toEqual([CARD]);
  });

  it('keeps same-hash rows of different kinds (e.g. a spend and its cashback)', () => {
    const cashback: AccountsApiActivity = {
      kind: 'cashback',
      hash: CARD.hash,
      time: CARD.time,
      chainId: CARD.chainId,
      token: CARD.token,
      amount: CARD.amount,
      receivedFrom: '0xdef',
    };
    mockParse.mockReturnValueOnce([CARD]).mockReturnValueOnce([cashback]);
    mockQueryResult({
      data: {
        pages: [
          { data: [{ timestamp: '2026-06-04T00:00:00.000Z' }] },
          { data: [{ timestamp: '2026-06-04T00:00:00.000Z' }] },
        ],
        pageParams: [],
      },
      hasNextPage: true,
    });

    const { result } = renderHook(() => useMoneyAccountApiActivity());

    expect(result.current.activity).toEqual([CARD, cashback]);
  });

  it('reports the oldest fetched raw time as the watermark while more pages remain', () => {
    mockQueryResult({
      data: {
        pages: [
          { data: [{ timestamp: '2026-06-04T00:00:00.000Z' }] },
          { data: [{ timestamp: '2026-06-01T00:00:00.000Z' }] },
        ],
        pageParams: [],
      },
      hasNextPage: true,
    });

    const { result } = renderHook(() => useMoneyAccountApiActivity());

    expect(result.current.watermark).toBe(
      new Date('2026-06-01T00:00:00.000Z').getTime(),
    );
    expect(result.current.isComplete).toBe(false);
    expect(result.current.hasMore).toBe(true);
  });

  it('drops the watermark to -Infinity and marks complete once exhausted', () => {
    mockQueryResult({
      data: {
        pages: [{ data: [{ timestamp: '2026-06-04T00:00:00.000Z' }] }],
        pageParams: [],
      },
      hasNextPage: false,
    });

    const { result } = renderHook(() => useMoneyAccountApiActivity());

    expect(result.current.watermark).toBe(Number.NEGATIVE_INFINITY);
    expect(result.current.isComplete).toBe(true);
    expect(result.current.hasMore).toBe(false);
  });

  it('loadMore fetches the next page only when one remains and none is in flight', () => {
    const fetchNextPage = jest.fn();
    mockQueryResult({ hasNextPage: true, fetchNextPage });

    const { result } = renderHook(() => useMoneyAccountApiActivity());
    result.current.loadMore();

    expect(fetchNextPage).toHaveBeenCalledTimes(1);
  });

  it('loadMore is inert while a page is already being fetched', () => {
    const fetchNextPage = jest.fn();
    mockQueryResult({
      hasNextPage: true,
      isFetchingNextPage: true,
      fetchNextPage,
    });

    const { result } = renderHook(() => useMoneyAccountApiActivity());
    result.current.loadMore();

    expect(fetchNextPage).not.toHaveBeenCalled();
    expect(result.current.isLoadingMore).toBe(true);
  });

  it('reports loading only on the initial fetch and shows no rows', () => {
    mockQueryResult({ isLoading: true });

    const { result } = renderHook(() => useMoneyAccountApiActivity());

    expect(result.current.isLoading).toBe(true);
    expect(result.current.activity).toEqual([]);
  });

  it('surfaces an error and shows no rows when the query fails', () => {
    mockQueryResult({ isError: true });

    const { result } = renderHook(() => useMoneyAccountApiActivity());

    expect(result.current.error).toBe(true);
    expect(result.current.activity).toEqual([]);
  });

  it('treats a failed fetch as a terminal (complete) state so rows are not withheld', () => {
    // `retry: false` means an errored query never recovers and `hasNextPage`
    // stays `undefined`. Reporting it complete with a `-Infinity` watermark lets
    // the consumer stop gating local rows and drop its skeleton.
    mockQueryResult({ isError: true });

    const { result } = renderHook(() => useMoneyAccountApiActivity());

    expect(result.current.isComplete).toBe(true);
    expect(result.current.watermark).toBe(Number.NEGATIVE_INFINITY);
    expect(result.current.hasMore).toBe(false);
  });

  it('stops pagination after a mid-scroll error even though a next page was pending', () => {
    // After a failed `fetchNextPage`, `hasNextPage` (derived from the last
    // *successful* page) stays true. Without the error guard every pagination
    // driver would re-issue the failed request in a loop.
    const fetchNextPage = jest.fn();
    mockQueryResult({ isError: true, hasNextPage: true, fetchNextPage });

    const { result } = renderHook(() => useMoneyAccountApiActivity());
    result.current.loadMore();

    expect(result.current.hasMore).toBe(false);
    expect(result.current.isComplete).toBe(true);
    expect(fetchNextPage).not.toHaveBeenCalled();
  });

  it('treats a disabled query (no money account) as a terminal (complete) state', () => {
    setupSelectors({ account: undefined });

    const { result } = renderHook(() => useMoneyAccountApiActivity());

    expect(result.current.isComplete).toBe(true);
    expect(result.current.watermark).toBe(Number.NEGATIVE_INFINITY);
    expect(result.current.hasMore).toBe(false);
  });

  it('exposes refetch from the query', () => {
    const refetch = jest.fn();
    mockQueryResult({ refetch });

    const { result } = renderHook(() => useMoneyAccountApiActivity());
    result.current.refetch();

    expect(refetch).toHaveBeenCalled();
  });

  it('polls only the first page while a refetch interval is set', async () => {
    jest.useFakeTimers();
    mockQueryResult({
      data: { pages: [PAGE_MOCK], pageParams: [undefined] },
    });
    mockFetchV1AccountTransactions.mockResolvedValue(PAGE_MOCK);

    try {
      renderHook(() =>
        useMoneyAccountApiActivity({ refetchIntervalMs: 30_000 }),
      );

      await act(async () => {
        jest.advanceTimersByTime(30_000);
      });

      expect(mockFetchV1AccountTransactions).toHaveBeenCalledWith(ADDR_A, {
        chainIds: MUSD_MONEY_ACCOUNT_CHAIN_IDS,
        sortDirection: 'DESC',
      });
      expect(mockSetQueryData).toHaveBeenCalledWith(
        QUERY_OPTIONS_MOCK.queryKey,
        expect.any(Function),
      );
    } finally {
      jest.useRealTimers();
    }
  });

  it('pauses polling while the screen is not focused and resumes on focus', async () => {
    jest.useFakeTimers();
    mockUseIsFocused.mockReturnValue(false);
    mockQueryResult({
      data: { pages: [PAGE_MOCK], pageParams: [undefined] },
    });
    mockFetchV1AccountTransactions.mockResolvedValue(PAGE_MOCK);

    try {
      const { rerender } = renderHook(() =>
        useMoneyAccountApiActivity({ refetchIntervalMs: 30_000 }),
      );

      await act(async () => {
        jest.advanceTimersByTime(30_000);
      });

      expect(mockFetchV1AccountTransactions).not.toHaveBeenCalled();

      mockUseIsFocused.mockReturnValue(true);
      rerender({});

      await act(async () => {
        jest.advanceTimersByTime(30_000);
      });

      expect(mockFetchV1AccountTransactions).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });

  it('keeps the old page boundary when a poll adds a row', async () => {
    jest.useFakeTimers();
    type Page = Awaited<ReturnType<typeof mockFetchV1AccountTransactions>>;
    const oldPage = {
      data: [
        { hash: '0xold', timestamp: '2026-06-04T00:00:00.000Z' },
        { hash: '0xboundary', timestamp: '2026-06-03T00:00:00.000Z' },
      ],
      pageInfo: { count: 2, hasNextPage: true, cursor: 'cursor-2' },
    } as unknown as Page;
    const nextPage = {
      data: [{ hash: '0xnext', timestamp: '2026-06-02T00:00:00.000Z' }],
      pageInfo: { count: 1, hasNextPage: false, cursor: undefined },
    } as unknown as Page;
    const polledPage = {
      data: [
        { hash: '0xnew', timestamp: '2026-06-05T00:00:00.000Z' },
        { hash: '0xold', timestamp: '2026-06-04T00:00:00.000Z' },
        { hash: '0xboundary', timestamp: '2026-06-03T00:00:00.000Z' },
      ],
      pageInfo: { count: 3, hasNextPage: true, cursor: 'cursor-3' },
    } as unknown as Page;

    mockQueryResult({
      data: { pages: [oldPage, nextPage], pageParams: [undefined, 'cursor-2'] },
    });
    mockFetchV1AccountTransactions.mockResolvedValue(polledPage);

    try {
      renderHook(() =>
        useMoneyAccountApiActivity({ refetchIntervalMs: 30_000 }),
      );

      await act(async () => {
        jest.advanceTimersByTime(30_000);
      });

      const update = mockSetQueryData.mock.calls[0][1] as (old: {
        pages: Page[];
        pageParams: unknown[];
      }) => { pages: Page[] };
      const updated = update({
        pages: [oldPage, nextPage],
        pageParams: [undefined, 'cursor-2'],
      });

      expect(updated.pages[0].data?.map((row) => row.hash)).toEqual([
        '0xnew',
        '0xold',
        '0xboundary',
      ]);
      expect(updated.pages[0].pageInfo).toBe(oldPage.pageInfo);
      expect(updated.pages[1]).toBe(nextPage);
    } finally {
      jest.useRealTimers();
    }
  });
});
