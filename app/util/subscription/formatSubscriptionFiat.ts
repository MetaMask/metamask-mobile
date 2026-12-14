import {
  getAppLocale,
  getFormatters,
} from '../../components/hooks/useFormatters';

// Intl accepts any three-letter code. The shared formatters drop the code for anything else, so those are handled here.
export const INTL_CURRENCY_CODE = /^[A-Z]{3}$/u;

/**
 * @deprecated Use `formatCurrency` from `useFormatters()` in components or `getFormatters()` in utils (`app/components/hooks/useFormatters`). See TMCU-386.
 * Formats a subscription amount as localized fiat using the app locale.
 *
 * @param amount - Amount in major currency units.
 * @param currency - ISO-4217 currency code, case-insensitive.
 * @returns A localized currency string, a plain fallback when Intl rejects the currency, or an empty string for a non-finite amount.
 */
export const formatSubscriptionFiat = (
  amount: number,
  currency: string,
): string => {
  if (!Number.isFinite(amount)) {
    return '';
  }

  const currencyCode = currency.toUpperCase();
  const fallback = `${amount} ${currencyCode}`;

  if (!INTL_CURRENCY_CODE.test(currencyCode)) {
    return fallback;
  }

  try {
    return getFormatters(getAppLocale()).formatCurrency(amount, currencyCode, {
      currencyDisplay: 'narrowSymbol',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  } catch {
    return fallback;
  }
};
