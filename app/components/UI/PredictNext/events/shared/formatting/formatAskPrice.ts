import BigNumber from 'bignumber.js';
import type { PredictDecimal } from '../../../types';
import { parseAskPrice } from './parseAskPrice';

export const formatAskPrice = (
  askPrice?: PredictDecimal,
): string | undefined => {
  const price = parseAskPrice(askPrice);

  if (price === undefined) {
    return undefined;
  }

  const cents = price.times('100');

  if (cents.gt(0) && cents.lt(1)) {
    return '<1¢';
  }
  if (cents.gt(99) && cents.lt(100)) {
    return '>99¢';
  }

  return `${cents.integerValue(BigNumber.ROUND_HALF_UP).toFixed(0)}¢`;
};
