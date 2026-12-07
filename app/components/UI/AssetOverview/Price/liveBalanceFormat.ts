import {
  getFormatters,
  getLocaleLanguageCode,
} from '../../../hooks/useFormatters';
import { formatWithThreshold } from '../../../../util/assets';

const FIAT_DISPLAY_THRESHOLD = 0.01;

/**
 * Fiat value of a token amount at a unit price, formatted the same way as
 * the polled `balanceFiat` string.
 */
export function formatBalanceAtPrice(
  balanceAmount: number | undefined,
  unitPrice: number | undefined,
  currency: string | undefined,
): string | undefined {
  if (
    balanceAmount === undefined ||
    !Number.isFinite(balanceAmount) ||
    unitPrice === undefined ||
    !Number.isFinite(unitPrice) ||
    unitPrice <= 0 ||
    !currency
  ) {
    return undefined;
  }

  const formatted = formatWithThreshold(
    balanceAmount * unitPrice,
    FIAT_DISPLAY_THRESHOLD,
    getLocaleLanguageCode(),
    { style: 'currency', currency },
  );

  return formatted === '' ? undefined : formatted;
}

/**
 * Signed percent change in the app language, e.g. `+1.20%`, `-2.34%`,
 * `+0.00%` or `+<0.01%`. Takes a percent (`1.2`), not a ratio.
 */
export function formatSignedPercent(percent: number): string {
  return getFormatters().formatPercentWithMinThreshold(percent / 100, {
    signDisplay: 'always',
  });
}
