import { renderHook, act, waitFor } from '@testing-library/react-native';
import Engine from '../../../../core/Engine';
import { DevLogger } from '../../../../core/SDKConnect/utils/DevLogger';
import { GetPriceResponse, PriceQuery } from '../types';
import { usePredictPrices } from './usePredictPrices';
import Logger from '../../../../util/Logger';
import {
  markPolymarketEdgeBlocked,
  POLYMARKET_EDGE_BLOCK_TTL_MS,
  PolymarketEdgeBlockedError,
  resetPolymarketEdgeBlockedForTesting,
} from '../providers/polymarket/edgeBlock';

import { POLYMARKET_PROVIDER_ID } from '../providers/polymarket/constants';
jest.mock('../../../../core/Engine', () => {
  const mockContext = {
    PredictController: {
      getPrices: jest.fn(),
    },
  };

  return {
    context: mockContext,
  };
});

jest.mock('../../../../core/SDKConnect/utils/DevLogger', () => ({
  DevLogger: {
    log: jest.fn(),
  },
}));

describe('usePredictPrices', () => {
  const mockPrices: GetPriceResponse = {
    providerId: POLYMARKET_PROVIDER_ID,
    results: [
      {
        marketId: 'market-1',
        outcomeId: 'outcome-1',
        outcomeTokenId: 'token-1',
        entry: { buy: 0.65, sell: 0.64 },
      },
      {
        marketId: 'market-2',
        outcomeId: 'outcome-2',
        outcomeTokenId: 'token-2',
        entry: { buy: 0.35, sell: 0.34 },
      },
    ],
  };

  beforeEach(() => {
    jest.clearAllMocks();
    (Engine.context.PredictController.getPrices as jest.Mock).mockResolvedValue(
      mockPrices,
    );
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
    resetPolymarketEdgeBlockedForTesting();
  });

  describe('initial state', () => {
    it('returns empty prices and not fetching when no queries provided', () => {
      const { result } = renderHook(() => usePredictPrices({ queries: [] }));

      expect(result.current.prices).toEqual({ providerId: '', results: [] });
      expect(result.current.isFetching).toBe(false);
      expect(result.current.error).toBeNull();
      expect(typeof result.current.refetch).toBe('function');
    });

    it('returns empty prices when disabled', () => {
      const { result } = renderHook(() =>
        usePredictPrices({
          queries: [
            {
              marketId: 'market-1',
              outcomeId: 'outcome-1',
              outcomeTokenId: 'token-1',
            },
          ],
          enabled: false,
        }),
      );

      expect(result.current.prices).toEqual({ providerId: '', results: [] });
      expect(result.current.isFetching).toBe(false);
      expect(result.current.error).toBeNull();
    });
  });

  describe('single token fetching', () => {
    it('fetches prices for a single token', async () => {
      const { result } = renderHook(() =>
        usePredictPrices({
          queries: [
            {
              marketId: 'market-1',
              outcomeId: 'outcome-1',
              outcomeTokenId: 'token-1',
            },
          ],
        }),
      );

      expect(result.current.isFetching).toBe(true);

      await waitFor(() => {
        expect(result.current.isFetching).toBe(false);
      });
      expect(Engine.context.PredictController.getPrices).toHaveBeenCalledWith({
        queries: [
          {
            marketId: 'market-1',
            outcomeId: 'outcome-1',
            outcomeTokenId: 'token-1',
          },
        ],
      });
      expect(result.current.prices).toEqual(mockPrices);
      expect(result.current.error).toBeNull();
    });

    it('handles error when fetching single token fails', async () => {
      const mockError = new Error('Failed to fetch prices');
      (
        Engine.context.PredictController.getPrices as jest.Mock
      ).mockRejectedValueOnce(mockError);

      const { result } = renderHook(() =>
        usePredictPrices({
          queries: [
            {
              marketId: 'market-1',
              outcomeId: 'outcome-1',
              outcomeTokenId: 'token-1',
            },
          ],
        }),
      );

      await waitFor(() => {
        expect(result.current.error).toBe('Failed to fetch prices');
      });
      expect(result.current.prices).toEqual({ providerId: '', results: [] });
      expect(result.current.isFetching).toBe(false);
      expect(DevLogger.log).toHaveBeenCalledWith(
        'usePredictPrices: Error fetching prices',
        mockError,
      );
    });
  });

  describe('multiple tokens fetching', () => {
    it('fetches prices for multiple tokens with different sides', async () => {
      const { result } = renderHook(() =>
        usePredictPrices({
          queries: [
            {
              marketId: 'market-1',
              outcomeId: 'outcome-1',
              outcomeTokenId: 'token-1',
            },
            {
              marketId: 'market-2',
              outcomeId: 'outcome-2',
              outcomeTokenId: 'token-2',
            },
          ],
        }),
      );

      await waitFor(() => {
        expect(result.current.isFetching).toBe(false);
      });
      expect(Engine.context.PredictController.getPrices).toHaveBeenCalledWith({
        queries: [
          {
            marketId: 'market-1',
            outcomeId: 'outcome-1',
            outcomeTokenId: 'token-1',
          },
          {
            marketId: 'market-2',
            outcomeId: 'outcome-2',
            outcomeTokenId: 'token-2',
          },
        ],
      });
      expect(result.current.prices).toEqual(mockPrices);
      expect(result.current.error).toBeNull();
    });

    it('fetches prices for same token with both BUY and SELL sides', async () => {
      const { result } = renderHook(() =>
        usePredictPrices({
          queries: [
            {
              marketId: 'market-1',
              outcomeId: 'outcome-1',
              outcomeTokenId: 'token-1',
            },
            {
              marketId: 'market-1',
              outcomeId: 'outcome-1',
              outcomeTokenId: 'token-1',
            },
          ],
        }),
      );

      await waitFor(() => {
        expect(result.current.isFetching).toBe(false);
      });
      expect(result.current.prices).toEqual(mockPrices);
      expect(Engine.context.PredictController.getPrices).toHaveBeenCalledTimes(
        1,
      );
    });
  });

  describe('refetch functionality', () => {
    it('refetches data when refetch is called', async () => {
      const { result } = renderHook(() =>
        usePredictPrices({
          queries: [
            {
              marketId: 'market-1',
              outcomeId: 'outcome-1',
              outcomeTokenId: 'token-1',
            },
          ],
        }),
      );

      await waitFor(() => {
        expect(result.current.isFetching).toBe(false);
      });

      await act(async () => {
        await result.current.refetch();
      });

      expect(Engine.context.PredictController.getPrices).toHaveBeenCalledTimes(
        2,
      );
      expect(result.current.prices).toEqual(mockPrices);
    });

    it('does not refetch when disabled', async () => {
      const { result } = renderHook(() =>
        usePredictPrices({
          queries: [
            {
              marketId: 'market-1',
              outcomeId: 'outcome-1',
              outcomeTokenId: 'token-1',
            },
          ],
          enabled: false,
        }),
      );

      await act(async () => {
        await result.current.refetch();
      });

      expect(Engine.context.PredictController.getPrices).not.toHaveBeenCalled();
    });
  });

  describe('configuration options', () => {
    it('fetches prices when queries are provided', async () => {
      const { result } = renderHook(() =>
        usePredictPrices({
          queries: [
            {
              marketId: 'market-1',
              outcomeId: 'outcome-1',
              outcomeTokenId: 'token-1',
            },
          ],
        }),
      );

      await waitFor(() => {
        expect(result.current.isFetching).toBe(false);
      });
      expect(Engine.context.PredictController.getPrices).toHaveBeenCalledWith({
        queries: [
          {
            marketId: 'market-1',
            outcomeId: 'outcome-1',
            outcomeTokenId: 'token-1',
          },
        ],
      });
    });

    it('fetches prices without provider option when not specified', async () => {
      const { result } = renderHook(() =>
        usePredictPrices({
          queries: [
            {
              marketId: 'market-1',
              outcomeId: 'outcome-1',
              outcomeTokenId: 'token-1',
            },
          ],
        }),
      );

      await waitFor(() => {
        expect(result.current.isFetching).toBe(false);
      });
      expect(Engine.context.PredictController.getPrices).toHaveBeenCalledWith({
        queries: [
          {
            marketId: 'market-1',
            outcomeId: 'outcome-1',
            outcomeTokenId: 'token-1',
          },
        ],
      });
    });
  });

  describe('polling functionality', () => {
    it('polls at specified interval', async () => {
      jest.useFakeTimers();

      renderHook(() =>
        usePredictPrices({
          queries: [
            {
              marketId: 'market-1',
              outcomeId: 'outcome-1',
              outcomeTokenId: 'token-1',
            },
          ],
          pollingInterval: 5000,
        }),
      );

      await waitFor(() => {
        expect(
          Engine.context.PredictController.getPrices,
        ).toHaveBeenCalledTimes(1);
      });

      act(() => {
        jest.advanceTimersByTime(5000);
      });

      await waitFor(() => {
        expect(
          Engine.context.PredictController.getPrices,
        ).toHaveBeenCalledTimes(2);
      });

      act(() => {
        jest.advanceTimersByTime(5000);
      });

      await waitFor(() => {
        expect(
          Engine.context.PredictController.getPrices,
        ).toHaveBeenCalledTimes(3);
      });
    });

    it('stops polling when unmounted', async () => {
      jest.useFakeTimers();

      const { unmount } = renderHook(() =>
        usePredictPrices({
          queries: [
            {
              marketId: 'market-1',
              outcomeId: 'outcome-1',
              outcomeTokenId: 'token-1',
            },
          ],
          pollingInterval: 5000,
        }),
      );

      await waitFor(() => {
        expect(
          Engine.context.PredictController.getPrices,
        ).toHaveBeenCalledTimes(1);
      });

      unmount();

      act(() => {
        jest.advanceTimersByTime(10000);
      });

      expect(Engine.context.PredictController.getPrices).toHaveBeenCalledTimes(
        1,
      );
    });

    it('does not poll when pollingInterval is not provided', async () => {
      jest.useFakeTimers();

      renderHook(() =>
        usePredictPrices({
          queries: [
            {
              marketId: 'market-1',
              outcomeId: 'outcome-1',
              outcomeTokenId: 'token-1',
            },
          ],
        }),
      );

      await waitFor(() => {
        expect(
          Engine.context.PredictController.getPrices,
        ).toHaveBeenCalledTimes(1);
      });

      act(() => {
        jest.advanceTimersByTime(10000);
      });

      expect(Engine.context.PredictController.getPrices).toHaveBeenCalledTimes(
        1,
      );
    });

    it('does not resume polling when an in-flight request finishes after polling stops', async () => {
      jest.useFakeTimers();
      const resolvers: ((value: GetPriceResponse) => void)[] = [];
      (
        Engine.context.PredictController.getPrices as jest.Mock
      ).mockImplementation(
        () =>
          new Promise<GetPriceResponse>((resolve) => {
            resolvers.push(resolve);
          }),
      );
      const queries = [
        {
          marketId: 'market-1',
          outcomeId: 'outcome-1',
          outcomeTokenId: 'token-1',
        },
      ];

      const { rerender } = renderHook(
        ({ pollingInterval }: { pollingInterval?: number }) =>
          usePredictPrices({ queries, pollingInterval }),
        { initialProps: { pollingInterval: 5000 as number | undefined } },
      );

      await waitFor(() => {
        expect(
          Engine.context.PredictController.getPrices,
        ).toHaveBeenCalledTimes(1);
      });

      rerender({ pollingInterval: undefined });

      await act(async () => {
        resolvers[0]?.(mockPrices);
        await Promise.resolve();
      });

      act(() => {
        jest.advanceTimersByTime(15000);
      });

      // Stopping polling cancels the next tick; it does not fetch again.
      expect(Engine.context.PredictController.getPrices).toHaveBeenCalledTimes(
        1,
      );
    });

    it('does not refetch when polling stops after a completed fetch', async () => {
      jest.useFakeTimers();
      const queries = [
        {
          marketId: 'market-1',
          outcomeId: 'outcome-1',
          outcomeTokenId: 'token-1',
        },
      ];
      const { rerender } = renderHook<
        ReturnType<typeof usePredictPrices>,
        { pollingInterval?: number }
      >(
        ({ pollingInterval }) => usePredictPrices({ queries, pollingInterval }),
        {
          initialProps: { pollingInterval: 2000 },
        },
      );
      await waitFor(() => {
        expect(
          Engine.context.PredictController.getPrices,
        ).toHaveBeenCalledTimes(1);
      });

      rerender({ pollingInterval: undefined });
      act(() => {
        jest.advanceTimersByTime(10000);
      });

      expect(Engine.context.PredictController.getPrices).toHaveBeenCalledTimes(
        1,
      );
    });

    it('fetches at once when polling starts', async () => {
      jest.useFakeTimers();
      const queries = [
        {
          marketId: 'market-1',
          outcomeId: 'outcome-1',
          outcomeTokenId: 'token-1',
        },
      ];
      const { rerender } = renderHook<
        ReturnType<typeof usePredictPrices>,
        { pollingInterval?: number }
      >(
        ({ pollingInterval }) => usePredictPrices({ queries, pollingInterval }),
        { initialProps: {} },
      );
      await waitFor(() => {
        expect(
          Engine.context.PredictController.getPrices,
        ).toHaveBeenCalledTimes(1);
      });

      rerender({ pollingInterval: 2000 });

      await waitFor(() => {
        expect(
          Engine.context.PredictController.getPrices,
        ).toHaveBeenCalledTimes(2);
      });
    });

    it('polls at the interval once polling starts', async () => {
      jest.useFakeTimers();
      const queries = [
        {
          marketId: 'market-1',
          outcomeId: 'outcome-1',
          outcomeTokenId: 'token-1',
        },
      ];
      const { rerender } = renderHook<
        ReturnType<typeof usePredictPrices>,
        { pollingInterval?: number }
      >(
        ({ pollingInterval }) => usePredictPrices({ queries, pollingInterval }),
        { initialProps: {} },
      );
      await waitFor(() => {
        expect(
          Engine.context.PredictController.getPrices,
        ).toHaveBeenCalledTimes(1);
      });
      rerender({ pollingInterval: 2000 });
      await waitFor(() => {
        expect(
          Engine.context.PredictController.getPrices,
        ).toHaveBeenCalledTimes(2);
      });

      act(() => {
        jest.advanceTimersByTime(2000);
      });

      await waitFor(() => {
        expect(
          Engine.context.PredictController.getPrices,
        ).toHaveBeenCalledTimes(3);
      });
    });

    it('does not poll while disabled', async () => {
      jest.useFakeTimers();
      const queries = [
        {
          marketId: 'market-1',
          outcomeId: 'outcome-1',
          outcomeTokenId: 'token-1',
        },
      ];
      const { rerender } = renderHook<
        ReturnType<typeof usePredictPrices>,
        { enabled: boolean; pollingInterval?: number }
      >(
        ({ enabled, pollingInterval }) =>
          usePredictPrices({ queries, enabled, pollingInterval }),
        { initialProps: { enabled: true, pollingInterval: 2000 } },
      );
      await waitFor(() => {
        expect(
          Engine.context.PredictController.getPrices,
        ).toHaveBeenCalledTimes(1);
      });

      rerender({ enabled: false, pollingInterval: 2000 });
      act(() => {
        jest.advanceTimersByTime(10000);
      });

      expect(Engine.context.PredictController.getPrices).toHaveBeenCalledTimes(
        1,
      );
    });

    it('runs one fetch when re-enabled, even if polling stops on the next render', async () => {
      jest.useFakeTimers();
      const queries = [
        {
          marketId: 'market-1',
          outcomeId: 'outcome-1',
          outcomeTokenId: 'token-1',
        },
      ];
      const { rerender } = renderHook<
        ReturnType<typeof usePredictPrices>,
        { enabled: boolean; pollingInterval?: number }
      >(
        ({ enabled, pollingInterval }) =>
          usePredictPrices({ queries, enabled, pollingInterval }),
        { initialProps: { enabled: false, pollingInterval: 2000 } },
      );

      // Re-enable with polling on, then the socket connects and polling stops
      // on the next render, as on a return to Predict home.
      rerender({ enabled: true, pollingInterval: 2000 });
      rerender({ enabled: true, pollingInterval: undefined });
      await waitFor(() => {
        expect(
          Engine.context.PredictController.getPrices,
        ).toHaveBeenCalledTimes(1);
      });
      act(() => {
        jest.advanceTimersByTime(10000);
      });

      expect(Engine.context.PredictController.getPrices).toHaveBeenCalledTimes(
        1,
      );
    });
  });

  describe('reactivity', () => {
    it('refetches when queries change', async () => {
      const { result, rerender } = renderHook(
        ({ queries }) =>
          usePredictPrices({
            queries,
          }),
        {
          initialProps: {
            queries: [
              {
                marketId: 'market-1',
                outcomeId: 'outcome-1',
                outcomeTokenId: 'token-1',
              },
            ],
          },
        },
      );

      await waitFor(() => {
        expect(result.current.isFetching).toBe(false);
      });

      rerender({
        queries: [
          {
            marketId: 'market-2',
            outcomeId: 'outcome-2',
            outcomeTokenId: 'token-2',
          },
        ],
      });

      await waitFor(() => {
        expect(
          Engine.context.PredictController.getPrices,
        ).toHaveBeenLastCalledWith({
          queries: [
            {
              marketId: 'market-2',
              outcomeId: 'outcome-2',
              outcomeTokenId: 'token-2',
            },
          ],
        });
      });
    });

    it('refetches when queries change across rerenders', async () => {
      const { rerender } = renderHook(
        ({ queries }) =>
          usePredictPrices({
            queries,
          }),
        {
          initialProps: {
            queries: [
              {
                marketId: 'market-1',
                outcomeId: 'outcome-1',
                outcomeTokenId: 'token-1',
              },
            ],
          },
        },
      );

      rerender({
        queries: [
          {
            marketId: 'market-3',
            outcomeId: 'outcome-3',
            outcomeTokenId: 'token-3',
          },
        ],
      });

      await waitFor(() => {
        expect(
          Engine.context.PredictController.getPrices,
        ).toHaveBeenLastCalledWith({
          queries: [
            {
              marketId: 'market-3',
              outcomeId: 'outcome-3',
              outcomeTokenId: 'token-3',
            },
          ],
        });
      });
    });

    it('does not refetch when enabled changes from false to false', () => {
      const { rerender } = renderHook(
        ({ enabled }) =>
          usePredictPrices({
            queries: [
              {
                marketId: 'market-1',
                outcomeId: 'outcome-1',
                outcomeTokenId: 'token-1',
              },
            ],
            enabled,
          }),
        {
          initialProps: { enabled: false },
        },
      );

      expect(Engine.context.PredictController.getPrices).not.toHaveBeenCalled();

      rerender({ enabled: false });

      expect(Engine.context.PredictController.getPrices).not.toHaveBeenCalled();
    });

    it('fetches when enabled changes from false to true', async () => {
      const { rerender } = renderHook(
        ({ enabled }) =>
          usePredictPrices({
            queries: [
              {
                marketId: 'market-1',
                outcomeId: 'outcome-1',
                outcomeTokenId: 'token-1',
              },
            ],
            enabled,
          }),
        {
          initialProps: { enabled: false },
        },
      );

      expect(Engine.context.PredictController.getPrices).not.toHaveBeenCalled();

      rerender({ enabled: true });

      await waitFor(() => {
        expect(Engine.context.PredictController.getPrices).toHaveBeenCalled();
      });
    });

    it('clears prices when enabled changes from true to false', async () => {
      const { result, rerender } = renderHook(
        ({ enabled }) =>
          usePredictPrices({
            queries: [
              {
                marketId: 'market-1',
                outcomeId: 'outcome-1',
                outcomeTokenId: 'token-1',
              },
            ],
            enabled,
          }),
        {
          initialProps: { enabled: true },
        },
      );

      await waitFor(() => {
        expect(result.current.prices).toEqual(mockPrices);
      });

      rerender({ enabled: false });

      expect(result.current.prices).toEqual({ providerId: '', results: [] });
      expect(result.current.error).toBeNull();
      expect(result.current.isFetching).toBe(false);
    });
  });

  describe('error handling', () => {
    it('handles Engine not initialized error', async () => {
      const originalContext = Engine.context;
      (Engine as unknown as { context: null }).context = null;

      const { result } = renderHook(() =>
        usePredictPrices({
          queries: [
            {
              marketId: 'market-1',
              outcomeId: 'outcome-1',
              outcomeTokenId: 'token-1',
            },
          ],
        }),
      );

      await waitFor(() => {
        expect(result.current.error).toBe('Engine not initialized');
      });

      expect(result.current.prices).toEqual({ providerId: '', results: [] });
      expect(result.current.isFetching).toBe(false);
      expect(DevLogger.log).toHaveBeenCalled();

      (Engine as unknown as { context: typeof originalContext }).context =
        originalContext;
    });

    it('handles PredictController not available error', async () => {
      const originalController = Engine.context.PredictController;
      (
        Engine.context as unknown as { PredictController: undefined }
      ).PredictController = undefined;

      const { result } = renderHook(() =>
        usePredictPrices({
          queries: [
            {
              marketId: 'market-1',
              outcomeId: 'outcome-1',
              outcomeTokenId: 'token-1',
            },
          ],
        }),
      );

      await waitFor(() => {
        expect(result.current.error).toBe('Predict controller not available');
      });

      expect(result.current.prices).toEqual({ providerId: '', results: [] });
      expect(result.current.isFetching).toBe(false);
      expect(DevLogger.log).toHaveBeenCalled();

      (
        Engine.context as unknown as {
          PredictController: typeof originalController;
        }
      ).PredictController = originalController;
    });

    it('handles non-Error exceptions', async () => {
      (
        Engine.context.PredictController.getPrices as jest.Mock
      ).mockRejectedValueOnce('String error');

      const { result } = renderHook(() =>
        usePredictPrices({
          queries: [
            {
              marketId: 'market-1',
              outcomeId: 'outcome-1',
              outcomeTokenId: 'token-1',
            },
          ],
        }),
      );

      await waitFor(() => {
        expect(result.current.error).toBe('Failed to fetch prices');
      });
      expect(result.current.prices).toEqual({ providerId: '', results: [] });
      expect(DevLogger.log).toHaveBeenCalled();
    });

    it('clears previous error on successful refetch', async () => {
      const mockError = new Error('Failed to fetch prices');
      (
        Engine.context.PredictController.getPrices as jest.Mock
      ).mockRejectedValueOnce(mockError);

      const { result } = renderHook(() =>
        usePredictPrices({
          queries: [
            {
              marketId: 'market-1',
              outcomeId: 'outcome-1',
              outcomeTokenId: 'token-1',
            },
          ],
        }),
      );

      await waitFor(() => {
        expect(result.current.error).toBe('Failed to fetch prices');
      });

      (
        Engine.context.PredictController.getPrices as jest.Mock
      ).mockResolvedValueOnce(mockPrices);

      await act(async () => {
        await result.current.refetch();
      });

      expect(result.current.error).toBeNull();
      expect(result.current.prices).toEqual(mockPrices);
    });
  });

  describe('cleanup', () => {
    it('does not update state after unmount', () => {
      jest.useFakeTimers();

      (
        Engine.context.PredictController.getPrices as jest.Mock
      ).mockImplementation(
        () =>
          new Promise((resolve) => {
            setTimeout(() => resolve(mockPrices), 100);
          }),
      );

      const { unmount, result } = renderHook(() =>
        usePredictPrices({
          queries: [
            {
              marketId: 'market-1',
              outcomeId: 'outcome-1',
              outcomeTokenId: 'token-1',
            },
          ],
        }),
      );

      expect(result.current.isFetching).toBe(true);

      unmount();

      jest.runAllTimers();

      expect(true).toBe(true);

      jest.useRealTimers();
    });

    it('clears polling timeout on unmount', async () => {
      jest.useFakeTimers();

      const { unmount } = renderHook(() =>
        usePredictPrices({
          queries: [
            {
              marketId: 'market-1',
              outcomeId: 'outcome-1',
              outcomeTokenId: 'token-1',
            },
          ],
          pollingInterval: 5000,
        }),
      );

      await waitFor(() => {
        expect(
          Engine.context.PredictController.getPrices,
        ).toHaveBeenCalledTimes(1);
      });

      unmount();

      act(() => {
        jest.advanceTimersByTime(10000);
      });

      expect(Engine.context.PredictController.getPrices).toHaveBeenCalledTimes(
        1,
      );
    });
  });

  describe('edge cases', () => {
    it('handles empty queries array', () => {
      const { result } = renderHook(() =>
        usePredictPrices({
          queries: [],
        }),
      );

      expect(result.current.prices).toEqual({ providerId: '', results: [] });
      expect(result.current.isFetching).toBe(false);
      expect(result.current.error).toBeNull();
      expect(Engine.context.PredictController.getPrices).not.toHaveBeenCalled();
    });

    it('handles undefined queries', () => {
      const { result } = renderHook(() =>
        usePredictPrices({
          queries: undefined as unknown as [],
        }),
      );

      expect(result.current.prices).toEqual({ providerId: '', results: [] });
      expect(result.current.isFetching).toBe(false);
      expect(Engine.context.PredictController.getPrices).not.toHaveBeenCalled();
    });

    it('handles transition from empty to non-empty queries', async () => {
      const { result, rerender } = renderHook(
        ({ queries }) =>
          usePredictPrices({
            queries,
          }),
        {
          initialProps: { queries: [] as PriceQuery[] },
        },
      );

      expect(result.current.prices).toEqual({ providerId: '', results: [] });

      rerender({
        queries: [
          {
            marketId: 'market-1',
            outcomeId: 'outcome-1',
            outcomeTokenId: 'token-1',
          },
        ],
      });

      await waitFor(() => {
        expect(result.current.prices).toEqual(mockPrices);
      });
    });

    it('handles transition from non-empty to empty queries', async () => {
      const { result, rerender } = renderHook(
        ({ queries }) =>
          usePredictPrices({
            queries,
          }),
        {
          initialProps: {
            queries: [
              {
                marketId: 'market-1',
                outcomeId: 'outcome-1',
                outcomeTokenId: 'token-1',
              },
            ] as PriceQuery[],
          },
        },
      );

      await waitFor(() => {
        expect(result.current.prices).toEqual(mockPrices);
      });

      rerender({ queries: [] });

      expect(result.current.prices).toEqual({ providerId: '', results: [] });
      expect(result.current.isFetching).toBe(false);
    });

    it('handles empty prices response', async () => {
      (
        Engine.context.PredictController.getPrices as jest.Mock
      ).mockResolvedValueOnce({ providerId: '', results: [] });

      const { result } = renderHook(() =>
        usePredictPrices({
          queries: [
            {
              marketId: 'market-1',
              outcomeId: 'outcome-1',
              outcomeTokenId: 'token-1',
            },
          ],
        }),
      );

      await waitFor(() => {
        expect(result.current.isFetching).toBe(false);
      });
      expect(result.current.prices).toEqual({ providerId: '', results: [] });
      expect(result.current.error).toBeNull();
    });
  });

  describe('polling with errors', () => {
    it('continues polling after a transient error so a flaky network does not freeze the price floor', async () => {
      jest.useFakeTimers();

      const mockError = new Error('Network error');
      (Engine.context.PredictController.getPrices as jest.Mock)
        .mockRejectedValueOnce(mockError)
        .mockResolvedValue(mockPrices);

      const { result } = renderHook(() =>
        usePredictPrices({
          queries: [
            {
              marketId: 'market-1',
              outcomeId: 'outcome-1',
              outcomeTokenId: 'token-1',
            },
          ],
          pollingInterval: 5000,
        }),
      );

      await waitFor(() => {
        expect(result.current.error).toBe('Network error');
      });
      expect(Engine.context.PredictController.getPrices).toHaveBeenCalledTimes(
        1,
      );

      await act(async () => {
        jest.advanceTimersByTime(5000);
        await Promise.resolve();
      });

      await waitFor(() => {
        expect(
          Engine.context.PredictController.getPrices,
        ).toHaveBeenCalledTimes(2);
      });
      await waitFor(() => {
        expect(result.current.error).toBeNull();
      });
      expect(result.current.prices).toEqual(mockPrices);
    });

    it('stops polling without a Sentry error after an edge block', async () => {
      jest.useFakeTimers();
      const loggerErrorSpy = jest.spyOn(Logger, 'error');
      (
        Engine.context.PredictController.getPrices as jest.Mock
      ).mockImplementation(async () => {
        markPolymarketEdgeBlocked();
        throw new PolymarketEdgeBlockedError(451);
      });

      renderHook(() =>
        usePredictPrices({
          queries: [
            {
              marketId: 'market-1',
              outcomeId: 'outcome-1',
              outcomeTokenId: 'token-1',
            },
          ],
          pollingInterval: 5000,
        }),
      );

      await waitFor(() => {
        expect(
          Engine.context.PredictController.getPrices,
        ).toHaveBeenCalledTimes(1);
      });

      await act(async () => {
        jest.advanceTimersByTime(15_000);
        await Promise.resolve();
      });

      expect(Engine.context.PredictController.getPrices).toHaveBeenCalledTimes(
        1,
      );
      expect(loggerErrorSpy).not.toHaveBeenCalled();
    });

    it('resumes polling once the edge block latch expires', async () => {
      jest.useFakeTimers();
      (Engine.context.PredictController.getPrices as jest.Mock)
        .mockImplementationOnce(async () => {
          markPolymarketEdgeBlocked();
          throw new PolymarketEdgeBlockedError(451);
        })
        .mockResolvedValue(mockPrices);

      const { result } = renderHook(() =>
        usePredictPrices({
          queries: [
            {
              marketId: 'market-1',
              outcomeId: 'outcome-1',
              outcomeTokenId: 'token-1',
            },
          ],
          pollingInterval: 5000,
        }),
      );

      await waitFor(() => {
        expect(
          Engine.context.PredictController.getPrices,
        ).toHaveBeenCalledTimes(1);
      });

      await act(async () => {
        jest.advanceTimersByTime(POLYMARKET_EDGE_BLOCK_TTL_MS);
        await Promise.resolve();
      });

      await waitFor(() => {
        expect(
          Engine.context.PredictController.getPrices,
        ).toHaveBeenCalledTimes(2);
      });
      await waitFor(() => {
        expect(result.current.prices).toEqual(mockPrices);
      });
      expect(result.current.error).toBeNull();
    });

    it('preserves last-good prices when a subsequent poll errors', async () => {
      jest.useFakeTimers();

      (Engine.context.PredictController.getPrices as jest.Mock)
        .mockResolvedValueOnce(mockPrices)
        .mockRejectedValueOnce(new Error('Network error'));

      const { result } = renderHook(() =>
        usePredictPrices({
          queries: [
            {
              marketId: 'market-1',
              outcomeId: 'outcome-1',
              outcomeTokenId: 'token-1',
            },
          ],
          pollingInterval: 5000,
        }),
      );

      await waitFor(() => {
        expect(result.current.prices).toEqual(mockPrices);
      });

      await act(async () => {
        jest.advanceTimersByTime(5000);
        await Promise.resolve();
      });

      await waitFor(() => {
        expect(result.current.error).toBe('Network error');
      });
      expect(result.current.prices).toEqual(mockPrices);
    });

    it('can manually refetch after error', async () => {
      const mockError = new Error('Network error');
      (
        Engine.context.PredictController.getPrices as jest.Mock
      ).mockRejectedValueOnce(mockError);

      const { result } = renderHook(() =>
        usePredictPrices({
          queries: [
            {
              marketId: 'market-1',
              outcomeId: 'outcome-1',
              outcomeTokenId: 'token-1',
            },
          ],
        }),
      );

      await waitFor(() => {
        expect(result.current.error).toBe('Network error');
      });
      expect(result.current.prices).toEqual({ providerId: '', results: [] });

      (
        Engine.context.PredictController.getPrices as jest.Mock
      ).mockResolvedValueOnce(mockPrices);

      await act(async () => {
        await result.current.refetch();
      });

      expect(result.current.error).toBeNull();
      expect(result.current.prices).toEqual(mockPrices);
    });
  });
});
