import { getFormatters } from '../../../hooks/useFormatters';

/**
 * Formats a quote's price impact for the quote card. A negative impact is in
 * the user's favour and shows as 0%.
 *
 * @param priceImpact - The raw fraction from the quote (0.0123 = 1.23%).
 */
export const formatPriceImpact = (priceImpact?: string | number | null) => {
  const value = Number(priceImpact);
  const { formatPercentWithMinThreshold } = getFormatters();

  return formatPercentWithMinThreshold(
    Number.isFinite(value) && value > 0 ? value : 0,
    { minimumFractionDigits: 0 },
  );
};
