import { useCallback, useMemo, useState } from 'react';
import {
  CandlePeriod,
  TimeDuration,
  type CandleData,
  type PerpsProviderType,
} from '@metamask/perps-controller';
import { usePerpsLiveCandles } from './stream/usePerpsLiveCandles';
import { usePerpsMarketPrice } from './usePerpsMarketPrice';

export interface UsePerpsSyncedChartPriceParams {
  symbol: string;
  interval: CandlePeriod;
  marketContextKey?: string;
  isMarketContextReady?: boolean;
  /** Exchange the candles (and so the price) come from; default exchange when omitted. */
  providerId?: PerpsProviderType;
  /**
   * Live price (e.g. the focused price stream) shown only until the first
   * candle or Advanced Chart bar is available, so the header does not wait on
   * the candle fetch. Candles take over as soon as they arrive.
   */
  fallbackPrice?: number;
  /**
   * Subscribe to the live market price internally and use it as the fallback.
   * The subscriptions are dropped as soon as a candle or Advanced Chart price
   * exists, so the caller does not re-render on every tick afterwards.
   * Ignored when `fallbackPrice` is given.
   */
  useLiveFallback?: boolean;
}

export interface UsePerpsSyncedChartPriceResult {
  candleData: CandleData | null;
  isLoading: boolean;
  hasHistoricalData: boolean;
  fetchMoreHistory: () => Promise<void>;
  /**
   * Price shown in the market header, summary, and chart current-price line.
   * Advanced Chart latest-bar close when that chart is reporting, otherwise
   * the last candle close, otherwise `fallbackPrice` until candles load.
   */
  syncedChartCurrentPrice: number;
  setAdvancedChartCurrentPrice: (price: number | undefined) => void;
  /** Deliveries accepted by the selected candle subscription. */
  priceDeliveryRevision: number;
}

/**
 * Shared Lite/Pro source of truth for the market-detail display price.
 *
 * Last candle close is the baseline so the header and chart price line stay
 * in sync. When the Advanced Chart is reporting, its latest bar
 * close is preferred (same merge as `PerpsMarketDetailsView`).
 */
export function usePerpsSyncedChartPrice({
  symbol,
  interval,
  marketContextKey = '',
  isMarketContextReady = true,
  providerId,
  fallbackPrice: fallbackPriceParam,
  useLiveFallback = false,
}: UsePerpsSyncedChartPriceParams): UsePerpsSyncedChartPriceResult {
  const {
    candleData,
    isLoading,
    hasHistoricalData,
    fetchMoreHistory,
    deliveryRevision: priceDeliveryRevision = 0,
  } = usePerpsLiveCandles({
    symbol,
    interval,
    duration: TimeDuration.YearToDate,
    throttleMs: 1000,
    resetKey: marketContextKey,
    enabled: isMarketContextReady,
    providerId,
  });

  const chartCurrentPrice = useMemo(() => {
    if (
      !isMarketContextReady ||
      candleData?.symbol !== symbol ||
      !candleData.candles.length
    ) {
      return 0;
    }
    const lastCandle = candleData.candles.at(-1);
    return lastCandle?.close ? Number.parseFloat(lastCandle.close) : 0;
  }, [candleData, isMarketContextReady, symbol]);

  const [advancedChartPriceState, setAdvancedChartPriceState] = useState<{
    symbol: string;
    interval: CandlePeriod;
    marketContextKey: string;
    providerId: PerpsProviderType | undefined;
    price: number;
  }>();

  const setAdvancedChartCurrentPrice = useCallback(
    (price: number | undefined) => {
      setAdvancedChartPriceState(
        price === undefined
          ? undefined
          : { symbol, interval, marketContextKey, providerId, price },
      );
    },
    [interval, marketContextKey, providerId, symbol],
  );

  // Includes providerId so a Trade on switch for the same symbol doesn't
  // keep showing the previous exchange's last Advanced Chart price until
  // the newly remounted chart reports its own latest bar close.
  const advancedChartCurrentPrice =
    advancedChartPriceState?.symbol === symbol &&
    advancedChartPriceState.interval === interval &&
    advancedChartPriceState.marketContextKey === marketContextKey &&
    advancedChartPriceState.providerId === providerId &&
    isMarketContextReady
      ? advancedChartPriceState.price
      : undefined;

  const hasChartPrice = Boolean(chartCurrentPrice || advancedChartCurrentPrice);
  const liveFallbackPrice = usePerpsMarketPrice({
    symbol,
    providerId,
    enabled:
      useLiveFallback &&
      fallbackPriceParam === undefined &&
      isMarketContextReady &&
      !hasChartPrice,
  });
  const fallbackPrice = fallbackPriceParam ?? liveFallbackPrice;

  const livePrice =
    isMarketContextReady && fallbackPrice && fallbackPrice > 0
      ? fallbackPrice
      : 0;
  const syncedChartCurrentPrice =
    advancedChartCurrentPrice ?? (chartCurrentPrice || livePrice);

  return {
    candleData,
    isLoading,
    hasHistoricalData,
    fetchMoreHistory,
    syncedChartCurrentPrice,
    setAdvancedChartCurrentPrice,
    priceDeliveryRevision,
  };
}
