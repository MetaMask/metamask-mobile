import I18n, { strings } from '../../../../../../locales/i18n';
import {
  getIntlDateTimeFormatter,
  getIntlNumberFormatter,
} from '../../../../../util/intl';
import { parseApy, toApyPercent } from '../../utils/apy';
import type {
  VaultApyHistoryDailyPoint,
  VaultApyHistoryDirection,
  VaultApyHistoryResponse,
} from '../../types/moneyHistoricalVaultApys';
import type {
  MoneyVaultApysChartGeometry,
  MoneyVaultApysChartModel,
  MoneyVaultApysChartPoint,
  MoneyVaultApysChartRange,
  MoneyVaultApysDateRange,
} from './MoneyVaultApysChart.types';

export const APY_RANGE_DAYS: Record<MoneyVaultApysChartRange, number> = {
  '1W': 7,
  '1M': 30,
  '3M': 90,
  '6M': 180,
  All: 365,
};

export const APY_RANGE_PERIODS: Record<
  Exclude<MoneyVaultApysChartRange, 'All'>,
  '7d' | '30d' | '90d' | '180d'
> = {
  '1W': '7d',
  '1M': '30d',
  '3M': '90d',
  '6M': '180d',
};

const CURRENT_APY_DAYS = 7;
const MIN_DISPLAY_APY_PERCENT = 0.01;
const SMALL_APY_PERCENT_DECIMAL_PLACES = 2;

const formatMinimumApyPercentage = (): string =>
  strings('money.earnings.apy_less_than_percentage', {
    percentage: getIntlNumberFormatter(I18n.locale, {
      minimumFractionDigits: SMALL_APY_PERCENT_DECIMAL_PLACES,
      maximumFractionDigits: SMALL_APY_PERCENT_DECIMAL_PLACES,
    }).format(MIN_DISPLAY_APY_PERCENT),
  });

const toDisplayApyPercent = (
  apyDecimal: number | undefined,
): number | undefined => {
  if (apyDecimal === undefined) {
    return undefined;
  }

  const roundedPercentage = toApyPercent(apyDecimal);
  const rawPercentage = apyDecimal * 100;
  if (roundedPercentage !== 0 || rawPercentage === 0) {
    return roundedPercentage;
  }

  return Math.abs(rawPercentage) < MIN_DISPLAY_APY_PERCENT
    ? rawPercentage
    : Number(rawPercentage.toFixed(SMALL_APY_PERCENT_DECIMAL_PLACES));
};

const isFiniteTimestamp = (timestamp: string): boolean =>
  Number.isFinite(Date.parse(timestamp));

const toChartPoint = (
  point: VaultApyHistoryDailyPoint,
): MoneyVaultApysChartPoint | undefined => {
  if (point.status !== 'available' || !isFiniteTimestamp(point.boundary_at)) {
    return undefined;
  }

  const apyPercent = toDisplayApyPercent(parseApy(point.apy));
  return apyPercent !== undefined && Number.isFinite(apyPercent)
    ? { timestamp: point.boundary_at, apyPercent }
    : undefined;
};

/**
 * Returns finite, available APY points for the selected trailing window.
 *
 * @param response - Historical vault APY response.
 * @param range - Trailing chart range.
 * @returns Chronological chart points, or an empty array when unavailable.
 */
export const getApyChartPoints = (
  response: VaultApyHistoryResponse | undefined,
  range: MoneyVaultApysChartRange,
): MoneyVaultApysChartPoint[] => {
  const dailyApy = response?.vaults[0]?.daily_apy;
  if (!dailyApy) {
    return [];
  }

  const selectedDailyApy = dailyApy.slice(-APY_RANGE_DAYS[range]);
  const firstNonZeroIndex = selectedDailyApy.findIndex((point) => {
    const apy = parseApy(point.apy);
    return apy !== undefined && apy !== 0;
  });

  if (firstNonZeroIndex === -1) {
    return [];
  }

  return selectedDailyApy.slice(firstNonZeroIndex).flatMap((point) => {
    const chartPoint = toChartPoint(point);
    return chartPoint ? [chartPoint] : [];
  });
};

