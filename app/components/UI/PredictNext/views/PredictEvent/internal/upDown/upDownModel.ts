import type {
  LivelineChartProps,
  LivelinePoint,
} from '../../../../../Charts/LivelineChart/LivelineChart.types';
import type {
  LiveIndexSeries,
  LiveIndexSeriesStatus,
} from '../../../../events/window';
import type { PredictIndexPoint } from '../../../../contracts/v1/liveData';
import type { PredictMarket } from '../../../../types';

/** The last stretch of a window: the countdown turns red, as on the card. */
export const UP_DOWN_FINAL_SECONDS_MS = 60_000;

/**
 * The page states of an Up/Down window.
 *
 * - `live`: the window is open and trades.
 * - `closed`: the window is over (or its Market stopped trading) and the result is not known yet.
 * - `resolved`: the Market has a `result`.
 *
 * The last 60 seconds are still `live`: only the countdown shows them.
 */
export type UpDownPagePhase = 'live' | 'closed' | 'resolved';

const ENDED_MARKET_STATUSES: ReadonlySet<PredictMarket['status']> = new Set([
  'closed',
  'determined',
  'disputed',
  'amended',
  'finalized',
]);

export const getUpDownPagePhase = (
  market: PredictMarket,
  isWindowOver: boolean,
): UpDownPagePhase => {
  if (market.result !== undefined) {
    return 'resolved';
  }
  if (isWindowOver || ENDED_MARKET_STATUSES.has(market.status)) {
    return 'closed';
  }
  return 'live';
};

/**
 * Whether an open Up/Down window should re-read the Event while waiting for
 * Kalshi to set `priceToBeat` or open the Market from `initialized`.
 */
export const shouldRefreshOpenWindow = (
  phase: UpDownPagePhase,
  priceToBeat: string | null | undefined,
  marketStatus: PredictMarket['status'],
): boolean =>
  phase === 'live' && (!priceToBeat || marketStatus === 'initialized');

/**
 * Whether an ended Up/Down window should re-read the Event while waiting for
 * its `result` or `settledPrice`.
 */
export const shouldRefreshWindowResult = (
  phase: UpDownPagePhase,
  settledPrice: string | null | undefined,
): boolean => phase === 'closed' || (phase === 'resolved' && !settledPrice);

/**
 * What the chart area shows.
 *
 * - `live`: the animated chart.
 * - `paused`: the chart with its last data, no animation (the window ended, or the screen does not watch).
 * - `stale`: the chart with its last data, no animation, and a "delayed" note.
 * - `loading`: a skeleton, while the first points arrive.
 * - `disconnected`: no live data: no connection, too many errors, or a stale series with nothing to draw.
 * - `empty`: nothing to draw for an ended window: the chart is hidden.
 */
export type UpDownChartState =
  | 'live'
  | 'paused'
  | 'stale'
  | 'loading'
  | 'disconnected'
  | 'empty';

/** Fewest points for a line. Fewer show a skeleton or the empty state. */
export const UP_DOWN_CHART_MIN_POINTS = 2;

export const getUpDownChartState = ({
  isWatchAllowed,
  isOffline = !isWatchAllowed,
  status,
  pointCount,
  isOver = false,
}: {
  /** The device and the connection may hold the live watch. */
  isWatchAllowed: boolean;
  /** True when the device has no usable internet (`networkTier === 'NONE'`). */
  isOffline?: boolean;
  status: LiveIndexSeriesStatus;
  pointCount: number;
  /**
   * The window is over. The server has released it, so a watch that restarts
   * (the screen came back into focus) can only fail or stay silent. That is
   * no outage: show the last data, paused, or nothing.
   */
  isOver?: boolean;
}): UpDownChartState => {
  const canDraw = pointCount >= UP_DOWN_CHART_MIN_POINTS;
  if (isOver) {
    return canDraw ? 'paused' : 'empty';
  }
  if (!isWatchAllowed) {
    return isOffline ? 'disconnected' : 'paused';
  }
  if (status === 'stopped') {
    return 'disconnected';
  }
  switch (status) {
    case 'final':
      return canDraw ? 'paused' : 'empty';
    case 'stale':
      return canDraw ? 'stale' : 'disconnected';
    case 'idle':
      return canDraw ? 'paused' : 'loading';
    case 'loading':
    case 'live':
    default:
      return canDraw ? 'live' : 'loading';
  }
};

/** The live series as LivelineChart points (seconds, numbers), oldest first. */
export const toLivelinePoints = (
  points: readonly PredictIndexPoint[],
): LivelinePoint[] => {
  const result: LivelinePoint[] = [];
  for (const point of points) {
    const time = Date.parse(point.time) / 1000;
    const value = Number(point.value);
    if (Number.isFinite(time) && Number.isFinite(value)) {
      result.push({ time, value });
    }
  }
  return result;
};

const SECONDS_PER_MINUTE = 60;
/** The window length when the Event's times are not usable. */
const DEFAULT_WINDOW_SECS = 15 * SECONDS_PER_MINUTE;

/**
 * The time span the chart shows: from the window open to the newest point,
 * rounded up to a whole minute so the chart fills its width and the span
 * changes at most once a minute. Never less than a minute, never more than
 * the window.
 */
