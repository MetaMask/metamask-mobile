import {
  setPolymarketUnavailable,
  markPolymarketEdgeBlocked,
  PolymarketEdgeBlockedError,
  resetPolymarketEdgeBlockedForTesting,
} from '../providers/polymarket/edgeBlock';
import React from 'react';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import Logger from '../../../../util/Logger';
import { POLYMARKET_PROVIDER_ID } from '../providers/polymarket/constants';
import { PredictMarket, PredictOutcome, Recurrence } from '../types';
import { usePredictSearchMarketData } from './usePredictSearchMarketData';

jest.mock('../../../../util/Logger', () => ({
  __esModule: true,
  default: {
    error: jest.fn(),
    log: jest.fn(),
  },
}));

jest.mock('../../../../util/analytics/analytics', () => ({
  analytics: { isEnabled: jest.fn(() => false) },
}));

const mockSearchMarkets = jest.fn();

jest.mock('../../../../core/Engine', () => ({
  context: {
    PredictController: {
      searchMarkets: (...args: unknown[]) => mockSearchMarkets(...args),
    },
  },
}));

const createWrapper = (options?: { retry?: number }) => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: options?.retry ?? false,
        retryDelay: 0,
        gcTime: 0,
      },
    },
  });
  const Wrapper = ({ children }: { children: React.ReactNode }) =>
    React.createElement(QueryClientProvider, { client: queryClient }, children);
  return { Wrapper, queryClient };
};

const makeMarket = (id: string): PredictMarket => ({
  id,
  providerId: POLYMARKET_PROVIDER_ID,
  slug: `market-${id}`,
  title: `Market ${id}`,
  description: 'A prediction market',
  image: 'https://example.com/img.png',
  status: 'open',
  recurrence: Recurrence.NONE,
  category: 'crypto',
  tags: ['trending'],
  outcomes: [
    {
      id: `${id}-outcome-1`,
      providerId: POLYMARKET_PROVIDER_ID,
      marketId: id,
      title: 'Yes',
      description: 'Yes outcome',
      image: '',
      status: 'open',
      tokens: [{ id: `${id}-token-1`, title: 'Yes', price: 0.65 }],
      volume: 1000000,
      groupItemTitle: 'Yes',
    },
  ],
  liquidity: 1000000,
  volume: 1000000,
});

const makeSearchResult = (
  markets: PredictMarket[],
  totalResults = markets.length,
) => ({ markets, totalResults });

const mockMarketData: PredictMarket[] = [makeMarket('market-1')];

const createOutcome = (id: string, price: number): PredictOutcome => ({
  ...mockMarketData[0].outcomes[0],
  id,
  title: id,
  tokens: [
    {
      ...mockMarketData[0].outcomes[0].tokens[0],
      id: `${id}-token`,
      price,
    },
  ],
});

const createMarket = (
  id: string,
  outcomes = [createOutcome(`${id}-outcome`, 0.5)],
): PredictMarket => ({
  ...mockMarketData[0],
  id,
  slug: id,
  title: id,
  outcomes,
});

