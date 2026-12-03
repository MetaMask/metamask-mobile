import type { Trade } from '@metamask/social-controllers';
import { tradeTimestampToMs } from '../../SocialFeed/utils/tradeTimestamp';
import type { AvatarMarker } from '../AdvancedChart/AdvancedChart.types';
import type {
  FollowingPositionActor,
  FollowingPositionItem,
  FollowingTokenPositionsResponse,
} from './types';
import { EMPTY_CANDLE_AVATAR_MARKERS } from './constants';

/**
 * The trade behind one {@link AvatarMarker}, kept so a marker tap can render the
 * trader + fill details without re-fetching. Keyed by marker id in
 * {@link CandleAvatarMarkerLookup}.
 */
export interface CandleAvatarMarkerEntry {
  /** The marker id; unique per fill, so it doubles as a stable list key. */
  id: string;
  actor: FollowingPositionActor;
  trade: Trade;
  position: FollowingPositionItem;
}

/** Marker id → its originating trade/actor (see {@link CandleAvatarMarkerEntry}). */
export type CandleAvatarMarkerLookup = Record<string, CandleAvatarMarkerEntry>;

/** Markers plus the id→trade lookup a marker tap renders from. */
export interface CandleAvatarMarkersResult {
  markers: AvatarMarker[];
  byId: CandleAvatarMarkerLookup;
}

/** USD size used to rank positions; missing/invalid values sort last. */
const positionValueOf = (position: FollowingPositionItem): number => {
  const value = position.positionValueUSD;
  return typeof value === 'number' && Number.isFinite(value)
    ? value
    : Number.NEGATIVE_INFINITY;
};

/**
 * Positions ordered biggest first by `positionValueUSD`. The sort is stable,
 * so equal (or missing) values keep the API's own order.
 */
const rankPositions = (
  items: readonly FollowingPositionItem[],
): FollowingPositionItem[] =>
  [...items].sort((a, b) => positionValueOf(b) - positionValueOf(a));

/**
 * Flattens the followed-by-me positions response into {@link AvatarMarker}s for
 * the candlestick (TradingView) chart.
 *
 * One marker per trade, carrying the raw trade timestamp in **milliseconds**.
 * The WebView buckets markers into the candle each trade falls in and draws a
 * single face per candle: the trade with the lowest `rank`. `rank` is the
 * trade's position index once positions are sorted by `positionValueUSD`
 * (0 = biggest trader), so every trade of the same position shares a rank.
 */
export function mapFollowingPositionsToCandleAvatarMarkers(
  response: FollowingTokenPositionsResponse | undefined | null,
): AvatarMarker[] {
  return mapFollowingPositionsToCandleAvatarMarkersWithLookup(response).markers;
}

/**
 * Same mapping as {@link mapFollowingPositionsToCandleAvatarMarkers}, but also
 * returns a `byId` lookup from marker id to its originating trade/actor so a
 * marker tap can render every trade on that candle.
 */
export function mapFollowingPositionsToCandleAvatarMarkersWithLookup(
  response: FollowingTokenPositionsResponse | undefined | null,
): CandleAvatarMarkersResult {
  if (!response?.items?.length) return EMPTY_CANDLE_AVATAR_MARKERS;

  const markers: AvatarMarker[] = [];
  const byId: CandleAvatarMarkerLookup = {};

  rankPositions(response.items).forEach((position, rank) => {
    const { actor } = position;
    if (!actor || !position.trades?.length) return;

    position.trades.forEach((trade, tradeIndex) => {
      const time = tradeTimestampToMs(trade.timestamp);
      if (!Number.isFinite(time)) return;
      const id = `${actor.profileId}-${trade.transactionHash}-${tradeIndex}`;
      markers.push({
        id,
        time,
        intent: trade.intent,
        rank,
        avatarUrl: actor.imageUrl ?? undefined,
        traderName: actor.name,
      });
      byId[id] = { id, actor, trade, position };
    });
  });

  // Chronological order: the avatar resolver downloads newest-first from it.
  markers.sort((a, b) => a.time - b.time);
  return { markers, byId };
}
