import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CandlePeriod,
  TimeDuration,
  type CandleData,
  type PerpsProviderType,
} from '@metamask/perps-controller';
import { usePerpsStream } from '../providers/PerpsStreamManager';
import DevLogger from '../../../../core/SDKConnect/utils/DevLogger';
import type {
  OHLCVBar,
  FetchOlderBarsRequest,
  FetchOlderBarsResponse,
} from '../../Charts/AdvancedChart/AdvancedChart.types';

/** Maps Perps CandlePeriod strings to milliseconds for visibleFromMs calculation. */
export const INTERVAL_MS: Partial<Record<string, number>> = {
  '1m': 60_000,
  '3m': 3 * 60_000,
  '5m': 5 * 60_000,
  '15m': 15 * 60_000,
  '30m': 30 * 60_000,
  '1h': 60 * 60_000,
  '2h': 2 * 60 * 60_000,
  '4h': 4 * 60 * 60_000,
  '8h': 8 * 60 * 60_000,
  '12h': 12 * 60 * 60_000,
  '1d': 24 * 60 * 60_000,
  '3d': 3 * 24 * 60 * 60_000,
  '1w': 7 * 24 * 60 * 60_000,
  '1M': 30 * 24 * 60 * 60_000,
};

function convertCandle(
  candle: CandleData['candles'][number],
): OHLCVBar | undefined {
  const open = Number(candle.open);
  const high = Number(candle.high);
  const low = Number(candle.low);
  const close = Number(candle.close);
  const volume = Number(candle.volume ?? 0);
  if (
    !Number.isFinite(open) ||
    !Number.isFinite(high) ||
    !Number.isFinite(low) ||
    !Number.isFinite(close) ||
    !Number.isFinite(volume)
  ) {
    return undefined;
  }
  return { time: candle.time, open, high, low, close, volume };
}

function findLatestValidBar(
  candles: CandleData['candles'],
): OHLCVBar | undefined {
  for (let index = candles.length - 1; index >= 0; index -= 1) {
    const bar = convertCandle(candles[index]);
    if (bar) return bar;
  }
  return undefined;
}

/**
 * Converts Perps CandleData candles (string-typed OHLCV) to OHLCVBar[].
 * Drops any bar whose numeric fields are non-finite after parsing.
 */
export function convertCandlesToOHLCVBars(
  candles: CandleData['candles'],
): OHLCVBar[] {
  return candles.reduce<OHLCVBar[]>((bars, candle) => {
    const bar = convertCandle(candle);
    if (bar) bars.push(bar);
    return bars;
  }, []);
}

export interface UsePerpsAdvancedChartAdapterOptions {
  symbol: string;
  interval: CandlePeriod;
  visibleCandleCount: number;
  paginationDuration?: TimeDuration;
  /**
   * Exchange the candles come from. Without one the stream follows the
   * default exchange, so a market on another exchange would show its data.
   */
  providerId?: PerpsProviderType;
}

export interface UsePerpsAdvancedChartAdapterResult {
  ohlcvData: OHLCVBar[];
  realtimeBar: OHLCVBar | undefined;
  latestBar: OHLCVBar | undefined;
  ohlcvSeriesKey: string;
  visibleFromMs: number | undefined;
  visibleToMs: number | undefined;
  isLoading: boolean;
  hasCurrentSeriesData?: boolean;
  deliveryRevision: number;
  hasFreshCurrentSeriesDelivery: boolean;
  /**
   * Keys the AdvancedChart WebView: stable across interval switches (the live
   * WebView swaps the series) and bumped when a new interval resolves without
   * bars, since the WebView ignores an empty series and would keep showing the
   * previous interval's candles.
   */
  webViewInstanceKey?: string;
  handleFetchOlderBarsRequest: (
    req: FetchOlderBarsRequest,
  ) => Promise<FetchOlderBarsResponse>;
}

/**
 * Adapter hook that bridges the Perps CandleStreamChannel to the shared AdvancedChart.
 *
 * Correctly follows the Advanced Charts split:
 * - Full ohlcvData is set only on first data, symbol change, or interval change.
 * - realtimeBar is set only when the latest candle tick changes (OHLC or new candle).
 * - Historical older bars are fetched via handleFetchOlderBarsRequest (RN-backed path).
 */
