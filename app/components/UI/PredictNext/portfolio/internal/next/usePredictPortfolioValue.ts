import { useEffect, useMemo, useRef } from 'react';
import { useSelector } from 'react-redux';
import { useVenueCapabilities } from '../../../capabilities';
import { PredictError, PredictErrorCode } from '../../../errors';
import { usePortfolioSummary } from '../../../hooks/usePortfolioSummary';
import type { PredictVenueId } from '../../../types';
import { evaluateVenueRestrictions } from '../../../venueRestrictions/evaluateVenueRestrictions';
import { selectPredictUserLocation } from '../../../venueRestrictions/predictUserLocation';
import {
  projectPortfolioSummary,
  type PortfolioSummaryState,
} from '../../portfolioSummaryState';
import type { PredictPortfolioValue } from '../../types';
import { useWalletHomePortfolioAccess } from '../../useWalletHomePortfolioAccess';

const LOADING: PredictPortfolioValue = { status: 'loading' };
const ERROR: PredictPortfolioValue = { status: 'error' };
const UNAVAILABLE: PredictPortfolioValue = { status: 'unavailable' };

/** Keys the disabled Summary read while no next Venue is active. It never
 * fetches: `enabled` is false whenever this key is used. */
const NO_NEXT_VENUE = 'no-next-venue' as PredictVenueId;

/**
 * The only producer of the next branch's value. Its one numeric input is
 * the Summary's `totalValue`, which the portfolio parser has already checked
 * equals `availableBalance + positionsValue + claimableValue`. A partial Summary
 * (`complete: false`) still counts: its total is a lower bound the contract
 * tells BalanceBreakdown to include.
 */
export const portfolioValueFromSummary = (
  state: PortfolioSummaryState,
): PredictPortfolioValue => {
  if (state.status === 'loading') return LOADING;
  if (state.status === 'error') return ERROR;
  const valueUsd = Number(state.summary.totalValue);
  return Number.isFinite(valueUsd) ? { status: 'ready', valueUsd } : ERROR;
};

/**
 * A restriction can prevent refreshing a real balance. Only in that case
 * keep a known positive Summary rather than warning about stale data.
 */
export const usePredictPortfolioValue = ({
  venueId,
}: {
  /** The active next Venue; absent while another branch is active. */
  venueId?: PredictVenueId;
}): PredictPortfolioValue => {
  const { enabled, checking, canUseCachedSummary, recheckRefusal } =
    useWalletHomePortfolioAccess(venueId);
  const venue = venueId ?? NO_NEXT_VENUE;
  const { data, isError, error } = usePortfolioSummary(venue, { enabled });
  const code = error instanceof PredictError ? error.code : undefined;
  const refused = code === PredictErrorCode.VENUE_ACCOUNT_NOT_ENABLED;
  const handledRefusal = useRef<Error | null>(null);
  useEffect(() => {
    if (!refused) {
      handledRefusal.current = null;
      return;
    }
    if (!enabled || handledRefusal.current === error) return;
    // One account recheck per refused Summary read. Rechecking changes the
    // callback, but the same refusal must not clear a confirmed account again.
    handledRefusal.current = error;
    recheckRefusal();
  }, [enabled, error, recheckRefusal, refused]);

  const location = useSelector(selectPredictUserLocation);
  const denied = refused || code === PredictErrorCode.GEO_BLOCKED;
  const capabilities = useVenueCapabilities(
    enabled && isError && !denied && location ? venue : NO_NEXT_VENUE,
  );
  const restricted =
    denied ||
    (capabilities.status === 'ready' &&
      evaluateVenueRestrictions(capabilities.descriptor.restrictions, location)
        .status === 'blocked');
  return useMemo(() => {
    if (!venueId) return LOADING;
    if (!enabled) {
      if (checking) return LOADING;
      if (!canUseCachedSummary) return UNAVAILABLE;
      const cached = portfolioValueFromSummary(
        projectPortfolioSummary({ data, isError }, venueId),
      );
      return cached.status === 'ready' && cached.valueUsd > 0
        ? cached
        : UNAVAILABLE;
    }
    if (isError && (checking || capabilities.status === 'loading'))
      return LOADING;
    const value = portfolioValueFromSummary(
      projectPortfolioSummary(
        { data, isError: isError && !restricted },
        venueId,
      ),
    );
    if (restricted && !(value.status === 'ready' && value.valueUsd > 0))
      return UNAVAILABLE;
    return value;
  }, [
    venueId,
    enabled,
    checking,
    canUseCachedSummary,
    isError,
    data,
    restricted,
    capabilities.status,
  ]);
};
