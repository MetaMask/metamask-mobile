import type { PredictDecimal } from '../../../types';
import { parseAskPrice } from './parseAskPrice';

export const getAskPricePercent = (
  askPrice?: PredictDecimal,
): number | undefined => {
  const value = parseAskPrice(askPrice);

  return value === undefined ? undefined : value.times(100).toNumber();
};
