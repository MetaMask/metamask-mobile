import {
  type OrderBookData,
  type OrderBookLevel,
} from '@metamask/perps-controller';
import { BigNumber } from 'bignumber.js';
import type {
  HardwareTier,
  NetworkTier,
} from '../../../../util/deviceCapability/types';
import {
  PRO_ORDER_BOOK_SLOW_NETWORK_LOW_HARDWARE_THROTTLE_MS,
  PRO_ORDER_BOOK_SLOW_NETWORK_THROTTLE_MS,
  PRO_ORDER_BOOK_THROTTLE_MS,
} from '../constants/perpsConfig';
import {
  type FiatRangeConfig,
  formatPerpsFiat,
  formatPositionSize,
  formatLargeNumber,
  PRICE_RANGES_UNIVERSAL,
} from './formatUtils';

/**
 * Maximum API levels to request from Hyperliquid L2Book API.
 * The API returns at most ~20 levels per side when using nSigFigs aggregation.
 */
export const MAX_ORDER_BOOK_LEVELS = 20;

/**
 * Depth cap for Hyperliquid's fast order book stream (~0.5s cadence).
 * When `fast: true` is passed to `usePerpsLiveOrderBook`, the API returns at
 * most 5 levels per side regardless of the requested `levels` value, so this
 * is the only value that should be paired with `fast: true` — passing a
 * larger `levels` (e.g. MAX_ORDER_BOOK_LEVELS) alongside `fast: true` sends
 * contradictory depth signals to the API.
 */
export const FAST_ORDER_BOOK_LEVELS = 5;

/**
 * Levels requested from (and rendered for) the server-aggregated order-book
 * stream on the dedicated AggregatedOrderBookConnection. The connection always
 * runs Hyperliquid's fast mode (≤5 levels per side); this depth matches the
 * Extension ladder display budget.
 */
export const ORDER_BOOK_AGGREGATED_LEVELS = 20;

/**
 * Whether two ladder levels show the same figures. Live books arrive as new
 * objects on every tick, so rows compare by value to skip unchanged levels.
 *
 * @param a - Level rendered last time.
 * @param b - Level from the new tick.
 * @returns True when every field matches.
 */
export function isSameOrderBookLevel(
  a: OrderBookLevel,
  b: OrderBookLevel,
): boolean {
  return (
    a === b ||
    (a.price === b.price &&
      a.size === b.size &&
      a.total === b.total &&
      a.notional === b.notional &&
      a.totalNotional === b.totalNotional)
  );
}

/**
 * Live ladder cadence from the UX matrix in
 * `app/util/deviceCapability/README.md`. Only a 2G or 3G connection changes
 * it: updates slow down, and low-end hardware also stops animating the depth
 * bars. A `null` tier keeps the product default.
 *
 * @param tiers - Hardware and network tiers, read independently.
 * @param tiers.hardwareTier - From `getHardwareTier()`.
 * @param tiers.networkTier - From `useNetworkTier()`.
 * @returns The book throttle and whether depth bars animate.
 */
export function getProOrderBookCadence({
  hardwareTier,
  networkTier,
}: {
  hardwareTier: HardwareTier | null;
  networkTier: NetworkTier | null;
}): { throttleMs: number; animateDepth: boolean } {
  if (networkTier !== 'SLOW_CELLULAR') {
    return { throttleMs: PRO_ORDER_BOOK_THROTTLE_MS, animateDepth: true };
  }
  return hardwareTier === 'LOW'
    ? {
        throttleMs: PRO_ORDER_BOOK_SLOW_NETWORK_LOW_HARDWARE_THROTTLE_MS,
        animateDepth: false,
      }
    : {
        throttleMs: PRO_ORDER_BOOK_SLOW_NETWORK_THROTTLE_MS,
        animateDepth: true,
      };
}

/** Currency the metric column is denominated in. */
export type OrderBookListCurrency = 'base' | 'usd';

/** Metric shown in the value column: per-level size or cumulative total. */
export type OrderBookListMetric = 'size' | 'total';

