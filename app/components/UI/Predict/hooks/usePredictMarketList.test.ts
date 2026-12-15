import React from 'react';
import { renderHook, waitFor, act } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import Logger from '../../../../util/Logger';
import {
  markPolymarketEdgeBlocked,
  PolymarketEdgeBlockedError,
  PolymarketUnavailableError,
  setPolymarketUnavailable,
  setPredictWalletLocked,
  resetPolymarketEdgeBlockedForTesting,
} from '../providers/polymarket/edgeBlock';
import { usePredictMarketList } from './usePredictMarketList';
import { createChildPage, createPage } from '../testUtils/marketList';

// These suites opt out of retries via the QueryClient defaults, but Predict
// queries set their own `retry` rule, which takes precedence. Disable it so
// failures surface on the first attempt.
jest.mock('../queries/retry', () => ({
  ...jest.requireActual('../queries/retry'),
  shouldRetryPredictQuery: () => false,
}));

const mockRefreshEligibility = jest.fn();
const mockListMarkets = jest.fn();
const mockGetVisiblePredictMarkets = jest.fn(
  (markets: unknown, _options?: unknown) => markets,
);
jest.mock('../../../../core/Engine', () => ({
  context: {
    PredictController: {
      refreshEligibility: () => mockRefreshEligibility(),
      listMarkets: (...args: unknown[]) => mockListMarkets(...args),
    },
  },
}));

jest.mock('../../../../util/Logger', () => ({
  __esModule: true,
  default: { error: jest.fn(), log: jest.fn() },
}));

jest.mock('../../../../util/analytics/analytics', () => ({
  analytics: { isEnabled: jest.fn(() => false) },
}));

// The ranking/filtering of getVisiblePredictMarkets is covered by its own unit
// tests; here we make it an identity so we can assert the hook's flatten +
// cross-page dedupe behaviour deterministically.
jest.mock('../utils/marketStaleness', () => ({
  getVisiblePredictMarkets: (markets: unknown, options?: unknown) =>
    mockGetVisiblePredictMarkets(markets, options),
}));

const createWrapper = () => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });

  const Wrapper = ({ children }: { children: React.ReactNode }) =>
    React.createElement(QueryClientProvider, { client: queryClient }, children);

  return { Wrapper, queryClient };
};

