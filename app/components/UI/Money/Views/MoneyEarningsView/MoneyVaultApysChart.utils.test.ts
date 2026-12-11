import type {
  ApyHistoryAvailableDailyApy,
  ApyHistoryAvailablePeriod,
  ApyHistoryDailyApy,
  ApyHistoryPeriod,
  ApyHistoryResponse,
  ApyHistoryUnavailableDailyApy,
  ApyHistoryUnavailablePeriod,
} from '@metamask/money-account-api-data-service';
import { strings } from '../../../../../../locales/i18n';
import {
  buildApyChartModel,
  formatApyDate,
  formatApyDateRange,
  formatApyPercent,
  formatSignedApyChange,
  getApyChartGeometry,
  getApyChartPath,
  getApyChartPoints,
  isCrossYearApyDateRange,
} from './MoneyVaultApysChart.utils';
import type {
  MoneyVaultApysChartPoint,
  MoneyVaultApysChartRange,
} from './MoneyVaultApysChart.types';

const createPeriod = (
  overrides: Partial<ApyHistoryAvailablePeriod> = {},
): ApyHistoryAvailablePeriod => ({
  status: 'available',
  start_timestamp: '2026-11-01T00:00:00.000Z',
  end_timestamp: '2026-11-08T00:00:00.000Z',
  average_apy: '0.05',
  realized_period_apy: '0.06',
  previous_start_timestamp: '2026-10-25T00:00:00.000Z',
  previous_end_timestamp: '2026-11-01T00:00:00.000Z',
  previous_average_apy: '0.05',
  absolute_change: '0.01',
  relative_change: '0.2',
  direction: 'increase',
  unavailable_reason: null,
  ...overrides,
});

const createDailyPoint = (
  index: number,
  overrides: Partial<ApyHistoryAvailableDailyApy> = {},
): ApyHistoryAvailableDailyApy => ({
  boundary_at: new Date(Date.UTC(2026, 0, index + 1)).toISOString(),
  status: 'available',
  apy: '0.05',
  unavailable_reason: null,
  ...overrides,
});

const createUnavailableDailyPoint = (
  index: number,
  overrides: Partial<ApyHistoryUnavailableDailyApy> = {},
): ApyHistoryUnavailableDailyApy => ({
  boundary_at: new Date(Date.UTC(2026, 0, index + 1)).toISOString(),
  status: 'unavailable',
  apy: null,
  unavailable_reason: 'insufficient trailing window',
  ...overrides,
});

const createUnavailablePeriod = (
  overrides: Partial<ApyHistoryUnavailablePeriod> = {},
): ApyHistoryUnavailablePeriod => ({
  status: 'unavailable',
  start_timestamp: '2026-11-01T00:00:00.000Z',
  end_timestamp: '2026-11-08T00:00:00.000Z',
  previous_start_timestamp: '2026-10-25T00:00:00.000Z',
  previous_end_timestamp: '2026-11-01T00:00:00.000Z',
  average_apy: null,
  realized_period_apy: null,
  previous_average_apy: null,
  absolute_change: null,
  relative_change: null,
  direction: null,
  unavailable_reason: 'insufficient period history',
  ...overrides,
});

const createResponse = (
  dailyApy: ApyHistoryDailyApy[] = [createDailyPoint(0)],
  sevenDayPeriod: ApyHistoryPeriod = createPeriod(),
): ApyHistoryResponse => ({
  chain_id: 1,
  vaults: [
    {
      vault_key: 'test-vault',
      vault_address: '0x0000000000000000000000000000000000000001',
      daily_apy: dailyApy,
      periods: {
        '7d': sevenDayPeriod,
        '30d': createPeriod(),
        '90d': createPeriod(),
        '180d': createPeriod(),
      },
    },
  ],
});

