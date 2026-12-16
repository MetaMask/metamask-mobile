import BigNumber from 'bignumber.js';
import { formatWithThreshold } from '../../../../util/assets';
import { getIntlNumberFormatter } from '../../../../util/intl';
import { getLocaleLanguageCode } from '../../../hooks/useFormatters';
import { MONEY_DEFAULT_FIAT_CURRENCY } from '../constants/fiat';

// One cent. Values strictly below this collapse to $0.00 — mUSD is USD-pegged
// so sub-cent fiat is economically meaningless.
export const DUST_THRESHOLD = 0.01;

/** Falls back to the Money default when a token carries no fiat currency. */
export const moneySafeTokenFiatCurrency = (
  token: { fiat?: { currency?: string } } | undefined | null,
): string => token?.fiat?.currency ?? MONEY_DEFAULT_FIAT_CURRENCY;

/**
 * Shared core: collapses sub-cent dust to zero, then formats via
 * formatWithThreshold so `<$0.01` is never shown in the Money domain.
 */
const formatMoney = (
  value: BigNumber,
  locale: string,
  currency: string,
): string => {
  const effective = value.abs().lt(DUST_THRESHOLD) ? new BigNumber(0) : value;
  return formatWithThreshold(effective.toNumber(), DUST_THRESHOLD, locale, {
    style: 'currency',
    currency,
  });
};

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
): string => formatMoney(value, getLocaleLanguageCode(), currentCurrency);

/**
 * Formats a US-dollar value with proper dollar formatting ($1,234.56),
 * independent of the user's preferred currency or locale. Money Account
 * amounts are mUSD (USD-pegged) and are always shown in dollars.
 *
 * @param value - The dollar value to format.
 * @returns The formatted dollar value.
 */
export const moneyFormatUsd = (value: BigNumber): string =>
  formatMoney(value, 'en-US', 'USD');

const getCurrencyFractionDigits = (currency: string): number => {
  try {
    return (
      getIntlNumberFormatter('en-US', {
        style: 'currency',
        currency,
      }).resolvedOptions().maximumFractionDigits ?? 2
    );
  } catch {
    return 2;
  }
};

/**
 * Floors a balance to the minor units of `currency` (2 decimal places for USD,
 * 0 for JPY/KRW, etc.) so it is never rounded up past a price or threshold
 * (e.g. `4.989989` USD becomes `4.98`, `749.99` JPY becomes `749`). Uses
 * `ROUND_FLOOR` (toward negative infinity), so negative values such as DeFi
 * debt also round down conservatively (`-4.989989` becomes `-4.99`).
 *
 * @param value - The balance to floor.
 * @param currency - ISO 4217 currency code (defaults to `'USD'`).
 * @returns The floored balance.
 */
export const floorToCents = (
  value: BigNumber,
  currency = MONEY_DEFAULT_FIAT_CURRENCY,
): BigNumber =>
  value.decimalPlaces(
    getCurrencyFractionDigits(currency),
    BigNumber.ROUND_FLOOR,
  );

/**
 * Floors a summed or converted fiat number for the Homepage balance breakdown.
 * Strips binary float noise first (`0.7 + 0.1` is `0.7999999999999999`), so
 * it floors to `0.80`, not `0.79`.
 *
 * @param value - The fiat number to floor.
 * @param currency - ISO 4217 currency code.
 * @returns The floored amount as a BigNumber.
 */
export const floorFiatForDisplay = (
  value: number,
  currency: string,
): BigNumber => floorToCents(new BigNumber(value.toPrecision(15)), currency);

/**
 * Formats a US-dollar balance floored to cents, for every balance display.
 *
 * @param value - The dollar balance to format.
 * @returns The formatted dollar balance, floored to cents.
 */
export const moneyFormatUsdBalance = (value: BigNumber): string =>
  moneyFormatUsd(floorToCents(value));

interface FormatSignedUsdOptions {
  preserveSubCent?: boolean;
}

/**
 * Formats a signed US-dollar value.
 *
 * @param amountUsd - The dollar amount to format.
 * @param options - Formatting options.
 * @param options.preserveSubCent - Whether to preserve values below one cent.
 * @returns The formatted signed dollar amount.
 */
export const formatSignedUsd = (
  amountUsd: number,
  { preserveSubCent = true }: FormatSignedUsdOptions = {},
): string => {
  if (
    preserveSubCent &&
    amountUsd !== 0 &&
    Math.abs(amountUsd) < DUST_THRESHOLD
  ) {
    const preciseAmount = amountUsd
      .toFixed(4)
      .replace(/0+$/, '')
      .replace(/\.$/, '');
    return `${amountUsd > 0 ? '+' : ''}$${preciseAmount}`;
  }

  const formattedAmountUsd = moneyFormatUsd(new BigNumber(amountUsd));
  return amountUsd > 0 ? `+${formattedAmountUsd}` : formattedAmountUsd;
};

/**
 * Formats a signed US-dollar value with non-zero sub-cent values shown as
 * less than one cent.
 *
 * @param amountUsd - The dollar amount to format.
 * @returns The formatted signed dollar amount.
 */
export const formatSignedUsdWithThreshold = (amountUsd: number): string => {
  if (amountUsd !== 0 && Math.abs(amountUsd) < DUST_THRESHOLD) {
    return `${amountUsd > 0 ? '+' : ''}<$0.01`;
  }

  return formatSignedUsd(amountUsd, { preserveSubCent: false });
};
