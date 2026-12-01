import React from 'react';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { type PredictPosition, PredictPositionStatus } from '../types';
import { usePredictPositions } from './usePredictPositions';

const MOCK_ADDRESS = '0x1234567890123456789012345678901234567890';
const SECOND_MOCK_ADDRESS = '0xabcdefabcdefabcdefabcdefabcdefabcdefabcd';

const mockEnsurePolygonNetworkExists = jest.fn<Promise<void>, []>();
jest.mock('./usePredictNetworkManagement', () => ({
  usePredictNetworkManagement: () => ({
    ensurePolygonNetworkExists: mockEnsurePolygonNetworkExists,
  }),
}));

const mockGetEvmAccountFromSelectedAccountGroup = jest.fn<
  { address: string; type: string } | null,
  []
>(() => ({
  address: MOCK_ADDRESS,
  type: 'eip155:eoa',
}));
jest.mock('../utils/accounts', () => ({
  getEvmAccountFromSelectedAccountGroup: () =>
    mockGetEvmAccountFromSelectedAccountGroup(),
}));

jest.mock(
  '../../../../selectors/multichainAccounts/accountTreeController',
  () => ({
    selectSelectedAccountGroupId: jest.fn(() => 'mock-account-group-id'),
  }),
);

jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: (selector: () => unknown) => selector(),
}));

jest.mock('./usePredictLivePositions', () => ({
  usePredictLivePositions: jest.fn(),
}));

const mockIsPositionsSettling = jest.fn<boolean, [string]>();
jest.mock('../../../../core/Engine', () => ({
  context: {
    PredictController: {
      isPositionsSettling: (address: string) =>
        mockIsPositionsSettling(address),
    },
  },
}));

const mockGetPositions = jest.fn<
  Promise<PredictPosition[]>,
  [{ address: string }]
>();
jest.mock('../queries', () => ({
  predictQueries: {
    positions: {
      keys: {
        all: () => ['predict', 'positions'] as const,
        byAddress: (address: string) =>
          ['predict', 'positions', address] as const,
      },
      options: ({ address }: { address: string }) => ({
        queryKey: ['predict', 'positions', address] as const,
        queryFn: () => mockGetPositions({ address }),
      }),
    },
    balance: {
      keys: {
        all: () => ['predict', 'balance'] as const,
      },
    },
  },
}));

const createPosition = (
  id: string,
  overrides: Partial<PredictPosition> = {},
): PredictPosition => ({
  id,
  providerId: 'provider-1',
  marketId: 'market-1',
  outcomeId: 'outcome-1',
  outcome: 'Yes',
  outcomeTokenId: `token-${id}`,
  currentValue: 100,
  title: `Position ${id}`,
  icon: 'icon',
  amount: 10,
  price: 0.7,
  status: PredictPositionStatus.OPEN,
  size: 10,
  outcomeIndex: 0,
  percentPnl: 12,
  cashPnl: 8,
  claimable: false,
  initialValue: 92,
  avgPrice: 0.6,
  endDate: '2026-01-01T00:00:00.000Z',
  ...overrides,
});

const createWrapper = () => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  const Wrapper = ({ children }: { children: React.ReactNode }) =>
    React.createElement(QueryClientProvider, { client: queryClient }, children);

  return { Wrapper, queryClient };
};

const mockUsePredictLivePositions = jest.requireMock(
  './usePredictLivePositions',
).usePredictLivePositions as jest.Mock;