describe('usePredictSearchMarketData', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSearchMarkets.mockResolvedValue(makeSearchResult(mockMarketData));
  });

  afterEach(resetPolymarketEdgeBlockedForTesting);

  it.each(['outage', 'edge block'])(
    'skips the request during an %s',
    (reason) => {
      if (reason === 'outage') {
        setPolymarketUnavailable(true);
      } else {
        markPolymarketEdgeBlocked();
      }
      const { Wrapper } = createWrapper();
      renderHook(() => usePredictSearchMarketData({ q: 'election' }), {
        wrapper: Wrapper,
      });
      expect(mockSearchMarkets).not.toHaveBeenCalled();
    },
  );

  it('does not fetch when disabled', () => {
    const { Wrapper } = createWrapper();
    renderHook(() => usePredictSearchMarketData({ q: '', enabled: false }), {
      wrapper: Wrapper,
    });

    expect(mockSearchMarkets).not.toHaveBeenCalled();
  });

  it('calls searchMarkets with an empty query (controller handles empty gracefully)', async () => {
    mockSearchMarkets.mockResolvedValue(makeSearchResult([]));

    const { Wrapper } = createWrapper();
    const { result } = renderHook(() => usePredictSearchMarketData({ q: '' }), {
      wrapper: Wrapper,
    });

    await waitFor(() => expect(result.current.isFetching).toBe(false));

    expect(mockSearchMarkets).toHaveBeenCalledWith({
      q: '',
      limit: 20,
      page: 1,
    });
    expect(result.current.marketData).toEqual([]);
  });

  it('trims and searches non-empty queries', async () => {
    const { Wrapper } = createWrapper();
    const { result } = renderHook(
      () => usePredictSearchMarketData({ q: ' bitcoin ', pageSize: 10 }),
      { wrapper: Wrapper },
    );

    await waitFor(() => expect(result.current.isFetching).toBe(false));

    expect(mockSearchMarkets).toHaveBeenCalledWith({
      q: 'bitcoin',
      limit: 10,
      page: 1,
    });
    expect(result.current.marketData).toEqual(mockMarketData);
  });

  it('reports the initial search request outcome to the performance observer', async () => {
    const requestEnd = jest.fn();
    const performance = {
      startRequest: jest.fn(() => ({ end: requestEnd })),
    };
    const { Wrapper } = createWrapper();
    const { result } = renderHook(
      () =>
        usePredictSearchMarketData({
          q: ' bitcoin ',
          performance,
        }),
      { wrapper: Wrapper },
    );

    await waitFor(() => expect(result.current.isFetching).toBe(false));

    expect(performance.startRequest).toHaveBeenCalledWith('bitcoin');
    expect(requestEnd).toHaveBeenCalledWith('success');
  });

  it('reports each production-style retry attempt to the performance observer', async () => {
    const requestEnds: string[] = [];
    const performance = {
      startRequest: jest.fn(() => ({
        end: (outcome: string) => requestEnds.push(outcome),
      })),
    };
    mockSearchMarkets
      .mockRejectedValueOnce(new Error('First failure'))
      .mockRejectedValueOnce(new Error('Second failure'))
      .mockResolvedValueOnce(makeSearchResult(mockMarketData));

    const { Wrapper } = createWrapper({ retry: 2 });
    const { result } = renderHook(
      () =>
        usePredictSearchMarketData({
          q: 'bitcoin',
          performance,
        }),
      { wrapper: Wrapper },
    );

    await waitFor(() => expect(result.current.isFetching).toBe(false));

    expect(mockSearchMarkets).toHaveBeenCalledTimes(3);
    expect(performance.startRequest).toHaveBeenCalledTimes(3);
    expect(requestEnds).toEqual(['error', 'error', 'success']);
  });

  it('exposes totalResults from the first page', async () => {
    mockSearchMarkets.mockResolvedValue(makeSearchResult(mockMarketData, 232));

    const { Wrapper } = createWrapper();
    const { result } = renderHook(
      () => usePredictSearchMarketData({ q: 'bitcoin' }),
      { wrapper: Wrapper },
    );

    await waitFor(() => expect(result.current.isFetching).toBe(false));

    expect(result.current.totalResults).toBe(232);
  });

  it('filters stale markets for an empty query (staleness policy applied)', async () => {
    const staleMarket = createMarket('stale-market', [
      createOutcome('stale-high', 0.99),
      createOutcome('stale-low', 0.01),
    ]);
    const liveMarket = createMarket('live-market');
    mockSearchMarkets.mockResolvedValue(
      makeSearchResult([staleMarket, liveMarket]),
    );

    const { Wrapper } = createWrapper();
    const { result } = renderHook(() => usePredictSearchMarketData({ q: '' }), {
      wrapper: Wrapper,
    });

    await waitFor(() => expect(result.current.isFetching).toBe(false));

    expect(result.current.marketData).toEqual([liveMarket]);
  });

  it('does not filter stale markets for active search queries', async () => {
    const staleMarket = createMarket('stale-market', [
      createOutcome('stale-high', 0.99),
      createOutcome('stale-low', 0.01),
    ]);
    const liveMarket = createMarket('live-market');
    mockSearchMarkets.mockResolvedValue(
      makeSearchResult([staleMarket, liveMarket]),
    );

    const { Wrapper } = createWrapper();
    const { result } = renderHook(
      () => usePredictSearchMarketData({ q: ' bitcoin ' }),
      { wrapper: Wrapper },
    );

    await waitFor(() => expect(result.current.isFetching).toBe(false));

    expect(result.current.marketData).toEqual([staleMarket, liveMarket]);
  });

  it('sets error and clears data when search throws', async () => {
    mockSearchMarkets.mockRejectedValue(new Error('Search failed'));

    const { Wrapper } = createWrapper();
    const { result } = renderHook(
      () => usePredictSearchMarketData({ q: 'bitcoin' }),
      { wrapper: Wrapper },
    );

    await waitFor(() => expect(result.current.isFetching).toBe(false), {
      timeout: 7000,
    });

    expect(result.current.error).toBe('Search failed');
    expect(result.current.marketData).toEqual([]);
  });

  it('does not log edge blocks to Logger.error', async () => {
    mockSearchMarkets.mockRejectedValue(new PolymarketEdgeBlockedError(451));

    const { Wrapper } = createWrapper();
    const { result } = renderHook(
      () => usePredictSearchMarketData({ q: 'bitcoin' }),
      { wrapper: Wrapper },
    );

    await waitFor(() => expect(result.current.error).toContain('451'));

    expect(mockSearchMarkets).toHaveBeenCalledTimes(1);
    expect(Logger.error).not.toHaveBeenCalled();
  });

  describe('pagination (search path)', () => {
    it('returns hasMore=true when server totalResults exceeds fetched count', async () => {
      const pageSize = 2;
      const fullPage = [makeMarket('a'), makeMarket('b')];
      // totalResults=5 means 2 fetched < 5 total → more pages exist
      mockSearchMarkets.mockResolvedValue(makeSearchResult(fullPage, 5));

      const { Wrapper } = createWrapper();
      const { result } = renderHook(
        () => usePredictSearchMarketData({ q: 'eth', pageSize }),
        { wrapper: Wrapper },
      );

      await waitFor(() => expect(result.current.isFetching).toBe(false));

      expect(result.current.hasMore).toBe(true);
      expect(result.current.marketData).toEqual(fullPage);
    });

    it('returns hasMore=false when fetched count equals server totalResults', async () => {
      const pageSize = 5;
      const partialPage = [makeMarket('a'), makeMarket('b')];
      // totalResults=2 means 2 fetched === 2 total → no more pages
      mockSearchMarkets.mockResolvedValue(makeSearchResult(partialPage, 2));

      const { Wrapper } = createWrapper();
      const { result } = renderHook(
        () => usePredictSearchMarketData({ q: 'eth', pageSize }),
        { wrapper: Wrapper },
      );

      await waitFor(() => expect(result.current.isFetching).toBe(false));

      expect(result.current.hasMore).toBe(false);
    });

    it('fetchMore appends the next page and increments the page number', async () => {
      const pageSize = 2;
      const page1 = [makeMarket('a'), makeMarket('b')];
      const page2 = [makeMarket('c'), makeMarket('d')];
      mockSearchMarkets
        .mockResolvedValueOnce(makeSearchResult(page1, 4))
        .mockResolvedValueOnce(makeSearchResult(page2, 4));

      const { Wrapper } = createWrapper();
      const { result } = renderHook(
        () => usePredictSearchMarketData({ q: 'eth', pageSize }),
        { wrapper: Wrapper },
      );

      await waitFor(() => expect(result.current.isFetching).toBe(false));
      expect(result.current.marketData).toEqual(page1);
      expect(result.current.totalResults).toBe(4);

      act(() => {
        result.current.fetchMore();
      });

      await waitFor(() =>
        expect(result.current.marketData).toEqual([...page1, ...page2]),
      );

      expect(mockSearchMarkets).toHaveBeenCalledTimes(2);
      expect(mockSearchMarkets).toHaveBeenNthCalledWith(2, {
        q: 'eth',
        limit: pageSize,
        page: 2,
      });
      expect(result.current.totalResults).toBe(4);
    });

    it('sets hasMore=false when all pages have been fetched per totalResults', async () => {
      const pageSize = 2;
      const page1 = [makeMarket('a'), makeMarket('b')];
      const page2 = [makeMarket('c')];
      // totalResults=3 means after fetching 3 items there are no more pages
      mockSearchMarkets
        .mockResolvedValueOnce(makeSearchResult(page1, 3))
        .mockResolvedValueOnce(makeSearchResult(page2, 3));

      const { Wrapper } = createWrapper();
      const { result } = renderHook(
        () => usePredictSearchMarketData({ q: 'eth', pageSize }),
        { wrapper: Wrapper },
      );

      await waitFor(() => expect(result.current.isFetching).toBe(false));

      act(() => {
        result.current.fetchMore();
      });

      await waitFor(() =>
        expect(result.current.marketData).toEqual([...page1, ...page2]),
      );

      expect(result.current.hasMore).toBe(false);
    });

    it('does not infinite-loop when client-side filtering reduces markets below pageSize', async () => {
      // Server reports 3 events total. Page 1 returns 2 markets after
      // filterEmptyOutcomes removes one — markets.length (2) < totalResults (3).
      // With the old logic (fetched = markets.length), 2 < 3 would trigger
      // another fetch indefinitely. With the fix (fetched = pages × pageSize),
      // 1 × 3 = 3 >= 3, so hasMore is false after page 1.
      const pageSize = 3;
      const filteredPage = [makeMarket('a'), makeMarket('b')]; // one removed by filter
      mockSearchMarkets.mockResolvedValue(makeSearchResult(filteredPage, 3));

      const { Wrapper } = createWrapper();
      const { result } = renderHook(
        () => usePredictSearchMarketData({ q: 'eth', pageSize }),
        { wrapper: Wrapper },
      );

      await waitFor(() => expect(result.current.isFetching).toBe(false));

      expect(result.current.hasMore).toBe(false);
      expect(mockSearchMarkets).toHaveBeenCalledTimes(1);
    });

    it('exposes isFetchingMore=false and hasMore=false when disabled', () => {
      const { Wrapper } = createWrapper();
      const { result } = renderHook(
        () => usePredictSearchMarketData({ q: 'eth', enabled: false }),
        { wrapper: Wrapper },
      );

      expect(result.current.isFetchingMore).toBe(false);
      expect(result.current.hasMore).toBe(false);
      expect(result.current.totalResults).toBe(0);
      expect(result.current.marketData).toEqual([]);
    });
  });
});