export function usePerpsAdvancedChartAdapter({
  symbol,
  interval,
  visibleCandleCount,
  paginationDuration = TimeDuration.OneWeek,
  providerId,
}: UsePerpsAdvancedChartAdapterOptions): UsePerpsAdvancedChartAdapterResult {
  const stream = usePerpsStream();

  const [ohlcvData, setOhlcvData] = useState<OHLCVBar[]>([]);
  const [realtimeBar, setRealtimeBar] = useState<OHLCVBar | undefined>(
    undefined,
  );
  const [isLoading, setIsLoading] = useState(true);
  const [cacheGeneration, setCacheGeneration] = useState(0);
  const [latestBarSeriesKey, setLatestBarSeriesKey] = useState<string>();
  const [deliveryRevision, setDeliveryRevision] = useState(0);
  const [freshDeliverySeriesKey, setFreshDeliverySeriesKey] = useState<
    string | undefined
  >();
  const acceptedDeliveryRef = useRef(false);
  const [webViewEpoch, setWebViewEpoch] = useState(0);
  /** Symbol and series whose bars the current WebView shows; null when none. */
  const shownSeriesRef = useRef<{ symbol: string; seriesKey: string } | null>(
    null,
  );

  /** Always reflects the most recently received CandleData (unthrottled). */
  const latestCandleDataRef = useRef<CandleData | null>(null);
  /** Last bar emitted — used to detect ticks vs full loads. */
  const prevLastBarRef = useRef<OHLCVBar | null>(null);
  /** Cleared once the first delivery (or an error) lands, so the skeleton never hangs. */
  const hasReceivedFirstUpdateRef = useRef(false);

  useEffect(() => {
    if (!symbol || typeof stream.candles.prewarmCandles !== 'function') {
      return;
    }

    // Only the selected period: prewarming every period competes with it for
    // network and JS time, and switching periods fetches on demand.
    stream.candles
      .prewarmCandles(
        symbol,
        interval,
        TimeDuration.YearToDate,
        false,
        providerId,
      )
      .catch((error: unknown) => {
        DevLogger.log('usePerpsAdvancedChartAdapter: prewarm failed', {
          symbol,
          interval: interval as string,
          error: error instanceof Error ? error.message : String(error),
        });
      });
  }, [symbol, interval, stream, providerId]);

  useEffect(() => {
    // Clear the prior series so an empty response cannot leave old bars in state.
    setIsLoading(true);
    setOhlcvData([]);
    setRealtimeBar(undefined);
    setLatestBarSeriesKey(undefined);
    setFreshDeliverySeriesKey(undefined);
    prevLastBarRef.current = null;
    latestCandleDataRef.current = null;
    hasReceivedFirstUpdateRef.current = false;

    // A new symbol already gets a new WebView key, so nothing is shown in it.
    if (shownSeriesRef.current?.symbol !== symbol) {
      shownSeriesRef.current = null;
    }
    const seriesKey = `${symbol}|${interval}`;
    const remountIfShowingAnotherSeries = () => {
      const shown = shownSeriesRef.current;
      if (shown && shown.seriesKey !== seriesKey) {
        shownSeriesRef.current = null;
        setWebViewEpoch((epoch) => epoch + 1);
      }
    };

    const unsubscribe = stream.candles.subscribe({
      symbol,
      interval,
      duration: TimeDuration.OneWeek,
      providerId,
      callback: (candleData: CandleData) => {
        acceptedDeliveryRef.current = false;
        if (candleData.symbol === '' && candleData.candles.length === 0) {
          latestCandleDataRef.current = null;
          prevLastBarRef.current = null;
          hasReceivedFirstUpdateRef.current = false;
          setOhlcvData([]);
          setRealtimeBar(undefined);
          setLatestBarSeriesKey(undefined);
          setIsLoading(true);
          setCacheGeneration((generation) => generation + 1);
          return;
        }

        // Reject stale deliveries from a previous symbol/interval subscription.
        if (
          candleData.symbol !== symbol ||
          candleData.interval !== (interval as string)
        ) {
          return;
        }

        latestCandleDataRef.current = candleData;
        acceptedDeliveryRef.current = true;

        // Clear the skeleton on the first delivery for this subscription, even if the
        // frame is empty (matches usePerpsLiveCandles). Otherwise an empty initial frame
        // leaves the loading overlay up indefinitely.
        if (!hasReceivedFirstUpdateRef.current) {
          hasReceivedFirstUpdateRef.current = true;
          setIsLoading(false);
        }

        const prev = prevLastBarRef.current;
        // History is needed to hydrate the chart; the realtime path only uses its tail.
        let initialBars: OHLCVBar[] | undefined;
        let lastBar: OHLCVBar | undefined;
        if (prev) {
          lastBar = findLatestValidBar(candleData.candles);
        } else {
          initialBars = convertCandlesToOHLCVBars(candleData.candles);
          lastBar = initialBars.at(-1);
        }

        if (!lastBar) {
          setOhlcvData([]);
          setLatestBarSeriesKey(`${symbol}|${interval}`);
          prevLastBarRef.current = null;
          setRealtimeBar(undefined);
          remountIfShowingAnotherSeries();
          return;
        }

        if (initialBars) {
          // First data for this symbol+interval — send full dataset.
          setOhlcvData(initialBars);
          shownSeriesRef.current = { symbol, seriesKey };
          setLatestBarSeriesKey(`${symbol}|${interval}`);
          // realtimeBar stays undefined; AdvancedChart uses ohlcvData for initial render.
        } else if (
          prev &&
          (lastBar.time !== prev.time ||
            lastBar.close !== prev.close ||
            lastBar.high !== prev.high ||
            lastBar.low !== prev.low ||
            lastBar.volume !== prev.volume)
        ) {
          // Tick update: only the last candle changed — emit realtimeBar only.
          // Do NOT update ohlcvData; that would cause a full WebView data replacement.
          setRealtimeBar(lastBar);
          setLatestBarSeriesKey(`${symbol}|${interval}`);
        }
        // If nothing changed (e.g. throttle burst with same values), skip update.

        prevLastBarRef.current = lastBar;
      },
      onDelivery: (source) => {
        if (source === 'fresh' && acceptedDeliveryRef.current) {
          setDeliveryRevision((revision) => revision + 1);
          setFreshDeliverySeriesKey(`${symbol}|${interval}`);
        }
        acceptedDeliveryRef.current = false;
      },
      onError: (err: Error) => {
        // Surface the error by clearing the skeleton so the chart never hangs on a
        // subscription failure (e.g. a cold first load before the WS is established).
        // A transient candle error should not tear down the WebView chart, so we do
        // not trigger the Lightweight fallback here.
        setIsLoading(false);
        remountIfShowingAnotherSeries();
        DevLogger.log(
          'usePerpsAdvancedChartAdapter: candle subscription error',
          { symbol, interval: interval as string, error: err?.message },
        );
      },
    });

    return unsubscribe;
  }, [symbol, interval, stream, providerId]);

  const ohlcvSeriesKey = useMemo(
    () =>
      cacheGeneration === 0
        ? `${symbol}|${interval}`
        : `${symbol}|${interval}|${cacheGeneration}`,
    [symbol, interval, cacheGeneration],
  );

  const lastBarTime = ohlcvData[ohlcvData.length - 1]?.time;
  const intervalMs = INTERVAL_MS[interval as string];

  const visibleToMs = lastBarTime;
  const visibleFromMs = useMemo(() => {
    if (lastBarTime == null || intervalMs == null) return undefined;
    return lastBarTime - intervalMs * visibleCandleCount;
  }, [lastBarTime, intervalMs, visibleCandleCount]);

  const handleFetchOlderBarsRequest = useCallback(
    async (req: FetchOlderBarsRequest): Promise<FetchOlderBarsResponse> => {
      try {
        await stream.candles.fetchHistoricalCandles(
          symbol,
          interval,
          paginationDuration,
          providerId,
        );
        // fetchHistoricalCandles notifies subscribers synchronously before resolving,
        // so latestCandleDataRef.current is up to date after the await.
        const current = latestCandleDataRef.current;
        if (!current) {
          throw new Error('no candle data after fetch');
        }
        const allBars = convertCandlesToOHLCVBars(current.candles);
        const olderBars = allBars.filter(
          (b) => b.time < req.oldestLoadedTimeMs,
        );
        return {
          requestId: req.requestId,
          seriesGeneration: req.seriesGeneration,
          bars: olderBars,
          noData: olderBars.length === 0,
        };
      } catch (err) {
        return {
          requestId: req.requestId,
          seriesGeneration: req.seriesGeneration,
          bars: [],
          noData: true,
          error: String(err),
        };
      }
    },
    [symbol, interval, paginationDuration, stream, providerId],
  );

  const latestBar =
    latestBarSeriesKey === `${symbol}|${interval}`
      ? (realtimeBar ?? ohlcvData.at(-1))
      : undefined;

  return {
    ohlcvData,
    realtimeBar,
    latestBar,
    ohlcvSeriesKey,
    visibleFromMs,
    visibleToMs,
    isLoading,
    hasCurrentSeriesData: latestBarSeriesKey === `${symbol}|${interval}`,
    deliveryRevision,
    hasFreshCurrentSeriesDelivery:
      freshDeliverySeriesKey === `${symbol}|${interval}`,
    webViewInstanceKey: `${symbol}|perps|${webViewEpoch}`,
    handleFetchOlderBarsRequest,
  };
}
