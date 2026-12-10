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

const ABBREVIATION_BUCKETS: readonly (readonly [number, string])[] = [
  [1e12, 'T'],
  [1e9, 'B'],
  [1e6, 'M'],
  [1e3, 'K'],
];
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
  for (const [divisor, suffix] of ABBREVIATION_BUCKETS) {
    if (value < divisor) continue;
    const decimals =
      step > 0
        ? Math.max(0, -Math.floor(Math.log10(step / divisor) + 1e-9))
        : 1;
    const amount = (value / divisor).toFixed(
      Math.min(decimals, MAX_ABBREVIATED_DECIMALS),
    );
    return trimTrailingZeros(`$${amount}${suffix}`);
  }
  return formatAbbreviatedUsd(value);
}
