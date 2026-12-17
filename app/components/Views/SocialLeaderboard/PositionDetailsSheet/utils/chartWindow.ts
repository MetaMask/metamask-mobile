import { strings } from '../../../../../../locales/i18n';
import type { TokenPrice } from '../../../../hooks/useTokenHistoricalPrices';
import { formatTradeTime } from '../../../../UI/SocialFeed/utils/formatters';
import { PERIOD_DURATION_MS } from '../../TraderPositionView/traderPositionData';

const DAY_MS = 24 * 60 * 60 * 1000;
/** Month-only ticks need at least a month of spacing to avoid duplicates. */
const MONTH_AXIS_MIN_TICK_MS = 31 * DAY_MS;
/** At this span, endpoint months can repeat across years, so include the year. */
const YEAR_AXIS_SPAN_MS = 365 * DAY_MS;

/** Fetch buckets matching the spot API and Hyperliquid candle intervals. */
export const CHART_PERIODS = ['1D', '1W', '1M', 'All'] as const;
export type ChartPeriod = (typeof CHART_PERIODS)[number];

export interface ChartWindow {
  startMs: number;
  endMs: number;
}

/** Smallest fetch bucket that covers `spanMs`. */
export function chartPeriodForSpan(spanMs: number): ChartPeriod {
  if (spanMs <= PERIOD_DURATION_MS['1D']) return '1D';
  if (spanMs <= PERIOD_DURATION_MS['1W']) return '1W';
  if (spanMs <= PERIOD_DURATION_MS['1M']) return '1M';
  return 'All';
}

/**
 * Chart window for a position: starts at the trader's first trade and ends now,
 * or falls back to `All` when there is no position or trade timestamp.
 */
export function chartWindowForPosition(
  firstTradeMs: number | undefined,
  nowMs: number,
): ChartWindow {
  if (
    firstTradeMs != null &&
    Number.isFinite(firstTradeMs) &&
    firstTradeMs > 0 &&
    firstTradeMs < nowMs
  ) {
    return { startMs: firstTradeMs, endMs: nowMs };
  }
  return { startMs: nowMs - PERIOD_DURATION_MS.All, endMs: nowMs };
}

/**
 * Drops the points before the window. Keeps the full series when trimming
 * would leave too little to draw a line.
 */
export function sliceToWindow(
  prices: readonly TokenPrice[],
  chartWindow: ChartWindow,
): TokenPrice[] {
  const sliced = prices.filter(
    (point) => Number(point[0]) >= chartWindow.startMs,
  );
  return sliced.length >= 2 ? sliced : [...prices];
}

/**
 * Evenly spaced x-axis labels in the same shapes the asset charts use:
 * `HH:mm` on a day, `M/D` on shorter or tightly spaced windows, and month or
 * month-year when wider ticks make those labels unambiguous.
 */
export function buildTimeAxisLabels(
  chartWindow: ChartWindow,
  count: number,
): string[] {
  if (count < 2) return [];
  const span = chartWindow.endMs - chartWindow.startMs;
  const period = chartPeriodForSpan(span);
  const tickIntervalMs = span / (count - 1);
  const dates = Array.from(
    { length: count },
    (_, index) => new Date(chartWindow.startMs + (span * index) / (count - 1)),
  );
  const hasRepeatedMonth =
    new Set(dates.map((date) => date.getMonth())).size < count;
  const hasRepeatedMonthDay =
    new Set(dates.map((date) => `${date.getMonth()}/${date.getDate()}`)).size <
    count;
  const includeYear =
    period === 'All' &&
    (span >= YEAR_AXIS_SPAN_MS ||
      (tickIntervalMs < MONTH_AXIS_MIN_TICK_MS
        ? hasRepeatedMonthDay
        : hasRepeatedMonth));
  return dates.map((date) =>
    formatAxisLabel(date, period, tickIntervalMs, includeYear),
  );
}

function formatAxisLabel(
  date: Date,
  period: ChartPeriod,
  tickIntervalMs: number,
  includeYear: boolean,
): string {
  if (period === '1D') return formatHourMinute(date);
  if (period === 'All') {
    if (includeYear) return formatMonthYear(date);
    return tickIntervalMs < MONTH_AXIS_MIN_TICK_MS
      ? formatNumericMonthDay(date)
      : strings(`date.months.${date.getMonth()}`);
  }
  return formatNumericMonthDay(date);
}

/** 24-hour `HH:mm`, the time tick the asset charts use inside a day. */
function formatHourMinute(date: Date): string {
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

function formatNumericMonthDay(date: Date): string {
  return `${date.getMonth() + 1}/${date.getDate()}`;
}

function formatMonthYear(date: Date): string {
  const month = strings(`date.months.${date.getMonth()}`);
  return `${month} ${date.getFullYear()}`;
}

function formatMonthDay(date: Date): string {
  const month = strings(`date.months.${date.getMonth()}`);
  return `${month} ${date.getDate()}`;
}

/** `Oct 11, 5:17 am`, for the scrubbed point under the price header. */
export function formatChartTimestamp(timestampMs: number): string {
  const date = new Date(timestampMs);
  const monthDay = formatMonthDay(date);
  return `${monthDay}, ${formatTradeTime(timestampMs)}`;
}

/** Change over the last 24h, read from the point closest to a day ago. */
export function deriveDailyChangePercent(
  prices: readonly TokenPrice[],
  nowMs: number,
): number | undefined {
  if (prices.length < 2) return undefined;
  const first = prices.at(0);
  const end = prices.at(-1);
  if (!first || !end || !first[1]) return undefined;

  const dayAgo = nowMs - DAY_MS;
  const start = prices.reduce(
    (best, point) =>
      Math.abs(Number(point[0]) - dayAgo) < Math.abs(Number(best[0]) - dayAgo)
        ? point
        : best,
    first,
  );
  return ((end[1] - start[1]) / start[1]) * 100;
}
