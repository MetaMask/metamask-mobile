import {
  barIndexToX,
  containingBarIndex,
  getTimeScaleGeometry,
  priceToY,
} from '../chartCoordinates';
import { PRICE_SCALE_MODE_LOG } from '../constants';
import type { OHLCVBar, TVActiveChart } from '../../../core/types';

const bar = (time: number): OHLCVBar => ({
  time,
  open: 1,
  high: 1,
  low: 1,
  close: 1,
});

const makeChart = ({
  barSpacing = 10,
  rightOffset = 2,
  width = 300,
  range = { from: 100, to: 200 },
  height = 200,
  mode = 0,
  inverted = false,
}: Partial<{
  barSpacing: number;
  rightOffset: number;
  width: number;
  range: { from: number; to: number } | null;
  height: number;
  mode: number;
  inverted: boolean;
}> = {}): TVActiveChart =>
  ({
    getTimeScale: () => ({
      barSpacing: () => barSpacing,
      rightOffset: () => rightOffset,
      width: () => width,
    }),
    getPanes: () => [
      {
        getHeight: () => height,
        getMainSourcePriceScale: () => ({
          getVisiblePriceRange: () => range,
          getMode: () => mode,
          isInverted: () => inverted,
        }),
      },
    ],
  }) as unknown as TVActiveChart;

describe('containingBarIndex', () => {
  const data = [bar(1_000), bar(2_000), bar(3_000)];

  it('returns the bar whose period contains the time', () => {
    expect(containingBarIndex(data, 1_000)).toBe(0);
    expect(containingBarIndex(data, 2_999)).toBe(1);
    expect(containingBarIndex(data, 9_999)).toBe(2);
  });

  it('returns -1 before the first bar, for empty data or non-finite time', () => {
    expect(containingBarIndex(data, 999)).toBe(-1);
    expect(containingBarIndex([], 1_000)).toBe(-1);
    expect(containingBarIndex(data, Number.NaN)).toBe(-1);
  });
});

describe('getTimeScaleGeometry', () => {
  it('reads barSpacing, rightOffset and width', () => {
    expect(getTimeScaleGeometry(makeChart())).toEqual({
      barSpacing: 10,
      rightOffset: 2,
      width: 300,
    });
  });

  it('returns null when bar spacing or width is unusable', () => {
    expect(getTimeScaleGeometry(makeChart({ barSpacing: 0 }))).toBeNull();
    expect(getTimeScaleGeometry(makeChart({ width: 0 }))).toBeNull();
  });
});

describe('barIndexToX', () => {
  it('lays bars out from the right edge by index', () => {
    const geometry = { barSpacing: 10, rightOffset: 2, width: 300 };

    // last bar: 300 - (2 + 0 + 0.5) * 10
    expect(barIndexToX(geometry, 9, 9)).toBe(275);
    expect(barIndexToX(geometry, 8, 9)).toBe(265);
  });
});

describe('priceToY', () => {
  it('maps linear prices top-down across the pane', () => {
    const chart = makeChart();

    expect(priceToY(chart, 200)).toBe(0);
    expect(priceToY(chart, 150)).toBe(100);
    expect(priceToY(chart, 100)).toBe(200);
  });

  it('honours inverted scales', () => {
    expect(priceToY(makeChart({ inverted: true }), 200)).toBe(200);
  });

  it('maps log scales in log space', () => {
    const chart = makeChart({
      mode: PRICE_SCALE_MODE_LOG,
      range: { from: 10, to: 1_000 },
    });

    expect(priceToY(chart, 100)).toBeCloseTo(100);
  });

  it('returns null without a visible range', () => {
    expect(priceToY(makeChart({ range: null }), 150)).toBeNull();
  });
});
