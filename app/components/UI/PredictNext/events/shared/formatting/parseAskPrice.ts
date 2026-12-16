import type { BigNumber } from 'bignumber.js';
import type { PredictDecimal } from '../../../types';
import { parsePredictDecimal } from './parsePredictDecimal';

/**
 * Parse an Ask Price. Missing, negative and values at or above 1 are
 * `undefined`: Kalshi reports an empty book as a 1 ask, which is never shown
 * or ordered as a quote.
 */
export const parseAskPrice = (
  askPrice?: PredictDecimal,
): BigNumber | undefined => {
  const value = parsePredictDecimal(askPrice);

  if (value === undefined || value.lt(0) || value.gte(1)) {
    return undefined;
  }

  return value;
};
