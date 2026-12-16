import BigNumber from 'bignumber.js';
import { strings } from '../../../../../../../locales/i18n';
import type {
  PredictAmount,
  PredictEntityId,
  PredictOutcomeSide,
  PredictPosition,
  PredictVenueId,
} from '../../../types';
import { formatSharesAmount } from '../../../utils/formatShares';

/** The Outcome side opposite the given binary side. */
export const oppositeOutcomeSide = (
  side: PredictOutcomeSide,
): PredictOutcomeSide => (side === 'yes' ? 'no' : 'yes');

interface OppositePositionIdentity {
  venueId: PredictVenueId;
  marketId: PredictEntityId;
  /** The side being bought. */
  side: PredictOutcomeSide;
}

/** The Predict User's open Position on the opposite side of `side` in the
 * same Market, if they hold one. A resolved or same-side Position is not
 * held against the Order. */
export const findOppositeOpenPosition = (
  positions: readonly PredictPosition[],
  { venueId, marketId, side }: OppositePositionIdentity,
): PredictPosition | undefined => {
  const heldSide = oppositeOutcomeSide(side);
  return positions.find(
    (position) =>
      position.venueId === venueId &&
      position.marketId === marketId &&
      position.status === 'open' &&
      position.side === heldSide,
  );
};

export interface OppositePositionNoteParams {
  /** The held opposite-side Position's exact share count. */
  heldShares: PredictAmount;
  /** The entered Order's share count, from its Preview. */
  orderShares: BigNumber.Value;
  /** The held Outcome's label, for example "Down". */
  heldSideLabel: string;
  /** The bought Outcome's label, for example "Up". */
  boughtSideLabel: string;
}

const formatShares = (value: BigNumber): string =>
  formatSharesAmount(value.toFixed());

/**
 * The buy sheet's note for an Order on the opposite side of a held Position:
 * Kalshi keeps one Position per Market, so buying the other side sells the
 * held shares first. Returns undefined unless both counts are positive.
 */
export const getOppositePositionNote = ({
  heldShares,
  orderShares,
  heldSideLabel,
  boughtSideLabel,
}: OppositePositionNoteParams): string | undefined => {
  const held = new BigNumber(heldShares);
  const order = new BigNumber(orderShares);
  if (
    !held.isFinite() ||
    !held.isGreaterThan(0) ||
    !order.isFinite() ||
    !order.isGreaterThan(0)
  ) {
    return undefined;
  }
  const heldText = formatShares(held);
  const soldText = formatShares(order);
  const heldIsOne = held.isEqualTo(1);

  if (order.isLessThan(held)) {
    const remaining = held.minus(order);
    const params = {
      sold: soldText,
      held: heldText,
      remaining: formatShares(remaining),
      heldSide: heldSideLabel,
    };
    if (heldIsOne) {
      return strings(
        'predict_next.order_preview.opposite_position.reduces_held_one',
        params,
      );
    }
    if (remaining.isEqualTo(1)) {
      return strings(
        'predict_next.order_preview.opposite_position.reduces_remaining_one',
        params,
      );
    }
    return strings(
      'predict_next.order_preview.opposite_position.reduces_other',
      params,
    );
  }

  if (order.isEqualTo(held)) {
    const params = { held: heldText, heldSide: heldSideLabel };
    return strings(
      heldIsOne
        ? 'predict_next.order_preview.opposite_position.closes_one'
        : 'predict_next.order_preview.opposite_position.closes_other',
      params,
    );
  }

  const remaining = order.minus(held);
  const params = {
    held: heldText,
    remaining: formatShares(remaining),
    heldSide: heldSideLabel,
    boughtSide: boughtSideLabel,
  };
  if (heldIsOne && remaining.isEqualTo(1)) {
    return strings(
      'predict_next.order_preview.opposite_position.flips_both_one',
      params,
    );
  }
  if (heldIsOne) {
    return strings(
      'predict_next.order_preview.opposite_position.flips_held_one',
      params,
    );
  }
  if (remaining.isEqualTo(1)) {
    return strings(
      'predict_next.order_preview.opposite_position.flips_remaining_one',
      params,
    );
  }
  return strings(
    'predict_next.order_preview.opposite_position.flips_other',
    params,
  );
};
