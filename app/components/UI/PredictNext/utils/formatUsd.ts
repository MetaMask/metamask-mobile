import BigNumber from 'bignumber.js';
import { getFormatters } from '../../../hooks/useFormatters';

/** Formats a canonical signed amount as USD in the app language, rounded half
 * up to `decimals`: '1250.45' → '$1,250.45', '-1.2' → '-$1.20' (German '-1,20 $'). */
export const formatUsd = (value: BigNumber.Value, decimals = 2): string => {
  const amount = new BigNumber(value).decimalPlaces(
    decimals,
    BigNumber.ROUND_HALF_UP,
  );
  // BigNumber does the rounding; the number only carries the rounded value to Intl.
  return getFormatters().formatCurrency(
    amount.isZero() ? 0 : amount.toNumber(),
    'USD',
    { minimumFractionDigits: decimals, maximumFractionDigits: decimals },
  );
};
