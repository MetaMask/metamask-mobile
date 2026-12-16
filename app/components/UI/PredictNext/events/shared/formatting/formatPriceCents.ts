import BigNumber from 'bignumber.js';
import type { PredictDecimal } from '../../../types';
import { parsePredictDecimal } from './parsePredictDecimal';

/** Formats an already-parsed per-share price in cents, with open bounds. */
export const formatCents = (price: BigNumber): string => {
  const cents = price.times('100');

  if (cents.gt(0) && cents.lt(1)) {
    return '<1¢';
  }
  if (cents.gt(99) && cents.lt(100)) {
    return '>99¢';
  }

  return `${cents.integerValue(BigNumber.ROUND_HALF_UP).toFixed(0)}¢`;
};

/**
 * Formats a per-share execution price in cents. Unlike an Ask Price, exact 1
 * is a real fill price rather than an empty-book sentinel.
 */
export const formatPriceCents = (
  price?: PredictDecimal,
): string | undefined => {
  const value = parsePredictDecimal(price);

  if (value === undefined || value.lt(0) || value.gt(1)) {
    return undefined;
  }

  return formatCents(value);
};
