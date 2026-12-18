import { curveCatmullRom } from 'd3-shape';
import { getFormatters } from '../../../../hooks/useFormatters';
import { PredictPriceHistoryInterval } from '../../types';

export const DEFAULT_EMPTY_LABEL = '';
export const LINE_CURVE = curveCatmullRom.alpha(0.2);
export const CHART_HEIGHT = 192;
export const CHART_CONTENT_INSET = {
  top: 8,
  bottom: 4,
  left: 8,
  right: 48,
};
export const MAX_SERIES = 3;
export const MS_IN_SECOND = 1000;
export const DAY_IN_MS = 24 * 60 * 60 * 1000;

const MAX_INTERVAL_SHORT_RANGE_THRESHOLD_IN_MS = 30 * DAY_IN_MS;

export const getTimestampInMs = (timestamp: number): number =>
  timestamp > 1_000_000_000_000 ? timestamp : timestamp * MS_IN_SECOND;

export interface FormatPriceHistoryLabelOptions {
  timeRangeMs?: number;
}

const NO_DATE_TIME_FIELDS: Intl.DateTimeFormatOptions = {
  month: undefined,
  day: undefined,
  year: undefined,
  hour: undefined,
  minute: undefined,
  hour12: undefined,
};

const formatDateTimeFields = (
  timestampMs: number,
  fields: Intl.DateTimeFormatOptions,
): string =>
  getFormatters().formatDateTime(timestampMs, {
    ...NO_DATE_TIME_FIELDS,
    ...fields,
  });

export const formatPriceHistoryLabel = (
  timestamp: number,
  interval: PredictPriceHistoryInterval | string,
  options?: FormatPriceHistoryLabelOptions,
) => {
  const timestampMs = getTimestampInMs(timestamp);
  const timeRangeMs =
    typeof options?.timeRangeMs === 'number' ? options.timeRangeMs : null;

  const shouldUseShortMaxFormat =
    interval === PredictPriceHistoryInterval.MAX &&
    typeof timeRangeMs === 'number' &&
    timeRangeMs > 0 &&
    timeRangeMs < MAX_INTERVAL_SHORT_RANGE_THRESHOLD_IN_MS;

  if (shouldUseShortMaxFormat) {
    if (timeRangeMs !== null && timeRangeMs < DAY_IN_MS) {
      return formatDateTimeFields(timestampMs, {
        hour: 'numeric',
        minute: '2-digit',
      });
    }
    return formatDateTimeFields(timestampMs, {
      month: 'short',
      day: 'numeric',
    });
  }

  switch (interval) {
    case PredictPriceHistoryInterval.ONE_HOUR:
    case PredictPriceHistoryInterval.SIX_HOUR:
    case PredictPriceHistoryInterval.ONE_DAY:
      return formatDateTimeFields(timestampMs, {
        hour: 'numeric',
        minute: '2-digit',
      });
    case PredictPriceHistoryInterval.ONE_WEEK:
      return formatDateTimeFields(timestampMs, {
        weekday: 'short',
        hour: 'numeric',
      });
    case PredictPriceHistoryInterval.ONE_MONTH:
      return formatDateTimeFields(timestampMs, {
        month: 'short',
        day: 'numeric',
      });
    case PredictPriceHistoryInterval.MAX:
    default:
      return formatDateTimeFields(timestampMs, {
        month: 'short',
        year: '2-digit',
      });
  }
};

/** Formats a 0-100 chart value as a percent in the app language, with fewer decimals as the range grows. */
export const formatTickPercent = (value: number, range: number) => {
  const decimals = range < 1 ? 2 : range < 10 ? 1 : 0;
  const rounded = Number.isFinite(value) ? Number(value.toFixed(decimals)) : 0;

  return getFormatters().formatNumber(rounded / 100, {
    style: 'percent',
    minimumFractionDigits: Number.isFinite(value) ? decimals : 0,
    maximumFractionDigits: decimals,
    useGrouping: false,
  });
};
