import React from 'react';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  appendTickHistoryPoint,
  getHistoricalPollInterval,
  useCryptoUpDownChartData,
} from './useCryptoUpDownChartData';
import type { CryptoPriceUpdate, PredictMarket, PredictSeries } from '../types';
import type { LivelinePoint } from '../../Charts/LivelineChart/LivelineChart.types';
import {
  clearPolymarketEdgeBlocked,
  markPolymarketEdgeBlocked,
  resetPolymarketEdgeBlockedForTesting,
} from '../providers/polymarket/edgeBlock';

const mockCryptoPriceHistoryOptions = jest.fn();
const mockUseLiveCryptoPrices = jest.fn();
const mockGetCryptoSymbol = jest.fn();
const mockGetVariant = jest.fn();
const mockGetEventStartTime = jest.fn();

jest.mock('../queries', () => ({
  predictQueries: {
    cryptoPriceHistory: {
      options: (...args: unknown[]) => mockCryptoPriceHistoryOptions(...args),
    },
  },
}));

jest.mock('./useLiveCryptoPrices', () => ({
  useLiveCryptoPrices: (...args: unknown[]) => mockUseLiveCryptoPrices(...args),
}));

// Captures the config passed to the most recent `useQuery` call so tests can
// assert on dynamically-computed options (e.g. `refetchInterval`) while still
// running the real React Query implementation.
const mockLastUseQueryConfig: { current: Record<string, unknown> | undefined } =
  {
    current: undefined,
  };

jest.mock('@tanstack/react-query', () => {
  const actual = jest.requireActual('@tanstack/react-query');
  return {
    ...actual,
    useQuery: (config: Record<string, unknown>) => {
      mockLastUseQueryConfig.current = config;
      return actual.useQuery(config);
    },
  };
});

jest.mock('../utils/cryptoUpDown', () => ({
  getCryptoSymbol: (...args: unknown[]) => mockGetCryptoSymbol(...args),
  getVariant: (...args: unknown[]) => mockGetVariant(...args),
  getEventStartTime: (...args: unknown[]) => mockGetEventStartTime(...args),
  isMetalSymbol: (symbol?: string): boolean =>
    symbol === 'XAU' || symbol === 'XAG',
  RECURRENCE_TO_DURATION_SECS: {
    '5m': 300,
    '15m': 900,
    '1h': 3600,
    '4h': 14400,
  },
  toTimestampSeconds: (timestamp: number) =>
    timestamp > 9999999999 ? timestamp / 1000 : timestamp,
}));

type TestMarket = PredictMarket & { series: PredictSeries };

const createWrapper = () => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        gcTime: 0,
        retry: false,
      },
    },
  });

  const Wrapper = ({ children }: { children: React.ReactNode }) =>
    React.createElement(QueryClientProvider, { client: queryClient }, children);

  return { Wrapper, queryClient };
};

const createMarket = (overrides: Partial<TestMarket> = {}): TestMarket => ({
  id: 'market-1',
  providerId: 'provider-1',
  slug: 'btc-up-or-down-5m',
  title: 'BTC up or down',
  description: 'Prediction market',
  endDate: '2026-01-01T00:00:30.000Z',
  image: 'https://example.com/image.png',
  status: 'open',
  recurrence: 'none' as PredictMarket['recurrence'],
  category: 'crypto',
  tags: ['crypto', 'bitcoin', 'up-or-down'],
  outcomes: [],
  liquidity: 1000,
  volume: 2000,
  series: {
    id: 'series-1',
    slug: 'btc-series',
    title: 'BTC Series',
    recurrence: '5m',
  },
  ...overrides,
});

