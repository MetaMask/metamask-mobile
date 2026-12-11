import {
  buildChartScale,
  buildLinePath,
  buildLinePoints,
  buildValueDomain,
  findNearestMarkerIndex,
  measurePolylineLength,
} from './chartGeometry';

const FRAME = { width: 100, height: 100, insetTop: 0, insetBottom: 0 };

describe('chartGeometry', () => {
  describe('buildChartScale', () => {
    it('returns null without at least two points or a size', () => {
      expect(buildChartScale({ values: [1], frame: FRAME })).toBeNull();
      expect(
        buildChartScale({ values: [1, 2], frame: { ...FRAME, width: 0 } }),
      ).toBeNull();
    });

    it('maps the first and last index to the edges', () => {
      const scale = buildChartScale({ values: [1, 2, 3], frame: FRAME });

      expect(scale?.toX(0)).toBe(0);
      expect(scale?.toX(2)).toBe(100);
      expect(scale?.indexAtX(49)).toBe(1);
      expect(scale?.indexAtX(-10)).toBe(0);
      expect(scale?.indexAtX(500)).toBe(2);
    });

    it('keeps reference levels inside the plot', () => {
      const scale = buildChartScale({
        values: [10, 11],
        extraValues: [20],
        frame: FRAME,
      });

      const y = scale?.toY(20) ?? -1;
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThan(100);
      expect(scale?.toY(10)).toBeGreaterThan(y);
    });

    it('gives a flat series some height', () => {
      const scale = buildChartScale({ values: [5, 5], frame: FRAME });

      expect(scale?.toY(5)).toBeCloseTo(50);
    });

    it('ends the line before the right inset', () => {
      const scale = buildChartScale({
        values: [1, 2, 3],
        frame: { ...FRAME, insetRight: 40 },
      });

      expect(scale?.toX(2)).toBe(60);
      expect(scale?.indexAtX(60)).toBe(2);
      expect(scale?.indexAtX(95)).toBe(2);
      expect(scale?.indexAtX(30)).toBe(1);
    });

    it('returns null when the right inset leaves no plot', () => {
      const scale = buildChartScale({
        values: [1, 2],
        frame: { ...FRAME, insetRight: 100 },
      });

      expect(scale).toBeNull();
    });
  });

  describe('buildValueDomain', () => {
    it('spans the values and reference levels', () => {
      const domain = buildValueDomain([10, 12], [20]);

      expect(domain).toEqual({ min: 10, max: 20 });
    });

    it('pads a flat series by one percent', () => {
      const domain = buildValueDomain([50, 50]);

      expect(domain).toEqual({ min: 49.5, max: 50.5 });
    });

    it('returns null without finite values', () => {
      const domain = buildValueDomain([Number.NaN]);

      expect(domain).toBeNull();
    });
  });

  describe('line helpers', () => {
    it('builds a move-then-line path and measures it', () => {
      const scale = buildChartScale({ values: [0, 1], frame: FRAME });
      const points = scale ? buildLinePoints([0, 1], scale) : [];

      expect(buildLinePath(points)).toMatch(/^M0\.00,[\d.]+ L100\.00,[\d.]+$/);
      expect(
        measurePolylineLength([
          { x: 0, y: 0 },
          { x: 3, y: 4 },
        ]),
      ).toBe(5);
    });
  });

  describe('findNearestMarkerIndex', () => {
    it('returns the closest marker within the threshold', () => {
      expect(findNearestMarkerIndex([10, 30, 34], 33, 8)).toBe(2);
    });

    it('returns -1 when nothing is close enough', () => {
      expect(findNearestMarkerIndex([10], 50, 8)).toBe(-1);
    });
  });
});
