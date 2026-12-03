import { useMemo } from 'react';
import {
  usePredictAvailability,
  usePredictPortfolioValue,
  usePredictRegionRestriction,
} from '../../../../../UI/PredictNext';
import type { BalanceSlice, FiatConverter, SliceStatus } from '../../types';

/**
 * Predict's share of the balance breakdown. A value we do not have is never
 * shown as zero: a `ready` portfolio value without a finite amount, or one
 * that cannot be converted to the user's currency, is an error, and an
 * `unavailable` one leaves the slice ineligible.
 *
 * Region restriction never hides funds. A restricted user with nothing to show
 * gets no row (`ineligible`); any balance is still shown, including for a user
 * whose Polymarket edge rejects requests, because the balance itself is read
 * from the chain.
 *
 * When Polymarket's edge blocks requests (`isEdgeBlocked`), a failed read is
 * expected rather than actionable, so the slice becomes `ineligible` instead of
 * an error row. Non-edge-block balance errors remain `error`.
 */
export function usePredictSlice(toUserCurrency: FiatConverter): BalanceSlice {
  const isAvailable = usePredictAvailability();
  const { status: valueStatus, valueUsd } = usePredictPortfolioValue();
  const { isEdgeBlocked, isIneligible } = usePredictRegionRestriction();
  const isRegionRestricted = isEdgeBlocked || isIneligible;
  const { status, valueFiat } = useMemo((): {
    status: SliceStatus;
    valueFiat: number;
  } => {
    if (!isAvailable || valueStatus === 'unavailable') {
      return { status: 'ineligible', valueFiat: 0 };
    }
    // A failed read when Polymarket's edge blocks the network is expected, not
    // an actionable error: hide the row instead of showing an error state.
    if (valueStatus === 'error' && isEdgeBlocked) {
      return { status: 'ineligible', valueFiat: 0 };
    }
    if (valueStatus !== 'ready') {
      return { status: valueStatus, valueFiat: 0 };
    }
    const converted =
      typeof valueUsd === 'number' && Number.isFinite(valueUsd)
        ? toUserCurrency(valueUsd)
        : undefined;
    if (converted === undefined || !Number.isFinite(converted)) {
      return { status: 'error', valueFiat: 0 };
    }
    if (isRegionRestricted && converted === 0) {
      return { status: 'ineligible', valueFiat: 0 };
    }
    return {
      status: 'ready',
      valueFiat: converted,
    };
  }, [
    isAvailable,
    isEdgeBlocked,
    isRegionRestricted,
    toUserCurrency,
    valueStatus,
    valueUsd,
  ]);

  return useMemo(
    () => ({
      key: 'predict' as const,
      // Only an empty slice is hidden. A restricted user with a balance keeps
      // the row, because the money is real.
      isVisible: status !== 'ineligible',
      valueFiat,
      status,
    }),
    [status, valueFiat],
  );
}
