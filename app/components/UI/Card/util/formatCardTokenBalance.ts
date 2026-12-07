import { getAppLocale, getFormatters } from '../../../hooks/useFormatters';

const SIX_DECIMALS = {
  minimumFractionDigits: 6,
  maximumFractionDigits: 6,
  useGrouping: false,
};

/**
 * Formats a Card token balance with six decimals in the app language
 * ("1.234560", German "1,234560"), with the symbol when one is given
 * ("1.234560 USDC"). A balance that is not a finite number shows as zero.
 */
export const formatCardTokenBalance = (
  value: number,
  symbol?: string | null,
): string => {
  const { formatNumber, formatToken } = getFormatters(getAppLocale());
  const safeValue = Number.isFinite(value) ? value : 0;
  return symbol
    ? formatToken(safeValue, symbol, SIX_DECIMALS)
    : formatNumber(safeValue, SIX_DECIMALS);
};

/**
 * Formats a balance string as received ("12.5", "10.000000") in the app
 * language, keeping its decimals: "12.5 MUSD", German "12,5 MUSD". A value that
 * is not a number is shown as given.
 */
export const formatCardRawBalance = (raw: string, symbol: string): string => {
  const value = Number(raw);
  if (!Number.isFinite(value)) {
    return `${raw} ${symbol}`.trim();
  }
  const decimals = raw.split('.')[1]?.length ?? 0;
  return getFormatters(getAppLocale())
    .formatToken(value, symbol, {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
      useGrouping: false,
    })
    .trim();
};
