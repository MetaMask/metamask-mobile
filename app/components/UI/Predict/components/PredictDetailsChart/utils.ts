import { curveCatmullRom } from 'd3-shape';
import I18n from '../../../../../../locales/i18n';
import { getIntlDateTimeFormatter } from '../../../../../util/intl';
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

export const formatPriceHistoryLabel = (
  timestamp: number,
  interval: PredictPriceHistoryInterval | string,
  options?: FormatPriceHistoryLabelOptions,
) => {
  const date = new Date(getTimestampInMs(timestamp));
  const timeRangeMs =
    typeof options?.timeRangeMs === 'number' ? options.timeRangeMs : null;

  const shouldUseShortMaxFormat =
    interval === PredictPriceHistoryInterval.MAX &&
    typeof timeRangeMs === 'number' &&
    timeRangeMs > 0 &&
    timeRangeMs < MAX_INTERVAL_SHORT_RANGE_THRESHOLD_IN_MS;

  if (shouldUseShortMaxFormat) {
    if (timeRangeMs !== null && timeRangeMs < DAY_IN_MS) {
      return getIntlDateTimeFormatter(I18n.locale, {
        hour: 'numeric',
        minute: '2-digit',
      }).format(date);
    }
    return getIntlDateTimeFormatter(I18n.locale, {
      month: 'short',
      day: 'numeric',
    }).format(date);
  }

  switch (interval) {
    case PredictPriceHistoryInterval.ONE_HOUR:
    case PredictPriceHistoryInterval.SIX_HOUR:
    case PredictPriceHistoryInterval.ONE_DAY:
      return getIntlDateTimeFormatter(I18n.locale, {
        hour: 'numeric',
        minute: '2-digit',
      }).format(date);
    case PredictPriceHistoryInterval.ONE_WEEK: {
      const weekday = new Intl.DateTimeFormat('en-US', {
        weekday: 'short',
      }).format(date);
      const period = date.getHours() >= 12 ? 'PM' : 'AM';
      return `${weekday} ${period}`;
    }
    case PredictPriceHistoryInterval.ONE_MONTH:
      return getIntlDateTimeFormatter(I18n.locale, {
        month: 'short',
        day: 'numeric',
      }).format(date);
    case PredictPriceHistoryInterval.MAX:
    default:
      return getIntlDateTimeFormatter(I18n.locale, {
        month: 'short',
        year: '2-digit',
      }).format(date);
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