describe('usePredictPositions', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockEnsurePolygonNetworkExists.mockResolvedValue(undefined);
    mockGetEvmAccountFromSelectedAccountGroup.mockReturnValue({
      address: MOCK_ADDRESS,
      type: 'eip155:eoa',
    });
    mockGetPositions.mockResolvedValue([]);
    mockIsPositionsSettling.mockReturnValue(false);
    mockUsePredictLivePositions.mockImplementation(() => undefined);
  });

  it('returns empty positions when query returns no positions', async () => {
    const { Wrapper } = createWrapper();

    const { result } = renderHook(() => usePredictPositions(), {
      wrapper: Wrapper,
    });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(result.current.data).toEqual([]);
    expect(result.current.error).toBeNull();
  });

  it('does not fetch positions when no EVM account is selected', () => {
    const { Wrapper } = createWrapper();
    mockGetEvmAccountFromSelectedAccountGroup.mockReturnValue(null);

    renderHook(() => usePredictPositions(), {
      wrapper: Wrapper,
    });

    expect(mockGetPositions).not.toHaveBeenCalled();
    expect(mockUsePredictLivePositions).toHaveBeenCalledWith([], {
      enabled: false,
      cacheAddress: '',
    });
  });

  it('fetches against the new address after the selected account changes', async () => {
    const { Wrapper } = createWrapper();
    const firstAccountPosition = createPosition('first-account-position');
    const secondAccountPosition = createPosition('second-account-position');
    mockGetPositions.mockImplementation(({ address }) =>
      Promise.resolve(
        address === SECOND_MOCK_ADDRESS
          ? [secondAccountPosition]
          : [firstAccountPosition],
      ),
    );

    const { result, rerender } = renderHook(() => usePredictPositions(), {
      wrapper: Wrapper,
    });

    await waitFor(() => {
      expect(result.current.data).toEqual([firstAccountPosition]);
    });

    mockGetEvmAccountFromSelectedAccountGroup.mockReturnValue({
      address: SECOND_MOCK_ADDRESS,
      type: 'eip155:eoa',
    });

    rerender({});

    await waitFor(() => {
      expect(result.current.data).toEqual([secondAccountPosition]);
    });

    expect(mockGetPositions).toHaveBeenCalledWith({ address: MOCK_ADDRESS });
    expect(mockGetPositions).toHaveBeenCalledWith({
      address: SECOND_MOCK_ADDRESS,
    });
  });

  it('returns active and claimable positions when claimable is undefined', async () => {
    const { Wrapper } = createWrapper();
    const activePosition = createPosition('active-1', { claimable: false });
    const claimablePosition = createPosition('claimable-1', {
      claimable: true,
      marketId: 'market-2',
    });
    mockGetPositions.mockResolvedValue([activePosition, claimablePosition]);

    const { result } = renderHook(() => usePredictPositions(), {
      wrapper: Wrapper,
    });

    await waitFor(() => {
      expect(result.current.data).toHaveLength(2);
    });

    expect(result.current.data).toEqual([activePosition, claimablePosition]);
  });

  it('returns only active positions when claimable is false', async () => {
    const { Wrapper } = createWrapper();
    const activePosition = createPosition('active-2', { claimable: false });
    const claimablePosition = createPosition('claimable-2', {
      claimable: true,
      marketId: 'market-3',
    });
    mockGetPositions.mockResolvedValue([activePosition, claimablePosition]);

    const { result } = renderHook(
      () => usePredictPositions({ claimable: false }),
      {
        wrapper: Wrapper,
      },
    );

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(result.current.data).toEqual([activePosition]);
    expect(mockUsePredictLivePositions).toHaveBeenLastCalledWith(
      [activePosition],
      {
        enabled: false,
        cacheAddress: MOCK_ADDRESS,
      },
    );
  });

  it('returns only claimable positions when claimable is true', async () => {
    const { Wrapper } = createWrapper();
    const activePosition = createPosition('active-3', { claimable: false });
    const claimablePosition = createPosition('claimable-3', {
      claimable: true,
    });
    mockGetPositions.mockResolvedValue([activePosition, claimablePosition]);

    const { result } = renderHook(
      () => usePredictPositions({ claimable: true }),
      {
        wrapper: Wrapper,
      },
    );

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(result.current.data).toEqual([claimablePosition]);
    expect(mockUsePredictLivePositions).toHaveBeenLastCalledWith(
      [claimablePosition],
      {
        enabled: false,
        cacheAddress: MOCK_ADDRESS,
      },
    );
  });

  it('filters positions by marketId', async () => {
    const { Wrapper } = createWrapper();
    const targetMarketActive = createPosition('active-market-target', {
      marketId: 'market-target',
      claimable: false,
    });
    const otherMarketClaimable = createPosition('claimable-market-other', {
      marketId: 'market-other',
      claimable: true,
    });
    mockGetPositions.mockResolvedValue([
      targetMarketActive,
      otherMarketClaimable,
    ]);

    const { result } = renderHook(
      () => usePredictPositions({ marketId: 'market-target' }),
      {
        wrapper: Wrapper,
      },
    );

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(result.current.data).toEqual([targetMarketActive]);
  });

  it('does not fetch positions when enabled is false', () => {
    const { Wrapper } = createWrapper();

    const { result } = renderHook(
      () => usePredictPositions({ enabled: false }),
      {
        wrapper: Wrapper,
      },
    );

    expect(mockGetPositions).not.toHaveBeenCalled();
    expect(result.current.data).toBeUndefined();
    expect(result.current.isFetching).toBe(false);
    expect(mockUsePredictLivePositions).toHaveBeenLastCalledWith([], {
      enabled: false,
      cacheAddress: MOCK_ADDRESS,
    });
  });

  it('returns query error message when query fails', async () => {
    const { Wrapper } = createWrapper();
    mockGetPositions.mockRejectedValue(new Error('Positions request failed'));

    const { result } = renderHook(() => usePredictPositions(), {
      wrapper: Wrapper,
    });

    await waitFor(() => {
      expect(result.current.error).toBeInstanceOf(Error);
    });

    expect(result.current.error?.message).toBe('Positions request failed');
    expect(result.current.data).toBeUndefined();
  });

  it('applies claimable and marketId filters together', async () => {
    const { Wrapper } = createWrapper();
    const activeTargetMarket = createPosition('active-target-market', {
      marketId: 'market-filter',
      claimable: false,
    });
    const claimableTargetMarket = createPosition('claimable-target-market', {
      marketId: 'market-filter',
      claimable: true,
    });
    const claimableOtherMarket = createPosition('claimable-other-market', {
      marketId: 'market-other',
      claimable: true,
    });
    mockGetPositions.mockResolvedValue([
      activeTargetMarket,
      claimableTargetMarket,
      claimableOtherMarket,
    ]);

    const { result } = renderHook(
      () => usePredictPositions({ claimable: true, marketId: 'market-filter' }),
      {
        wrapper: Wrapper,
      },
    );

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(result.current.data).toEqual([claimableTargetMarket]);
  });

  describe('childMarketIds filtering', () => {
    it('filters positions by childMarketIds when provided', async () => {
      const { Wrapper } = createWrapper();
      const parentPosition = createPosition('parent-1', {
        marketId: 'parent-1',
      });
      const child1Position = createPosition('child-1', {
        marketId: 'child-1',
      });
      const child2Position = createPosition('child-2', {
        marketId: 'child-2',
      });
      const unrelatedPosition = createPosition('unrelated-3', {
        marketId: 'unrelated-3',
      });
      mockGetPositions.mockResolvedValue([
        parentPosition,
        child1Position,
        child2Position,
        unrelatedPosition,
      ]);

      const { result } = renderHook(
        () =>
          usePredictPositions({
            marketId: 'parent-1',
            childMarketIds: ['parent-1', 'child-1', 'child-2'],
          }),
        {
          wrapper: Wrapper,
        },
      );

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      expect(result.current.data).toEqual([
        parentPosition,
        child1Position,
        child2Position,
      ]);
    });

    it('falls back to marketId filtering when childMarketIds is empty', async () => {
      const { Wrapper } = createWrapper();
      const parentPosition = createPosition('parent-1', {
        marketId: 'parent-1',
      });
      const childPosition = createPosition('child-1', {
        marketId: 'child-1',
      });
      mockGetPositions.mockResolvedValue([parentPosition, childPosition]);

      const { result } = renderHook(
        () =>
          usePredictPositions({
            marketId: 'parent-1',
            childMarketIds: [],
          }),
        {
          wrapper: Wrapper,
        },
      );

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      expect(result.current.data).toEqual([parentPosition]);
    });

    it('falls back to marketId filtering when childMarketIds is undefined', async () => {
      const { Wrapper } = createWrapper();
      const parentPosition = createPosition('parent-1', {
        marketId: 'parent-1',
      });
      const childPosition = createPosition('child-1', {
        marketId: 'child-1',
      });
      mockGetPositions.mockResolvedValue([parentPosition, childPosition]);

      const { result } = renderHook(
        () =>
          usePredictPositions({
            marketId: 'parent-1',
          }),
        {
          wrapper: Wrapper,
        },
      );

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      expect(result.current.data).toEqual([parentPosition]);
    });
  });

  describe('marketIds filtering', () => {
    it('filters positions across the supplied marketIds set', async () => {
      const { Wrapper } = createWrapper();
      const seriesMarketA = createPosition('series-a', {
        marketId: 'series-market-a',
      });
      const seriesMarketB = createPosition('series-b', {
        marketId: 'series-market-b',
      });
      const otherMarket = createPosition('other', {
        marketId: 'unrelated-market',
      });
      mockGetPositions.mockResolvedValue([
        seriesMarketA,
        seriesMarketB,
        otherMarket,
      ]);

      const { result } = renderHook(
        () =>
          usePredictPositions({
            marketIds: ['series-market-a', 'series-market-b'],
          }),
        { wrapper: Wrapper },
      );

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      expect(result.current.data).toEqual([seriesMarketA, seriesMarketB]);
    });

    it('takes precedence over marketId and childMarketIds when non-empty', async () => {
      const { Wrapper } = createWrapper();
      const seriesMarket = createPosition('series-1', {
        marketId: 'series-market-1',
      });
      const otherMarket = createPosition('other', {
        marketId: 'other-market',
      });
      mockGetPositions.mockResolvedValue([seriesMarket, otherMarket]);

      const { result } = renderHook(
        () =>
          usePredictPositions({
            marketId: 'other-market',
            childMarketIds: ['other-market'],
            marketIds: ['series-market-1'],
          }),
        { wrapper: Wrapper },
      );

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      expect(result.current.data).toEqual([seriesMarket]);
    });

    it('falls back to marketId filtering when marketIds is empty', async () => {
      const { Wrapper } = createWrapper();
      const targetPosition = createPosition('target', {
        marketId: 'target-market',
      });
      const otherPosition = createPosition('other', {
        marketId: 'other-market',
      });
      mockGetPositions.mockResolvedValue([targetPosition, otherPosition]);

      const { result } = renderHook(
        () =>
          usePredictPositions({
            marketId: 'target-market',
            marketIds: [],
          }),
        { wrapper: Wrapper },
      );

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      expect(result.current.data).toEqual([targetPosition]);
    });

    it('combines with the claimable filter', async () => {
      const { Wrapper } = createWrapper();
      const activeInSeries = createPosition('active-series', {
        marketId: 'series-market-a',
        claimable: false,
      });
      const claimableInSeries = createPosition('claimable-series', {
        marketId: 'series-market-b',
        claimable: true,
      });
      const activeOutsideSeries = createPosition('active-outside', {
        marketId: 'unrelated-market',
        claimable: false,
      });
      mockGetPositions.mockResolvedValue([
        activeInSeries,
        claimableInSeries,
        activeOutsideSeries,
      ]);

      const { result } = renderHook(
        () =>
          usePredictPositions({
            claimable: false,
            marketIds: ['series-market-a', 'series-market-b'],
          }),
        { wrapper: Wrapper },
      );

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
      });

      expect(result.current.data).toEqual([activeInSeries]);
    });
  });

  it('updates returned data through cache sync while keeping claimable rows unchanged', async () => {
    const { Wrapper } = createWrapper();
    const activePosition = createPosition('active-cache-sync', {
      claimable: false,
      currentValue: 100,
      cashPnl: 8,
      percentPnl: 12,
    });
    const claimablePosition = createPosition('claimable-cache-sync', {
      claimable: true,
      currentValue: 40,
      cashPnl: 30,
      percentPnl: 300,
      marketId: 'market-claimable',
    });
    mockGetPositions.mockResolvedValue([activePosition, claimablePosition]);

    mockUsePredictLivePositions.mockImplementation(
      (
        positions: PredictPosition[],
        options?: { enabled?: boolean; cacheAddress?: string },
      ) => {
        const { useEffect } = jest.requireActual('react');
        const { useQueryClient } = jest.requireActual('@tanstack/react-query');
        const queryClient = useQueryClient();

        useEffect(() => {
          if (!options?.enabled || !options.cacheAddress) {
            return;
          }

          queryClient.setQueryData(
            ['predict', 'positions', options.cacheAddress],
            (cachedPositions: PredictPosition[] | undefined) => {
              if (!cachedPositions) {
                return cachedPositions;
              }

              let hasChanges = false;

              const nextPositions = cachedPositions.map(
                (position: PredictPosition) => {
                  if (position.id !== activePosition.id || position.claimable) {
                    return position;
                  }

                  if (
                    position.currentValue === 150 &&
                    position.cashPnl === 58 &&
                    position.percentPnl === 63
                  ) {
                    return position;
                  }

                  hasChanges = true;

                  return {
                    ...position,
                    currentValue: 150,
                    cashPnl: 58,
                    percentPnl: 63,
                  };
                },
              );

              return hasChanges ? nextPositions : cachedPositions;
            },
          );
        }, [options?.cacheAddress, options?.enabled, queryClient, positions]);
      },
    );

    const { result } = renderHook(
      () => usePredictPositions({ livePriceUpdates: true }),
      { wrapper: Wrapper },
    );

    await waitFor(() => {
      expect(result.current.data).toEqual([
        expect.objectContaining({
          id: activePosition.id,
          currentValue: 150,
          cashPnl: 58,
          percentPnl: 63,
        }),
        claimablePosition,
      ]);
    });
  });

  describe('polling while an order settles', () => {
    const POLL_INTERVAL = 2_000;

    const advance = async (ms: number) => {
      await act(async () => {
        await jest.advanceTimersByTimeAsync(ms);
        // Query results reach React through setTimeout(0), which fake timers
        // only run once the clock moves
        await jest.advanceTimersByTimeAsync(1);
      });
    };

    const renderPositions = () => {
      const { Wrapper, queryClient } = createWrapper();
      const invalidateQueries = jest.spyOn(queryClient, 'invalidateQueries');
      const view = renderHook(() => usePredictPositions(), {
        wrapper: Wrapper,
      });
      return { ...view, invalidateQueries };
    };

    const expectSettledRefresh = (invalidateQueries: jest.SpyInstance) => {
      expect(invalidateQueries).toHaveBeenCalledWith({
        queryKey: ['predict', 'positions'],
      });
      expect(invalidateQueries).toHaveBeenCalledWith({
        queryKey: ['predict', 'balance'],
      });
    };

    beforeEach(() => {
      jest.useFakeTimers();
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it('polls a buy that settles without an optimistic row, then refreshes positions and balance', async () => {
      mockIsPositionsSettling.mockReturnValue(true);
      const { result, invalidateQueries } = renderPositions();
      await advance(0);
      expect(mockGetPositions).toHaveBeenCalledTimes(1);
      expect(mockIsPositionsSettling).toHaveBeenCalledWith(MOCK_ADDRESS);

      await advance(POLL_INTERVAL);
      await advance(POLL_INTERVAL);
      expect(mockGetPositions).toHaveBeenCalledTimes(3);
      expect(invalidateQueries).not.toHaveBeenCalled();

      const filled = createPosition('filled');
      mockGetPositions.mockResolvedValue([filled]);
      mockIsPositionsSettling.mockReturnValue(false);
      await advance(POLL_INTERVAL);

      expect(result.current.data).toEqual([filled]);
      expectSettledRefresh(invalidateQueries);

      const fetchesAfterSettling = mockGetPositions.mock.calls.length;
      await advance(POLL_INTERVAL * 5);
      expect(mockGetPositions).toHaveBeenCalledTimes(fetchesAfterSettling);
    });

    it('polls while a sold position is hidden, then refreshes positions and balance', async () => {
      const remaining = createPosition('remaining');
      mockGetPositions.mockResolvedValue([remaining]);
      mockIsPositionsSettling.mockReturnValue(true);
      const { result, invalidateQueries } = renderPositions();
      await advance(0);

      await advance(POLL_INTERVAL);
      expect(mockGetPositions).toHaveBeenCalledTimes(2);
      expect(result.current.data).toEqual([remaining]);
      expect(invalidateQueries).not.toHaveBeenCalled();

      mockIsPositionsSettling.mockReturnValue(false);
      await advance(POLL_INTERVAL);

      expectSettledRefresh(invalidateQueries);
      const fetchesAfterSettling = mockGetPositions.mock.calls.length;
      await advance(POLL_INTERVAL * 5);
      expect(mockGetPositions).toHaveBeenCalledTimes(fetchesAfterSettling);
    });

    it('stops polling and refreshes when settling times out after 60 seconds', async () => {
      const orderPlacedAt = Date.now();
      mockIsPositionsSettling.mockImplementation(
        () => Date.now() - orderPlacedAt <= 60_000,
      );
      const { invalidateQueries } = renderPositions();
      await advance(0);

      while (Date.now() - orderPlacedAt < 58_000) {
        await advance(POLL_INTERVAL);
      }
      expect(mockGetPositions).toHaveBeenCalledTimes(30);
      expect(invalidateQueries).not.toHaveBeenCalled();

      await advance(POLL_INTERVAL);
      await advance(POLL_INTERVAL);
      expectSettledRefresh(invalidateQueries);

      const fetchesAfterTimeout = mockGetPositions.mock.calls.length;
      await advance(POLL_INTERVAL * 5);
      expect(mockGetPositions).toHaveBeenCalledTimes(fetchesAfterTimeout);
    });

    it('stops polling on unmount without leaving timers behind', async () => {
      mockIsPositionsSettling.mockReturnValue(true);
      const { unmount, invalidateQueries } = renderPositions();
      await advance(POLL_INTERVAL);
      const fetchesBeforeUnmount = mockGetPositions.mock.calls.length;

      unmount();
      await advance(POLL_INTERVAL * 5);

      expect(mockGetPositions).toHaveBeenCalledTimes(fetchesBeforeUnmount);
      expect(invalidateQueries).not.toHaveBeenCalled();
      expect(jest.getTimerCount()).toBe(0);
    });

    it('keeps polling while the cache holds an optimistic position', async () => {
      const optimistic = createPosition('optimistic', { optimistic: true });
      const confirmed = createPosition('optimistic');
      mockGetPositions.mockResolvedValue([optimistic]);
      const { result, invalidateQueries } = renderPositions();
      await advance(0);

      await advance(POLL_INTERVAL);
      expect(mockGetPositions).toHaveBeenCalledTimes(2);

      mockGetPositions.mockResolvedValue([confirmed]);
      await advance(POLL_INTERVAL);
      expect(result.current.data).toEqual([confirmed]);

      const fetchesAfterConfirm = mockGetPositions.mock.calls.length;
      await advance(POLL_INTERVAL * 5);
      expect(mockGetPositions).toHaveBeenCalledTimes(fetchesAfterConfirm);
      expect(invalidateQueries).not.toHaveBeenCalled();
    });
  });
});
