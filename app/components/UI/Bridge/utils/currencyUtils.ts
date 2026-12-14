import { BigNumber } from 'bignumber.js';
import { getFormatters } from '../../../hooks/useFormatters';
import { FIAT_INPUT_DECIMALS } from './sourceAmountInputMode';

const FIAT_PRICE_SIGNIFICANT_DIGITS = 4;
const TOKEN_AMOUNT_DECIMALS = 8;
const TOKEN_AMOUNT_SIGNIFICANT_DIGITS = 8;
// The highest `maximumSignificantDigits` Intl accepts.
const MAX_SIGNIFICANT_DIGITS = 21;
const MISSING_VALUE = '--';

/**
 * Returns the decimal places needed to preserve four significant digits for
 * sub-unit fiat prices while keeping standard fiat values at two decimals.
 */
export function getFiatPriceDecimals(
  price: BigNumber.Value | undefined,
): number {
  const value = new BigNumber(price ?? NaN);
  if (!value.isFinite() || value.lte(0) || value.gte(1) || value.e === null) {
    return FIAT_INPUT_DECIMALS;
  }

  return FIAT_PRICE_SIGNIFICANT_DIGITS - 1 - value.e;
}

function formatTokenAmountWithRounding(
  amount: number | string,
  roundingMode: BigNumber.RoundingMode,
): string {
  const numAmount = typeof amount === 'string' ? parseFloat(amount) : amount;
  if (isNaN(numAmount)) return '0';

  const cappedAmount = new BigNumber(numAmount).decimalPlaces(
    TOKEN_AMOUNT_DECIMALS,
    roundingMode,
  );
  const integerDigits = cappedAmount
    .integerValue(BigNumber.ROUND_DOWN)
    .abs()
    .toFixed().length;
  // The digit cap trims decimals only, so a large amount keeps its whole number.
  const significantDigits = Math.min(
    Math.max(TOKEN_AMOUNT_SIGNIFICANT_DIGITS, integerDigits),
    MAX_SIGNIFICANT_DIGITS,
  );

  return getFormatters().formatNumber(
    cappedAmount.precision(significantDigits, roundingMode).toNumber(),
    { maximumSignificantDigits: significantDigits },
  );
}

/**
 * Formats a minimum received amount, always rounding down to ensure users
 * never see a minimum higher than they might actually receive.
 */
export function formatMinimumReceived(amount: number | string): string {
  return formatTokenAmountWithRounding(amount, BigNumber.ROUND_FLOOR);
}

/**
 * Formats a token amount that is not a guaranteed minimum, such as a source
 * amount or an estimate, rounding to the nearest digit.
 */
export function formatTokenAmount(amount: number | string): string {
  return formatTokenAmountWithRounding(amount, BigNumber.ROUND_HALF_UP);
}

/**
 * @deprecated Use `formatCurrency` from `useFormatters()` in components or `getFormatters()` in utils (`app/components/hooks/useFormatters`). See TMCU-386.
 * Formats a fiat amount in the app language with the shared formatters.
 * @param amount - The amount to format (number or string)
 * @param currency - The currency code (e.g., 'USD', 'EUR')
 * @param options - Additional formatting options
 * @returns Formatted currency string
 */
export function formatCurrency(
  amount: number | string,
  currency: string,
  options?: Intl.NumberFormatOptions,
): string {
  const numAmount = typeof amount === 'string' ? parseFloat(amount) : amount;
  if (!Number.isFinite(numAmount)) return MISSING_VALUE;

  return getFormatters().formatCurrency(numAmount, currency || 'USD', options);
}

export function getCurrencySymbol(currency: string): string {
  const normalizedCurrency = (currency || 'USD').toUpperCase();

  const formattedZero = getFormatters().formatCurrency(0, normalizedCurrency, {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  });
  const currencySymbol = formattedZero.replace(/[\d\s.,'’_-]/gu, '').trim();

  return currencySymbol && currencySymbol.toUpperCase() !== normalizedCurrency
    ? currencySymbol
    : normalizedCurrency;
}