/**
 * Size/total values switch to compact K/M/B/T notation at or above this
 * amount. The value column is only 62px wide, so anything with more than four
 * digits has to be abbreviated — low-priced assets (PUMP, PEPE) otherwise
 * render 7-10 digit sizes that overflow or shrink the price column.
 */
const COMPACT_NOTATION_THRESHOLD = 1_000;

/**
 * Decimals kept on compacted values ("$2.1K", "604.9K", "$1.2M"). Fixed
 * rather than magnitude-dependent so the right-aligned column stays aligned.
 */
const COMPACT_NOTATION_DECIMALS = 1;

/** Hyperliquid's absolute cap on perp price decimals (`MaxPriceDecimals`). */
const MAX_PRICE_DECIMALS = 6;

/** Gap between adjacent magnitude scales; also the mantissa's upper bound. */
const SCALE_STEP = 1000;

/**
 * Magnitude scales a ladder price can be shown in, largest first.
 */
const PRICE_SCALES = [
  { divisor: 1_000_000_000_000, suffix: 'T' },
  { divisor: 1_000_000_000, suffix: 'B' },
  { divisor: 1_000_000, suffix: 'M' },
  { divisor: 1_000, suffix: 'K' },
] as const;

/**
 * Most decimals an abbreviated price may carry. Past this the number reads as
 * noise ("$3.4521K") whatever it saves, so the ladder stays unabbreviated.
 */
const MAX_ABBREVIATED_PRICE_DECIMALS = 3;

/** Decimal places kept when rendering the spread as a percentage. */
const SPREAD_PERCENT_DECIMALS = 3;

/** Shown when a value has not loaded / cannot be parsed. */
const ORDER_BOOK_FALLBACK_DISPLAY = '—';

/**
 * Parameters for Hyperliquid L2Book API aggregation.
 */
export interface AggregationParams {
  nSigFigs: 2 | 3 | 4 | 5;
  mantissa?: 2 | 5;
}

/**
 * Calculate nSigFigs and mantissa based on grouping and price.
 * These parameters match Hyperliquid's L2Book API aggregation:
 * - nSigFigs: 5 (no mantissa) → finest granularity (~$1 for BTC)
 * - nSigFigs: 5, mantissa: 2 → ~$2 increments for BTC
 * - nSigFigs: 5, mantissa: 5 → ~$5 increments for BTC
 * - nSigFigs: 4 → ~$10 increments for BTC
 * - nSigFigs: 3 → ~$100 increments for BTC
 * - nSigFigs: 2 → ~$1000 increments for BTC (widest range)
 *
 * mantissa is only applicable when nSigFigs is 5.
 *
 * @param grouping - The price grouping increment
 * @param price - The current mid price
 * @returns Aggregation parameters for the API
 */
export function calculateAggregationParams(
  grouping: number,
  price: number,
): AggregationParams {
  // Guard against invalid inputs that would cause Math.log10 to return -Infinity or NaN
  if (price <= 0 || grouping <= 0) {
    return { nSigFigs: 5 };
  }

  const magnitude = Math.floor(Math.log10(price));
  const groupingMagnitude = Math.floor(Math.log10(grouping));
  const baseNSigFigs = magnitude - groupingMagnitude + 1;

  if (baseNSigFigs >= 5) {
    const firstDigit = Math.floor(grouping / Math.pow(10, groupingMagnitude));
    if (firstDigit <= 1) {
      return { nSigFigs: 5 };
    }
    const mantissa = firstDigit <= 2 ? 2 : 5;
    return { nSigFigs: 5, mantissa };
  }

  // Clamp nSigFigs between 2 and 5 (API only supports these values)
  const clampedNSigFigs = Math.max(2, Math.min(5, baseNSigFigs)) as
    | 2
    | 3
    | 4
    | 5;
  return { nSigFigs: clampedNSigFigs };
}

/**
 * Calculate dynamic grouping options based on asset's mid price.
 * Uses "1-2-5 per decade" scale anchored to price magnitude.
 *
 * @param midPrice - The current mid price of the asset
 * @returns Array of grouping options suitable for the price magnitude
 * @example
 * calculateGroupingOptions(87000) → [1, 2, 5, 10, 100, 1000]           // BTC
 * calculateGroupingOptions(33)    → [0.001, 0.002, 0.005, 0.01, 0.1, 1] // HYPE
 * calculateGroupingOptions(0.002) → [0.000001, 0.00001, 0.0001]        // PUMP
 */
