import type { PredictDecimal } from '../../../types';
import { formatPercent } from './formatPercent';
import { getAskPricePercent } from './getAskPricePercent';

export const formatAskPricePercent = (
  askPrice?: PredictDecimal,
): string | undefined => formatPercent(getAskPricePercent(askPrice));
