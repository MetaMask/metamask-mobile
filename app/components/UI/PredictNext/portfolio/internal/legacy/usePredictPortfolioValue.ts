import { useMemo } from 'react';
import { usePredictPortfolio } from '../../../../Predict/hooks/usePredictPortfolio';
import type { PredictPortfolioValue } from '../../types';

const LOADING: PredictPortfolioValue = { status: 'loading' };
const ERROR: PredictPortfolioValue = { status: 'error' };

/**
 * The legacy branch: today's `usePredictPortfolio().portfolioValue`, with
 * its loading and error states. An error wins over loading, as it always has.
 *
 * Uses `balanceError` rather than `error` (which includes positions failures)
 * because `portfolioValue` degrades missing positions to zero and a blocked or
 * unavailable positions read must not discard a loaded on-chain balance.
 * Matches `internal/next/usePredictPortfolioValue`, which also surfaces a
 * lower-bound subtotal as `ready`.
 */
export const usePredictPortfolioValue = ({
  enabled,
}: {
  enabled: boolean;
}): PredictPortfolioValue => {
  const { portfolioValue, isLoading, balanceError } = usePredictPortfolio({
    enabled,
    // The Homepage Predictions section owns the live-price subscription and
    // updates the shared positions query cache this value is read from.
    livePriceUpdates: false,
  });

  return useMemo(() => {
    if (balanceError) return ERROR;
    if (isLoading) return LOADING;
    return { status: 'ready', valueUsd: portfolioValue };
  }, [balanceError, isLoading, portfolioValue]);
};
