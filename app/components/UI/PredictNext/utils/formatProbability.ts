import BigNumber from 'bignumber.js';
import type { PredictDecimal } from '../types';

export const roundProbabilityToWhole = (
  value: PredictDecimal | number,
): string =>
  new BigNumber(value)
    .shiftedBy(2)
    .integerValue(BigNumber.ROUND_HALF_UP)
    .toFixed();
