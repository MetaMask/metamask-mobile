import type { BigNumber } from 'bignumber.js';
import { parsePredictDecimal } from '../shared/formatting';

const formatUsd = (value: BigNumber, decimals: number): string =>
  new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value.toNumber());

/**
 * An index price as USD with the window's own decimals, or `undefined` when
 * the value is missing or not a number.
 */
export const formatWindowPrice = (
  value: string | null | undefined,
  decimals: number,
): string | undefined => {
  const price = parsePredictDecimal(value ?? undefined);
  return price ? formatUsd(price, decimals) : undefined;
};

export type WindowPriceDirection = 'up' | 'down' | 'flat';

export interface WindowPriceDelta {
  direction: WindowPriceDirection;
  /** The gap as USD without a sign, with the window's decimals. */
  label: string;
}

/**
 * The gap between the live price and the price to beat. `undefined` while
 * either is missing: a window with no price to beat has no delta.
 */
export const getWindowPriceDelta = (
  current: string | undefined,
  priceToBeat: string | null | undefined,
  decimals: number,
): WindowPriceDelta | undefined => {
  const live = parsePredictDecimal(current);
  const target = parsePredictDecimal(priceToBeat ?? undefined);
  if (!live || !target) {
    return undefined;
  }

  const gap = live.minus(target);
  let direction: WindowPriceDirection = 'flat';
  if (gap.gt(0)) {
    direction = 'up';
  } else if (gap.lt(0)) {
    direction = 'down';
  }
  return { direction, label: formatUsd(gap.abs(), decimals) };
};
