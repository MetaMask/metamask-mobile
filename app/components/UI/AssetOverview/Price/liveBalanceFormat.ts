import { getLocaleLanguageCode } from '../../../hooks/useFormatters';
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

/** Signed percent matching the balance row, e.g. `+1.20%` or `-2.34%`. */
export function formatSignedPercent(percent: number): string {
  return `${percent >= 0 ? '+' : ''}${percent.toFixed(2)}%`;
}
