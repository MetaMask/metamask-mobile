import BigNumber from 'bignumber.js';
import { formatPercent } from '../events/shared/formatting';
import type { PredictDecimal } from '../types';

/** A probability in [0, 1] as a whole percent, keeping open-market bounds. */
export const formatProbabilityPercent = (
  value: PredictDecimal | number,
): string => {
  const percent = new BigNumber(value).shiftedBy(2).toNumber();
  return formatPercent(percent) ?? '–';
};
