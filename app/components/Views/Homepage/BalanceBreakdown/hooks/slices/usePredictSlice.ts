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
 * from the chain. The homepage renders a row only for a non-zero value, so an
 * empty slice and a hidden one look the same there.
 *
 * A region-restricted user also never gets an error row: in a blocked region a
 * failing Polymarket read is the region's answer, not something the user can
 * act on.
 *
 * A `partial` value (part of the portfolio could not be read) is shown as
 * `partial`, the same degraded state a partial Perps total uses.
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
    // A failed read in a region Polymarket blocks is expected, not an error:
    // there is no value to show, so the slice is just empty.
    if (valueStatus === 'error' && isRegionRestricted) {
      return { status: 'ineligible', valueFiat: 0 };
    }
    if (valueStatus !== 'ready' && valueStatus !== 'partial') {
      return { status: valueStatus, valueFiat: 0 };
    }
    const converted =
      typeof valueUsd === 'number' && Number.isFinite(valueUsd)
        ? toUserCurrency(valueUsd)
        : undefined;
    if (converted === undefined || !Number.isFinite(converted)) {
      return { status: 'error', valueFiat: 0 };
    }
    // Nothing to show. Not an error, whether or not the region is restricted;
    // the homepage renders no row for a zero value either way.
    if (converted === 0) {
      return { status: 'ineligible', valueFiat: 0 };
    }
    return {
      status: valueStatus === 'partial' ? 'partial' : 'ready',
      valueFiat: converted,
    };
  }, [isAvailable, isRegionRestricted, toUserCurrency, valueStatus, valueUsd]);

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
