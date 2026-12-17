import type { TokenPrice } from '../../../../hooks/useTokenHistoricalPrices';
import { DAY_MS, NOW_MS } from '../positionDetailsSheet.fixtures';
import {
  buildTimeAxisLabels,
  chartPeriodForSpan,
  chartWindowForPosition,
  deriveDailyChangePercent,
  formatChartTimestamp,
  sliceToWindow,
} from './chartWindow';

describe('chartWindow', () => {
  describe('chartPeriodForSpan', () => {
    it('picks the smallest fetch bucket covering the span', () => {
      expect(chartPeriodForSpan(DAY_MS)).toBe('1D');
      expect(chartPeriodForSpan(3 * DAY_MS)).toBe('1W');
      expect(chartPeriodForSpan(20 * DAY_MS)).toBe('1M');
      expect(chartPeriodForSpan(45 * DAY_MS)).toBe('All');
    });
  });

  describe('chartWindowForPosition', () => {
    it('starts at the first trade and ends now', () => {
      const firstTradeMs = NOW_MS - 3 * DAY_MS;

      expect(chartWindowForPosition(firstTradeMs, NOW_MS)).toEqual({
        startMs: firstTradeMs,
        endMs: NOW_MS,
      });
    });

    it('falls back to All when there is no trade timestamp', () => {
      expect(chartWindowForPosition(undefined, NOW_MS)).toEqual({
        startMs: NOW_MS - 3 * 365 * DAY_MS,
        endMs: NOW_MS,
      });
    });
  });

  describe('sliceToWindow', () => {
    const prices: TokenPrice[] = [
      [String(NOW_MS - 10 * DAY_MS), 1],
      [String(NOW_MS - 2 * DAY_MS), 2],
      [String(NOW_MS - DAY_MS), 3],
    ];

    it('drops points before the window', () => {
      expect(
        sliceToWindow(prices, { startMs: NOW_MS - 7 * DAY_MS, endMs: NOW_MS }),
      ).toEqual(prices.slice(1));
    });

    it('keeps the full series when trimming leaves fewer than two points', () => {
      expect(
        sliceToWindow(prices, { startMs: NOW_MS - DAY_MS, endMs: NOW_MS }),
      ).toEqual(prices);
    });
  });

  describe('buildTimeAxisLabels', () => {
    it('labels a day with hours and minutes', () => {
      const labels = buildTimeAxisLabels(
        { startMs: NOW_MS - DAY_MS, endMs: NOW_MS },
        4,
      );
      const end = new Date(NOW_MS);
      const endLabel = `${String(end.getHours()).padStart(2, '0')}:${String(end.getMinutes()).padStart(2, '0')}`;

      expect(labels).toHaveLength(4);
      expect(labels[3]).toBe(endLabel);
      labels.forEach((label) => expect(label).toMatch(/^\d{2}:\d{2}$/));
    });

    it('labels a week with numeric month and day', () => {
      const labels = buildTimeAxisLabels(
        { startMs: NOW_MS - 7 * DAY_MS, endMs: NOW_MS },
        2,
      );
      const end = new Date(NOW_MS);

      expect(labels[1]).toBe(`${end.getMonth() + 1}/${end.getDate()}`);
    });

    it('uses month and day when intermediate ticks are less than a month apart', () => {
      const labels = buildTimeAxisLabels(
        { startMs: NOW_MS - 45 * DAY_MS, endMs: NOW_MS },
        4,
      );
      const end = new Date(NOW_MS);

      expect(labels).toHaveLength(4);
      expect(new Set(labels).size).toBe(4);
      expect(labels[3]).toBe(`${end.getMonth() + 1}/${end.getDate()}`);
      labels.forEach((label) => expect(label).toMatch(/^\d{1,2}\/\d{1,2}$/));
    });

    it('includes the year for a year-long window', () => {
      const startMs = NOW_MS - 365 * DAY_MS;
      const labels = buildTimeAxisLabels({ startMs, endMs: NOW_MS }, 4);
      const start = new Date(startMs);
      const end = new Date(NOW_MS);

      expect(labels[0]).toBe(`Oct ${start.getFullYear()}`);
      expect(labels[3]).toBe(`Oct ${end.getFullYear()}`);
      expect(new Set(labels).size).toBe(4);
    });

    it('includes the year when sub-year ticks repeat a calendar month', () => {
      const startMs = Date.UTC(2026, 0, 31, 12);
      const endMs = Date.UTC(2027, 0, 30, 12);

      const labels = buildTimeAxisLabels({ startMs, endMs }, 4);

      expect(labels[0]).toBe('Jan 2026');
      expect(labels[3]).toBe('Jan 2027');
      expect(new Set(labels).size).toBe(4);
    });

    it('labels a multi-year window with month and year', () => {
      const labels = buildTimeAxisLabels(
        { startMs: NOW_MS - 3 * 365 * DAY_MS, endMs: NOW_MS },
        2,
      );
      const end = new Date(NOW_MS);

      expect(labels[1]).toBe(`Oct ${end.getFullYear()}`);
    });

    it('returns no labels for fewer than two slots', () => {
      expect(buildTimeAxisLabels({ startMs: 0, endMs: NOW_MS }, 1)).toEqual([]);
    });
  });

  describe('formatChartTimestamp', () => {
    it('prefixes the time with month and day', () => {
      expect(formatChartTimestamp(NOW_MS)).toMatch(/^Oct 1[23], /);
    });
  });

  describe('deriveDailyChangePercent', () => {
    it('compares the latest point with the one closest to a day ago', () => {
      const prices: TokenPrice[] = [
        [String(NOW_MS - 2 * DAY_MS), 50],
        [String(NOW_MS - DAY_MS), 100],
        [String(NOW_MS), 110],
      ];

      expect(deriveDailyChangePercent(prices, NOW_MS)).toBeCloseTo(10);
    });

    it('returns undefined without enough points', () => {
      expect(
        deriveDailyChangePercent([[String(NOW_MS), 1]], NOW_MS),
      ).toBeUndefined();
    });
  });
});
