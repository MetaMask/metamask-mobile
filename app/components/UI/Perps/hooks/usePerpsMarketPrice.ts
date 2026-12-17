import { useMemo } from 'react';
import type { PerpsProviderType } from '@metamask/perps-controller';
import { usePerpsLivePrices, usePerpsLiveFocusedPrice } from './stream';

export interface UsePerpsMarketPriceParams {
  symbol?: string;
  /** Exchange the price comes from; default exchange when omitted. */
  providerId?: PerpsProviderType;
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
}: UsePerpsMarketPriceParams): number => {
  const livePrices = usePerpsLivePrices({
    providerId,
    symbols: symbol ? [symbol] : [],
    throttleMs: 1000,
  });

  const focusedPrice = usePerpsLiveFocusedPrice({
    providerId,
    symbol: symbol ?? '',
    enabled: Boolean(symbol),
  });

  return useMemo(() => {
    if (!symbol) return 0;
    const priceData = focusedPrice ?? livePrices[symbol];
    if (priceData?.markPrice) {
      return parseFloat(priceData.markPrice);
    }
    if (priceData?.price) {
      return parseFloat(priceData.price);
    }
    return 0;
  }, [focusedPrice, livePrices, symbol]);
};
