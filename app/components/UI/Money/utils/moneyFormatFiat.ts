import BigNumber from 'bignumber.js';
import { formatWithThreshold } from '../../../../util/assets';
import {
  getFormatters,
  getLocaleLanguageCode,
} from '../../../hooks/useFormatters';
import { MONEY_DEFAULT_FIAT_CURRENCY } from '../constants/fiat';

export const MONEY_USD_LOCALE = 'en-US';

// One cent. Values strictly below this collapse to $0.00 — mUSD is USD-pegged
// so sub-cent fiat is economically meaningless.
export const DUST_THRESHOLD = 0.01;

/** Falls back to the Money default when a token carries no fiat currency. */
export const moneySafeTokenFiatCurrency = (
  token: { fiat?: { currency?: string } } | undefined | null,
): string => token?.fiat?.currency ?? MONEY_DEFAULT_FIAT_CURRENCY;

/** Sub-cent dust reads as zero, so `<$0.01` is never shown in the Money domain. */
const collapseDust = (value: BigNumber): BigNumber =>
  value.abs().lt(DUST_THRESHOLD) ? new BigNumber(0) : value;

/**
 * Formats a fiat value in the user's selected currency and locale.
 *
 * @param value - The fiat value to format.
 * @param currentCurrency - The user's selected currency to format the value in.
 * @returns The formatted fiat value.
 */
export const moneyFormatFiat = (
  value: BigNumber,
  currentCurrency: string,
): string =>
  formatWithThreshold(
    collapseDust(value).toNumber(),
    DUST_THRESHOLD,
    getLocaleLanguageCode(),
    { style: 'currency', currency: currentCurrency },
  );

/**
 * Formats a US-dollar value with en-US number layout ($1,234.56), whatever
 * the app language. Money Account amounts are mUSD (USD-pegged) and are
 * always shown in dollars. A user whose own currency is not USD sees the
 * dollar named (US$1,234.56).
 *
 * @deprecated Use `formatCurrency(amount, 'USD')` from `useFormatters()` or
 * `getFormatters()`. Turn amounts under one cent into zero first.
 * @param value - The dollar value to format.
 * @returns The formatted dollar value, or an empty string when it is not a number.
 */
export const moneyFormatUsd = (value: BigNumber): string =>
  getFormatters(MONEY_USD_LOCALE).formatCurrency(
    collapseDust(value).toNumber(),
    'USD',
  );

interface FormatSignedUsdOptions {
  preserveSubCent?: boolean;
}

/**
 * Formats a signed US-dollar value.
 *
 * @deprecated Use `formatCurrency(amount, 'USD', { signDisplay: 'exceptZero' })`
 * from `useFormatters()` or `getFormatters()`.
 * @param amountUsd - The dollar amount to format.
 * @param options - Formatting options.
 * @param options.preserveSubCent - Whether to preserve values below one cent.
 * @returns The formatted signed dollar amount.
 */
export const formatSignedUsd = (
  amountUsd: number,
  { preserveSubCent = true }: FormatSignedUsdOptions = {},
): string => {
  const { formatCurrency } = getFormatters(MONEY_USD_LOCALE);
  if (
    preserveSubCent &&
    amountUsd !== 0 &&
    Math.abs(amountUsd) < DUST_THRESHOLD
  ) {
    return formatCurrency(amountUsd, 'USD', {
      signDisplay: 'exceptZero',
      minimumFractionDigits: 0,
      maximumFractionDigits: 4,
    });
  }

  return formatCurrency(
    collapseDust(new BigNumber(amountUsd)).toNumber(),
    'USD',
    { signDisplay: 'exceptZero' },
  );
};

/**
 * Formats a signed US-dollar value with non-zero sub-cent values shown as
 * less than one cent.
 *
 * @deprecated Use `formatCurrency(amount, 'USD', { signDisplay: 'exceptZero', minThreshold: true })`
 * from `useFormatters()` or `getFormatters()`.
 * @param amountUsd - The dollar amount to format.
 * @returns The formatted signed dollar amount.
 */
export const formatSignedUsdWithThreshold = (amountUsd: number): string =>
  getFormatters(MONEY_USD_LOCALE).formatCurrency(amountUsd, 'USD', {
    signDisplay: 'exceptZero',
    minThreshold: true,
  });
