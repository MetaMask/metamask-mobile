import { formatWithThreshold } from '../../../../../util/assets';
import { localizeLargeNumber } from '../../../../../util/number/bigint';
import { strings } from '../../../../../../locales/i18n';
import { getIntlNumberFormatter } from '../../../../../util/intl';
import type { StatFormat } from './catalog';

const applyFrenchFormatting = (locale: string, formatted: string): string => {
  const isFrench = locale.split(/[-_]/)[0]?.toLowerCase() === 'fr';
  if (!isFrench) {
    return formatted;
  }

  const suffixMatch = formatted.match(/([^\d.,\s]+)$/);
  if (!suffixMatch) {
    return formatted;
  }

  const suffix = suffixMatch[1];
  const numberPart = formatted.slice(0, -suffix.length);
  const finalSuffix = suffix === 'K' ? 'k' : suffix;
  return `${numberPart}\xa0${finalSuffix}`;
};

const formatLargeNumber = (value: number, locale: string): string => {
  const absValue = Math.abs(value);
  const i18n = { t: (key: string) => strings(key) };
  let formatted = localizeLargeNumber(i18n, absValue, { includeK: true });
  const decimalSeparator =
    getIntlNumberFormatter(locale, { style: 'decimal' })
      .format(1.1)
      .replace(/\d/g, '')
      .charAt(0) || '.';
  formatted = formatted.replace('.', decimalSeparator);
  return applyFrenchFormatting(locale, formatted);
};

const formatCurrencyValue = (
  value: number,
  locale: string,
  currency: string,
): string => {
  const absValue = Math.abs(value);
  if (absValue < 1_000) {
    return getIntlNumberFormatter(locale, {
      style: 'currency',
      currency,
      currencyDisplay: 'narrowSymbol',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value);
  }

  const formatted = formatLargeNumber(absValue, locale);
  const currencyFormatter = getIntlNumberFormatter(locale, {
    style: 'currency',
    currency,
    currencyDisplay: 'narrowSymbol',
  });
  const currencySymbol = currencyFormatter
    .format(1)
    .replace(/[\d.,\s]/g, '')
    .trim();
  const isCurrencyAfter = currencyFormatter.format(1).endsWith(currencySymbol);
  const isFrench = locale.split(/[-_]/)[0]?.toLowerCase() === 'fr';
  const nbSp = isFrench ? '\xa0' : ' ';

  return isCurrencyAfter
    ? `${value < 0 ? '-' : ''}${formatted}${nbSp}${currencySymbol}`
    : `${value < 0 ? '-' : ''}${currencySymbol}${formatted}`;
};

/**
 * Formats a raw numeric stat from an SDUI MarketStatRow using the device locale
 * and currency, matching the native `formatMarketDetails` output.
 */
export const formatStatValue = (
  rawValue: number,
  format: StatFormat,
  currency: string,
  locale: string,
): string => {
  switch (format) {
    case 'currency':
      return formatCurrencyValue(rawValue, locale, currency);

    case 'percent':
      return formatWithThreshold(rawValue, 0.0001, locale, {
        style: 'percent',
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });

    case 'supply': {
      const absValue = Math.abs(rawValue);
      if (absValue < 1_000) {
        return getIntlNumberFormatter(locale, {
          style: 'decimal',
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        }).format(rawValue);
      }
      const formatted = formatLargeNumber(absValue, locale);
      return `${rawValue < 0 ? '-' : ''}${formatted}`;
    }

    case 'thresholdCurrency':
      return formatWithThreshold(rawValue, 0.01, locale, {
        style: 'currency',
        currency,
      });
  }
};
