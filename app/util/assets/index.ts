import { getFormatters } from '../../components/hooks/useFormatters';
import { getIntlNumberFormatter } from '../intl';

/**
 * @deprecated Use the shared formatters from `useFormatters()` or `getFormatters()`:
 * `formatCurrency(amount, currency, { minThreshold })` or `formatToken(amount, symbol, { minThreshold })`.
 */
export const formatWithThreshold = (
  amount: number | null,
  threshold: number,
  locale: string,
  options: Intl.NumberFormatOptions,
): string => {
  if (amount === null || isNaN(amount)) {
    return '';
  }

  const { style, currency, ...currencyOptions } = options;
  if (style === 'currency' && currency) {
    return getFormatters(locale).formatCurrency(amount, currency, {
      ...currencyOptions,
      minThreshold: threshold,
    });
  }

  const formatter = getIntlNumberFormatter(locale, options);
  if (amount === 0) {
    return formatter.format(0);
  }
  return amount < threshold
    ? `<${formatter.format(threshold)}`
    : formatter.format(amount);
};
