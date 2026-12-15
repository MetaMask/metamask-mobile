import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import {
  CandlePeriod,
  PERPS_CONSTANTS,
  TimeDuration,
  calculate24hHighLow,
  type PerpsProviderType,
  type PriceUpdate,
} from '@metamask/perps-controller';
import {
  formatFundingRate,
  formatLargeNumber,
  formatPerpsFiat,
  LARGE_NUMBER_RANGES_DETAILED,
  PRICE_RANGES_UNIVERSAL,
} from '../utils/formatUtils';
import { matchesPerpsProvider } from '../utils/marketUtils';
import { usePerpsMarketContext } from './usePerpsMarketContext';
import { usePerpsLiveCandles } from './stream/usePerpsLiveCandles';
import { usePerpsStream } from '../providers/PerpsStreamManager';
import Logger from '../../../../util/Logger';
import { ensureError } from '../../../../util/errorUtils';
import { selectPerpsNetwork } from '../selectors/perpsController';

interface MarketStats {
  high24h: string;
  low24h: string;
  volume24h: string;
  openInterest: string;
  fundingRate: string;
  currentPrice?: number;
  isLoading: boolean;
  /** Symbol for which both candles and live market statistics have resolved. */
  dataSymbol?: string;
  /** True once the current symbol has real volume/open-interest data. */
  hasLiveData: boolean;
  hasError?: boolean;
}

interface MarketDataUpdate {
  funding?: number;
  openInterest?: number;
  volume24h?: number;
}

/**
 * Hook to fetch and manage comprehensive market statistics
 */
export interface UsePerpsMarketStatsReturn extends MarketStats {
  refresh: () => Promise<void>;
}

