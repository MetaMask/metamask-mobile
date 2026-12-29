import { useEffect, useMemo, useState } from 'react';
import DevLogger from '../../../../core/SDKConnect/utils/DevLogger';
import type { LiquidationPriceParams } from '@metamask/perps-controller';
import { usePerpsTrading } from './usePerpsTrading';

/** Isolated drafts only; `usePerpsCrossLiquidationEstimate` covers Cross. */
type IsolatedLiquidationPriceParams = Omit<
  LiquidationPriceParams,
  'marginType'
> & { marginType?: 'isolated' };

interface LiquidationPriceOptions {
  debounceMs?: number;
  /** Selected wallet and network for an account-aware preview. */
  contextKey?: string;
}

/**
 * Requests an estimate for the current inputs and ignores results from an
 * earlier order draft or trading context.
 */
export const usePerpsLiquidationPrice = (
  params: IsolatedLiquidationPriceParams,
  { debounceMs = 0, contextKey }: LiquidationPriceOptions = {},
) => {
  const { calculateLiquidationPrice } = usePerpsTrading();
  const {
    entryPrice,
    leverage,
    direction,
    asset,
    marginType = 'isolated',
    positionSize,
    providerId,
  } = params;
  const request = useMemo(
    () => ({
      contextKey,
      params: {
        entryPrice,
        leverage,
        direction,
        asset,
        marginType,
        ...(positionSize !== undefined && { positionSize }),
        ...(providerId !== undefined && { providerId }),
      },
    }),
    [
      contextKey,
      entryPrice,
      leverage,
      direction,
      asset,
      marginType,
      positionSize,
      providerId,
    ],
  );
  const [result, setResult] = useState<{
    request: typeof request;
    price?: string;
    error: string | null;
  }>();
  const canEstimate =
    !!asset &&
    Number.isFinite(entryPrice) &&
    entryPrice > 0 &&
    Number.isFinite(leverage) &&
    leverage >= 1;

  useEffect(() => {
    if (!canEstimate) return;

    let current = true;
    const updateEstimate = async () => {
      try {
        const { params: requested } = request;
        const price = await calculateLiquidationPrice(requested);
        if (current) setResult({ request, price, error: null });
      } catch (err) {
        if (!current) return;
        DevLogger.log('Error calculating liquidation price:', err);
        setResult({
          request,
          error:
            err instanceof Error
              ? err.message
              : 'Failed to calculate liquidation price',
        });
      }
    };
    const timeout = setTimeout(() => {
      void updateEstimate();
    }, debounceMs);
    return () => {
      current = false;
      clearTimeout(timeout);
    };
  }, [request, canEstimate, calculateLiquidationPrice, debounceMs]);

  const currentResult =
    canEstimate && result?.request === request ? result : undefined;
  // While the draft only reprices, keep its last quote instead of flashing a
  // placeholder; a quote for another account, market, venue, side, leverage or
  // size never shows.
  const lastResult =
    canEstimate &&
    result !== undefined &&
    result.request.contextKey === contextKey &&
    result.request.params.asset === asset &&
    result.request.params.providerId === providerId &&
    result.request.params.direction === direction &&
    result.request.params.marginType === marginType &&
    result.request.params.leverage === leverage &&
    result.request.params.positionSize === positionSize
      ? result
      : undefined;
  const shownResult = currentResult ?? lastResult;
  return {
    liquidationPrice: shownResult?.price,
    isCalculating: canEstimate && currentResult === undefined,
    error: currentResult?.error ?? null,
  };
};