describe('MoneyVaultApysChart.utils', () => {
  describe('getApyChartPoints', () => {
    it.each([
      ['1W', 7],
      ['1M', 30],
      ['3M', 90],
      ['6M', 180],
      ['All', 365],
    ] as const)(
      'returns the latest %s daily APY records',
      (range: MoneyVaultApysChartRange, expectedLength: number) => {
        const dailyApy = Array.from({ length: 400 }, (_, index) =>
          createDailyPoint(index),
        );

        const result = getApyChartPoints(createResponse(dailyApy), range);

        expect(result).toHaveLength(expectedLength);
        expect(result[0].timestamp).toBe(
          dailyApy[400 - expectedLength].boundary_at,
        );
      },
    );

    it('trims leading zero APY values after selecting the one-month range', () => {
      const dailyApy = Array.from({ length: 35 }, (_, index) =>
        createDailyPoint(index, {
          apy: index >= 5 && index < 10 ? '0' : '0.05',
        }),
      );

      const result = getApyChartPoints(createResponse(dailyApy), '1M');

      expect(result).toHaveLength(25);
      expect(result[0].timestamp).toBe(dailyApy[10].boundary_at);
    });

    it('preserves zero APY values after the first non-zero value', () => {
      const dailyApy = [
        createDailyPoint(0, { apy: '0' }),
        createDailyPoint(1, { apy: '0' }),
        createDailyPoint(2, { apy: '0.05' }),
        createDailyPoint(3, { apy: '0' }),
        createDailyPoint(4, { apy: '0.06' }),
      ];

      const result = getApyChartPoints(createResponse(dailyApy), '1W');

      expect(result).toEqual([
        { timestamp: dailyApy[2].boundary_at, apyPercent: 5 },
        { timestamp: dailyApy[3].boundary_at, apyPercent: 0 },
        { timestamp: dailyApy[4].boundary_at, apyPercent: 6 },
      ]);
    });

    it('retains a tiny non-zero APY before display rounding', () => {
      const dailyApy = [
        createDailyPoint(0, { apy: '0' }),
        createDailyPoint(1, { apy: '0.00005' }),
        createDailyPoint(2, { apy: '0.05' }),
      ];

      const result = getApyChartPoints(createResponse(dailyApy), '1W');

      expect(result[0]).toEqual({
        timestamp: dailyApy[1].boundary_at,
        apyPercent: 0.005,
      });
    });

    it('returns no points when the selected range contains only zero APY values', () => {
      const dailyApy = [
        createDailyPoint(0, { apy: '0' }),
        createDailyPoint(1, { apy: '0' }),
      ];

      const result = getApyChartPoints(createResponse(dailyApy), '1W');

      expect(result).toEqual([]);
    });

    it('omits unavailable and null leading snapshots', () => {
      const dailyApy = [
        createUnavailableDailyPoint(0),
        createUnavailableDailyPoint(1, {
          unavailable_reason: 'missing boundary rate',
        }),
        createDailyPoint(2, { apy: '0.071' }),
      ];

      const result = getApyChartPoints(createResponse(dailyApy), '1W');

      expect(result).toEqual([
        { timestamp: dailyApy[2].boundary_at, apyPercent: 7.1 },
      ]);
    });

    it('omits non-finite APY strings', () => {
      const dailyApy = [
        createDailyPoint(0, { apy: 'NaN' }),
        createDailyPoint(1, { apy: 'Infinity' }),
        createDailyPoint(2, { apy: '0.05' }),
      ];

      const result = getApyChartPoints(createResponse(dailyApy), '1W');

      expect(result).toHaveLength(1);
      expect(result[0].apyPercent).toBe(5);
    });

    it('returns no points when the first vault is missing', () => {
      const response = createResponse();
      response.vaults = [];

      const result = getApyChartPoints(response, '1W');

      expect(result).toEqual([]);
    });
  });

  describe('buildApyChartModel', () => {
    it('uses live seven-day APY values and latest seven daily date bounds', () => {
      const dailyApy = Array.from({ length: 10 }, (_, index) =>
        createDailyPoint(index, { apy: `0.0${index + 1}` }),
      );

      const result = buildApyChartModel(
        createResponse(
          dailyApy,
          createPeriod({
            realized_period_apy: '0.071',
            absolute_change: '-0.001',
            direction: 'decrease',
          }),
        ),
        '1W',
      );

      expect(result?.currentApyPercent).toBe(7.1);
      expect(result?.currentApyChangePercent).toBe(-0.1);
      expect(result?.currentApyDateRange).toEqual({
        start: dailyApy[3].boundary_at,
        end: dailyApy[9].boundary_at,
      });
      expect(result?.selectedRangeApyChangePercent).toBe(-0.1);
      expect(result?.selectedRangeApyChangeDirection).toBe('decrease');
      expect(result?.selectedRangeApyDateRange).toEqual({
        start: dailyApy[3].boundary_at,
        end: dailyApy[9].boundary_at,
      });
    });

    it.each(['6M', 'All'] as const)(
      'uses the plotted %s point bounds after trimming leading zero APYs',
      (range) => {
        const dailyApy = Array.from({ length: 200 }, (_, index) =>
          createDailyPoint(index, { apy: index < 35 ? '0' : '0.05' }),
        );

        const result = buildApyChartModel(createResponse(dailyApy), range);

        expect(result?.selectedRangeApyDateRange).toEqual({
          start: dailyApy[35].boundary_at,
          end: dailyApy[199].boundary_at,
        });
      },
    );

    it.each([
      ['1W', '7d'],
      ['1M', '30d'],
      ['3M', '90d'],
      ['6M', '180d'],
    ] as const)(
      'uses the %s period for selected range data',
      (range, period) => {
        const response = createResponse();
        response.vaults[0].periods['7d'].absolute_change = '0.001';
        response.vaults[0].periods[period].absolute_change = '0.012';
        response.vaults[0].periods[period].direction = 'decrease';

        const result = buildApyChartModel(response, range);

        expect(result?.selectedRangeApyChangePercent).toBe(1.2);
        expect(result?.selectedRangeApyChangeDirection).toBe('decrease');
      },
    );

    it('omits APY change data for the All range', () => {
      const response = createResponse();

      const result = buildApyChartModel(response, 'All');

      expect(result?.selectedRangeApyChangePercent).toBeUndefined();
      expect(result?.selectedRangeApyChangeDirection).toBeUndefined();
      expect(result?.selectedRangeApyDateRange).toEqual({
        start: response.vaults[0].daily_apy[0].boundary_at,
        end: response.vaults[0].daily_apy.at(-1)?.boundary_at,
      });
    });

    it('preserves small nonzero APY values in the chart model', () => {
      const response = createResponse(
        [createDailyPoint(0, { apy: '0.0004' })],
        createPeriod({
          realized_period_apy: '0.0004',
          absolute_change: '0.0004',
        }),
      );

      const result = buildApyChartModel(response, '1W');

      expect(result?.points[0].apyPercent).toBe(0.04);
      expect(result?.currentApyPercent).toBe(0.04);
      expect(result?.currentApyChangePercent).toBe(0.04);
      expect(result?.selectedRangeApyChangePercent).toBe(0.04);
    });

    it('leaves live APY values unavailable when seven-day period values are missing', () => {
      const result = buildApyChartModel(
        createResponse(undefined, createUnavailablePeriod()),
        '1W',
      );

      expect(result?.currentApyPercent).toBeUndefined();
      expect(result?.currentApyChangePercent).toBeUndefined();
    });

    it('returns undefined when query data or chart points are missing', () => {
      const emptyResponse = createResponse([]);

      expect(buildApyChartModel(undefined, '1W')).toBeUndefined();
      expect(buildApyChartModel(emptyResponse, '1W')).toBeUndefined();
    });

    it('calculates APY minimum and maximum labels from real values', () => {
      const dailyApy = [
        createDailyPoint(0, { apy: '0.02' }),
        createDailyPoint(1, { apy: '0.071' }),
        createDailyPoint(2, { apy: '0.05' }),
      ];

      const result = buildApyChartModel(createResponse(dailyApy), '1W');

      expect(result?.minApyPercent).toBe(2);
      expect(result?.maxApyPercent).toBe(7.1);
    });
  });

  describe('formatting', () => {
    it('formats decimal APY values as one-decimal percentages', () => {
      expect(formatApyPercent('0.0375')).toBe('3.8%');
      expect(formatApyPercent('0.037')).toBe('3.7%');
    });

    it('uses a lower bound for APY values below one hundredth of a percent', () => {
      const lowerBound = strings('money.earnings.apy_less_than_percentage', {
        percentage: '0.01',
      });

      expect(formatApyPercent('0.00005')).toBe(lowerBound);
      expect(formatSignedApyChange('0.00005')).toBe(`+${lowerBound}`);
    });

    it('preserves APY precision when one-decimal rounding produces zero', () => {
      const result = formatApyPercent('0.0004');

      expect(result).toBe('0.04%');
    });

    it('preserves signed APY change when one-decimal rounding produces zero', () => {
      const result = formatSignedApyChange('0.0004');

      expect(result).toBe('+0.04%');
    });

    it('returns undefined for unavailable or non-finite percentages', () => {
      expect(formatApyPercent(null)).toBeUndefined();
      expect(formatApyPercent('not-a-rate')).toBeUndefined();
      expect(formatSignedApyChange('Infinity')).toBeUndefined();
    });

    it('formats APY changes with a sign for positive values', () => {
      expect(formatSignedApyChange('0.012')).toBe('+1.2%');
      expect(formatSignedApyChange('-0.012')).toBe('-1.2%');
      expect(formatSignedApyChange('0')).toBe('0%');
    });

    it('formats APY dates in UTC', () => {
      expect(formatApyDate('2026-11-09T23:00:00.000Z', 'en-US')).toBe(
        'Nov 9, 2026',
      );
    });

    it('omits the year when requested', () => {
      expect(formatApyDate('2026-11-09T23:00:00.000Z', 'en-US', false)).toBe(
        'Nov 9',
      );
    });

    it('formats APY date ranges in UTC', () => {
      expect(
        formatApyDateRange(
          {
            start: '2026-11-09T23:00:00.000Z',
            end: '2026-11-15T23:00:00.000Z',
          },
          'en-US',
        ),
      ).toBe('Nov 9, 2026 – Nov 15, 2026');
    });

    it('detects APY ranges that cross UTC calendar years', () => {
      expect(
        isCrossYearApyDateRange({
          start: '2026-12-30T00:00:00.000Z',
          end: '2027-01-02T00:00:00.000Z',
        }),
      ).toBe(true);
      expect(
        isCrossYearApyDateRange({
          start: '2026-11-09T00:00:00.000Z',
          end: '2026-11-15T00:00:00.000Z',
        }),
      ).toBe(false);
    });
  });

  describe('getApyChartGeometry', () => {
    it('maps APY values to chart coordinates', () => {
      const points: MoneyVaultApysChartPoint[] = [
        { timestamp: '2026-11-01T00:00:00.000Z', apyPercent: 2 },
        { timestamp: '2026-11-02T00:00:00.000Z', apyPercent: 5 },
        { timestamp: '2026-11-03T00:00:00.000Z', apyPercent: 8 },
      ];

      const result = getApyChartGeometry(points, 100, 50);

      expect(result?.coordinates).toEqual([
        { ...points[0], x: 0, y: 50 },
        { ...points[1], x: 50, y: 25 },
        { ...points[2], x: 100, y: 0 },
      ]);
    });

    it('centers a flat APY series without changing its labels', () => {
      const points: MoneyVaultApysChartPoint[] = [
        { timestamp: '2026-11-01T00:00:00.000Z', apyPercent: 5 },
        { timestamp: '2026-11-02T00:00:00.000Z', apyPercent: 5 },
      ];

      const result = getApyChartGeometry(points, 100, 50);

      expect(result).toEqual({
        coordinates: [
          { ...points[0], x: 0, y: 25 },
          { ...points[1], x: 100, y: 25 },
        ],
        minApyPercent: 5,
        maxApyPercent: 5,
      });
    });

    it('returns undefined for empty points or invalid dimensions', () => {
      const point = {
        timestamp: '2026-11-01T00:00:00.000Z',
        apyPercent: 5,
      };

      expect(getApyChartGeometry([], 100, 50)).toBeUndefined();
      expect(getApyChartGeometry([point], 0, 50)).toBeUndefined();
    });

    it('builds one SVG path from chart coordinates', () => {
      const points: MoneyVaultApysChartPoint[] = [
        { timestamp: '2026-11-01T00:00:00.000Z', apyPercent: 2 },
        { timestamp: '2026-11-02T00:00:00.000Z', apyPercent: 8 },
      ];
      const geometry = getApyChartGeometry(points, 100, 50);

      const result = getApyChartPath(geometry?.coordinates ?? []);

      expect(result).toBe('M 0 50 L 100 0');
    });
  });
});
