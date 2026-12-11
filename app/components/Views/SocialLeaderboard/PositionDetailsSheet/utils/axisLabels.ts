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

const ABBREVIATION_DIVISORS = [1e12, 1e9, 1e6, 1e3] as const;
/** Most decimals an abbreviated label shows (`$1.2345M`). */
const MAX_ABBREVIATED_DECIMALS = 4;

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
 * A market-cap tick in the header's abbreviated style (`$1.2M`), with as many
 * decimals as the tick step needs so `$1.25M` does not round to `$1.3M`.
 */
export function formatSheetAxisMarketCap(
  value: number,
  { step }: PriceTicks,
): string {
  for (const divisor of ABBREVIATION_DIVISORS) {
    if (value < divisor) continue;
    const decimals =
      step > 0
        ? Math.max(0, -Math.floor(Math.log10(step / divisor) + 1e-9))
        : 1;
    return getFormatters().formatCurrency(value, 'USD', {
      notation: 'compact',
      minimumFractionDigits: 0,
      maximumFractionDigits: Math.min(decimals, MAX_ABBREVIATED_DECIMALS),
    });
  }
  return formatAbbreviatedUsd(value);
}
