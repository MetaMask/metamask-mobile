import type { Trade } from '@metamask/social-controllers';
import type { CandleAvatarMarkerEntry } from '../mapFollowingPositionsToCandleAvatarMarkers';

/** Sheet trade filter: every trade, or one trade direction only. */
export type TradeFilter = 'all' | Trade['direction'];

/** Route params for `Routes.SOCIAL.CHART_MARKERS_SHEET`. */
export interface SocialMarkersBottomSheetParams {
  /**
   * Trades on the tapped candle. Plain, serializable data, in any order — the
   * sheet sorts newest first.
   */
  entries: CandleAvatarMarkerEntry[];
}
