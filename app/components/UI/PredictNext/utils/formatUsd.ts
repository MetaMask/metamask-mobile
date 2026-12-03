import BigNumber from 'bignumber.js';
import { getFormatters } from '../../../hooks/useFormatters';

/** Formats a canonical signed amount as USD in the app language, rounded half
 * up to `decimals`: '1250.45' → '$1,250.45', '-1.2' → '-$1.20' (German '-1,20 $').
 * Returns '—' for a value that is not a finite number. */
export const formatUsd = (value: BigNumber.Value, decimals = 2): string => {
  const parsed = new BigNumber(value);
  if (!parsed.isFinite()) {
    return '—';
  }
  const amount = parsed.decimalPlaces(decimals, BigNumber.ROUND_HALF_UP);
  // BigNumber does the rounding; the number only carries the rounded value to Intl.
  return getFormatters().formatCurrency(
    amount.isZero() ? 0 : amount.toNumber(),
    'USD',
    { minimumFractionDigits: decimals, maximumFractionDigits: decimals },
  );
};

/** Formats a fee like {@link formatUsd}, but a fee under a cent shows as
 * '<$0.01' instead of rounding to '$0.00' or '$0.01'. */
export const formatFeeUsd = (value: BigNumber.Value): string => {
  const amount = new BigNumber(value);
  return amount.gt(0) && amount.lt(0.01)
    ? getFormatters().formatCurrencyWithMinThreshold(amount.toNumber(), 'USD')
    : formatUsd(value);
};