export function calculateGroupingOptions(midPrice: number): number[] {
  if (midPrice <= 0) {
    return [0.01, 0.1, 1]; // Fallback for invalid prices
  }

  const k = Math.floor(Math.log10(midPrice));
  const base = Math.pow(10, k - 4);
  const multipliers = [1, 2, 5, 10, 100, 1000];

  return multipliers.map((m) => base * m);
}

/**
 * Format grouping value for display (e.g., "0.001", "1", "100").
 *
 * @param value - The grouping value to format
 * @returns Formatted string representation
 */
export function formatGroupingLabel(value: number): string {
  if (value >= 1) {
    return value.toString();
  }
  // Calculate decimal places needed
  const decimals = Math.max(0, Math.ceil(-Math.log10(value)));
  return value.toFixed(decimals);
}

/**
 * Select a sensible default grouping option.
 * Picks a middle option that gives reasonable granularity.
 *
 * @param options - Array of available grouping options
 * @returns The recommended default grouping value
 */
export function selectDefaultGrouping(options: number[]): number {
  // Pick the 4th option (index 3) which is typically a good balance
  // For BTC: 10, for HYPE: 0.01, etc.
  return options[3] ?? options[Math.floor(options.length / 2)] ?? options[0];
}

/**
 * Aggregate order book levels by price grouping.
 * Groups prices into buckets, sums sizes, and recalculates cumulative totals.
 *
 * @param levels - Raw order book levels from API
 * @param groupingSize - Price bucket size (e.g., 10 means group by $10 increments)
 * @param side - 'bid' rounds down to bucket, 'ask' rounds up to bucket
 */
export function aggregateOrderBookLevels(
  levels: OrderBookLevel[],
  groupingSize: number,
  side: 'bid' | 'ask',
): OrderBookLevel[] {
  if (!levels.length || groupingSize <= 0) {
    return levels;
  }

  // Group levels by price bucket
  const buckets = new Map<
    number,
    { size: number; notional: number; price: number }
  >();

  for (const level of levels) {
    const price = parseFloat(level.price);
    const size = parseFloat(level.size);
    const notional = parseFloat(level.notional);

    // Round price to bucket
    // Bids: round down (floor) to include in lower bucket
    // Asks: round up (ceil) to include in higher bucket
    let bucketPrice: number;
    if (side === 'bid') {
      bucketPrice = Math.floor(price / groupingSize) * groupingSize;
    } else {
      bucketPrice = Math.ceil(price / groupingSize) * groupingSize;
    }

    const existing = buckets.get(bucketPrice);
    if (existing) {
      existing.size += size;
      existing.notional += notional;
    } else {
      buckets.set(bucketPrice, { size, notional, price: bucketPrice });
    }
  }

  // Convert buckets to array and sort
  const sortedBuckets = Array.from(buckets.values()).sort((a, b) =>
    side === 'bid' ? b.price - a.price : a.price - b.price,
  );

  // Calculate cumulative totals
  let cumulativeSize = 0;
  let cumulativeNotional = 0;

  return sortedBuckets.map((bucket) => {
    cumulativeSize += bucket.size;
    cumulativeNotional += bucket.notional;

    return {
      price: bucket.price.toString(),
      size: bucket.size.toString(),
      total: cumulativeSize.toString(),
      notional: bucket.notional.toFixed(2),
      totalNotional: cumulativeNotional.toFixed(2),
    };
  });
}

/**
 * Apply price grouping to an order book, returning trimmed bid/ask ladders and
 * the two denominators used to scale the depth bars: `maxTotal` for the
 * cumulative ladder and `maxSize` for the per-level one.
 *
 * When `grouping` is null (e.g. the stream is already server-aggregated), levels
 * are only trimmed — no client-side re-bucketing.
 */
