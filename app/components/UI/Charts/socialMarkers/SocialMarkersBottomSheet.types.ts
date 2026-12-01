import type { CandleAvatarMarkerEntry } from './mapFollowingPositionsToCandleAvatarMarkers';

/** Bottom-sheet trade filter: every trade, buys only, or sells only. */
export type TradeFilter = 'all' | 'buy' | 'sell';

/** Route params for `Routes.SOCIAL.CHART_MARKERS_SHEET`. */
export interface SocialMarkersBottomSheetParams {
  /**
   * Trades behind the tapped avatar marker (one) or cluster (many). Plain,
   * serializable data, in any order — the sheet sorts newest first.
   */
  entries: CandleAvatarMarkerEntry[];
}
