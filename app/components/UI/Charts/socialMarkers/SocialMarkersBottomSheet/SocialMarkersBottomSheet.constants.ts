import type { TradeFilter } from './SocialMarkersBottomSheet.types';

/** Trader avatar diameter (px) in a sheet row. */
export const ROW_AVATAR_SIZE = 36;

/** Max height (px) of the trade list, so a busy candle doesn't fill the screen. */
export const LIST_MAX_HEIGHT = 360;

/** Filter chips shown when the tapped candle mixes buys and sells. */
export const FILTER_OPTIONS: readonly {
  value: TradeFilter;
  labelKey: string;
}[] = [
  { value: 'all', labelKey: 'social_leaderboard.feed.all' },
  {
    value: 'buy',
    labelKey: 'social_leaderboard.chart_markers_sheet.filter_buys',
  },
  {
    value: 'sell',
    labelKey: 'social_leaderboard.chart_markers_sheet.filter_sells',
  },
];