export function groupOrderBook(
  orderBook: OrderBookData,
  grouping: number | null,
  maxLevels: number = ORDER_BOOK_AGGREGATED_LEVELS,
): {
  bids: OrderBookLevel[];
  asks: OrderBookLevel[];
  maxTotal: number;
  maxSize: number;
} {
  const bids = grouping
    ? aggregateOrderBookLevels(orderBook.bids, grouping, 'bid')
    : orderBook.bids;
  const asks = grouping
    ? aggregateOrderBookLevels(orderBook.asks, grouping, 'ask')
    : orderBook.asks;

  const trimmedBids = bids.slice(0, maxLevels);
  const trimmedAsks = asks.slice(0, maxLevels);

  const trimmed = [...trimmedBids, ...trimmedAsks];

  const maxTotal = trimmed.reduce((max, level) => {
    const total = Number.parseFloat(level.total);
    return Number.isFinite(total) && total > max ? total : max;
  }, 0);

  const maxSize = trimmed.reduce((max, level) => {
    const size = Number.parseFloat(level.size);
    return Number.isFinite(size) && size > max ? size : max;
  }, 0);

  return { bids: trimmedBids, asks: trimmedAsks, maxTotal, maxSize };
}

/**
 * Depth-bar width (0-100) for a level, scaled against whichever quantity the
 * ladder is listing by.
 *
 * `total` measures the level against the deepest cumulative total, so the bars
 * climb toward the edge of the book. `size` measures each level against the
 * largest single level, so a bar reads as that tick's own share of the ladder
 * rather than everything resting in front of it (TAT-3966).
 */
export function getDepthWidth(
  level: OrderBookLevel,
  max: number,
  metric: OrderBookListMetric,
): number {
  if (!Number.isFinite(max) || max <= 0) {
    return 0;
  }
  const value = Number.parseFloat(metric === 'size' ? level.size : level.total);
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.min((value / max) * 100, 100);
}

function formatUsd(value: number): string {
  if (!Number.isFinite(value)) {
    return ORDER_BOOK_FALLBACK_DISPLAY;
  }
  if (Math.abs(value) >= COMPACT_NOTATION_THRESHOLD) {
    return `$${formatLargeNumber(value, {
      decimals: COMPACT_NOTATION_DECIMALS,
    })}`;
  }
  return formatPerpsFiat(value, { ranges: PRICE_RANGES_UNIVERSAL });
}

function formatBase(value: number, szDecimals?: number): string {
  if (!Number.isFinite(value)) {
    return ORDER_BOOK_FALLBACK_DISPLAY;
  }
  if (Math.abs(value) >= COMPACT_NOTATION_THRESHOLD) {
    return formatLargeNumber(value, { decimals: COMPACT_NOTATION_DECIMALS });
  }
  return formatPositionSize(value, szDecimals);
}

/**
 * Exact decimal-place count for a number, via its exponential form so values
 * like 1e-7 and 0.002 are read off the mantissa/exponent instead of a
 * `Math.log10` result that can land just under an integer boundary.
 */
function countDecimalPlaces(value: number): number {
  const [mantissa, exponent] = Math.abs(value).toExponential().split('e');
  const mantissaDecimals = (mantissa.split('.')[1] ?? '').length;
  return Math.max(0, mantissaDecimals - Number(exponent));
}

/**
 * How every price in the ladder should be rendered.
 *
 * @property divisor - Value the price is divided by before formatting.
 * @property suffix - Magnitude suffix appended after the number.
 * @property decimals - Fixed decimals shown after dividing.
 */
export interface OrderBookPriceFormat {
  divisor: number;
  suffix: string;
  decimals: number;
}

