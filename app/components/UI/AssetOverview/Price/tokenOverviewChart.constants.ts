import { Dimensions } from 'react-native';
import type {
  OHLCVTimePeriod,
  TimeRange,
} from '../../Charts/AdvancedChart/TimeRangeSelector';
import { TimePeriod } from '../../../hooks/useTokenHistoricalPrices';

/** Default token overview chart height, as a fraction of the screen height. */
export const DEFAULT_TOKEN_OVERVIEW_CHART_HEIGHT_RATIO = 0.25;
/** Smallest chart height the user can pick in Chart settings. */
export const MIN_TOKEN_OVERVIEW_CHART_HEIGHT_RATIO = 0.18;
/** Largest chart height the user can pick in Chart settings. */
export const MAX_TOKEN_OVERVIEW_CHART_HEIGHT_RATIO = 0.6;

/**
 * Returns a valid chart height ratio: clamped to the allowed range, or the
 * default when the value is missing or not a finite number.
 *
 * @param ratio - Stored or user-picked ratio of the screen height.
 * @returns A ratio within the allowed range.
 */
export const clampTokenOverviewChartHeightRatio = (ratio: unknown): number =>
  typeof ratio === 'number' && Number.isFinite(ratio)
    ? Math.min(
        MAX_TOKEN_OVERVIEW_CHART_HEIGHT_RATIO,
        Math.max(MIN_TOKEN_OVERVIEW_CHART_HEIGHT_RATIO, ratio),
      )
    : DEFAULT_TOKEN_OVERVIEW_CHART_HEIGHT_RATIO;

/**
 * Converts a chart height ratio to pixels.
 *
 * @param ratio - Fraction of the screen height.
 * @returns Chart height in pixels.
 */
export const getTokenOverviewChartHeight = (ratio: number): number =>
  Dimensions.get('screen').height * ratio;

/**
 * Token overview chart column height (AdvancedChart / TradingView + legacy line when shown).
 * Single source of truth so native SVG and WebView blocks align.
 */
export const TOKEN_OVERVIEW_CHART_HEIGHT = getTokenOverviewChartHeight(
  DEFAULT_TOKEN_OVERVIEW_CHART_HEIGHT_RATIO,
);

/** Minimum distributed price points to draw the legacy line chart (matches advanced fallback). */
export const CHART_DATA_THRESHOLD = 3;

/**
 * Min height for the token overview time-range row (advanced selector + legacy period nav).
 * Matches the TimeRangeSelector row so the controls and the content below
 * (e.g. Receive/More) do not shift.
 */
export const TOKEN_OVERVIEW_TIME_RANGE_ROW_HEIGHT = 34;

/**
 * Duration in milliseconds for each time period.
 * `null` for "all" (no fixed duration — falls back to index-based x-axis).
 */
const HOURS = 3_600_000;
const DAYS = 24 * HOURS;
export const TIME_PERIOD_MS: Record<TimePeriod, number | null> = {
  '1h': 1 * HOURS,
  '1d': 1 * DAYS,
  '1w': 7 * DAYS,
  '7d': 7 * DAYS,
  '1m': 30 * DAYS,
  '3m': 90 * DAYS,
  '1y': 365 * DAYS,
  '3y': 3 * 365 * DAYS,
  all: null,
};

/**
 * Single source of truth for candle intervals in the IntervalBar.
 * Maps each interval to the API timePeriod that returns enough history.
 *
 * To add a new interval: add one entry here. No other files need changes.
 * The UI pills, TypeScript type, type guard, and API mapping all derive from this.
 */
export const CHART_INTERVAL_CONFIGS: Record<string, OHLCVTimePeriod> = {
  '1m': '1d',
  '5m': '1d',
  '15m': '1d',
  '1h': '1w',
  '4h': '1m',
  '1d': '1m',
  '1w': '1y',
};

/** Ordered list of intervals for the IntervalBar UI pills. */
export const TOKEN_OVERVIEW_CHART_INTERVALS = Object.keys(
  CHART_INTERVAL_CONFIGS,
);

export type TokenOverviewChartInterval = keyof typeof CHART_INTERVAL_CONFIGS &
  string;

/** Default interval when none is persisted (matches 1D time-range WS default). */
export const DEFAULT_TOKEN_OVERVIEW_CHART_INTERVAL: TokenOverviewChartInterval =
  '15m';

export const isTokenOverviewChartInterval = (
  value: string | undefined | null,
): value is TokenOverviewChartInterval =>
  typeof value === 'string' && value in CHART_INTERVAL_CONFIGS;

/**
 * Time-range options shown in the IntervalBar when chart type is Line.
 * Matches the TimeRangeSelector options so the UX is consistent.
 */
export const LINE_CHART_TIME_RANGES: readonly TimeRange[] = [
  '1H',
  '1D',
  '1W',
  '1M',
  '1Y',
] as const;
