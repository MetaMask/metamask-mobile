import type { PredictDecimal } from '../../../types';
import { formatCents } from './formatPriceCents';
import { parseAskPrice } from './parseAskPrice';

export const formatAskPrice = (
  askPrice?: PredictDecimal,
): string | undefined => {
  const price = parseAskPrice(askPrice);
  return price === undefined ? undefined : formatCents(price);
};
