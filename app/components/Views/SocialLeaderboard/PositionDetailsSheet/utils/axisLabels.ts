import {
  formatAbbreviatedUsd,
  formatTradeUnitPrice,
} from '../../../../UI/SocialFeed/utils/formatters';
import type { PriceTicks } from '../../../../UI/Charts/PriceAxis';
import {
  SUBSCRIPT_THRESHOLD,
  subscriptDigitsForStep,
  trimTrailingZeros,
} from '../../../../UI/Charts/PriceAxis/axisLabelFormat';
import { formatSubscriptNotation } from '../../../../../util/number/subscriptNotation';
import { getFormatters } from '../../../../hooks/useFormatters';

/** Most digits an abbreviated label shows (`$123.4567M`), enough for a flat chart. */
const MAX_SIGNIFICANT_DIGITS = 7;

/**
 * A price tick in the sheet header's price style (`formatTradeUnitPrice`).
 * Sub-cent ticks keep enough digits after `0.0ₙ` to stay distinct.
 */
export function formatSheetAxisPrice(
  value: number,
  { fractionDigits }: PriceTicks,
): string {
  if (value > 0 && value < SUBSCRIPT_THRESHOLD) {
    const subscript = formatSubscriptNotation(value, {
      maxDigitsAfterSubscript: subscriptDigitsForStep(value, fractionDigits),
    });
    if (subscript) return trimTrailingZeros(`$${subscript}`);
  }
  return formatTradeUnitPrice(value);
}

/**
 * A market-cap tick in the header's abbreviated style (`$1.2M`), with enough
 * digits for the tick step so `$1.25M` does not round to `$1.3M`. Counting
 * significant digits works for any grouping, including 万 and 億.
 */
export function formatSheetAxisMarketCap(
  value: number,
  { step }: PriceTicks,
): string {
  if (value < 1e3 || !(step > 0)) {
    return formatAbbreviatedUsd(value);
  }
  const significantDigits =
    Math.floor(Math.log10(value) + 1e-9) -
    Math.floor(Math.log10(step) + 1e-9) +
    1;
  return getFormatters().formatCurrency(value, 'USD', {
    notation: 'compact',
    currencyDisplay: 'narrowSymbol',
    maximumSignificantDigits: Math.min(
      Math.max(significantDigits, 1),
      MAX_SIGNIFICANT_DIGITS,
    ),
  });
}
