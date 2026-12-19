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
 * The shared formatters round these to two decimals and put the code first
 * (`BTC 0.00`), so callers keep their own formatting for them.
 *
 * @param currency - The display currency code, in any case.
 * @returns True for a crypto display currency.
 */
export const isCryptoDisplayCurrency = (currency: string): boolean =>
  CRYPTO_DISPLAY_CURRENCIES.has(currency.toLowerCase());
