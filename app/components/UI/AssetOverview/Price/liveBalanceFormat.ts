import { getFormatters } from '../../../hooks/useFormatters';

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

  const formatted = getFormatters().formatCurrency(
    balanceAmount * unitPrice,
    currency,
    { minThreshold: true, currencyDisplay: 'narrowSymbol' },
  );

  return formatted === '' ? undefined : formatted;
}

/**
 * Signed percent change in the app language, e.g. `+1.20%`, `-2.34%`,
 * `+0.00%` or `+<0.01%`. Takes a percent (`1.2`), not a ratio.
 */
export function formatSignedPercent(percent: number, locale?: string): string {
  // -0 would render as "-0.00%"; `|| 0` would also turn NaN into 0.
  const ratio = percent === 0 ? 0 : percent / 100;
  return getFormatters(locale).formatPercentWithMinThreshold(ratio, {
    signDisplay: 'always',
  });
}
