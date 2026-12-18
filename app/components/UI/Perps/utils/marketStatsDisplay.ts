import { TextColor } from '@metamask/design-system-react-native';
import { PERPS_CONSTANTS } from '@metamask/perps-controller';
import {
  formatFundingRate,
  formatPerpsFiat,
  PRICE_RANGES_UNIVERSAL,
} from './formatUtils';

/** Shown when a live mark or oracle price is missing or invalid. */
const STAT_PRICE_PLACEHOLDER = '-';

export interface FundingRateDisplay {
  /** Text to show: the formatted rate, or the unknown-rate placeholder. */
  text: string;
  /** Green for a positive rate, red for a negative one, neutral otherwise. */
  color: TextColor;
}

/**
 * Funding rate shown in the market stats of both Lite and Pro.
 *
 * Prefers the live stream value, falls back to the already formatted rate from
 * the stats hook, then to the unknown-rate placeholder. An unknown rate is never
 * shown as zero, and the placeholder's leading `-` is never read as a negative
 * rate. A zero rate is neutral.
 *
 * @param liveFunding - Funding rate from the live price stream.
 * @param statsFundingRate - Formatted funding rate from `usePerpsMarketStats`.
 * @returns The text and colour to render.
 */
export const getFundingRateDisplay = (
  liveFunding: number | undefined,
  statsFundingRate: string | undefined,
): FundingRateDisplay => {
  if (liveFunding !== undefined) {
    const color =
      liveFunding > 0
        ? TextColor.SuccessDefault
        : liveFunding < 0
          ? TextColor.ErrorDefault
          : TextColor.TextDefault;
    return { text: formatFundingRate(liveFunding), color };
  }

  // The stats hook formats in the app language, so compare with the localized
  // zero (e.g. `0,0000%` in de), not the en constant.
  if (
    !statsFundingRate ||
    statsFundingRate === PERPS_CONSTANTS.FallbackPercentageDisplay
  ) {
    return {
      text: formatFundingRate(undefined),
      color: TextColor.TextDefault,
    };
  }

  if (statsFundingRate === formatFundingRate(0)) {
    return { text: statsFundingRate, color: TextColor.TextDefault };
  }

  return {
    text: statsFundingRate,
    color: statsFundingRate.startsWith('-')
      ? TextColor.ErrorDefault
      : TextColor.SuccessDefault,
  };
};

/**
 * Live mark or oracle price for the market stats. Missing, non-numeric and
 * non-positive values show a dash instead of `$0.00` or `NaN`.
 *
 * @param rawPrice - Price string from the live price stream.
 * @returns The formatted price, or `'-'`.
 */
export const formatStatPrice = (rawPrice: string | undefined): string => {
  if (!rawPrice) {
    return STAT_PRICE_PLACEHOLDER;
  }
  const parsed = Number.parseFloat(rawPrice);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return STAT_PRICE_PLACEHOLDER;
  }
  return formatPerpsFiat(parsed, { ranges: PRICE_RANGES_UNIVERSAL });
};