/**
 * Resolve the one price format the whole ladder renders with.
 *
 * Everything is driven by the **active grouping increment**, because that is
 * the price step actually on screen and therefore the only precision that
 * carries information. Two rules fall out of it:
 *
 * Decimals match the grouping, capped at Hyperliquid's price precision for the
 * asset (`6 - szDecimals`). Fewer decimals collapses neighbouring levels into
 * one identical string (every PEPE level rendered as "$0.00001"); more is
 * noise, and letting it vary per row makes the column wobble — that is what
 * trailing-zero stripping caused: "$0.0021" between "$0.002099" and
 * "$0.002101".
 *
 * Magnitude is the one scale that leaves a mantissa in [1, 1000), so the suffix
 * always states the true magnitude — never a smaller scale, which is how
 * "$5,000K" (thousand separators inside an abbreviation) used to slip out. The
 * abbreviation is then kept only when it is no longer than the plain form.
 * Grouping by 1,000 means the last three digits never change, so "$69,000"
 * spends three characters on padding where "$69K" says the same thing, and
 * grouping by 10 needs two decimals to keep the step visible ("$61.47K"). The
 * same grouping of 1,000 against a $5M mid needs three decimals to stay at M
 * scale, which still beats "$5,000,000" and so renders "$5.000M"; against a
 * $61,470 mid it would give "$61.470K", longer than "$61,470", so that ladder
 * stays unabbreviated.
 *
 * The scale is resolved once from the mid price rather than per row, otherwise
 * levels either side of a boundary would render at different magnitudes.
 * Assets priced under $1,000 never reach a scale, so small-price ladders
 * (PUMP, PEPE) keep their full decimal form.
 *
 * @param grouping - Active price grouping increment, or null when unknown.
 * @param midPrice - Ladder mid price, used to pick the magnitude.
 * @param szDecimals - Asset base-size precision from Hyperliquid metadata.
 * @returns The shared format, or null to fall back to magnitude-based rules.
 */
export function getOrderBookPriceFormat(
  grouping: number | null,
  midPrice?: number | null,
  szDecimals?: number,
): OrderBookPriceFormat | null {
  if (grouping === null || !Number.isFinite(grouping) || grouping <= 0) {
    return null;
  }

  const maxDecimals =
    typeof szDecimals === 'number' && Number.isFinite(szDecimals)
      ? Math.max(0, MAX_PRICE_DECIMALS - szDecimals)
      : MAX_PRICE_DECIMALS;
  const plain: OrderBookPriceFormat = {
    divisor: 1,
    suffix: '',
    decimals: Math.min(countDecimalPlaces(grouping), maxDecimals),
  };

  if (typeof midPrice !== 'number' || !Number.isFinite(midPrice)) {
    return plain;
  }

  const magnitude = Math.abs(midPrice);
  const scale = PRICE_SCALES.find(
    (candidate) =>
      magnitude >= candidate.divisor &&
      magnitude < candidate.divisor * SCALE_STEP,
  );
  if (!scale) {
    return plain;
  }

  const decimals = countDecimalPlaces(grouping / scale.divisor);
  if (decimals > MAX_ABBREVIATED_PRICE_DECIMALS) {
    return plain;
  }

  const abbreviated: OrderBookPriceFormat = {
    divisor: scale.divisor,
    suffix: scale.suffix,
    decimals,
  };
  const isWorthIt =
    formatOrderBookPrice(midPrice, abbreviated).length <=
    formatOrderBookPrice(midPrice, plain).length;
  return isWorthIt ? abbreviated : plain;
}

/**
 * Range configs are rebuilt per decimal count, so cache them — the ladder
 * reformats every price on each live tick.
 */
const fixedDecimalRanges = new Map<number, FiatRangeConfig[]>();

function getFixedDecimalRanges(decimals: number): FiatRangeConfig[] {
  const cached = fixedDecimalRanges.get(decimals);
  if (cached) {
    return cached;
  }
  const ranges: FiatRangeConfig[] = [
    {
      condition: () => true,
      minimumDecimals: decimals,
      maximumDecimals: decimals,
      // 0 disables the "<$x" small-value substitution, which would otherwise
      // mask genuine sub-cent ladder prices.
      threshold: 0,
    },
  ];
  fixedDecimalRanges.set(decimals, ranges);
  return ranges;
}

/**
 * Format a ladder price with the shared format from `getOrderBookPriceFormat`.
 * Falls back to magnitude-based formatting when the format is unknown.
 */
