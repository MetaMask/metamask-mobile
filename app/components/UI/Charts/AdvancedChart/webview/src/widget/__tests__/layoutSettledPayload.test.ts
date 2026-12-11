import {
  __resetStateForTests,
  setOhlcvData,
  setWidget,
} from '../../core/state';
import type { OHLCVBar, TVChartingLibraryWidget } from '../../core/types';
import { buildLayoutSettledPayload } from '../layoutSettledPayload';

const HOUR_MS = 3_600_000;

const bars = (count: number): OHLCVBar[] =>
  Array.from({ length: count }, (_, i) => ({
    time: i * HOUR_MS,
    open: 1,
    high: 1,
    low: 1,
    close: 1,
  }));

const mountChart = (getVisibleBarsRange?: () => unknown): void => {
  setWidget({
    activeChart: () => ({ getVisibleBarsRange }),
  } as unknown as TVChartingLibraryWidget);
};

describe('buildLayoutSettledPayload', () => {
  beforeEach(() => {
    __resetStateForTests();
    setOhlcvData(bars(10));
  });

  it('returns the visible bars in ms, through the end of the last bar', () => {
    mountChart(() => ({ from: 7200, to: 18000 }));

    expect(buildLayoutSettledPayload()).toEqual({
      visibleFromMs: 2 * HOUR_MS,
      visibleToMs: 6 * HOUR_MS - 1,
    });
  });

  it('returns an empty payload when there is no widget', () => {
    expect(buildLayoutSettledPayload()).toEqual({});
  });

  it('returns an empty payload when the range is not available', () => {
    mountChart();
    expect(buildLayoutSettledPayload()).toEqual({});

    mountChart(() => null);
    expect(buildLayoutSettledPayload()).toEqual({});
  });

  it('returns an empty payload for an invalid range', () => {
    mountChart(() => ({ from: 'x', to: 18000 }));
    expect(buildLayoutSettledPayload()).toEqual({});

    mountChart(() => ({ from: 18000, to: 7200 }));
    expect(buildLayoutSettledPayload()).toEqual({});
  });

  it('returns an empty payload when TradingView throws', () => {
    mountChart(() => {
      throw new Error('not ready');
    });

    expect(buildLayoutSettledPayload()).toEqual({});
  });
});