export const usePerpsMarketStats = (
  symbol: string,
  providerId?: PerpsProviderType,
): UsePerpsMarketStatsReturn => {
  const {
    key: marketContextKey,
    isReady: isMarketContextReady,
    isConnectionInitialized,
  } = usePerpsMarketContext();
  const stream = usePerpsStream();
  const network = useSelector(selectPerpsNetwork);
  const marketStatsIdentity = `${symbol}|${providerId ?? ''}|${marketContextKey}`;
  const [marketData, setMarketData] = useState<MarketDataUpdate>({});
  const [marketDataSymbol, setMarketDataSymbol] = useState<string>();
  const [marketDataContextKey, setMarketDataContextKey] = useState<string>();
  const [marketDataErrorContextKey, setMarketDataErrorContextKey] =
    useState<string>();
  const [initialPrice, setInitialPrice] = useState<{
    identity: string;
    value: number;
  }>();
  // The ref prevents a synchronous first tick from retriggering the
  // subscription effect while still allowing each context its own price.
  const initialPriceContextRef = useRef<string | null>(null);
  const marketStatsIdentityRef = useRef(marketStatsIdentity);
  const currentMarketContextRef = useRef(marketContextKey);
  const isMarketContextReadyRef = useRef(isMarketContextReady);
  const isConnectionInitializedRef = useRef(isConnectionInitialized);
  currentMarketContextRef.current = marketContextKey;
  isMarketContextReadyRef.current = isMarketContextReady;
  isConnectionInitializedRef.current = isConnectionInitialized;

  useEffect(() => {
    if (marketStatsIdentityRef.current === marketStatsIdentity) {
      return;
    }
    marketStatsIdentityRef.current = marketStatsIdentity;
    setMarketData({});
    setMarketDataSymbol(undefined);
    setMarketDataContextKey(undefined);
    setMarketDataErrorContextKey(undefined);
    setInitialPrice(undefined);
    initialPriceContextRef.current = null;
  }, [marketStatsIdentity]);

  // Get candlestick data for 24h high/low calculation via WebSocket streaming
  const { candleData, error: candleError } = usePerpsLiveCandles({
    symbol,
    interval: CandlePeriod.OneHour, // Use 1h candles for 24h calculation
    duration: TimeDuration.OneDay,
    throttleMs: 1000,
    resetKey: marketContextKey,
    enabled: isMarketContextReady,
    providerId,
  });

  // Subscribe to market data updates (funding, open interest, volume) through
  // the shared focused-price channel: the market screen already focuses this
  // symbol there, so the stats add no venue subscription of their own.
  // Wait for the selected market context so an old provider cannot satisfy the
  // new generation during the reconnect window.
  useEffect(() => {
    if (!symbol || !isMarketContextReady || !isConnectionInitialized) return;

    let unsubscribe: (() => void) | undefined;
    let isActive = true;
    let hasResolvedSubscription = false;
    // Starts true so the first healthy tick also clears an error left by an
    // earlier subscription to this same market.
    let hasUnclearedError = true;
    let lastMarketData: MarketDataUpdate | undefined;
    // The aggregated stream merges exchanges, so a symbol listed on several
    // exchanges must be matched to the one this market belongs to.
    const matchesMarket = (update: PriceUpdate | undefined) =>
      update?.symbol === symbol &&
      matchesPerpsProvider(update.providerId, providerId);

    const callback = (update: PriceUpdate | undefined) => {
      if (
        !isActive ||
        !isMarketContextReadyRef.current ||
        !isConnectionInitializedRef.current ||
        currentMarketContextRef.current !== marketContextKey
      ) {
        return;
      }
      if (update === undefined) {
        // The channel cleared its data, as on a reconnect to this same market.
        // Drop the figures it delivered until the next fresh tick, which must
        // resolve the market again even when its stats are unchanged.
        hasResolvedSubscription = false;
        lastMarketData = undefined;
        setMarketData({});
        setMarketDataContextKey(undefined);
        setMarketDataSymbol(undefined);
        return;
      }
      if (matchesMarket(update)) {
        // Price ticks arrive many times per second; mark this subscription
        // as resolved once instead of scheduling the same state on each tick.
        if (!hasResolvedSubscription) {
          hasResolvedSubscription = true;
          setMarketDataContextKey(marketContextKey);
          setMarketDataSymbol(symbol);
        }
        // The channel decides when its stream recovered: it also delivers rows
        // cached by another price stream, and those keep the error.
        if (hasUnclearedError && stream.focusedPrice.getError() === null) {
          hasUnclearedError = false;
          setMarketDataErrorContextKey(undefined);
        }
        // Only extract market data, ignore price changes to prevent re-renders.
        // Compare here rather than in a state updater: an updater that returns
        // the previous state still schedules a render on every tick.
        if (
          lastMarketData?.funding !== update.funding ||
          lastMarketData?.openInterest !== update.openInterest ||
          lastMarketData?.volume24h !== update.volume24h
        ) {
          lastMarketData = {
            funding: update.funding,
            openInterest: update.openInterest,
            volume24h: update.volume24h,
          };
          setMarketData(lastMarketData);
        }

        // Store initial price only once for high/low calculation fallback
        if (
          initialPriceContextRef.current !== marketStatsIdentity &&
          update.price
        ) {
          initialPriceContextRef.current = marketStatsIdentity;
          setInitialPrice({
            identity: marketStatsIdentity,
            value: Number.parseFloat(update.price),
          });
        }
      }
    };

    const reportError = (error: unknown) => {
      if (!isActive) return;
      hasUnclearedError = true;
      setMarketDataErrorContextKey(marketContextKey);
      Logger.error(
        ensureError(error, 'usePerpsMarketStats.subscribeToMarketData'),
        {
          tags: {
            feature: PERPS_CONSTANTS.FeatureName,
            component: 'usePerpsMarketStats',
            ...(providerId ? { provider: providerId } : {}),
            network,
          },
          context: {
            name: 'usePerpsMarketStats.subscribeToMarketData',
            data: {
              message: 'Error subscribing to Perps market data',
              symbol,
              provider: providerId,
              network,
            },
          },
        },
      );
    };

    const subscribeToMarketData = async () => {
      try {
        unsubscribe = stream.focusedPrice.subscribeToSymbol({
          symbol,
          providerId,
          callback,
          onError: reportError,
        });
      } catch (error) {
        reportError(error);
      }
    };

    subscribeToMarketData();

    return () => {
      isActive = false;
      if (unsubscribe) {
        unsubscribe();
      }
    };
  }, [
    isConnectionInitialized,
    isMarketContextReady,
    marketContextKey,
    marketStatsIdentity,
    network,
    providerId,
    stream,
    symbol,
  ]);

  // Calculate all statistics
  const stats = useMemo<MarketStats>(() => {
    const hasCurrentIdentity =
      marketStatsIdentityRef.current === marketStatsIdentity;
    const currentCandleData =
      isMarketContextReady &&
      hasCurrentIdentity &&
      candleData?.symbol === symbol
        ? candleData
        : null;
    const { high, low } = calculate24hHighLow(currentCandleData);
    // Same identity gate as the candles: marketContextKey does not change on
    // an exchange switch, so it alone would let the outgoing exchange's
    // numbers through until the reset effect runs.
    const hasCurrentMarketData =
      hasCurrentIdentity && marketDataContextKey === marketContextKey;
    const currentMarketData = hasCurrentMarketData ? marketData : {};
    const fallbackPrice =
      initialPrice?.identity === marketStatsIdentity
        ? initialPrice.value
        : undefined;
    const displayFallbackPrice =
      fallbackPrice !== undefined && fallbackPrice > 0
        ? formatPerpsFiat(fallbackPrice, {
            ranges: PRICE_RANGES_UNIVERSAL,
          })
        : PERPS_CONSTANTS.FallbackPriceDisplay;

    return {
      // 24h high/low from candlestick data, with fallback estimates (4 sig figs)
      high24h:
        high > 0
          ? formatPerpsFiat(high, { ranges: PRICE_RANGES_UNIVERSAL })
          : displayFallbackPrice,
      low24h:
        low > 0
          ? formatPerpsFiat(low, { ranges: PRICE_RANGES_UNIVERSAL })
          : displayFallbackPrice,
      volume24h:
        currentMarketData.volume24h !== undefined
          ? `$${formatLargeNumber(currentMarketData.volume24h, {
              ranges: LARGE_NUMBER_RANGES_DETAILED,
            })}`
          : PERPS_CONSTANTS.FallbackPriceDisplay,
      openInterest:
        currentMarketData.openInterest !== undefined
          ? `$${formatLargeNumber(currentMarketData.openInterest, {
              ranges: LARGE_NUMBER_RANGES_DETAILED,
            })}`
          : PERPS_CONSTANTS.FallbackPriceDisplay,
      fundingRate: formatFundingRate(currentMarketData.funding),
      currentPrice: fallbackPrice,
      isLoading: !currentCandleData,
      dataSymbol:
        currentCandleData?.symbol === symbol &&
        marketDataSymbol === symbol &&
        hasCurrentMarketData
          ? symbol
          : undefined,
      hasLiveData:
        currentCandleData?.symbol === symbol &&
        marketDataSymbol === symbol &&
        hasCurrentMarketData &&
        (currentMarketData.volume24h !== undefined ||
          currentMarketData.openInterest !== undefined),
      hasError:
        hasCurrentIdentity &&
        (marketDataErrorContextKey === marketContextKey ||
          candleError !== null),
    };
  }, [
    candleData,
    candleError,
    initialPrice,
    marketData,
    marketDataContextKey,
    marketDataErrorContextKey,
    marketDataSymbol,
    marketContextKey,
    marketStatsIdentity,
    isMarketContextReady,
    symbol,
  ]);

  // Refresh function - no-op since WebSocket provides real-time updates
  const refresh = useCallback(async () => {
    // WebSocket streaming automatically provides real-time updates
    // No manual refresh needed - data is always current
  }, []);

  // Memoize the final return object to prevent unnecessary re-renders
  return useMemo(
    () => ({
      ...stats,
      refresh,
    }),
    [stats, refresh],
  );
};
