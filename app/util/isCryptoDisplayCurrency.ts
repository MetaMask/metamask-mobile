import type { Formatters } from '@metamask/client-utils';

// The crypto entries in infura-conversion.json, the display currency options.
const CRYPTO_DISPLAY_CURRENCIES = new Set([
  'bch',
  'bnb',
  'btc',
  'dot',
  'eos',
  'eth',
  'ltc',
  'xlm',
  'xrp',
]);

/**
 * Whether the user's display currency is a crypto asset rather than fiat.
 * `formatCurrency` rounds these to two decimals and puts the code first
 * (`ETH 0.06`), so format them with {@link formatDisplayCurrencyAmount}.
 *
 * @param currency - The display currency code, in any case.
 * @returns True for a crypto display currency.
 */
export const isCryptoDisplayCurrency = (currency: string): boolean =>
  CRYPTO_DISPLAY_CURRENCIES.has(currency.toLowerCase());

/**
 * Formats an amount in the user's display currency: like a token for a crypto
 * currency (`0.0626 ETH`, `<0.00001 ETH`), like money for fiat (`€800.00`).
 *
 * @param formatters - From `useFormatters()` or `getFormatters()`.
 * @param value - The amount, already in `currency`.
 * @param currency - The display currency code, in any case.
 * @returns The formatted amount.
 */
export const formatDisplayCurrencyAmount = (
  formatters: Pick<Formatters, 'formatCurrency' | 'formatTokenAmount'>,
  value: number,
  currency: string,
): string => {
  const code = currency.toUpperCase();
  return isCryptoDisplayCurrency(currency)
    ? formatters.formatTokenAmount(value, code)
    : formatters.formatCurrency(value, code);
};