describe('usePredictMarketList', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockListMarkets.mockResolvedValue(createPage([]));
  });

  afterEach(resetPolymarketEdgeBlockedForTesting);

  it('reports a regional error without querying when a locked wallet reopens into an edge block', () => {
    setPredictWalletLocked(true);
    markPolymarketEdgeBlocked();
    const { Wrapper } = createWrapper();
    const { result } = renderHook(() => usePredictMarketList(), {
      wrapper: Wrapper,
    });
    expect(result.current.error).toBeNull();
    act(() => setPredictWalletLocked(false));
    expect(result.current.error).toBeInstanceOf(PolymarketEdgeBlockedError);
    expect(mockListMarkets).not.toHaveBeenCalled();
  });

  it('defers a stale market list refresh until the wallet unlocks', async () => {
    const { Wrapper, queryClient } = createWrapper();
    mockListMarkets.mockResolvedValueOnce(createPage(['cached']));
    const { result } = renderHook(() => usePredictMarketList(), {
      wrapper: Wrapper,
    });
    await waitFor(() => expect(result.current.markets).toHaveLength(1));

    act(() => setPredictWalletLocked(true));
    await act(async () => {
      await queryClient.invalidateQueries();
    });
    expect(mockListMarkets).toHaveBeenCalledTimes(1);
    expect(result.current.error).toBeNull();

    act(() => setPredictWalletLocked(false));
    await waitFor(() => expect(mockListMarkets).toHaveBeenCalledTimes(2));
  });

  it('retries eligibility instead of refetching a warm list during an outage', async () => {
    const { Wrapper } = createWrapper();
    const { result } = renderHook(() => usePredictMarketList(), {
      wrapper: Wrapper,
    });
    await waitFor(() => expect(result.current.isFetching).toBe(false));
    expect(mockListMarkets).toHaveBeenCalledTimes(1);
    act(() => setPolymarketUnavailable(true));
    await act(async () => {
      await result.current.refetch();
    });
    expect(mockRefreshEligibility).toHaveBeenCalledTimes(1);
    expect(mockListMarkets).toHaveBeenCalledTimes(1);
    expect(result.current.error).toBeInstanceOf(PolymarketUnavailableError);
    act(() => setPolymarketUnavailable(false));
    expect(result.current.error).toBeNull();
  });

  it('loads a previously blocked list when eligibility recovers', async () => {
    setPolymarketUnavailable(true);
    const { Wrapper } = createWrapper();
    renderHook(() => usePredictMarketList(), { wrapper: Wrapper });
    expect(mockListMarkets).not.toHaveBeenCalled();
    act(() => setPolymarketUnavailable(false));
    await waitFor(() => expect(mockListMarkets).toHaveBeenCalledTimes(1));
  });

  it('fetches markets on mount and exposes them', async () => {
    const { Wrapper } = createWrapper();
    mockListMarkets.mockResolvedValueOnce(createPage(['a', 'b']));

    const { result } = renderHook(
      () => usePredictMarketList({ order: 'volume24hr' }),
      { wrapper: Wrapper },
    );

    expect(result.current.isLoading).toBe(true);

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(result.current.markets.map((m) => m.id)).toEqual(['a', 'b']);
    expect(result.current.error).toBeNull();
    expect(result.current.hasNextPage).toBe(false);
    expect(mockListMarkets).toHaveBeenCalledWith({
      order: 'volume24hr',
      afterCursor: null,
    });
  });

  it('returns an empty list and no next page for an empty response', async () => {
    const { Wrapper } = createWrapper();
    mockListMarkets.mockResolvedValueOnce(createPage([]));

    const { result } = renderHook(() => usePredictMarketList(), {
      wrapper: Wrapper,
    });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(result.current.markets).toEqual([]);
    expect(result.current.hasNextPage).toBe(false);
  });

  it('leaves game filtering disabled by default', async () => {
    const { Wrapper } = createWrapper();
    mockListMarkets.mockResolvedValueOnce(createPage(['a']));

    renderHook(() => usePredictMarketList(), {
      wrapper: Wrapper,
    });

    await waitFor(() => {
      expect(mockGetVisiblePredictMarkets).toHaveBeenCalledWith(
        expect.arrayContaining([expect.objectContaining({ id: 'a' })]),
        { filterStaleGameMarkets: false },
      );
    });
  });

  it('does not fetch when disabled', async () => {
    const { Wrapper } = createWrapper();

    const { result } = renderHook(
      () => usePredictMarketList({}, { enabled: false }),
      { wrapper: Wrapper },
    );

    await act(async () => {
      await Promise.resolve();
    });

    expect(mockListMarkets).not.toHaveBeenCalled();
    expect(result.current.markets).toEqual([]);
    // A disabled query must not report loading, otherwise a feature-gated
    // section would show a permanent skeleton (React Query v4 footgun).
    expect(result.current.isLoading).toBe(false);
  });

  it('paginates with the cursor and accumulates pages', async () => {
    const { Wrapper } = createWrapper();
    mockListMarkets
      .mockResolvedValueOnce(createPage(['a', 'b'], 'cursor-1'))
      .mockResolvedValueOnce(createPage(['c', 'd'], null));

    const { result } = renderHook(() => usePredictMarketList(), {
      wrapper: Wrapper,
    });

    await waitFor(() => {
      expect(result.current.hasNextPage).toBe(true);
    });

    await act(async () => {
      await result.current.fetchNextPage();
    });

    expect(mockListMarkets).toHaveBeenLastCalledWith({
      afterCursor: 'cursor-1',
    });
    await waitFor(() => {
      expect(result.current.markets.map((m) => m.id)).toEqual([
        'a',
        'b',
        'c',
        'd',
      ]);
    });
    expect(result.current.hasNextPage).toBe(false);
  });

  it('enables game filtering for each page when requested', async () => {
    const { Wrapper } = createWrapper();
    mockListMarkets
      .mockResolvedValueOnce(createPage(['a'], 'cursor-1'))
      .mockResolvedValueOnce(createPage(['b'], null));

    const { result } = renderHook(
      () => usePredictMarketList({}, { filterStaleGameMarkets: true }),
      {
        wrapper: Wrapper,
      },
    );

    await waitFor(() => {
      expect(result.current.hasNextPage).toBe(true);
    });

    await act(async () => {
      await result.current.fetchNextPage();
    });

    await waitFor(() => {
      expect(result.current.markets.map((m) => m.id)).toEqual(['a', 'b']);
    });
    expect(mockGetVisiblePredictMarkets).toHaveBeenCalledWith(
      expect.arrayContaining([expect.objectContaining({ id: 'a' })]),
      { filterStaleGameMarkets: true },
    );
    expect(mockGetVisiblePredictMarkets).toHaveBeenCalledWith(
      expect.arrayContaining([expect.objectContaining({ id: 'b' })]),
      { filterStaleGameMarkets: true },
    );
  });

  it('forwards filterByVolume into game visibility filtering', async () => {
    const { Wrapper } = createWrapper();
    mockListMarkets.mockResolvedValueOnce(createPage(['a'], null));

    const { result } = renderHook(
      () =>
        usePredictMarketList(
          {},
          { filterStaleGameMarkets: true, filterByVolume: 1000 },
        ),
      {
        wrapper: Wrapper,
      },
    );

    await waitFor(() => {
      expect(result.current.markets.map((m) => m.id)).toEqual(['a']);
    });
    expect(mockGetVisiblePredictMarkets).toHaveBeenCalledWith(
      expect.arrayContaining([expect.objectContaining({ id: 'a' })]),
      { filterStaleGameMarkets: true, filterByVolume: 1000 },
    );
  });

  it('does not auto-fetch the next page when the current page has no visible markets', async () => {
    const { Wrapper } = createWrapper();
    mockListMarkets.mockResolvedValueOnce(
      createChildPage(['child-a'], 'cursor-1'),
    );

    const { result } = renderHook(() => usePredictMarketList(), {
      wrapper: Wrapper,
    });

    await waitFor(() => {
      expect(result.current.hasNextPage).toBe(true);
    });
    await act(async () => {
      await Promise.resolve();
    });

    expect(result.current.markets).toEqual([]);
    expect(mockListMarkets).toHaveBeenCalledTimes(1);
  });

  it('dedupes markets by id across pages, keeping the first occurrence', async () => {
    const { Wrapper } = createWrapper();
    mockListMarkets
      .mockResolvedValueOnce(createPage(['a', 'b'], 'cursor-1'))
      .mockResolvedValueOnce(createPage(['b', 'c'], null));

    const { result } = renderHook(() => usePredictMarketList(), {
      wrapper: Wrapper,
    });

    await waitFor(() => {
      expect(result.current.hasNextPage).toBe(true);
    });

    await act(async () => {
      await result.current.fetchNextPage();
    });

    await waitFor(() => {
      expect(result.current.markets.map((m) => m.id)).toEqual(['a', 'b', 'c']);
    });
  });

  it('exposes the error and recovers on refetch', async () => {
    const { Wrapper } = createWrapper();
    mockListMarkets.mockRejectedValueOnce(new Error('Boom'));

    const { result } = renderHook(() => usePredictMarketList(), {
      wrapper: Wrapper,
    });

    await waitFor(() => {
      expect(result.current.error).toBeInstanceOf(Error);
    });
    expect(result.current.error?.message).toBe('Boom');

    mockListMarkets.mockResolvedValueOnce(createPage(['a']));
    await act(async () => {
      await result.current.refetch();
    });

    await waitFor(() => {
      expect(result.current.error).toBeNull();
    });
    expect(result.current.markets.map((m) => m.id)).toEqual(['a']);
  });

  it('does not log edge blocks to Logger.error', async () => {
    const { Wrapper } = createWrapper();
    mockListMarkets.mockRejectedValueOnce(new PolymarketEdgeBlockedError(451));

    const { result } = renderHook(() => usePredictMarketList(), {
      wrapper: Wrapper,
    });

    await waitFor(() => {
      expect(result.current.error).toBeInstanceOf(PolymarketEdgeBlockedError);
    });

    expect(Logger.error).not.toHaveBeenCalled();
  });
});