const getCurrentApyDateRange = (
  dailyApy: VaultApyHistoryDailyPoint[],
): MoneyVaultApysDateRange | undefined => {
  const latestSeven = dailyApy.slice(-CURRENT_APY_DAYS);
  const firstTimestamp = latestSeven.find((point) =>
    isFiniteTimestamp(point.boundary_at),
  )?.boundary_at;
  const lastTimestamp = [...latestSeven]
    .reverse()
    .find((point) => isFiniteTimestamp(point.boundary_at))?.boundary_at;

  return firstTimestamp && lastTimestamp
    ? { start: firstTimestamp, end: lastTimestamp }
    : undefined;
};

/**
 * Builds the APY data needed by the hero and chart.
 *
 * @param response - Historical vault APY response.
 * @param range - Trailing chart range.
 * @returns APY model, or undefined when no finite chart data exists.
 */
export const buildApyChartModel = (
  response: VaultApyHistoryResponse | undefined,
  range: MoneyVaultApysChartRange,
): MoneyVaultApysChartModel | undefined => {
  const vault = response?.vaults[0];
  if (!vault) {
    return undefined;
  }

  const points = getApyChartPoints(response, range);
  if (points.length === 0) {
    return undefined;
  }

  const lastPoint = points.at(-1);
  if (!lastPoint) {
    return undefined;
  }

  const apyValues = points.map(({ apyPercent }) => apyPercent);
  const currentPeriod = vault.periods?.['7d'];
  const selectedRangePeriod =
    range === 'All' ? undefined : vault.periods?.[APY_RANGE_PERIODS[range]];
  const currentApyPercent = toDisplayApyPercent(
    parseApy(currentPeriod?.realized_period_apy),
  );
  const currentApyChangePercent = toDisplayApyPercent(
    parseApy(currentPeriod?.absolute_change),
  );
  const selectedRangeApyChangePercent =
    selectedRangePeriod?.status === 'available'
      ? toDisplayApyPercent(parseApy(selectedRangePeriod.absolute_change))
      : undefined;
  const selectedRangeApyChangeDirection =
    selectedRangePeriod?.status === 'available'
      ? selectedRangePeriod.direction
      : undefined;

  return {
    points,
    minApyPercent: Math.min(...apyValues),
    maxApyPercent: Math.max(...apyValues),
    currentApyPercent,
    currentApyChangePercent,
    currentApyDateRange: getCurrentApyDateRange(vault.daily_apy),
    selectedRangeApyChangePercent,
    selectedRangeApyChangeDirection,
    selectedRangeApyDateRange: {
      start: points[0].timestamp,
      end: lastPoint.timestamp,
    },
  };
};

/**
 * Formats an APY percentage value.
 *
 * @param percentage - APY already converted to percentage units.
 * @returns Formatted percentage, or undefined for unavailable/non-finite data.
 */
export const formatApyPercentageValue = (
  percentage: number | undefined,
): string | undefined => {
  if (percentage === undefined || !Number.isFinite(percentage)) {
    return undefined;
  }

  if (
    Math.abs(percentage) > 0 &&
    Math.abs(percentage) < MIN_DISPLAY_APY_PERCENT
  ) {
    return formatMinimumApyPercentage();
  }

  return `${percentage}%`;
};

/**
 * Formats a decimal APY string as a one-decimal percentage.
 *
 * @param value - Decimal APY value from the API.
 * @returns Formatted percentage, or undefined for unavailable/non-finite data.
 */
export const formatApyPercent = (
  value: string | null | undefined,
): string | undefined => {
  const decimalApy = parseApy(value);
  if (decimalApy === undefined) {
    return undefined;
  }

  return formatApyPercentageValue(toDisplayApyPercent(decimalApy));
};

/**
 * Formats an APY percentage value with an explicit positive sign.
 *
 * @param percentage - APY change already converted to percentage units.
 * @returns Signed formatted percentage, or undefined when unavailable.
 */
export const formatSignedApyPercentageValue = (
  percentage: number | undefined,
  direction?: VaultApyHistoryDirection | null,
): string | undefined => {
  if (percentage === undefined || !Number.isFinite(percentage)) {
    return undefined;
  }

  let signedPercentage = percentage;
  if (direction === 'increase') {
    signedPercentage = Math.abs(percentage);
  } else if (direction === 'decrease') {
    signedPercentage = -Math.abs(percentage);
  }
  const formattedPercentage = formatApyPercentageValue(
    Math.abs(signedPercentage),
  );
  if (formattedPercentage === undefined) {
    return undefined;
  }

  if (signedPercentage > 0) {
    return `+${formattedPercentage}`;
  }
  if (signedPercentage < 0) {
    return `-${formattedPercentage}`;
  }
  return formattedPercentage;
};