export const getUpDownChartWindowSecs = (
  startsAt: string,
  endsAt: string,
  newestTimeSecs: number | undefined,
): number => {
  const startSecs = Date.parse(startsAt) / 1000;
  const endSecs = Date.parse(endsAt) / 1000;
  const duration =
    Number.isFinite(startSecs) &&
    Number.isFinite(endSecs) &&
    endSecs > startSecs
      ? endSecs - startSecs
      : DEFAULT_WINDOW_SECS;
  if (newestTimeSecs === undefined || !Number.isFinite(startSecs)) {
    return duration;
  }
  const elapsed = newestTimeSecs - startSecs;
  const rounded = Math.ceil(elapsed / SECONDS_PER_MINUTE) * SECONDS_PER_MINUTE;
  return Math.min(duration, Math.max(SECONDS_PER_MINUTE, rounded));
};

/**
 * Whole-dollar axis and tooltip values for LivelineChart ("$60,461"), as on
 * the Polymarket Up/Down page. A function body string: functions cannot
 * cross the WebView bridge.
 */
export const UP_DOWN_FORMAT_VALUE =
  "const sign = v < 0 ? '-' : ''; " +
  'const whole = String(Math.round(Math.abs(v))); ' +
  "return sign + '$' + whole.replace(/\\B(?=(\\d{3})+(?!\\d))/g, ',')";

/** 12-hour `h:mm:ss` time-axis labels, as on the Polymarket Up/Down page. */
export const UP_DOWN_FORMAT_TIME =
  'const d = new Date(t * 1000); ' +
  'const h = d.getHours() % 12 || 12; ' +
  "const m = String(d.getMinutes()).padStart(2, '0'); " +
  "const s = String(d.getSeconds()).padStart(2, '0'); " +
  "return h + ':' + m + ':' + s";

const MIN_BOTTOM_PADDING_PX = 64;
const BOTTOM_PADDING_HEIGHT_RATIO = 0.15;
const RIGHT_PADDING_PX = 64;

export type UpDownLivelineProps = Omit<
  LivelineChartProps,
  'height' | 'onChartReady' | 'onError'
>;

/**
 * The LivelineChart props of the Up/Down page: the same look as the
 * Polymarket Up/Down chart (the coin's colour, a grid, no badge, no momentum,
 * no range controls) and a reference line at the price to beat.
 */
export const getUpDownLivelineProps = ({
  data,
  value,
  priceToBeat,
  windowSecs,
  color,
  height,
  isPaused,
  targetLabel,
}: {
  data: LivelinePoint[];
  value: number;
  priceToBeat: number | undefined;
  windowSecs: number;
  color: string;
  height: number;
  isPaused: boolean;
  targetLabel: string;
}): UpDownLivelineProps => ({
  data,
  value,
  window: windowSecs,
  color,
  lineWidth: 2,
  grid: true,
  hideControls: true,
  badge: false,
  momentum: false,
  paused: isPaused,
  padding: {
    top: 8,
    right: RIGHT_PADDING_PX,
    bottom: Math.max(
      MIN_BOTTOM_PADDING_PX,
      Math.round(height * BOTTOM_PADDING_HEIGHT_RATIO),
    ),
  },
  referenceLine:
    priceToBeat === undefined
      ? undefined
      : { value: priceToBeat, label: targetLabel },
  formatValue: UP_DOWN_FORMAT_VALUE,
  formatTime: UP_DOWN_FORMAT_TIME,
});

/** The price to beat as a number, or `undefined` while it is not set. */
export const parseWindowNumber = (
  value: string | null | undefined,
): number | undefined => {
  if (value === null || value === undefined || value.trim() === '') {
    return undefined;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
};

/**
 * The price that settled the window: the backend's `settledPrice`, else the
 * final settlement average of the live series, else `undefined`.
 */
export const getSettledPrice = (
  settledPrice: string | null | undefined,
  latest: LiveIndexSeries['latest'],
): string | undefined => {
  if (settledPrice) {
    return settledPrice;
  }
  if (latest?.settlementAverage?.final) {
    return latest.settlementAverage.value ?? latest.average60s;
  }
  return undefined;
};

/** Chart line colour per coin, as on the Polymarket Up/Down page. */
const COIN_ACCENT_COLOR: Record<string, string> = {
  BTC: 'rgb(247, 147, 26)',
  ETH: 'rgb(94, 109, 183)',
};
const DEFAULT_ACCENT_COLOR = 'rgb(245, 158, 11)';

export const getCoinAccentColor = (coin: string): string =>
  COIN_ACCENT_COLOR[coin.toUpperCase()] ?? DEFAULT_ACCENT_COLOR;

const CHART_HEIGHT_MIN_WITH_POSITIONS = 280;
const CHART_HEIGHT_MAX_WITH_POSITIONS = 430;
const CHART_HEIGHT_MIN_NO_POSITIONS = 420;
const CHART_HEIGHT_MAX_NO_POSITIONS = 560;
const CHART_HEIGHT_RATIO_WITH_POSITIONS = 0.44;
const CHART_HEIGHT_RATIO_NO_POSITIONS = 0.55;

/**
 * The chart height, as on the Polymarket Up/Down page: about half the
 * screen, and smaller when Positions follow so the first one stays visible.
 */
export const getUpDownChartHeight = (
  windowHeight: number,
  hasPositions: boolean,
): number =>
  hasPositions
    ? Math.min(
        CHART_HEIGHT_MAX_WITH_POSITIONS,
        Math.max(
          CHART_HEIGHT_MIN_WITH_POSITIONS,
          Math.round(windowHeight * CHART_HEIGHT_RATIO_WITH_POSITIONS),
        ),
      )
    : Math.min(
        CHART_HEIGHT_MAX_NO_POSITIONS,
        Math.max(
          CHART_HEIGHT_MIN_NO_POSITIONS,
          Math.round(windowHeight * CHART_HEIGHT_RATIO_NO_POSITIONS),
        ),
      );
