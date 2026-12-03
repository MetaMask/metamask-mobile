import { isPerpTrade } from '../../../SocialFeed/utils/perp';
import { tradeTimestampToMs } from '../../../SocialFeed/utils/tradeTimestamp';
import type { AvatarMarker } from '../../AdvancedChart/AdvancedChart.types';
import type { CandleAvatarMarkerEntry } from '../mapFollowingPositionsToCandleAvatarMarkers';

/**
 * Chart context sent with every Chart Social Markers event: the chart mode
 * and the active timeframe selector. Same split as Chart Interacted: the line
 * chart (and candles without the interval bar) send the time range, candles
 * with the interval bar send the candle interval.
 */
// A type alias (not an interface) so it stays assignable to analytics properties.
// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
export type ChartSocialMarkersChartContext = {
  chart_type: 'candlestick' | 'line';
  /** Selected time range, for example `1D`. */
  chart_timeframe?: string;
  /** Candle interval, for example `1h`. Candles with the interval bar only. */
  chart_granularity?: string;
};

/** Trade and trader counts for a set of markers. */
// A type alias (not an interface) so it stays assignable to analytics properties.
// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
export type ChartSocialMarkersSummary = {
  /** Trades. */
  marker_count: number;
  /** Distinct traders. */
  trader_count: number;
  buy_count: number;
  sell_count: number;
};

/** One trade and its trader. */
// A type alias (not an interface) so it stays assignable to analytics properties.
// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
export type ChartSocialMarkerTradeProperties = {
  trader_address: string;
  trader_username: string;
  direction: 'buy' | 'sell';
  trade_type: 'spot' | 'perp';
};

export type ChartSocialMarkersViewedProperties =
  ChartSocialMarkersChartContext &
    ChartSocialMarkersSummary & {
      /**
       * Every trade the API returned for the token, any time. With
       * `marker_count` 0, tells trades outside this timeframe (> 0) from no
       * trades at all (0).
       */
      total_marker_count: number;
    };

export type ChartSocialMarkerTappedProperties = ChartSocialMarkersChartContext &
  ChartSocialMarkersSummary &
  Partial<ChartSocialMarkerTradeProperties>;

export type ChartSocialMarkersSheetViewedProperties =
  ChartSocialMarkersChartContext &
    ChartSocialMarkersSummary & {
      source: string;
      /** Whether the All / Buys / Sells filter row is shown. */
      has_filters: boolean;
    };

export type ChartSocialMarkersSheetRowTappedProperties =
  ChartSocialMarkersChartContext &
    ChartSocialMarkerTradeProperties & {
      source: string;
      intent: 'enter' | 'exit';
      amount_usd: number;
      /** Trade time, Unix ms. */
      trade_timestamp: number;
      position_value_usd?: number;
      pnl_percent?: number;
      /** Zero-based row position in the visible (filtered) list. */
      row_index: number;
      filter: 'all' | 'buy' | 'sell';
    };

/**
 * Counts trades, distinct traders, buys and sells.
 *
 * @param entries - Trades behind the markers.
 * @returns The summary properties.
 */
export const summarizeMarkerEntries = (
  entries: readonly CandleAvatarMarkerEntry[],
): ChartSocialMarkersSummary => {
  const traders = new Set<string>();
  let buyCount = 0;
  for (const { actor, trade } of entries) {
    traders.add(actor.profileId);
    if (trade.direction === 'buy') buyCount += 1;
  }
  return {
    marker_count: entries.length,
    trader_count: traders.size,
    buy_count: buyCount,
    sell_count: entries.length - buyCount,
  };
};

/**
 * The trader and trade fields of one marker entry.
 *
 * @param entry - The trade behind a marker.
 * @returns Trader address and name, trade direction and spot / perp type.
 */
export const buildMarkerTradeProperties = ({
  actor,
  trade,
}: CandleAvatarMarkerEntry): ChartSocialMarkerTradeProperties => ({
  trader_address: actor.address,
  trader_username: actor.name,
  direction: trade.direction,
  trade_type: isPerpTrade(trade) ? 'perp' : 'spot',
});

/**
 * The trade whose face a tapped marker shows: the lowest rank (biggest
 * trader), ties going to the latest trade, as the chart draws it.
 *
 * @param entries - Trades under the tapped marker.
 * @param markers - Every marker, for each trade's rank.
 * @returns The face's trade, or undefined when `entries` is empty.
 */
export const getMarkerFaceEntry = (
  entries: readonly CandleAvatarMarkerEntry[],
  markers: readonly AvatarMarker[],
): CandleAvatarMarkerEntry | undefined => {
  const ids = new Set(entries.map(({ id }) => id));
  const byId = new Map(
    markers.filter(({ id }) => ids.has(id)).map((m) => [m.id, m]),
  );
  const rankOf = (id: string) => byId.get(id)?.rank ?? Number.POSITIVE_INFINITY;
  const timeOf = (id: string) => byId.get(id)?.time ?? 0;
  return entries.reduce<CandleAvatarMarkerEntry | undefined>((best, entry) => {
    if (!best) return entry;
    const rankDiff = rankOf(entry.id) - rankOf(best.id);
    if (rankDiff !== 0) return rankDiff < 0 ? entry : best;
    return timeOf(entry.id) > timeOf(best.id) ? entry : best;
  }, undefined);
};

const finiteOrUndefined = (value?: number | null): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) ? value : undefined;

/**
 * Properties of a tapped row in the markers sheet.
 *
 * @param entry - The tapped trade.
 * @param context - Chart context, source, row position and active filter.
 * @returns The Sheet Row Tapped properties.
 */
export const buildSheetRowTappedProperties = (
  entry: CandleAvatarMarkerEntry,
  context: ChartSocialMarkersChartContext & {
    source: string;
    row_index: number;
    filter: 'all' | 'buy' | 'sell';
  },
): ChartSocialMarkersSheetRowTappedProperties => {
  const { trade, position } = entry;
  const positionValue = finiteOrUndefined(position.positionValueUSD);
  const pnlPercent = finiteOrUndefined(position.pnlPercent);
  return {
    ...context,
    ...buildMarkerTradeProperties(entry),
    intent: trade.intent,
    amount_usd: trade.usdCost,
    trade_timestamp: tradeTimestampToMs(trade.timestamp),
    ...(positionValue === undefined
      ? {}
      : { position_value_usd: positionValue }),
    ...(pnlPercent === undefined ? {} : { pnl_percent: pnlPercent }),
  };
};