describe('useCryptoUpDownChartData', () => {
  let liveUpdateHandler: ((update: CryptoPriceUpdate) => void) | undefined;
  let historicalData: LivelinePoint[];
  let queryFnShouldFail = false;

  beforeEach(() => {
    jest.clearAllMocks();
    resetPolymarketEdgeBlockedForTesting();
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));

    liveUpdateHandler = undefined;
    queryFnShouldFail = false;
    historicalData = [
      { time: 100, value: 50000 },
      { time: 200, value: 51000 },
    ];

    mockGetCryptoSymbol.mockReturnValue('BTC');
    mockGetVariant.mockReturnValue('fiveminute');
    mockGetEventStartTime.mockReturnValue('2025-12-31T23:55:30.000Z');

    mockUseLiveCryptoPrices.mockImplementation(
      (symbol: string, onUpdate: (update: CryptoPriceUpdate) => void) => {
        liveUpdateHandler = onUpdate;

        return { isConnected: symbol.length > 0 };
      },
    );

    mockCryptoPriceHistoryOptions.mockImplementation(
      ({
        symbol,
        eventStartTime,
        variant,
        endDate,
        twapWindowSeconds,
      }: {
        symbol: string;
        eventStartTime: string;
        variant: string;
        endDate?: string;
        twapWindowSeconds?: number;
      }) => ({
        queryKey: [
          'predict',
          'cryptoPriceHistory',
          symbol,
          eventStartTime,
          variant,
          endDate ?? '',
          twapWindowSeconds ?? '',
        ],
        queryFn: async () => {
          if (queryFnShouldFail) throw new Error('fetch failed');
          return historicalData;
        },
      }),
    );
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe('historical query polling', () => {
    type RefetchIntervalFn = () => number | false;

    const evaluateRefetchInterval = (): number | false => {
      const refetchInterval = mockLastUseQueryConfig.current
        ?.refetchInterval as RefetchIntervalFn;
      return refetchInterval();
    };

    const recordFailures = async (count: number): Promise<void> => {
      queryFnShouldFail = true;
      for (let i = 0; i < count; i += 1) {
        await (
          mockLastUseQueryConfig.current?.queryFn as () => Promise<void>
        )().catch(() => null);
      }
    };

    const recordSuccess = async (): Promise<void> => {
      queryFnShouldFail = false;
      await (mockLastUseQueryConfig.current?.queryFn as () => Promise<void>)();
    };

    const sendLiveTick = (price = 51000, timestamp = 100): void => {
      act(() => {
        liveUpdateHandler?.({ symbol: 'btc/usd', price, timestamp });
      });
    };

    // The live stream is considered stale after LIVE_STREAM_STALE_TIMEOUT_MS
    // (30s) without a tick. Advancing past it simulates a silent socket drop.
    const advancePastStaleTimeout = (): void => {
      act(() => {
        jest.advanceTimersByTime(30_001);
      });
    };

    // A live market whose end date is far enough in the future that advancing
    // timers exercises the stale-stream path rather than market expiry.
    const createLiveMarket = () =>
      createMarket({ endDate: '2026-01-01T01:00:00.000Z' });

    it('polls every 10s while live before the stream delivers fresh ticks', () => {
      const { Wrapper } = createWrapper();
      const market = createMarket();

      renderHook(() => useCryptoUpDownChartData(market), { wrapper: Wrapper });

      // The stream starts stale (no ticks yet), so HTTP polling fills the gap.
      expect(evaluateRefetchInterval()).toBe(10000);
    });

    it('pauses polling while the live stream is delivering fresh ticks', () => {
      const { Wrapper } = createWrapper();
      const market = createMarket();

      renderHook(() => useCryptoUpDownChartData(market), { wrapper: Wrapper });

      sendLiveTick();

      expect(evaluateRefetchInterval()).toBe(false);
    });

    it('resumes polling when the live stream goes stale after a silent drop', () => {
      const { Wrapper } = createWrapper();
      const market = createLiveMarket();

      renderHook(() => useCryptoUpDownChartData(market), { wrapper: Wrapper });

      sendLiveTick();
      expect(evaluateRefetchInterval()).toBe(false);

      // Ticks stop arriving (socket dropped silently) -> stream goes stale and
      // HTTP polling resumes as a fallback.
      advancePastStaleTimeout();
      expect(evaluateRefetchInterval()).toBe(10000);
    });

    it('backs off, stops, then recovers as failures accumulate and clear', async () => {
      const { Wrapper } = createWrapper();
      const market = createMarket();

      renderHook(() => useCryptoUpDownChartData(market), { wrapper: Wrapper });

      expect(evaluateRefetchInterval()).toBe(10000);
      await recordFailures(3);
      expect(evaluateRefetchInterval()).toBe(30000);
      await recordFailures(2); // 5 total
      expect(evaluateRefetchInterval()).toBe(60000);
      await recordFailures(2); // 7 total
      expect(evaluateRefetchInterval()).toBe(false);
      // A successful fetch resets the count and restores the base cadence.
      await recordSuccess();
      expect(evaluateRefetchInterval()).toBe(10000);
    });

    it('resets the circuit breaker when the live stream recovers', async () => {
      const { Wrapper } = createWrapper();
      const market = createLiveMarket();

      renderHook(() => useCryptoUpDownChartData(market), { wrapper: Wrapper });

      // Polling keeps failing until it disables itself.
      await recordFailures(7);
      expect(evaluateRefetchInterval()).toBe(false);

      // The socket recovers and delivers a tick -> breaker resets, polling paused.
      sendLiveTick();
      expect(evaluateRefetchInterval()).toBe(false);

      // The socket later drops again -> the stream goes stale and polling resumes
      // from the base cadence instead of staying latched at the disabled state.
      advancePastStaleTimeout();
      expect(evaluateRefetchInterval()).toBe(10000);
    });

    it('does not poll for a non-live (historical-only) chart', async () => {
      const { Wrapper } = createWrapper();
      const market = createMarket();

      renderHook(
        () =>
          useCryptoUpDownChartData(market, undefined, {
            liveUpdatesEnabled: false,
          }),
        { wrapper: Wrapper },
      );

      expect(evaluateRefetchInterval()).toBe(false);
      // Even with many failures recorded, a disabled poll stays disabled.
      await recordFailures(99);
      expect(evaluateRefetchInterval()).toBe(false);
    });
  });

  describe('appendTickHistoryPoint', () => {
    const bounds = { startSecs: 100, endSecs: 1000 };

    it('appends ticks in time order', () => {
      const points = appendTickHistoryPoint(
        [{ time: 100, value: 1 }],
        { time: 101, value: 2 },
        bounds,
      );

      expect(points).toEqual([
        { time: 100, value: 1 },
        { time: 101, value: 2 },
      ]);
    });

    it('keeps one point per second, replacing it with the newest tick', () => {
      const points = appendTickHistoryPoint(
        [{ time: 101.2, value: 1 }],
        { time: 101.8, value: 2 },
        bounds,
      );

      expect(points).toEqual([{ time: 101.8, value: 2 }]);
    });

    it('returns the same series for a tick outside the window or not finite', () => {
      const points = [{ time: 200, value: 1 }];

      expect(
        appendTickHistoryPoint(points, { time: 99, value: 2 }, bounds),
      ).toBe(points);
      expect(
        appendTickHistoryPoint(points, { time: 1001, value: 2 }, bounds),
      ).toBe(points);
      expect(
        appendTickHistoryPoint(points, { time: 300, value: NaN }, bounds),
      ).toBe(points);
    });

    it('fills a gap with an older tick but never overwrites a second it has', () => {
      const points = [
        { time: 100, value: 1 },
        { time: 300, value: 3 },
      ];

      expect(
        appendTickHistoryPoint(points, { time: 200, value: 2 }, bounds),
      ).toEqual([
        { time: 100, value: 1 },
        { time: 200, value: 2 },
        { time: 300, value: 3 },
      ]);
      expect(
        appendTickHistoryPoint(points, { time: 100.5, value: 9 }, bounds),
      ).toBe(points);
    });

    it('drops the oldest points past the cap', () => {
      const points = appendTickHistoryPoint(
        [
          { time: 100, value: 1 },
          { time: 101, value: 2 },
        ],
        { time: 102, value: 3 },
        bounds,
        2,
      );

      expect(points).toEqual([
        { time: 101, value: 2 },
        { time: 102, value: 3 },
      ]);
    });
  });

  describe('getHistoricalPollInterval', () => {
    it('uses the base 10s cadence below the backoff threshold', () => {
      expect(getHistoricalPollInterval(0)).toBe(10000);
      expect(getHistoricalPollInterval(2)).toBe(10000);
    });

    it('backs off to 30s then 60s as failures accumulate', () => {
      expect(getHistoricalPollInterval(3)).toBe(30000);
      expect(getHistoricalPollInterval(4)).toBe(30000);
      expect(getHistoricalPollInterval(5)).toBe(60000);
      expect(getHistoricalPollInterval(6)).toBe(60000);
    });

    it('stops polling once the disable threshold is reached', () => {
      expect(getHistoricalPollInterval(7)).toBe(false);
      expect(getHistoricalPollInterval(100)).toBe(false);
    });
  });

  describe('live path', () => {
    it('returns loading true when no live data has arrived', () => {
      const { Wrapper } = createWrapper();
      const market = createMarket();

      const { result } = renderHook(() => useCryptoUpDownChartData(market), {
        wrapper: Wrapper,
      });

      expect(result.current.data).toEqual([]);
      expect(result.current.value).toBe(0);
      expect(result.current.loading).toBe(true);
    });

    it('adds live data points to the returned chart data', () => {
      const { Wrapper } = createWrapper();
      const market = createMarket();
      historicalData = [];

      const { result } = renderHook(() => useCryptoUpDownChartData(market), {
        wrapper: Wrapper,
      });

      act(() => {
        liveUpdateHandler?.({
          symbol: 'btc/usd',
          price: 51000,
          timestamp: 100,
        });
        liveUpdateHandler?.({
          symbol: 'btc/usd',
          price: 51500,
          timestamp: 110,
        });
        jest.advanceTimersByTime(200);
      });

      expect(result.current.data).toEqual([
        { time: 100, value: 51000 },
        { time: 110, value: 51500 },
      ]);
      expect(result.current.value).toBe(51500);
      expect(result.current.loading).toBe(false);
    });

    it('coalesces rapid live ticks to five React updates per second', () => {
      const { Wrapper } = createWrapper();
      const market = createMarket();
      historicalData = [];
      const { result } = renderHook(() => useCryptoUpDownChartData(market), {
        wrapper: Wrapper,
      });

      act(() => {
        for (let index = 0; index < 20; index += 1) {
          liveUpdateHandler?.({
            symbol: 'btc/usd',
            price: 51000 + index,
            timestamp: 100 + index,
          });
          jest.advanceTimersByTime(50);
        }
      });

      expect(result.current.data).toEqual([
        { time: 100, value: 51000 },
        { time: 103, value: 51003 },
        { time: 107, value: 51007 },
        { time: 111, value: 51011 },
        { time: 115, value: 51015 },
        { time: 119, value: 51019 },
      ]);
      expect(result.current.value).toBe(51019);
    });

    it('keeps loading true until the live chart has enough points to render', () => {
      const { Wrapper } = createWrapper();
      const market = createMarket();
      historicalData = [];

      const { result } = renderHook(() => useCryptoUpDownChartData(market), {
        wrapper: Wrapper,
      });

      act(() => {
        liveUpdateHandler?.({
          symbol: 'btc/usd',
          price: 51000,
          timestamp: 100,
        });
      });

      expect(result.current.data).toEqual([{ time: 100, value: 51000 }]);
      expect(result.current.value).toBe(51000);
      expect(result.current.loading).toBe(true);

      act(() => {
        liveUpdateHandler?.({
          symbol: 'btc/usd',
          price: 51500,
          timestamp: 110,
        });
        jest.advanceTimersByTime(200);
      });

      expect(result.current.data).toEqual([
        { time: 100, value: 51000 },
        { time: 110, value: 51500 },
      ]);
      expect(result.current.value).toBe(51500);
      expect(result.current.loading).toBe(false);
    });

    it('keeps loading when only one point sits near the live edge (post-reconnect)', () => {
      const { Wrapper } = createWrapper();
      const market = createMarket();
      historicalData = [];

      const { result } = renderHook(() => useCryptoUpDownChartData(market), {
        wrapper: Wrapper,
      });

      // Two points survive the 60s retention buffer, but they are >30s apart so
      // only the newest falls inside the live window. Liveline can't draw a line
      // from a single in-window point, so the hook must keep the spinner up
      // instead of handing over data that renders as a blank canvas.
      act(() => {
        liveUpdateHandler?.({
          symbol: 'btc/usd',
          price: 51000,
          timestamp: 1000,
        });
        liveUpdateHandler?.({
          symbol: 'btc/usd',
          price: 52000,
          timestamp: 1040,
        });
        jest.advanceTimersByTime(200);
      });

      expect(result.current.data).toEqual([
        { time: 1000, value: 51000 },
        { time: 1040, value: 52000 },
      ]);
      expect(result.current.loading).toBe(true);

      // A second point lands inside the window -> enough to draw -> spinner off.
      act(() => {
        liveUpdateHandler?.({
          symbol: 'btc/usd',
          price: 52500,
          timestamp: 1055,
        });
        jest.advanceTimersByTime(200);
      });

      expect(result.current.loading).toBe(false);
    });

    it('keeps loading when future historical data falls outside the live viewport', async () => {
      const { Wrapper } = createWrapper();
      const market = createMarket();
      historicalData = [{ time: 1080, value: 53000 }];

      const { result } = renderHook(() => useCryptoUpDownChartData(market), {
        wrapper: Wrapper,
      });

      await waitFor(() => {
        expect(result.current.data).toEqual([{ time: 1080, value: 53000 }]);
      });

      act(() => {
        liveUpdateHandler?.({
          symbol: 'btc/usd',
          price: 52000,
          timestamp: 1040,
        });
      });

      expect(result.current.data).toEqual([
        { time: 1040, value: 52000 },
        { time: 1080, value: 53000 },
      ]);
      expect(result.current.loading).toBe(true);
    });

    it('preserves second-based live timestamps', () => {
      const { Wrapper } = createWrapper();
      const market = createMarket();
      historicalData = [];

      const { result } = renderHook(() => useCryptoUpDownChartData(market), {
        wrapper: Wrapper,
      });

      act(() => {
        liveUpdateHandler?.({
          symbol: 'btc/usd',
          price: 51000,
          timestamp: 1700000000,
        });
      });

      expect(result.current.data).toEqual([{ time: 1700000000, value: 51000 }]);
    });

    it('converts millisecond-based live timestamps to fractional seconds', () => {
      const { Wrapper } = createWrapper();
      const market = createMarket();
      historicalData = [];

      const { result } = renderHook(() => useCryptoUpDownChartData(market), {
        wrapper: Wrapper,
      });

      act(() => {
        liveUpdateHandler?.({
          symbol: 'btc/usd',
          price: 51000,
          timestamp: 1700000000123,
        });
      });

      expect(result.current.data).toEqual([
        { time: 1700000000.123, value: 51000 },
      ]);
    });

    it('advances live point times when the feed repeats a current timestamp', () => {
      jest.setSystemTime(new Date(1700000000000));
      const { Wrapper } = createWrapper();
      const market = createMarket();
      historicalData = [];

      const { result } = renderHook(() => useCryptoUpDownChartData(market), {
        wrapper: Wrapper,
      });

      act(() => {
        liveUpdateHandler?.({
          symbol: 'btcusdt',
          price: 51000,
          timestamp: 1700000000,
        });
      });
      act(() => {
        jest.setSystemTime(new Date(1700000001000));
        liveUpdateHandler?.({
          symbol: 'btcusdt',
          price: 51500,
          timestamp: 1700000000,
        });
      });

      expect(result.current.data).toEqual([
        { time: 1700000000, value: 51000 },
        { time: 1700000001, value: 51500 },
      ]);
    });

    it('parses millisecond timestamps from live updates', () => {
      jest.setSystemTime(new Date(1700000000000));
      const { Wrapper } = createWrapper();
      const market = createMarket();
      historicalData = [];

      const { result } = renderHook(() => useCryptoUpDownChartData(market), {
        wrapper: Wrapper,
      });

      act(() => {
        liveUpdateHandler?.({
          symbol: 'btcusdt',
          price: 51000,
          timestamp: 1700000000123,
        });
      });

      expect(result.current.data).toEqual([
        { time: 1700000000.123, value: 51000 },
      ]);
    });

    it('evicts live points outside the 30-second chart retention buffer', () => {
      const { Wrapper } = createWrapper();
      const market = createMarket();
      historicalData = [];

      const { result } = renderHook(() => useCryptoUpDownChartData(market), {
        wrapper: Wrapper,
      });

      act(() => {
        liveUpdateHandler?.({
          symbol: 'btcusdt',
          price: 51000,
          timestamp: 100,
        });
        jest.advanceTimersByTime(200);
        liveUpdateHandler?.({
          symbol: 'btcusdt',
          price: 51500,
          timestamp: 130,
        });
        jest.advanceTimersByTime(200);
        liveUpdateHandler?.({
          symbol: 'btcusdt',
          price: 52000,
          timestamp: 161,
        });
      });

      expect(result.current.data).toEqual([
        { time: 130, value: 51500 },
        { time: 161, value: 52000 },
      ]);
    });

    it('uses the latest market end date for a retained live callback', () => {
      const { Wrapper } = createWrapper();
      const market = createMarket({
        endDate: '2026-01-01T00:00:30.000Z',
      });
      const expiredMarket = createMarket({
        id: 'market-2',
        endDate: '2025-12-31T23:59:59.000Z',
      });
      historicalData = [];

      const { result, rerender } = renderHook(
        ({ activeMarket }: { activeMarket: TestMarket }) =>
          useCryptoUpDownChartData(activeMarket),
        {
          initialProps: { activeMarket: market },
          wrapper: Wrapper,
        },
      );
      const retainedLiveUpdateHandler = liveUpdateHandler;

      rerender({ activeMarket: expiredMarket });

      act(() => {
        retainedLiveUpdateHandler?.({
          symbol: 'btc/usd',
          price: 51000,
          timestamp: 100,
        });
      });

      expect(result.current.data).toEqual([]);
    });

    it('stops live refetching when a live update arrives after market end', () => {
      const { Wrapper } = createWrapper();
      const market = createMarket({
        endDate: '2026-01-01T00:00:30.000Z',
      });
      historicalData = [];

      const { result } = renderHook(() => useCryptoUpDownChartData(market), {
        wrapper: Wrapper,
      });

      act(() => {
        jest.setSystemTime(new Date('2026-01-01T00:00:31.000Z'));
        liveUpdateHandler?.({
          symbol: 'btc/usd',
          price: 51000,
          timestamp: 100,
        });
      });

      expect(result.current.isLive).toBe(false);
      expect(mockUseLiveCryptoPrices).toHaveBeenLastCalledWith(
        '',
        expect.any(Function),
      );
    });

    it('preserves live points and value across market id changes for continuity', async () => {
      const { Wrapper } = createWrapper();
      const market = createMarket();
      const nextMarket = createMarket({
        id: 'market-2',
        slug: 'eth-up-or-down-5m',
      });
      historicalData = [];

      const { result, rerender } = renderHook(
        ({ activeMarket }: { activeMarket: TestMarket }) =>
          useCryptoUpDownChartData(activeMarket),
        {
          initialProps: { activeMarket: market },
          wrapper: Wrapper,
        },
      );

      act(() => {
        liveUpdateHandler?.({
          symbol: 'btc/usd',
          price: 51000,
          timestamp: 100,
        });
      });

      expect(result.current.data).toEqual([{ time: 100, value: 51000 }]);

      rerender({ activeMarket: nextMarket });

      expect(result.current.data).toEqual([{ time: 100, value: 51000 }]);
      expect(result.current.value).toBe(51000);
    });

    it('preserves a fresh TWAP price across same-window market rollover', () => {
      const { Wrapper } = createWrapper();
      const market = createMarket({ twapWindowSeconds: 30 });
      const nextMarket = createMarket({
        id: 'market-2',
        twapWindowSeconds: 30,
      });
      historicalData = [];

      const { result, rerender } = renderHook(
        ({ activeMarket }: { activeMarket: TestMarket }) =>
          useCryptoUpDownChartData(activeMarket),
        {
          initialProps: { activeMarket: market },
          wrapper: Wrapper,
        },
      );

      act(() => {
        liveUpdateHandler?.({
          symbol: 'btc/usd',
          price: 51000,
          timestamp: 100,
        });
      });

      rerender({ activeMarket: nextMarket });

      expect(result.current.data).toEqual([{ time: 100, value: 51000 }]);
      expect(result.current.value).toBe(51000);
    });

    it('replaces Chainlink history when the same market switches to TWAP', async () => {
      const { Wrapper } = createWrapper();
      const market = createMarket();
      const twapMarket = createMarket({ twapWindowSeconds: 30 });
      const twapHistory = [
        { time: 300, value: 52000 },
        { time: 305, value: 52100 },
      ];

      const { result, rerender } = renderHook(
        ({ activeMarket }: { activeMarket: TestMarket }) =>
          useCryptoUpDownChartData(activeMarket),
        {
          initialProps: { activeMarket: market },
          wrapper: Wrapper,
        },
      );

      await waitFor(() => {
        expect(result.current.data).toEqual(historicalData);
      });

      historicalData = twapHistory;
      rerender({ activeMarket: twapMarket });

      await waitFor(() => {
        expect(result.current.data).toEqual(twapHistory);
      });
      expect(result.current.value).toBe(52100);
    });

    it('accepts live updates after changing away from a reset market', () => {
      const { Wrapper } = createWrapper();
      const market = createMarket({
        endDate: '2026-01-01T00:00:30.000Z',
      });
      const nextMarket = createMarket({
        id: 'market-2',
        endDate: '2026-01-01T00:00:30.000Z',
      });
      historicalData = [];

      const { result, rerender } = renderHook(
        ({ activeMarket }: { activeMarket: TestMarket }) =>
          useCryptoUpDownChartData(activeMarket),
        {
          initialProps: { activeMarket: market },
          wrapper: Wrapper,
        },
      );
      const retainedLiveUpdateHandler = liveUpdateHandler;

      rerender({ activeMarket: nextMarket });

      act(() => {
        retainedLiveUpdateHandler?.({
          symbol: 'btc/usd',
          price: 51000,
          timestamp: 100,
        });
      });

      expect(result.current.data).toEqual([{ time: 100, value: 51000 }]);
      expect(result.current.value).toBe(51000);
    });

    it('seeds live mode with historical data before live updates arrive', async () => {
      const { Wrapper } = createWrapper();
      const market = createMarket();

      const { result } = renderHook(() => useCryptoUpDownChartData(market), {
        wrapper: Wrapper,
      });

      await waitFor(() => {
        expect(result.current.data).toEqual(historicalData);
        expect(result.current.value).toBe(51000);
      });
    });

    it('returns historical recurrence-window data without subscribing when live updates are disabled', async () => {
      const { Wrapper } = createWrapper();
      const market = createMarket({
        series: {
          id: 'series-4h',
          slug: 'btc-series-4h',
          title: 'BTC Series 4h',
          recurrence: '4h',
        },
      });

      const { result } = renderHook(
        () =>
          useCryptoUpDownChartData(market, undefined, {
            liveUpdatesEnabled: false,
          }),
        { wrapper: Wrapper },
      );

      await waitFor(() => {
        expect(result.current.data).toEqual(historicalData);
      });
      expect(result.current.isLive).toBe(false);
      expect(result.current.window).toBe(14400);
      expect(mockUseLiveCryptoPrices).toHaveBeenLastCalledWith(
        '',
        expect.any(Function),
      );
    });

    it('fetches the requested trailing window for TWAP feed sparklines', async () => {
      const { Wrapper } = createWrapper();
      const market = createMarket({ twapWindowSeconds: 60 });

      const { result } = renderHook(
        () =>
          useCryptoUpDownChartData(market, undefined, {
            liveUpdatesEnabled: false,
            historicalWindow: {
              startDate: '2025-12-31T22:00:00.000Z',
            },
          }),
        { wrapper: Wrapper },
      );

      await waitFor(() => {
        expect(result.current.data).toEqual(historicalData);
      });
      expect(mockCryptoPriceHistoryOptions).toHaveBeenCalledWith({
        symbol: 'BTC',
        eventStartTime: '2025-12-31T22:00:00.000Z',
        variant: 'fiveminute',
        endDate: undefined,
        twapWindowSeconds: 60,
      });
      expect(mockUseLiveCryptoPrices).toHaveBeenLastCalledWith(
        '',
        expect.any(Function),
        60,
      );
    });

    it('can fetch a historical coin lookback window independent of the live market start', async () => {
      const { Wrapper } = createWrapper();
      const market = createMarket({
        id: 'new-market',
        endDate: '2026-01-01T00:05:00.000Z',
      });

      renderHook(
        () =>
          useCryptoUpDownChartData(market, undefined, {
            liveUpdatesEnabled: false,
            historicalWindow: {
              startDate: '2025-12-31T23:55:00.000Z',
              endDate: '2026-01-01T00:00:00.000Z',
            },
          }),
        { wrapper: Wrapper },
      );

      expect(mockCryptoPriceHistoryOptions).toHaveBeenCalledWith({
        symbol: 'BTC',
        eventStartTime: '2025-12-31T23:55:00.000Z',
        variant: 'fiveminute',
        endDate: '2026-01-01T00:00:00.000Z',
      });
    });

    it('keeps prior real coin history visible during live market rollover refetch', async () => {
      const { Wrapper } = createWrapper();
      const market = createMarket();
      const nextMarket = createMarket({
        id: 'next-market',
        endDate: '2026-01-01T00:05:30.000Z',
      });
      const previousCoinHistory = [
        { time: 100, value: 50000 },
        { time: 200, value: 51000 },
      ];
      let resolveNextQuery: ((value: LivelinePoint[]) => void) | undefined;

      historicalData = previousCoinHistory;

      const { result, rerender } = renderHook(
        ({
          activeMarket,
          historicalWindow,
        }: {
          activeMarket: TestMarket;
          historicalWindow: { startDate: string; endDate: string };
        }) =>
          useCryptoUpDownChartData(activeMarket, undefined, {
            liveUpdatesEnabled: false,
            historicalWindow,
          }),
        {
          initialProps: {
            activeMarket: market,
            historicalWindow: {
              startDate: '2025-12-31T23:55:00.000Z',
              endDate: '2026-01-01T00:00:00.000Z',
            },
          },
          wrapper: Wrapper,
        },
      );

      await waitFor(() => {
        expect(result.current.data).toEqual(previousCoinHistory);
      });

      mockCryptoPriceHistoryOptions.mockImplementationOnce(
        ({
          symbol,
          eventStartTime,
          variant,
          endDate,
        }: {
          symbol: string;
          eventStartTime: string;
          variant: string;
          endDate?: string;
        }) => ({
          queryKey: [
            'predict',
            'cryptoPriceHistory',
            symbol,
            eventStartTime,
            variant,
            endDate ?? '',
            'pending-rollover',
          ],
          queryFn: () =>
            new Promise<LivelinePoint[]>((resolve) => {
              resolveNextQuery = resolve;
            }),
        }),
      );

      rerender({
        activeMarket: nextMarket,
        historicalWindow: {
          startDate: '2026-01-01T00:00:00.000Z',
          endDate: '2026-01-01T00:05:00.000Z',
        },
      });

      expect(result.current.data).toEqual(previousCoinHistory);

      await act(async () => {
        resolveNextQuery?.([
          { time: 300, value: 52000 },
          { time: 400, value: 53000 },
        ]);
      });
    });

    it('returns historical recurrence-window data without subscribing when live updates are disabled', async () => {
      const { Wrapper } = createWrapper();
      const market = createMarket({
        series: {
          id: 'series-4h',
          slug: 'btc-series-4h',
          title: 'BTC Series 4h',
          recurrence: '4h',
        },
      });
      const { result } = renderHook(
        () =>
          useCryptoUpDownChartData(market, undefined, {
            liveUpdatesEnabled: false,
          }),
        { wrapper: Wrapper },
      );

      await waitFor(() => {
        expect(result.current.data).toEqual(historicalData);
      });
      expect(result.current.isLive).toBe(false);
      expect(result.current.window).toBe(14400);
      expect(mockUseLiveCryptoPrices).toHaveBeenLastCalledWith(
        '',
        expect.any(Function),
      );
    });

    it('can fetch a historical coin lookback window independent of the live market start', async () => {
      const { Wrapper } = createWrapper();
      const market = createMarket({
        id: 'new-market',
        endDate: '2026-01-01T00:05:00.000Z',
      });

      renderHook(
        () =>
          useCryptoUpDownChartData(market, undefined, {
            liveUpdatesEnabled: false,
            historicalWindow: {
              startDate: '2025-12-31T23:55:00.000Z',
              endDate: '2026-01-01T00:00:00.000Z',
            },
          }),
        { wrapper: Wrapper },
      );

      expect(mockCryptoPriceHistoryOptions).toHaveBeenCalledWith({
        symbol: 'BTC',
        eventStartTime: '2025-12-31T23:55:00.000Z',
        variant: 'fiveminute',
        endDate: '2026-01-01T00:00:00.000Z',
      });
    });

    it('keeps prior real coin history visible during live market rollover refetch', async () => {
      const { Wrapper } = createWrapper();
      const market = createMarket();
      const nextMarket = createMarket({
        id: 'next-market',
        endDate: '2026-01-01T00:05:30.000Z',
      });
      const previousCoinHistory = [
        { time: 100, value: 50000 },
        { time: 200, value: 51000 },
      ];
      let resolveNextQuery: ((value: LivelinePoint[]) => void) | undefined;

      historicalData = previousCoinHistory;

      const { result, rerender } = renderHook(
        ({
          activeMarket,
          historicalWindow,
        }: {
          activeMarket: TestMarket;
          historicalWindow: { startDate: string; endDate: string };
        }) =>
          useCryptoUpDownChartData(activeMarket, undefined, {
            liveUpdatesEnabled: false,
            historicalWindow,
          }),
        {
          initialProps: {
            activeMarket: market,
            historicalWindow: {
              startDate: '2025-12-31T23:55:00.000Z',
              endDate: '2026-01-01T00:00:00.000Z',
            },
          },
          wrapper: Wrapper,
        },
      );

      await waitFor(() => {
        expect(result.current.data).toEqual(previousCoinHistory);
      });

      mockCryptoPriceHistoryOptions.mockImplementationOnce(
        ({
          symbol,
          eventStartTime,
          variant,
          endDate,
        }: {
          symbol: string;
          eventStartTime: string;
          variant: string;
          endDate?: string;
        }) => ({
          queryKey: [
            'predict',
            'cryptoPriceHistory',
            symbol,
            eventStartTime,
            variant,
            endDate ?? '',
            'pending-rollover',
          ],
          queryFn: () =>
            new Promise<LivelinePoint[]>((resolve) => {
              resolveNextQuery = resolve;
            }),
        }),
      );

      rerender({
        activeMarket: nextMarket,
        historicalWindow: {
          startDate: '2026-01-01T00:00:00.000Z',
          endDate: '2026-01-01T00:05:00.000Z',
        },
      });

      expect(result.current.data).toEqual(previousCoinHistory);

      await act(async () => {
        resolveNextQuery?.([
          { time: 300, value: 52000 },
          { time: 400, value: 53000 },
        ]);
      });
    });

    it('keeps historical data available after live updates arrive', async () => {
      const { Wrapper } = createWrapper();
      const market = createMarket();

      const { result } = renderHook(() => useCryptoUpDownChartData(market), {
        wrapper: Wrapper,
      });

      await waitFor(() => {
        expect(result.current.data).toEqual(historicalData);
      });

      act(() => {
        liveUpdateHandler?.({
          symbol: 'btc/usd',
          price: 51500,
          timestamp: 210,
        });
      });

      expect(result.current.data).toEqual([
        ...historicalData,
        { time: 210, value: 51500 },
      ]);
      expect(result.current.value).toBe(51500);
    });

    it('reuses merged chart data when inputs are unchanged', async () => {
      const { Wrapper } = createWrapper();
      const market = createMarket();
      const { result, rerender } = renderHook(
        () => useCryptoUpDownChartData(market),
        { wrapper: Wrapper },
      );
      await waitFor(() => {
        expect(result.current.data).toEqual(historicalData);
      });
      act(() => {
        liveUpdateHandler?.({
          symbol: 'btc/usd',
          price: 51500,
          timestamp: 210,
        });
      });
      const mergedChartData = result.current.data;

      rerender({});

      expect(result.current.data).toBe(mergedChartData);
    });

    it('falls back to the target price at event start when history is unavailable', () => {
      const { Wrapper } = createWrapper();
      const market = createMarket();
      historicalData = [];
      mockGetEventStartTime.mockReturnValue('1970-01-01T00:01:40.000Z');

      const { result } = renderHook(
        () => useCryptoUpDownChartData(market, 50000),
        { wrapper: Wrapper },
      );

      act(() => {
        liveUpdateHandler?.({
          symbol: 'btc/usd',
          price: 51500,
          timestamp: 110,
        });
      });

      expect(result.current.data).toEqual([
        { time: 100, value: 50000 },
        { time: 110, value: 51500 },
      ]);
      expect(result.current.loading).toBe(false);
    });

    it('does not draw an assumed target-to-live line when opened late without history', () => {
      const { Wrapper } = createWrapper();
      const market = createMarket();
      historicalData = [];
      mockGetEventStartTime.mockReturnValue('1970-01-01T00:01:40.000Z');

      const { result } = renderHook(
        () => useCryptoUpDownChartData(market, 50000),
        { wrapper: Wrapper },
      );

      act(() => {
        liveUpdateHandler?.({
          symbol: 'btc/usd',
          price: 51500,
          timestamp: 260,
        });
        liveUpdateHandler?.({
          symbol: 'btc/usd',
          price: 51600,
          timestamp: 270,
        });
        jest.advanceTimersByTime(200);
      });

      expect(result.current.data).toEqual([
        { time: 260, value: 51500 },
        { time: 270, value: 51600 },
      ]);
    });

    it('does not draw a target fallback after a pre-start live point', () => {
      const { Wrapper } = createWrapper();
      const market = createMarket();
      historicalData = [];
      mockGetEventStartTime.mockReturnValue('1970-01-01T00:01:40.000Z');

      const { result } = renderHook(
        () => useCryptoUpDownChartData(market, 50000),
        { wrapper: Wrapper },
      );

      act(() => {
        liveUpdateHandler?.({
          symbol: 'btc/usd',
          price: 51500,
          timestamp: 90,
        });
      });

      expect(result.current.data).toEqual([{ time: 90, value: 51500 }]);
    });

    it('keeps the target price fallback if target price later becomes unavailable', () => {
      const { Wrapper } = createWrapper();
      const market = createMarket();
      historicalData = [];
      mockGetEventStartTime.mockReturnValue('1970-01-01T00:01:40.000Z');
      const initialProps: { targetPrice?: number } = { targetPrice: 50000 };

      const { result, rerender } = renderHook(
        ({ targetPrice }: { targetPrice?: number }) =>
          useCryptoUpDownChartData(market, targetPrice),
        {
          initialProps,
          wrapper: Wrapper,
        },
      );

      act(() => {
        liveUpdateHandler?.({
          symbol: 'btc/usd',
          price: 51500,
          timestamp: 110,
        });
        jest.advanceTimersByTime(200);
      });

      rerender({ targetPrice: undefined });

      expect(result.current.data).toEqual([
        { time: 100, value: 50000 },
        { time: 110, value: 51500 },
      ]);
    });

    it('uses target price fallback with partial historical data', async () => {
      const { Wrapper } = createWrapper();
      const market = createMarket();
      historicalData = [{ time: 105, value: 50100 }];
      mockGetEventStartTime.mockReturnValue('1970-01-01T00:01:40.000Z');

      const { result } = renderHook(
        () => useCryptoUpDownChartData(market, 50000),
        { wrapper: Wrapper },
      );

      await waitFor(() => {
        expect(result.current.data).toEqual([
          { time: 100, value: 50000 },
          { time: 105, value: 50100 },
        ]);
      });
    });

    it('records the update that freezes live data once the end date passes', () => {
      const { Wrapper } = createWrapper();
      const market = createMarket({ endDate: '2026-01-01T00:00:05.000Z' });
      historicalData = [];

      const { result } = renderHook(() => useCryptoUpDownChartData(market), {
        wrapper: Wrapper,
      });

      act(() => {
        liveUpdateHandler?.({
          symbol: 'btc/usd',
          price: 50000,
          timestamp: 100,
        });
      });

      act(() => {
        jest.setSystemTime(new Date('2026-01-01T00:00:06.000Z'));
        liveUpdateHandler?.({
          symbol: 'btc/usd',
          price: 52000,
          timestamp: 110,
        });
        liveUpdateHandler?.({
          symbol: 'btc/usd',
          price: 53000,
          timestamp: 120,
        });
      });

      expect(result.current.data).toEqual([
        { time: 100, value: 50000 },
        { time: 110, value: 52000 },
      ]);
    });

    it('keeps live data when the end date passes before the next live update', () => {
      const { Wrapper } = createWrapper();
      const market = createMarket({ endDate: '2026-01-01T00:00:05.000Z' });
      historicalData = [];

      const { result, rerender } = renderHook(
        ({ activeMarket }: { activeMarket: TestMarket }) =>
          useCryptoUpDownChartData(activeMarket),
        {
          initialProps: { activeMarket: market },
          wrapper: Wrapper,
        },
      );

      act(() => {
        liveUpdateHandler?.({
          symbol: 'btc/usd',
          price: 50000,
          timestamp: 100,
        });
      });

      act(() => {
        jest.setSystemTime(new Date('2026-01-01T00:00:06.000Z'));
        rerender({ activeMarket: market });
      });

      expect(result.current.isLive).toBe(false);
      expect(result.current.data).toEqual([{ time: 100, value: 50000 }]);
    });

    it('commits a pending update when the chart freezes before its timer runs', () => {
      const { Wrapper } = createWrapper();
      const market = createMarket({
        endDate: '2026-01-01T00:00:00.100Z',
      });
      historicalData = [];
      const { result, rerender } = renderHook(
        ({ activeMarket }: { activeMarket: TestMarket }) =>
          useCryptoUpDownChartData(activeMarket),
        {
          initialProps: { activeMarket: market },
          wrapper: Wrapper,
        },
      );

      act(() => {
        liveUpdateHandler?.({
          symbol: 'btc/usd',
          price: 50000,
          timestamp: 100,
        });
        liveUpdateHandler?.({
          symbol: 'btc/usd',
          price: 51000,
          timestamp: 101,
        });
      });
      act(() => {
        jest.setSystemTime(new Date('2026-01-01T00:00:00.101Z'));
        rerender({ activeMarket: market });
      });

      act(() => {
        jest.advanceTimersByTime(200);
      });

      expect(result.current.data).toEqual([
        { time: 100, value: 50000 },
        { time: 101, value: 51000 },
      ]);
      expect(result.current.value).toBe(51000);
      expect(result.current.isLive).toBe(false);
    });

    it('accepts live updates after switching from an expired market', () => {
      const { Wrapper } = createWrapper();
      const expiredMarket = createMarket({
        endDate: '2026-01-01T00:00:05.000Z',
      });
      const liveMarket = createMarket({
        id: 'market-2',
        endDate: '2026-01-01T00:01:00.000Z',
      });
      historicalData = [];

      const { result, rerender } = renderHook(
        ({ activeMarket }: { activeMarket: TestMarket }) =>
          useCryptoUpDownChartData(activeMarket),
        {
          initialProps: { activeMarket: expiredMarket },
          wrapper: Wrapper,
        },
      );

      act(() => {
        jest.setSystemTime(new Date('2026-01-01T00:00:06.000Z'));
        liveUpdateHandler?.({
          symbol: 'btc/usd',
          price: 50000,
          timestamp: 100,
        });
      });

      rerender({ activeMarket: liveMarket });

      act(() => {
        liveUpdateHandler?.({
          symbol: 'btc/usd',
          price: 51000,
          timestamp: 110,
        });
      });

      expect(result.current.data).toEqual([
        { time: 100, value: 50000 },
        { time: 110, value: 51000 },
      ]);
      expect(result.current.isLive).toBe(true);
    });

    it('returns live flags and the 30-second live window for future markets', () => {
      const { Wrapper } = createWrapper();
      const market = createMarket();

      const { result } = renderHook(() => useCryptoUpDownChartData(market), {
        wrapper: Wrapper,
      });

      expect(result.current.isLive).toBe(true);
      expect(result.current.window).toBe(30);
    });

    it('uses the 30-second live window for longer recurrence markets', () => {
      const { Wrapper } = createWrapper();
      const market = createMarket({
        series: {
          id: 'series-1',
          slug: 'btc-series',
          title: 'BTC Series',
          recurrence: '4h',
        },
      });

      const { result } = renderHook(() => useCryptoUpDownChartData(market), {
        wrapper: Wrapper,
      });

      expect(result.current.isLive).toBe(true);
      expect(result.current.window).toBe(30);
    });

    it('uses the 30-second live window for 5-minute TWAP markets', () => {
      const { Wrapper } = createWrapper();
      const market = createMarket({ twapWindowSeconds: 30 });

      const { result } = renderHook(() => useCryptoUpDownChartData(market), {
        wrapper: Wrapper,
      });

      expect(result.current.isLive).toBe(true);
      expect(result.current.window).toBe(30);
    });

    it('fetches crypto price history for live markets', () => {
      const { Wrapper } = createWrapper();
      const market = createMarket();

      renderHook(() => useCryptoUpDownChartData(market), {
        wrapper: Wrapper,
      });

      expect(mockCryptoPriceHistoryOptions).toHaveBeenCalledWith({
        symbol: 'BTC',
        eventStartTime: '2025-12-31T23:55:30.000Z',
        variant: 'fiveminute',
        endDate: undefined,
      });
    });

    it('skips price history for metals and still subscribes to live ticks', () => {
      mockGetCryptoSymbol.mockReturnValue('XAU');
      const { Wrapper } = createWrapper();
      const market = createMarket({
        slug: 'xau-updown-15m-1794338100',
        tags: ['finance', 'gold', 'up-or-down'],
      });
      let fetched = false;
      mockCryptoPriceHistoryOptions.mockImplementation(() => ({
        queryKey: ['predict', 'cryptoPriceHistory', 'XAU'],
        queryFn: async (): Promise<LivelinePoint[]> => {
          fetched = true;
          return historicalData;
        },
      }));

      const { result } = renderHook(() => useCryptoUpDownChartData(market), {
        wrapper: Wrapper,
      });

      expect(mockLastUseQueryConfig.current?.enabled).toBe(false);
      expect(fetched).toBe(false);
      expect(result.current.data).toEqual([]);
      expect(mockUseLiveCryptoPrices).toHaveBeenCalledWith(
        'xau/usd',
        expect.any(Function),
      );
    });

    describe('metal tick history', () => {
      const goldMarket = (overrides: Partial<TestMarket> = {}): TestMarket =>
        createMarket({
          slug: 'xau-updown-15m-1794338100',
          tags: ['finance', 'gold', 'up-or-down'],
          ...overrides,
        });
      const eventStartSecs =
        new Date('2025-12-31T23:55:30.000Z').getTime() / 1000;

      const sendGoldTicks = (ticks: [number, number][]): void => {
        act(() => {
          ticks.forEach(([price, timestamp]) => {
            liveUpdateHandler?.({ symbol: 'xau/usd', price, timestamp });
          });
        });
        act(() => {
          jest.advanceTimersByTime(1000);
        });
      };

      beforeEach(() => {
        mockGetCryptoSymbol.mockReturnValue('XAU');
      });

      it('draws the chart from ticks once two points exist, from the price to beat', () => {
        const { Wrapper } = createWrapper();
        const nowMs = Date.now();
        const { result } = renderHook(
          () => useCryptoUpDownChartData(goldMarket(), 4030),
          { wrapper: Wrapper },
        );

        sendGoldTicks([
          [4029.91, nowMs - 2000],
          [4030.12, nowMs - 1000],
          [4030.36, nowMs],
        ]);

        expect(result.current.data).toEqual([
          { time: eventStartSecs, value: 4030 },
          { time: nowMs / 1000 - 2, value: 4029.91 },
          { time: nowMs / 1000 - 1, value: 4030.12 },
          { time: nowMs / 1000, value: 4030.36 },
        ]);
        expect(result.current.value).toBe(4030.36);
        expect(result.current.loading).toBe(false);
        expect(result.current.connectionError).toBe(false);
      });

      it('starts a new series when the market changes', () => {
        const { Wrapper } = createWrapper();
        const nowMs = Date.now();
        const { result, rerender } = renderHook(
          ({ market }: { market: TestMarket }) =>
            useCryptoUpDownChartData(market, 4030),
          {
            wrapper: Wrapper,
            initialProps: { market: goldMarket() },
          },
        );
        sendGoldTicks([
          [4029.5, nowMs - 100_000],
          [4029.6, nowMs - 99_000],
        ]);
        expect(result.current.data).toEqual(
          expect.arrayContaining([{ time: nowMs / 1000 - 100, value: 4029.5 }]),
        );

        rerender({ market: goldMarket({ id: 'market-2' }) });
        sendGoldTicks([[4030.36, Date.now()]]);

        expect(result.current.data).not.toEqual(
          expect.arrayContaining([{ time: nowMs / 1000 - 100, value: 4029.5 }]),
        );
        expect(result.current.data.at(-1)?.value).toBe(4030.36);
      });

      it('streams ticks for a history-only caller and returns them as its data', () => {
        const { Wrapper } = createWrapper();
        const nowMs = Date.now();
        const { result } = renderHook(
          () =>
            useCryptoUpDownChartData(goldMarket(), 4030, {
              liveUpdatesEnabled: false,
              historicalWindow: { startDate: '2025-12-31T23:45:00.000Z' },
            }),
          { wrapper: Wrapper },
        );

        expect(mockUseLiveCryptoPrices).toHaveBeenLastCalledWith(
          'xau/usd',
          expect.any(Function),
        );
        expect(result.current.data).toEqual([]);

        sendGoldTicks([
          [4029.91, nowMs - 1000],
          [4030.36, nowMs],
        ]);

        expect(result.current.data).toEqual([
          { time: nowMs / 1000 - 1, value: 4029.91 },
          { time: nowMs / 1000, value: 4030.36 },
        ]);
        expect(result.current.value).toBe(4030.36);
        expect(result.current.loading).toBe(false);
      });

      it('keeps a BTC history-only caller off the live stream', () => {
        mockGetCryptoSymbol.mockReturnValue('BTC');
        const { Wrapper } = createWrapper();

        renderHook(
          () =>
            useCryptoUpDownChartData(createMarket(), 50000, {
              liveUpdatesEnabled: false,
              historicalWindow: { startDate: '2025-12-31T23:45:00.000Z' },
            }),
          { wrapper: Wrapper },
        );

        expect(mockUseLiveCryptoPrices).toHaveBeenLastCalledWith(
          '',
          expect.any(Function),
        );
      });
    });

    it('passes the lowercase websocket symbol to useLiveCryptoPrices', () => {
      const { Wrapper } = createWrapper();
      const market = createMarket();

      renderHook(() => useCryptoUpDownChartData(market), {
        wrapper: Wrapper,
      });

      expect(mockUseLiveCryptoPrices).toHaveBeenCalledWith(
        'btc/usd',
        expect.any(Function),
      );
    });

    it('streams the provider the market settles against', () => {
      const { Wrapper } = createWrapper();
      const market = createMarket({
        series: {
          id: 'series-1',
          slug: 'btc-up-or-down-hourly',
          title: 'BTC Series',
          recurrence: 'hourly',
        },
        cryptoPriceProvider: 'binance',
      });

      renderHook(() => useCryptoUpDownChartData(market), {
        wrapper: Wrapper,
      });

      expect(mockUseLiveCryptoPrices).toHaveBeenCalledWith(
        'btc/usd',
        expect.any(Function),
        undefined,
        'binance',
      );
    });
  });

  describe('historical path', () => {
    it('fetches historical data through react query when endDate is in the past', async () => {
      const { Wrapper } = createWrapper();
      const market = createMarket({ endDate: '2025-12-31T23:59:00.000Z' });

      const { result } = renderHook(() => useCryptoUpDownChartData(market), {
        wrapper: Wrapper,
      });

      await waitFor(() => {
        expect(result.current.loading).toBe(false);
      });

      expect(mockCryptoPriceHistoryOptions).toHaveBeenCalledWith({
        symbol: 'BTC',
        eventStartTime: '2025-12-31T23:55:30.000Z',
        variant: 'fiveminute',
        endDate: '2025-12-31T23:59:00.000Z',
      });
      expect(result.current.data).toEqual(historicalData);
    });

    it('returns loading true while the historical query is fetching', () => {
      const { Wrapper } = createWrapper();
      const market = createMarket({ endDate: '2025-12-31T23:59:00.000Z' });
      let resolveQuery: ((value: LivelinePoint[]) => void) | undefined;

      mockCryptoPriceHistoryOptions.mockImplementationOnce(
        ({
          symbol,
          eventStartTime,
          variant,
          endDate,
        }: {
          symbol: string;
          eventStartTime: string;
          variant: string;
          endDate?: string;
        }) => ({
          queryKey: [
            'predict',
            'cryptoPriceHistory',
            symbol,
            eventStartTime,
            variant,
            endDate ?? '',
            'pending',
          ],
          queryFn: () =>
            new Promise<LivelinePoint[]>((resolve) => {
              resolveQuery = resolve;
            }),
        }),
      );

      const { result, unmount } = renderHook(
        () => useCryptoUpDownChartData(market),
        {
          wrapper: Wrapper,
        },
      );

      expect(result.current.loading).toBe(true);
      expect(result.current.isLive).toBe(false);

      unmount();
      resolveQuery?.([]);
    });

    it('returns historical data and the last point value', async () => {
      const { Wrapper } = createWrapper();
      const market = createMarket({ endDate: '2025-12-31T23:59:00.000Z' });

      const { result } = renderHook(() => useCryptoUpDownChartData(market), {
        wrapper: Wrapper,
      });

      await waitFor(() => {
        expect(result.current.loading).toBe(false);
      });

      expect(result.current.data).toEqual(historicalData);
      expect(result.current.value).toBe(51000);
    });

    it('returns historical flags and recurrence window for completed events', async () => {
      const { Wrapper } = createWrapper();
      const market = createMarket({
        endDate: '2025-12-31T23:59:00.000Z',
        series: {
          id: 'series-1',
          slug: 'btc-series',
          title: 'BTC Series',
          recurrence: '15m',
        },
      });

      const { result } = renderHook(() => useCryptoUpDownChartData(market), {
        wrapper: Wrapper,
      });

      await waitFor(() => {
        expect(result.current.loading).toBe(false);
      });

      expect(result.current.isLive).toBe(false);
      expect(result.current.window).toBe(900);
    });

    it('disables the historical query when symbol is missing', () => {
      const { Wrapper } = createWrapper();
      const market = createMarket({ endDate: '2025-12-31T23:59:00.000Z' });
      mockGetCryptoSymbol.mockReturnValue(undefined);

      const { result } = renderHook(() => useCryptoUpDownChartData(market), {
        wrapper: Wrapper,
      });

      expect(result.current.data).toEqual([]);
      expect(result.current.loading).toBe(false);
      expect(result.current.value).toBe(0);
    });

    it('disables the historical query when event start time is missing', () => {
      const { Wrapper } = createWrapper();
      const market = createMarket({ endDate: '2025-12-31T23:59:00.000Z' });
      mockGetEventStartTime.mockReturnValue(undefined);

      const { result } = renderHook(() => useCryptoUpDownChartData(market), {
        wrapper: Wrapper,
      });

      expect(result.current.data).toEqual([]);
      expect(result.current.loading).toBe(false);
      expect(result.current.value).toBe(0);
    });
  });

  describe('disabled path', () => {
    it('returns an empty inert result when enabled is false', () => {
      const { Wrapper } = createWrapper();
      const market = createMarket();

      const { result } = renderHook(
        () => useCryptoUpDownChartData(market, undefined, { enabled: false }),
        { wrapper: Wrapper },
      );

      expect(result.current).toEqual({
        data: [],
        value: 0,
        loading: false,
        isLive: false,
        window: 300,
        connectionError: false,
      });
    });

    it('does not subscribe to live crypto prices when disabled', () => {
      const { Wrapper } = createWrapper();
      const market = createMarket();

      renderHook(
        () => useCryptoUpDownChartData(market, undefined, { enabled: false }),
        { wrapper: Wrapper },
      );

      expect(mockUseLiveCryptoPrices).toHaveBeenLastCalledWith(
        '',
        expect.any(Function),
      );
    });

    it('does not fetch crypto price history when disabled', () => {
      const { Wrapper } = createWrapper();
      const market = createMarket();

      renderHook(
        () => useCryptoUpDownChartData(market, undefined, { enabled: false }),
        { wrapper: Wrapper },
      );

      expect(historicalData).toEqual([
        { time: 100, value: 50000 },
        { time: 200, value: 51000 },
      ]);
      expect(mockUseLiveCryptoPrices).toHaveBeenLastCalledWith(
        '',
        expect.any(Function),
      );
    });

    it('ignores live updates that arrive while disabled', () => {
      const { Wrapper } = createWrapper();
      const market = createMarket();
      historicalData = [];

      const { result } = renderHook(
        () => useCryptoUpDownChartData(market, undefined, { enabled: false }),
        { wrapper: Wrapper },
      );

      act(() => {
        liveUpdateHandler?.({
          symbol: 'btc/usd',
          price: 51000,
          timestamp: 100,
        });
      });

      expect(result.current.data).toEqual([]);
      expect(result.current.value).toBe(0);
      expect(result.current.isLive).toBe(false);
    });

    it('stays inert across market id changes when disabled', () => {
      const { Wrapper } = createWrapper();
      const market = createMarket();
      const nextMarket = createMarket({
        id: 'market-2',
        endDate: '2026-01-01T00:01:30.000Z',
      });

      const { result, rerender } = renderHook(
        ({ activeMarket }: { activeMarket: TestMarket }) =>
          useCryptoUpDownChartData(activeMarket, undefined, {
            enabled: false,
          }),
        {
          initialProps: { activeMarket: market },
          wrapper: Wrapper,
        },
      );

      rerender({ activeMarket: nextMarket });

      expect(result.current).toEqual({
        data: [],
        value: 0,
        loading: false,
        isLive: false,
        window: 300,
        connectionError: false,
      });
      expect(mockUseLiveCryptoPrices).toHaveBeenLastCalledWith(
        '',
        expect.any(Function),
      );
    });
  });

  describe('edge cases', () => {
    it('returns empty non-live state when the market has no endDate', () => {
      const { Wrapper } = createWrapper();
      const market = createMarket({ endDate: undefined });
      mockGetEventStartTime.mockReturnValue(undefined);

      const { result } = renderHook(() => useCryptoUpDownChartData(market), {
        wrapper: Wrapper,
      });

      expect(mockUseLiveCryptoPrices).toHaveBeenCalledWith(
        '',
        expect.any(Function),
      );
      expect(result.current).toEqual({
        data: [],
        value: 0,
        loading: false,
        isLive: false,
        window: 300,
        connectionError: false,
      });
    });

    it('keeps live data loading when no matching symbol is available', () => {
      const { Wrapper } = createWrapper();
      const market = createMarket();
      mockGetCryptoSymbol.mockReturnValue(undefined);

      const { result } = renderHook(() => useCryptoUpDownChartData(market), {
        wrapper: Wrapper,
      });

      expect(mockUseLiveCryptoPrices).toHaveBeenCalledWith(
        '',
        expect.any(Function),
      );
      expect(result.current.isLive).toBe(true);
      expect(result.current.loading).toBe(true);
      expect(result.current.value).toBe(0);
    });

    it('keeps live data loading when event start time is unavailable', () => {
      const { Wrapper } = createWrapper();
      const market = createMarket();
      mockGetEventStartTime.mockReturnValue(undefined);

      const { result } = renderHook(() => useCryptoUpDownChartData(market), {
        wrapper: Wrapper,
      });

      expect(result.current.isLive).toBe(true);
      expect(result.current.loading).toBe(true);
      expect(result.current.value).toBe(0);
    });
  });

  describe('stream robustness', () => {
    it('shows loading again when the live stream goes stale, then recovers on the next tick', () => {
      const { Wrapper } = createWrapper();
      // End date well beyond the stale timeout so the market stays live for the
      // duration of the advance and we exercise the stale-stream path rather
      // than market expiry.
      const market = createMarket({ endDate: '2026-01-01T01:00:00.000Z' });
      historicalData = [];

      const { result } = renderHook(() => useCryptoUpDownChartData(market), {
        wrapper: Wrapper,
      });

      act(() => {
        liveUpdateHandler?.({
          symbol: 'btc/usd',
          price: 51000,
          timestamp: 100,
        });
        liveUpdateHandler?.({
          symbol: 'btc/usd',
          price: 51500,
          timestamp: 110,
        });
        jest.advanceTimersByTime(200);
      });

      expect(result.current.loading).toBe(false);

      act(() => {
        jest.advanceTimersByTime(30_001);
      });

      expect(result.current.loading).toBe(true);

      act(() => {
        liveUpdateHandler?.({
          symbol: 'btc/usd',
          price: 52000,
          timestamp: 120,
        });
      });

      expect(result.current.loading).toBe(false);
    });

    it('keeps a TWAP stream healthy after its first observation', () => {
      const { Wrapper } = createWrapper();
      const market = createMarket({
        endDate: '2026-01-01T01:00:00.000Z',
        twapWindowSeconds: 60,
      });
      historicalData = [];

      const { result } = renderHook(() => useCryptoUpDownChartData(market), {
        wrapper: Wrapper,
      });

      act(() => {
        liveUpdateHandler?.({
          symbol: 'btc/usd',
          price: 51000,
          timestamp: 100,
        });
        jest.advanceTimersByTime(12_000);
      });

      expect(result.current.value).toBe(51000);
      expect(result.current.connectionError).toBe(false);
    });

    it('renders lower-cadence TWAP observations in the 30-second live viewport', () => {
      const { Wrapper } = createWrapper();
      const market = createMarket({
        endDate: '2026-01-01T01:00:00.000Z',
        twapWindowSeconds: 60,
      });
      historicalData = [];

      const { result } = renderHook(() => useCryptoUpDownChartData(market), {
        wrapper: Wrapper,
      });

      act(() => {
        liveUpdateHandler?.({
          symbol: 'btc/usd',
          price: 51000,
          timestamp: 100,
        });
        jest.advanceTimersByTime(60_000);
        liveUpdateHandler?.({
          symbol: 'btc/usd',
          price: 51500,
          timestamp: 160,
        });
      });

      expect(result.current.data).toEqual([
        { time: 100, value: 51000 },
        { time: 160, value: 51500 },
      ]);
      expect(result.current.window).toBe(30);
      expect(result.current.loading).toBe(false);
      expect(result.current.connectionError).toBe(false);
    });

    it('marks a silent TWAP stream stale after its freshness threshold', () => {
      const { Wrapper } = createWrapper();
      const market = createMarket({
        endDate: '2026-01-01T01:00:00.000Z',
        twapWindowSeconds: 60,
      });
      historicalData = [];

      const { result } = renderHook(() => useCryptoUpDownChartData(market), {
        wrapper: Wrapper,
      });

      act(() => {
        liveUpdateHandler?.({
          symbol: 'btc/usd',
          price: 51000,
          timestamp: 100,
        });
      });

      act(() => {
        jest.advanceTimersByTime(120_000);
      });

      expect(result.current.loading).toBe(true);
      expect(result.current.connectionError).toBe(false);

      act(() => {
        jest.advanceTimersByTime(12_000);
      });

      expect(result.current.connectionError).toBe(true);
    });

    it('clears TWAP connection errors when the price source changes', () => {
      const { Wrapper } = createWrapper();
      const market = createMarket({
        endDate: '2026-01-01T01:00:00.000Z',
        twapWindowSeconds: 30,
      });
      const nextSourceMarket = createMarket({
        endDate: '2026-01-01T01:00:00.000Z',
        twapWindowSeconds: 60,
      });
      historicalData = [];

      const { result, rerender } = renderHook(
        ({ activeMarket }: { activeMarket: TestMarket }) =>
          useCryptoUpDownChartData(activeMarket),
        {
          initialProps: { activeMarket: market },
          wrapper: Wrapper,
        },
      );

      act(() => {
        jest.advanceTimersByTime(12_000);
      });
      expect(result.current.connectionError).toBe(true);

      rerender({ activeMarket: nextSourceMarket });

      expect(result.current.connectionError).toBe(false);
    });
  });

  describe('connection error', () => {
    it('surfaces a connection error when a live market produces no live data for the grace period', async () => {
      const { Wrapper } = createWrapper();
      // Keep the market live well past the grace timeout.
      const market = createMarket({ endDate: '2026-01-01T01:00:00.000Z' });

      const { result } = renderHook(() => useCryptoUpDownChartData(market), {
        wrapper: Wrapper,
      });

      await waitFor(() => {
        expect(result.current.data).toEqual(historicalData);
      });
      expect(result.current.connectionError).toBe(false);

      act(() => {
        jest.advanceTimersByTime(12_000);
      });

      expect(result.current.connectionError).toBe(true);
    });

    it('keeps the live subscription active while the connection error is shown', () => {
      const { Wrapper } = createWrapper();
      const market = createMarket({ endDate: '2026-01-01T01:00:00.000Z' });
      historicalData = [];

      const { result } = renderHook(() => useCryptoUpDownChartData(market), {
        wrapper: Wrapper,
      });

      act(() => {
        jest.advanceTimersByTime(12_000);
      });

      expect(result.current.connectionError).toBe(true);
      // Still subscribed to the live stream (non-empty symbol) so the chart can
      // recover automatically once data flows again.
      expect(mockUseLiveCryptoPrices).toHaveBeenLastCalledWith(
        'btc/usd',
        expect.any(Function),
      );
    });

    it('clears the connection error once live data arrives', () => {
      const { Wrapper } = createWrapper();
      const market = createMarket({ endDate: '2026-01-01T01:00:00.000Z' });
      historicalData = [];

      const { result } = renderHook(() => useCryptoUpDownChartData(market), {
        wrapper: Wrapper,
      });

      act(() => {
        jest.advanceTimersByTime(12_000);
      });
      expect(result.current.connectionError).toBe(true);

      // Two ticks make the chart renderable again -> outage resolved.
      act(() => {
        liveUpdateHandler?.({
          symbol: 'btc/usd',
          price: 51000,
          timestamp: 100,
        });
        liveUpdateHandler?.({
          symbol: 'btc/usd',
          price: 51500,
          timestamp: 110,
        });
        jest.advanceTimersByTime(200);
      });

      expect(result.current.connectionError).toBe(false);
    });

    it('does not surface a connection error when data arrives before the grace period', () => {
      const { Wrapper } = createWrapper();
      const market = createMarket({ endDate: '2026-01-01T01:00:00.000Z' });
      historicalData = [];

      const { result } = renderHook(() => useCryptoUpDownChartData(market), {
        wrapper: Wrapper,
      });

      act(() => {
        liveUpdateHandler?.({
          symbol: 'btc/usd',
          price: 51000,
          timestamp: 100,
        });
        liveUpdateHandler?.({
          symbol: 'btc/usd',
          price: 51500,
          timestamp: 110,
        });
      });

      expect(result.current.connectionError).toBe(false);

      act(() => {
        jest.advanceTimersByTime(12_000);
      });

      expect(result.current.connectionError).toBe(false);
    });

    it('does not require two TWAP observations to clear a connection error', () => {
      const { Wrapper } = createWrapper();
      const market = createMarket({
        endDate: '2026-01-01T01:00:00.000Z',
        twapWindowSeconds: 30,
      });
      historicalData = [];

      const { result } = renderHook(() => useCryptoUpDownChartData(market), {
        wrapper: Wrapper,
      });

      act(() => {
        jest.advanceTimersByTime(12_000);
      });
      expect(result.current.connectionError).toBe(true);

      act(() => {
        liveUpdateHandler?.({
          symbol: 'btc/usd',
          price: 51000,
          timestamp: 100,
        });
      });

      expect(result.current.connectionError).toBe(false);
    });
  });

  describe('edge block', () => {
    it('disables historical polling and live stream subscription while edge-blocked', () => {
      markPolymarketEdgeBlocked();
      const { Wrapper } = createWrapper();
      const market = createMarket({
        endDate: '2026-01-01T01:00:00.000Z',
      });

      renderHook(() => useCryptoUpDownChartData(market), {
        wrapper: Wrapper,
      });

      expect(mockLastUseQueryConfig.current?.enabled).toBe(false);
      expect(
        (
          mockLastUseQueryConfig.current?.refetchInterval as () =>
            | number
            | false
        )(),
      ).toBe(false);
      expect(mockUseLiveCryptoPrices).toHaveBeenLastCalledWith(
        '',
        expect.any(Function),
      );

      act(() => {
        clearPolymarketEdgeBlocked();
      });

      expect(mockLastUseQueryConfig.current?.enabled).toBe(true);
    });
  });
});