/**
 * Formats a decimal APY change with an explicit positive sign.
 *
 * @param value - Decimal APY change from the API.
 * @returns Signed formatted percentage, or undefined when unavailable.
 */
export const formatSignedApyChange = (
  value: string | null | undefined,
  direction?: VaultApyHistoryDirection | null,
): string | undefined => {
  const decimalChange = parseApy(value);
  if (decimalChange === undefined) {
    return undefined;
  }

  return formatSignedApyPercentageValue(
    toDisplayApyPercent(decimalChange),
    direction,
  );
};

/**
 * Formats an APY timestamp in UTC.
 *
 * @param timestamp - ISO timestamp.
 * @param locale - Locale used for formatting.
 * @returns Localized UTC date, or undefined for an invalid timestamp.
 */
export const formatApyDate = (
  timestamp: string,
  locale: string,
  includeYear = true,
): string | undefined => {
  if (!isFiniteTimestamp(timestamp)) {
    return undefined;
  }

  return getIntlDateTimeFormatter(locale, {
    month: 'short',
    day: 'numeric',
    ...(includeYear ? { year: 'numeric' } : {}),
    timeZone: 'UTC',
  }).format(new Date(timestamp));
};

export const isCrossYearApyDateRange = (
  dateRange: MoneyVaultApysDateRange | undefined,
): boolean => {
  if (!dateRange) {
    return false;
  }

  return (
    new Date(dateRange.start).getUTCFullYear() !==
    new Date(dateRange.end).getUTCFullYear()
  );
};

/**
 * Formats an APY date range in UTC.
 *
 * @param dateRange - Inclusive daily APY date bounds.
 * @param locale - Locale used for formatting.
 * @param includeYear - Whether to include the year in the formatted dates.
 * @returns Localized UTC date range, or undefined for invalid bounds.
 */
export const formatApyDateRange = (
  dateRange: MoneyVaultApysDateRange | undefined,
  locale: string,
  includeYear = true,
): string | undefined => {
  if (!dateRange) {
    return undefined;
  }

  const start = formatApyDate(dateRange.start, locale, includeYear);
  const end = formatApyDate(dateRange.end, locale, includeYear);
  if (!start || !end) {
    return undefined;
  }

  return start === end ? start : `${start} – ${end}`;
};

/**
 * Calculates chart coordinates from APY points.
 *
 * Flat series use a centered horizontal line and retain their real labels.
 *
 * @param points - Chronological APY points.
 * @param width - Chart width in view-box units.
 * @param height - Chart height in view-box units.
 * @returns Geometry, or undefined for empty/invalid dimensions.
 */
export const getApyChartGeometry = (
  points: MoneyVaultApysChartPoint[],
  width: number,
  height: number,
): MoneyVaultApysChartGeometry | undefined => {
  if (
    points.length === 0 ||
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0
  ) {
    return undefined;
  }

  const apyValues = points.map(({ apyPercent }) => apyPercent);
  const minApyPercent = Math.min(...apyValues);
  const maxApyPercent = Math.max(...apyValues);
  const apyRange = maxApyPercent - minApyPercent;
  const lastIndex = points.length - 1;

  const coordinates = points.map((point, index) => ({
    ...point,
    x: lastIndex === 0 ? width / 2 : (index / lastIndex) * width,
    y:
      apyRange === 0
        ? height / 2
        : ((maxApyPercent - point.apyPercent) / apyRange) * height,
  }));

  return { coordinates, minApyPercent, maxApyPercent };
};

/**
 * Builds one SVG path for APY chart coordinates.
 *
 * @param coordinates - APY chart coordinates.
 * @returns SVG path data, or an empty string for no coordinates.
 */
export const getApyChartPath = (
  coordinates: MoneyVaultApysChartGeometry['coordinates'],
): string =>
  coordinates
    .map(({ x, y }, index) => `${index === 0 ? 'M' : 'L'} ${x} ${y}`)
    .join(' ');