export function formatOrderBookPrice(
  price: string | number,
  format: OrderBookPriceFormat | null,
): string {
  const value = typeof price === 'number' ? price : Number.parseFloat(price);
  if (!Number.isFinite(value)) {
    return ORDER_BOOK_FALLBACK_DISPLAY;
  }
  if (format === null) {
    return formatPerpsFiat(value, { ranges: PRICE_RANGES_UNIVERSAL });
  }
  const formatted = formatPerpsFiat(value / format.divisor, {
    ranges: getFixedDecimalRanges(format.decimals),
    stripTrailingZeros: false,
  });
  return `${formatted}${format.suffix}`;
}

/**
 * The numeric value a ladder row stands for, at the precision that row is
 * rendered with.
 *
 * Tapping a row prefills the order form, and the price it fills has to be the
 * one the user read. `formatOrderBookPrice` rounds every level to the shared
 * format, so a level carrying more precision than the ladder shows — a BTC row
 * displaying "$64,123" that sits on a raw `64123.4` — otherwise fills a decimal
 * that neither the row nor the market price ever displayed.
 *
 * Rounding here only ever drops digits, so the result keeps no more decimals
 * and no more significant figures than the venue's own price and stays on a
 * valid tick. Abbreviated formats round the scaled mantissa, since that is the
 * figure on screen ("$64.12K" means `64120`, not `64123.4`).
 *
 * @param price - Raw level price from the venue.
 * @param format - The ladder's shared price format, or null when unknown.
 * @returns The row's price as a plain decimal string.
 */
export function getOrderBookPriceValue(
  price: string,
  format: OrderBookPriceFormat | null,
): string {
  if (format === null) {
    return price;
  }

  const value = new BigNumber(price);
  if (!value.isFinite()) {
    return price;
  }

  const rounded = value
    .dividedBy(format.divisor)
    .decimalPlaces(format.decimals, BigNumber.ROUND_HALF_UP)
    .multipliedBy(format.divisor);

  // A format coarser than the level itself rounds it away entirely (a stale mid
  // sets the grouping while a fresh ladder arrives for a far cheaper asset).
  // Committing that zero would be worse than committing extra precision.
  return rounded.isGreaterThan(0) ? rounded.toFixed() : price;
}

/**
 * Format the value shown in the metric column based on currency + metric.
 *
 * Anything at or above 1,000 is abbreviated to one decimal ("$2.1K", "1.2M")
 * in both denominations; below that, USD uses fiat rules and base sizes use
 * the asset's `szDecimals`.
 */
export function formatColumnValue(
  level: OrderBookLevel,
  currency: OrderBookListCurrency,
  metric: OrderBookListMetric,
  szDecimals?: number,
): string {
  if (currency === 'usd') {
    const raw = metric === 'total' ? level.totalNotional : level.notional;
    return formatUsd(Number.parseFloat(raw));
  }
  const raw = metric === 'total' ? level.total : level.size;
  return formatBase(Number.parseFloat(raw), szDecimals);
}

/**
 * Format the bid/ask spread as a percentage string (e.g. "0.003%").
 */
export function formatSpreadPercent(spreadPercentage: number): string {
  if (!Number.isFinite(spreadPercentage)) {
    return ORDER_BOOK_FALLBACK_DISPLAY;
  }
  const rounded = Number(spreadPercentage.toFixed(SPREAD_PERCENT_DECIMALS));
  return `${rounded}%`;
}

/**
 * Compute the buy/sell depth ratio from the deepest displayed level on each side.
 */
export function getDepthRatio(
  bids: OrderBookLevel[],
  asks: OrderBookLevel[],
): { buyPercent: number; sellPercent: number } | null {
  const bidDepth = bids.length
    ? Number.parseFloat(bids[bids.length - 1].total)
    : 0;
  const askDepth = asks.length
    ? Number.parseFloat(asks[asks.length - 1].total)
    : 0;
  const safeBidDepth = Number.isFinite(bidDepth) ? bidDepth : 0;
  const safeAskDepth = Number.isFinite(askDepth) ? askDepth : 0;
  const totalDepth = safeBidDepth + safeAskDepth;
  if (totalDepth <= 0) {
    return null;
  }
  const buyPercent = Math.round((safeBidDepth / totalDepth) * 100);
  return { buyPercent, sellPercent: 100 - buyPercent };
}
