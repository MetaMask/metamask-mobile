import {
  formatPercentage,
  type PerpsMarketData,
  type PerpsProviderType,
} from '@metamask/perps-controller';
import { PROVIDER_CONFIG } from '../constants/perpsConfig';
import { formatVolume } from './formatUtils';

/** Shown when a venue omits a stat. */
export const PERPS_EXCHANGE_STAT_MISSING = '—';

/** Symbol used to quote maker and taker fees for a venue. */
export const PERPS_EXCHANGE_FEE_SYMBOL = 'BTC';

/** Venues the default-exchange sheet compares, in display order. */
export const PERPS_DEFAULT_EXCHANGE_IDS: readonly PerpsProviderType[] = [
  PROVIDER_CONFIG.DefaultProvider,
  PROVIDER_CONFIG.LighterProvider,
];

/**
 * Venue names as the default-exchange design spells them. The shared provider
 * display info capitalizes Hyperliquid as "HyperLiquid", which other sheets
 * still use, so this screen keeps its own spelling.
 */
const PERPS_DEFAULT_EXCHANGE_NAMES: Record<PerpsProviderType, string> = {
  [PROVIDER_CONFIG.DefaultProvider]: 'Hyperliquid',
  [PROVIDER_CONFIG.LighterProvider]: 'Lighter',
};

/**
 * Name shown for a venue on the Settings row and in the default-exchange sheet.
 *
 * @param providerId - Venue to name.
 * @returns The design's spelling of the venue name.
 */
export function getDefaultExchangeName(providerId: PerpsProviderType): string {
  return PERPS_DEFAULT_EXCHANGE_NAMES[providerId];
}

export interface PerpsExchangeStats {
  marketCount: number;
  maxLeverage: string;
  openInterest: string;
  volume24h: string;
}

/**
 * Stats shown while the market catalog is still loading. The count is zero so
 * the sheet renders the missing marker instead of a real-looking "0".
 */
export const PERPS_EXCHANGE_STATS_UNLOADED: PerpsExchangeStats = {
  marketCount: 0,
  maxLeverage: PERPS_EXCHANGE_STAT_MISSING,
  openInterest: PERPS_EXCHANGE_STAT_MISSING,
  volume24h: PERPS_EXCHANGE_STAT_MISSING,
};

/**
 * Formats a fee rate decimal (`0.00045`) as a percent, keeping up to four
 * decimals and dropping trailing zeros. Missing rates show the missing marker.
 *
 * @param rate - Provider fee rate, or undefined when the quote omitted it.
 * @returns Percent text, or an em dash.
 */
export function formatExchangeFeeRate(rate: number | undefined): string {
  if (rate === undefined || !Number.isFinite(rate)) {
    return PERPS_EXCHANGE_STAT_MISSING;
  }
  return formatPercentage(rate * 100, {
    decimals: 4,
    sign: 'never',
    stripTrailingZeros: true,
  });
}

function parseLeverage(value: string): number | undefined {
  const match = /(\d+(?:\.\d+)?)/.exec(value);
  if (!match) {
    return undefined;
  }
  const parsed = Number(match[1]);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function sumReported(
  markets: PerpsMarketData[],
  read: (market: PerpsMarketData) => number | undefined,
): string {
  let total = 0;
  let reported = false;
  markets.forEach((market) => {
    const value = read(market);
    if (value === undefined || !Number.isFinite(value)) {
      return;
    }
    reported = true;
    total += value;
  });
  return reported ? formatVolume(total) : PERPS_EXCHANGE_STAT_MISSING;
}

/**
 * Exchange-level stats from that venue's market rows. Counts, leverage, open
 * interest and volume are taken from the rows the provider already published.
 *
 * @param markets - Full catalog, one row per venue listing.
 * @param providerId - Venue to summarize.
 * @returns Display strings for the default-exchange sheet.
 */
export function summarizeExchangeMarkets(
  markets: readonly PerpsMarketData[],
  providerId: PerpsProviderType,
): PerpsExchangeStats {
  const rows = markets.filter(
    (market) =>
      (market.providerId ?? PROVIDER_CONFIG.DefaultProvider) === providerId,
  );
  const leverages = rows
    .map((market) => parseLeverage(market.maxLeverage))
    .filter((value): value is number => value !== undefined);
  const maxLeverage =
    leverages.length > 0
      ? `${Math.max(...leverages)}x`
      : PERPS_EXCHANGE_STAT_MISSING;

  return {
    marketCount: rows.length,
    maxLeverage,
    openInterest: sumReported(
      rows,
      (market) => market.numericValues?.openInterest,
    ),
    volume24h: sumReported(rows, (market) => market.numericValues?.volume),
  };
}
