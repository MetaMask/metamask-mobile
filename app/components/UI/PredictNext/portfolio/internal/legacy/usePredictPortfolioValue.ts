import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import type { RootState } from '../../../../../../reducers';
import { usePredictEdgeBlocked } from '../../../../Predict/hooks/usePredictEdgeBlocked';
import { usePredictPortfolio } from '../../../../Predict/hooks/usePredictPortfolio';
import { isPolymarketEdgeBlockedError } from '../../../../Predict/providers/polymarket/edgeBlock';
import type { PredictPortfolioValue } from '../../types';

const LOADING: PredictPortfolioValue = { status: 'loading' };
const ERROR: PredictPortfolioValue = { status: 'error' };
const UNAVAILABLE: PredictPortfolioValue = { status: 'unavailable' };

/**
 * Null-safe eligibility status read. Callers render this hook even when the
 * legacy `PredictController` state is absent (for example in partial test or
 * restored states), so it must not assume `state` or the slice exists.
 *
 * @param state - Redux root state.
 * @returns The eligibility status, if known.
 */
const selectPredictEligibilityStatus = (
  state: RootState | undefined,
): string | undefined =>
  state?.engine?.backgroundState?.PredictController?.eligibility?.status;

/**
 * The legacy branch: today's `usePredictPortfolio().portfolioValue`, with
 * its loading and error states. An error wins over loading, as it always has.
 *
 * Region restriction lives here rather than in callers so next Venues (Kalshi)
 * are unaffected by Polymarket's geoblock state:
 * - A region-restricted user with a $0 balance returns `unavailable` (hidden on
 * Homepage and skipped by `useNonTokenContribution`), while any held balance
 * stays `ready` because funds are never hidden.
 * - While Polymarket's edge blocks requests (`isEdgeBlocked`), positions
 * errors are ignored so an on-chain balance can still surface, and a failed
 * balance read returns `unavailable` instead of an error row.
 * - Outside an edge block, both balance and positions errors return `error`.
 */
export const usePredictPortfolioValue = ({
  enabled,
}: {
  enabled: boolean;
}): PredictPortfolioValue => {
  const { portfolioValue, isLoading, balanceError, error } =
    usePredictPortfolio({
      enabled,
      // The Homepage Predictions section owns the live-price subscription and
      // updates the shared positions query cache this value is read from.
      livePriceUpdates: false,
    });
  const isEdgeBlocked = usePredictEdgeBlocked();
  const eligibilityStatus = useSelector(selectPredictEligibilityStatus);
  // A cached PolymarketEdgeBlockedError can outlive the 15-minute latch until
  // positions refetch, so classify it as edge-blocked even after !isEdgeBlocked.
  const isEdgeBlockedBalanceError =
    Boolean(balanceError) &&
    (isEdgeBlocked || isPolymarketEdgeBlockedError(balanceError));
  const isEdgeBlockedPositionsError =
    Boolean(error) && (isEdgeBlocked || isPolymarketEdgeBlockedError(error));
  const isRegionRestricted =
    isEdgeBlocked ||
    eligibilityStatus === 'ineligible' ||
    isEdgeBlockedBalanceError ||
    isEdgeBlockedPositionsError;

  return useMemo(() => {
    if (balanceError) {
      return isEdgeBlockedBalanceError ? UNAVAILABLE : ERROR;
    }
    if (error && !isEdgeBlockedPositionsError) {
      return ERROR;
    }
    if (isLoading) return LOADING;
    if (enabled && isRegionRestricted && portfolioValue === 0) {
      return UNAVAILABLE;
    }
    return { status: 'ready', valueUsd: portfolioValue };
  }, [
    balanceError,
    enabled,
    error,
    isEdgeBlockedBalanceError,
    isEdgeBlockedPositionsError,
    isLoading,
    isRegionRestricted,
    portfolioValue,
  ]);
};
