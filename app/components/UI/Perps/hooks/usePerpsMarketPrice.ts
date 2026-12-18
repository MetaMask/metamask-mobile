import { useMemo } from 'react';
import type {
  PerpsProviderType,
  PriceUpdate,
} from '@metamask/perps-controller';
import { usePerpsLivePrices, usePerpsLiveFocusedPrice } from './stream';

/** Parses a price string; `'0'`, `'NaN'` and empty values are unusable. */
const parsePositive = (value?: string): number | undefined => {
  const parsed = Number.parseFloat(value ?? '');
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
};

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
    // Validate each source on its own so an unusable focused tick falls
    // through to the allMids baseline instead of hiding it.
    const fromSource = (data?: PriceUpdate): number | undefined =>
      parsePositive(data?.markPrice) ?? parsePositive(data?.price);
    return fromSource(focusedPrice) ?? fromSource(livePrices[symbol]) ?? 0;
  }, [enabled, focusedPrice, livePrices, symbol]);
};
