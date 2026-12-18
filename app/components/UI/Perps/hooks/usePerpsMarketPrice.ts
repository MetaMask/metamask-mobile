import { useMemo } from 'react';
import type { PerpsProviderType } from '@metamask/perps-controller';
import { usePerpsLivePrices, usePerpsLiveFocusedPrice } from './stream';

export interface UsePerpsMarketPriceParams {
  symbol?: string;
  /** Exchange the price comes from; default exchange when omitted. */
  providerId?: PerpsProviderType;
  /** Set to false to drop both subscriptions and return 0. Defaults to true. */
  enabled?: boolean;
}

/**
 * Live market price for the Lite and Pro market screens.
 *
 * Prefers the focused price (~0.5 s) over the allMids baseline (~2 s), and the
 * venue mark price over the mid: HyperLiquid triggers TP/SL on mark, and it
 * resists manipulation better than the mid.
 *
 * @returns The live price, or 0 until one arrives.
 */
export const usePerpsMarketPrice = ({
  symbol,
  providerId,
  enabled = true,
}: UsePerpsMarketPriceParams): number => {
  const isActive = Boolean(symbol) && enabled;
  const livePrices = usePerpsLivePrices({
    providerId,
    symbols: symbol && enabled ? [symbol] : [],
    throttleMs: 1000,
  });

  const focusedPrice = usePerpsLiveFocusedPrice({
    providerId,
    symbol: symbol ?? '',
    enabled: isActive,
  });

  return useMemo(() => {
    if (!symbol || !enabled) return 0;
    const priceData = focusedPrice ?? livePrices[symbol];
    // Parse first: '0' and 'NaN' are truthy strings but not usable prices.
    const markPrice = Number.parseFloat(priceData?.markPrice ?? '');
    if (Number.isFinite(markPrice) && markPrice > 0) return markPrice;
    const price = Number.parseFloat(priceData?.price ?? '');
    if (Number.isFinite(price) && price > 0) return price;
    return 0;
  }, [enabled, focusedPrice, livePrices, symbol]);
};
