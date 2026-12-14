import { PredictPositionStatus, type PredictPosition } from '../types';

/**
 * Whether a resolved position has something for the user to claim.
 *
 * Claim CTAs key off resolution status only. `WON` and `REDEEMABLE` are the
 * statuses with value left to redeem (wins, pushes, partial payouts); `LOST`
 * is redeemable on-chain but pays nothing, and `OPEN` is not resolved yet.
 * Value and P&L gating live in the provider's status classifier so every
 * surface (positions header, cards, market details, activity) agrees.
 */
export const isActionableClaimablePosition = (
  position: Pick<PredictPosition, 'status'>,
): boolean =>
  position.status === PredictPositionStatus.WON ||
  position.status === PredictPositionStatus.REDEEMABLE;

/**
 * Aggregate unrealized P&L across open positions: amount is
 * `Σ(currentValue - initialValue)` and percent is `amount / Σ initialValue`.
 * Percent is undefined when the total cost basis is not positive. Fees are not
 * part of the calculation.
 */
export const getOpenPositionsPnl = (
  positions: Pick<PredictPosition, 'currentValue' | 'initialValue'>[],
): { amount: number; percent?: number } => {
  const totals = positions.reduce(
    (acc, position) => ({
      currentValue: acc.currentValue + position.currentValue,
      initialValue: acc.initialValue + position.initialValue,
    }),
    { currentValue: 0, initialValue: 0 },
  );
  const amount = totals.currentValue - totals.initialValue;

  return {
    amount,
    percent:
      totals.initialValue > 0
        ? (amount / totals.initialValue) * 100
        : undefined,
  };
};
