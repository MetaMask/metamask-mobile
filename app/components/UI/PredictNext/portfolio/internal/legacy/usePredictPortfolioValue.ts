import { useMemo } from 'react';
import { usePredictPortfolio } from '../../../../Predict/hooks/usePredictPortfolio';
import { isPolymarketEdgeBlockedError } from '../../../../Predict/providers/polymarket/edgeBlock';
import type { PredictPortfolioValue } from '../../types';

const LOADING: PredictPortfolioValue = { status: 'loading' };
const ERROR: PredictPortfolioValue = { status: 'error' };

/**
 * The legacy branch: today's `usePredictPortfolio().portfolioValue`, with
 * its loading and error states, passed through unchanged. An error wins over
 * loading, as it always has.
 *
 * `portfolioValue` already degrades a failed positions read to zero rather than
 * failing, so a value it reports can understate the holdings. When the positions
 * themselves could not be read the value is reported as `partial`, so a caller
 * shows the balance instead of discarding it. The exception is an edge block:
 * positions are unreadable for as long as the region is blocked, so that case
 * reports `ready`. `error` covers the balance read only; the positions errors
 * are read from the same model, so this adds no request and no extra query
 * observer.
 */
export const usePredictPortfolioValue = ({
  enabled,
}: {
  enabled: boolean;
}): PredictPortfolioValue => {
  const {
    portfolioValue,
    isLoading,
    error,
    openPositionsError,
    claimablePositionsError,
  } = usePredictPortfolio({
    enabled,
    // The Homepage Predictions section owns the live-price subscription and
    // updates the shared positions query cache this value is read from.
    livePriceUpdates: false,
  });

  return useMemo(() => {
    if (error) return ERROR;
    if (isLoading) return LOADING;
    // An edge block means the positions can never be read in this region, so
    // they are not a gap in an otherwise complete total. Only a positions read
    // that failed for another reason makes the value partial.
    const hasUnreadPositions = [
      openPositionsError,
      claimablePositionsError,
    ].some(
      (positionsError) =>
        positionsError !== null &&
        !isPolymarketEdgeBlockedError(positionsError),
    );
    return hasUnreadPositions
      ? { status: 'partial', valueUsd: portfolioValue }
      : { status: 'ready', valueUsd: portfolioValue };
  }, [
    claimablePositionsError,
    error,
    isLoading,
    openPositionsError,
    portfolioValue,
  ]);
};
