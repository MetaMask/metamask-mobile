import { NumberFormatPresets } from '@metamask/client-utils';
import { formatPriceWithSubscriptNotation } from '../../../../util/number/subscriptNotation';
import { getFormatters } from '../../../hooks/useFormatters';
import { formatCompactCurrency } from '../../Trending/components/TrendingTokenRowItem/utils';

/**
 * Formatters for the Token Details V1 stat bar, in the app language.
 *
 * Every one returns `null` rather than a placeholder string when its input is
 * missing, so the bar renders `STAT_EMPTY_VALUE` for that cell alone. A stat
 * that cannot be computed must never read as a real value — `0%` for an
 * unknown tax would claim the token is fee-free.
 */

const isUsableNumber = (value: number | null | undefined): value is number =>
  value != null && Number.isFinite(value);

/**
 * Compact magnitude without a currency symbol.
 *
 * @example formatCompactNumber(12_400_000) // '12.4M'
 * @example formatCompactNumber(560_000) // '560K'
 */
export const formatCompactNumber = (
  value: number | null | undefined,
): string | null => {
  if (!isUsableNumber(value)) {
    return null;
  }

  return getFormatters().formatNumber(
    value,
    Math.abs(value) < 1e3
      ? { maximumFractionDigits: 0 }
      : NumberFormatPresets.compact,
  );
};

/**
 * Compact currency amount in the user's selected currency.
 *
 * @example formatCompactFiat(12_400_000, 'USD') // '$12.4M'
 * @example formatCompactFiat(532.5, 'USD') // '$532.50'
 */
export const formatCompactFiat = (
  value: number | null | undefined,
  currencyCode: string,
): string | null =>
  isUsableNumber(value) ? formatCompactCurrency(value, currencyCode) : null;

/**
 * A single price, formatted exactly like the Token Details price header.
 *
 * Both surfaces run through `formatPriceWithSubscriptNotation` on purpose: the
 * header and the 24h high/low must not disagree on how many decimals a
 * sub-unit price gets (ASSETS-4239). That means subscript notation for tokens
 * with four or more leading zeros, up to four decimals below 1, and two at or
 * above it.
 *
 * @example formatPrice(0.04312, 'USD') // '$0.0431'
 * @example formatPrice(0.00000614, 'USD') // '$0.0₅614'
 */
export const formatPrice = (
  value: number | null | undefined,
  currencyCode: string,
): string | null => {
  if (!isUsableNumber(value)) {
    return null;
  }

  return formatPriceWithSubscriptNotation(value, currencyCode);
};

/**
 * 24h high and low as one cell. Needs both: a range missing an end is not a
 * range, and padding the gap with a dash inside the value would read as data.
 */
export const formatPriceRange = (
  high: number | null | undefined,
  low: number | null | undefined,
  currencyCode: string,
): string | null => {
  const formattedHigh = formatPrice(high, currencyCode);
  const formattedLow = formatPrice(low, currencyCode);

  if (formattedHigh == null || formattedLow == null) {
    return null;
  }

  return `${formattedHigh} / ${formattedLow}`;
};

/**
 * Percentage with a fixed number of decimals.
 *
 * @example formatPercent(18.42, 1) // '18.4%'
 */
export const formatPercent = (
  value: number | null | undefined,
  decimals: number,
): string | null => {
  if (!isUsableNumber(value)) {
    return null;
  }
  return getFormatters().formatNumber(value / 100, {
    style: 'percent',
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
};

const FEE_FORMAT: Intl.NumberFormatOptions = {
  style: 'percent',
  maximumFractionDigits: 1,
};

/**
 * Trims a fee to the shortest honest form: whole percentages lose the decimal
 * so a fee-free token reads `0%` rather than `0.0%`. A fee too small to show
 * reads `<0.1%`, since `0%` would claim there is none.
 */
const formatFee = (value: number): string => {
  const { formatNumber } = getFormatters();
  if (value > 0 && value < 0.05) {
    return `<${formatNumber(0.001, FEE_FORMAT)}`;
  }
  return formatNumber(value / 100, FEE_FORMAT);
};

/**
 * Buy and sell tax as one cell.
 *
 * A null `sell` means the API could not determine it, which is not the same as
 * zero, so the whole cell falls back rather than implying a one-sided fee.
 */
export const formatTaxPair = (
  buy: number | null | undefined,
  sell: number | null | undefined,
): string | null => {
  if (!isUsableNumber(buy) || !isUsableNumber(sell)) {
    return null;
  }
  return `${formatFee(buy)} / ${formatFee(sell)}`;
};
