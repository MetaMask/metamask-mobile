import { tradeTimestampToMs } from '../../../SocialFeed/utils/tradeTimestamp';
import type { AvatarMarker } from '../../AdvancedChart/AdvancedChart.types';
import type { CandleAvatarMarkerEntry } from '../mapFollowingPositionsToCandleAvatarMarkers';

/**
 * Chart context sent with the chart events (Viewed, Marker Tapped): the chart
 * mode and the active timeframe selector. Same split as Chart Interacted: the
 * line chart (and candles without the interval bar) send the time range,
 * candles with the interval bar send the candle interval. The sheet events
 * always follow a marker tap, so they do not repeat it.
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

/**
 * Token the chart is for, sent with the chart events (Viewed, Marker Tapped)
 * so they join to Token Details Opened by token, not by order: Viewed can be
 * sent before Token Details Opened.
 */
// A type alias (not an interface) so it stays assignable to analytics properties.
// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
export type ChartSocialMarkersTokenContext = {
  /** Same value as Token Details Opened `chain_id`. */
  chain_id?: string;
  /** CAIP-19 asset id, EVM and non-EVM. */
  asset_id?: string;
};

/** One trade and its trader. Markers are token details only, so spot only. */
// A type alias (not an interface) so it stays assignable to analytics properties.
// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
export type ChartSocialMarkerTradeProperties = {
  trader_address: string;
  trader_username: string;
  direction: 'buy' | 'sell';
};

export type ChartSocialMarkersViewedProperties =
  ChartSocialMarkersTokenContext &
    ChartSocialMarkersChartContext & {
      /** Trades in the chart's load window (sum of the badge numbers). */
      marker_count: number;
      /**
       * Every trade the API returned for the token, any time. With
       * `marker_count` 0, tells trades outside this timeframe (> 0) from no
       * trades at all (0).
       */
      total_marker_count: number;
    };

export type ChartSocialMarkerTappedProperties = ChartSocialMarkersTokenContext &
  ChartSocialMarkersChartContext &
  Partial<ChartSocialMarkerTradeProperties> & {
    /** Trades under the tapped marker (its badge number, or 1). */
    marker_count: number;
    /** Distinct traders under the tapped marker. */
    trader_count: number;
  };

// A type alias (not an interface) so it stays assignable to analytics properties.
// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
export type ChartSocialMarkersSheetViewedProperties = {
  /** True when the trades mix buys and sells (All / Buys / Sells shown). */
  has_filters: boolean;
};

export type ChartSocialMarkersSheetRowTappedProperties =
  ChartSocialMarkerTradeProperties & {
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
 * Drops empty token fields, so a missing chain or asset id is omitted.
 *
 * @param token - Chain and asset id of the chart's token.
 * @returns Only the fields that have a value.
 */
export const definedTokenContext = ({
  chain_id: chainId,
  asset_id: assetId,
}: ChartSocialMarkersTokenContext): ChartSocialMarkersTokenContext => ({
  ...(chainId ? { chain_id: chainId } : {}),
  ...(assetId ? { asset_id: assetId } : {}),
});

/**
 * Counts the distinct traders behind a set of trades.
 *
 * @param entries - Trades behind the markers.
 * @returns The number of distinct traders.
 */
export const countDistinctTraders = (
  entries: readonly CandleAvatarMarkerEntry[],
): number => new Set(entries.map(({ actor }) => actor.profileId)).size;

/**
 * The trader and trade fields of one marker entry.
 *
 * @param entry - The trade behind a marker.
 * @returns Trader address and name, and trade direction.
 */
export const buildMarkerTradeProperties = ({
  actor,
  trade,
}: CandleAvatarMarkerEntry): ChartSocialMarkerTradeProperties => ({
  trader_address: actor.address,
  trader_username: actor.name,
  direction: trade.direction,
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

/**
 * Properties of a tapped marker: chart context, trade and trader counts, and
 * the trader drawn on the marker face.
 *
 * @param entries - Trades under the tapped marker.
 * @param markers - Every marker, for each trade's rank.
 * @param context - Chart mode and active timeframe.
 * @param token - Chain and asset id of the chart's token.
 * @returns The Marker Tapped properties.
 */
export const buildMarkerTappedProperties = (
  entries: readonly CandleAvatarMarkerEntry[],
  markers: readonly AvatarMarker[],
  context: ChartSocialMarkersChartContext,
  token: ChartSocialMarkersTokenContext = {},
): ChartSocialMarkerTappedProperties => {
  const faceEntry = getMarkerFaceEntry(entries, markers);
  return {
    ...definedTokenContext(token),
    ...context,
    marker_count: entries.length,
    trader_count: countDistinctTraders(entries),
    ...(faceEntry ? buildMarkerTradeProperties(faceEntry) : {}),
  };
};

const finiteOrUndefined = (value?: number | null): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) ? value : undefined;

/**
 * Properties of a tapped row in the markers sheet.
 *
 * @param entry - The tapped trade.
 * @param context - Row position and active filter.
 * @returns The Sheet Row Tapped properties.
 */
export const buildSheetRowTappedProperties = (
  entry: CandleAvatarMarkerEntry,
  context: { row_index: number; filter: 'all' | 'buy' | 'sell' },
): ChartSocialMarkersSheetRowTappedProperties => {
  const { trade, position } = entry;
  const positionValue = finiteOrUndefined(position.positionValueUSD);
  const pnlPercent = finiteOrUndefined(position.pnlPercent);
  return {
    ...buildMarkerTradeProperties(entry),
    intent: trade.intent,
    amount_usd: trade.usdCost,
    trade_timestamp: tradeTimestampToMs(trade.timestamp),
    ...(positionValue === undefined
      ? {}
      : { position_value_usd: positionValue }),
    ...(pnlPercent === undefined ? {} : { pnl_percent: pnlPercent }),
    ...context,
  };
};
