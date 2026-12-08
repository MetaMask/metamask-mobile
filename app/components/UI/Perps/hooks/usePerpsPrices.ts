import { useCallback, useEffect, useRef, useState } from 'react';
import {
  PERFORMANCE_CONFIG,
  type PerpsProviderType,
  type PriceUpdate,
} from '@metamask/perps-controller';
import { usePerpsConnection } from './usePerpsConnection';
import { usePerpsTrading } from './usePerpsTrading';
import { useStableArray } from './useStableArray';
import { matchesPerpsProvider } from '../utils/marketUtils';

/**
 * Configuration options for the usePerpsPrices hook
 */
export interface UsePerpsPricesOptions {
  /** Whether to include order book data (bid/ask) */
  includeOrderBook?: boolean;
  /** Debounce delay in milliseconds (default: 50ms) */
  throttleMs?: number;
  /** Whether to include market data (funding, OI, volume) */
  includeMarketData?: boolean;
  /**
   * Only keep updates from this exchange. The aggregated stream merges
   * exchanges, so without it the last exchange to report wins per symbol.
   * Updates with no exchange tag are kept.
   */
  providerId?: PerpsProviderType;
}

// Shared so the gated render returns a stable reference.
const NO_PRICES: Record<string, PriceUpdate> = Object.freeze({});

/**
 * Hook for live price updates with debouncing (bypasses Redux for performance)
 * Batches rapid price updates to reduce re-renders
 * @param symbols - Array of symbols to subscribe to
 * @param options - Optional configuration object
 */
export function usePerpsPrices(
  symbols: string[],
  options: UsePerpsPricesOptions = {},
): Record<string, PriceUpdate> {
  const {
    includeOrderBook = false,
    throttleMs,
    includeMarketData = false,
    providerId,
  } = options;

  const { subscribeToPrices } = usePerpsTrading();
  const { isInitialized } = usePerpsConnection();
  const [prices, setPrices] = useState<Record<string, PriceUpdate>>({});

  // Use refs to track pending updates and debounce timer
  const pendingUpdatesRef = useRef<Map<string, PriceUpdate>>(new Map());
  const debounceTimerRef = useRef<NodeJS.Timeout | null>(null);

  const flushPendingUpdates = useCallback(() => {
    const pendingCount = pendingUpdatesRef.current.size;
    if (pendingCount === 0) {
      return;
    }

    // Capture the pending updates before clearing
    const pendingUpdates = Array.from(pendingUpdatesRef.current.entries());

    // Clear immediately to avoid double processing
    pendingUpdatesRef.current.clear();

    setPrices((prev) => {
      const updated = { ...prev };

      // Always update with pending prices when flushing
      for (const [symbol, price] of pendingUpdates) {
        updated[symbol] = price;
      }

      return updated;
    });
  }, []);

  // Use provided debounce or fall back to default
  const debounceDelay = throttleMs ?? PERFORMANCE_CONFIG.PriceUpdateDebounceMs;

  // Track if we've received the first update for each symbol
  // This only resets when symbols change, not debounce settings
  // This ensures existing prices remain visible when changing debounce
  const hasReceivedFirstUpdate = useRef<Set<string>>(new Set());

  const memoizedCallback = useCallback(
    (allPrices: PriceUpdate[]) => {
      const newPrices = allPrices.filter((price) =>
        matchesPerpsProvider(price.providerId, providerId),
      );
      // A batch with nothing for this exchange must not touch the debounce
      // timer, or it would keep pushing back a pending matching update.
      if (newPrices.length === 0) {
        return;
      }
      // Check if any of these are first updates
      const hasFirstUpdate = newPrices.some(
        (price) => !hasReceivedFirstUpdate.current.has(price.symbol),
      );

      // Store updates in pending map
      for (const price of newPrices) {
        pendingUpdatesRef.current.set(price.symbol, price);
        hasReceivedFirstUpdate.current.add(price.symbol);
      }

      // If this is the first update for any symbol, flush immediately
      if (hasFirstUpdate) {
        flushPendingUpdates();
        return;
      }

      // For subsequent updates, use debouncing
      // Clear existing timer
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }

      // Set new debounce timer
      debounceTimerRef.current = setTimeout(() => {
        flushPendingUpdates();
        debounceTimerRef.current = null;
      }, debounceDelay);
    },
    [flushPendingUpdates, debounceDelay, providerId],
  );

  const stableSymbols = useStableArray(symbols);

  useEffect(() => {
    // Reset first update tracking when symbols change (not debounce), so we
    // get the first update immediately for new symbols.
    hasReceivedFirstUpdate.current.clear();
  }, [stableSymbols]);

  const previousProviderIdRef = useRef(providerId);
  useEffect(() => {
    if (previousProviderIdRef.current === providerId) {
      return;
    }
    previousProviderIdRef.current = providerId;
    // A providerId switch filters a different exchange going forward, but
    // `prices` still holds the previous exchange's last values and
    // `hasReceivedFirstUpdate` still thinks those symbols are warm. Without
    // this, a consumer like useIsPriceDeviatedAboveThreshold would keep
    // reading the old exchange's price (and debounce the new exchange's
    // first matching update) until an unrelated re-render happened to
    // flush it.
    hasReceivedFirstUpdate.current.clear();
    setPrices({});
  }, [providerId]);

  useEffect(() => {
    if (stableSymbols.length === 0 || !isInitialized) {
      return;
    }

    const unsubscribe = subscribeToPrices({
      symbols: stableSymbols,
      callback: memoizedCallback,
      includeOrderBook,
      includeMarketData,
    });

    return () => {
      // Cleanup: flush any pending updates and clear timer
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        flushPendingUpdates();
      }
      unsubscribe();
    };
  }, [
    stableSymbols,
    subscribeToPrices,
    memoizedCallback,
    isInitialized,
    includeOrderBook,
    includeMarketData,
    flushPendingUpdates,
    debounceDelay,
  ]);

  // `prices` still holds the previous exchange's values until the reset
  // effect above runs, so the render right after a switch must not hand them
  // out. The effect's `setPrices({})` triggers the render that releases this.
  return previousProviderIdRef.current === providerId ? prices : NO_PRICES;
}
