/**
 * @jest-environment jsdom
 */
import {
  __resetAvatarMarkerRefreshForTests,
  clearAvatarMarkers,
  handleSetAvatarMarkers,
  positionAvatarMarkers,
} from '../index';
import { __resetAvatarMarkerStateForTests } from '../state';
import { AVATAR_SIZE } from '../grouping';
import { __resetPaneMarginsForTests } from '../../../widget/paneMargins';
import {
  __resetStateForTests,
  setChartReady,
  setOhlcvData,
  setTheme,
  setWidget,
} from '../../../core/state';
import type { AvatarMarker } from '../../../messages/contract';
import type {
  ChartTheme,
  OHLCVBar,
  TVActiveChart,
  TVChartingLibraryWidget,
} from '../../../core/types';

const theme: ChartTheme = {
  backgroundColor: 'rgb(0,0,0)',
  borderColor: 'rgb(17,17,17)',
  textColor: 'rgb(255,255,255)',
  textDefaultColor: 'rgb(255,255,255)',
  sectionBackgroundColor: 'rgb(34,34,34)',
  crosshairBackgroundColor: 'rgb(51,51,51)',
  crosshairTextColor: 'rgb(238,238,238)',
  legendTextColor: 'rgb(170,170,170)',
  textAlternativeColor: 'rgb(187,187,187)',
  successColor: 'rgb(0,255,0)',
  lineColor: 'rgb(171,205,239)',
  errorColor: 'rgb(255,0,0)',
  primaryColor: 'rgb(0,51,255)',
  currentPriceColor: 'rgb(34,34,0)',
};

const PLOT_WIDTH = 300;
const BAR_SPACING = 10;
const HALF = AVATAR_SIZE / 2;
/** Ten 1-minute bars (ms); last index 9. */
const bars: OHLCVBar[] = Array.from({ length: 10 }, (_, i) => ({
  time: (i + 1) * 60_000,
  open: 1,
  high: 50,
  low: 1,
  close: 40,
}));
const LAST_INDEX = bars.length - 1;

interface Geometry {
  plotWidth: number;
  rightOffset: number;
  range: { from: number; to: number } | null;
}

/**
 * rightOffset that puts bar `barIdx`'s center at pixel `x`
 * (x = W - (rightOffset + lastIndex - barIdx + 0.5) * spacing).
 */
function rightOffsetFor(barIdx: number, x: number): number {
  return (PLOT_WIDTH - x) / BAR_SPACING - (LAST_INDEX - barIdx) - 0.5;
}

function setup(geometry: Geometry): void {
  const chart = {
    // Deliberately "stale": always claims the whole series is visible, so any
    // hiding must come from the pixel-X rule, not this range.
    getVisibleBarsRange: () => geometry.range,
    getTimeScale: () => ({
      width: () => geometry.plotWidth,
      barSpacing: () => BAR_SPACING,
      rightOffset: () => geometry.rightOffset,
    }),
    getPanes: () => [
      {
        getHeight: () => 400,
        getMainSourcePriceScale: () => ({
          getVisiblePriceRange: () => ({ from: 0, to: 100 }),
          getMode: () => 0,
          isInverted: () => false,
        }),
      },
    ],
  } as unknown as TVActiveChart;
  setWidget({
    activeChart: () => chart,
    applyOverrides: jest.fn(),
  } as unknown as TVChartingLibraryWidget);
  setChartReady(true);
  setTheme(theme);
  setOhlcvData(bars);
  const container = document.createElement('div');
  container.id = 'tv_chart_container';
  document.body.appendChild(container);
}

function marker(id: string, barIdx: number, trader = id): AvatarMarker {
  return {
    id,
    time: bars[barIdx].time,
    intent: 'enter',
    traderName: trader,
  };
}

function overlay(): HTMLElement | null {
  return document.getElementById('avatar-marker-overlay');
}

function faces(): HTMLElement[] {
  return Array.from(overlay()?.children ?? []) as HTMLElement[];
}

function visibleFaces(): HTMLElement[] {
  return faces().filter((el) => el.style.display !== 'none');
}

function faceCenterX(el: HTMLElement): number {
  const match = /translate\(calc\(([-\d.e]+)px - 50%\)/.exec(
    el.style.transform,
  );
  return match ? Number(match[1]) : Number.NaN;
}

const FULL_RANGE = { from: 60, to: 600 };

describe('avatar marker layout (pixel-X visibility)', () => {
  beforeEach(() => {
    __resetStateForTests();
    __resetAvatarMarkerStateForTests();
    __resetAvatarMarkerRefreshForTests();
    __resetPaneMarginsForTests();
    clearAvatarMarkers();
    document.body.innerHTML = '';
  });

  describe('left edge', () => {
    it('draws a marker whose candle center is at x = -1 (partly visible)', () => {
      setup({
        plotWidth: PLOT_WIDTH,
        rightOffset: rightOffsetFor(5, -1),
        range: FULL_RANGE,
      });

      handleSetAvatarMarkers({ markers: [marker('a', 5)] });

      expect(visibleFaces()).toHaveLength(1);
      // Not pulled inward: drawn at its candle, clipped by the overlay.
      expect(faceCenterX(visibleFaces()[0])).toBeCloseTo(-1);
    });

    it('hides a marker at x = -AVATAR_SIZE/2 - 1 (fully off-plot)', () => {
      setup({
        plotWidth: PLOT_WIDTH,
        rightOffset: rightOffsetFor(5, -HALF - 1),
        range: FULL_RANGE,
      });

      handleSetAvatarMarkers({ markers: [marker('a', 5)] });

      expect(visibleFaces()).toHaveLength(0);
    });

    it('hides a marker a full plot width off the left edge (no edge pin)', () => {
      setup({
        plotWidth: PLOT_WIDTH,
        rightOffset: rightOffsetFor(5, -PLOT_WIDTH),
        range: FULL_RANGE,
      });

      handleSetAvatarMarkers({ markers: [marker('a', 5)] });

      expect(visibleFaces()).toHaveLength(0);
    });
  });

  describe('right edge', () => {
    it('draws a marker at x = plotWidth + 1', () => {
      setup({
        plotWidth: PLOT_WIDTH,
        rightOffset: rightOffsetFor(5, PLOT_WIDTH + 1),
        range: FULL_RANGE,
      });

      handleSetAvatarMarkers({ markers: [marker('a', 5)] });

      expect(visibleFaces()).toHaveLength(1);
      expect(faceCenterX(visibleFaces()[0])).toBeCloseTo(PLOT_WIDTH + 1);
    });

    it('hides a marker at x = plotWidth + AVATAR_SIZE/2 + 1', () => {
      setup({
        plotWidth: PLOT_WIDTH,
        rightOffset: rightOffsetFor(5, PLOT_WIDTH + HALF + 1),
        range: FULL_RANGE,
      });

      handleSetAvatarMarkers({ markers: [marker('a', 5)] });

      expect(visibleFaces()).toHaveLength(0);
    });

    it('hides a marker a full plot width off the right edge', () => {
      setup({
        plotWidth: PLOT_WIDTH,
        rightOffset: rightOffsetFor(5, PLOT_WIDTH * 2),
        range: FULL_RANGE,
      });

      handleSetAvatarMarkers({ markers: [marker('a', 5)] });

      expect(visibleFaces()).toHaveLength(0);
    });
  });

  it('does not pull a partially off-plot cluster back in', () => {
    setup({
      plotWidth: PLOT_WIDTH,
      rightOffset: rightOffsetFor(5, -5),
      range: FULL_RANGE,
    });

    handleSetAvatarMarkers({
      markers: [marker('a', 5), marker('b', 5), marker('c', 5)],
    });

    const xs = visibleFaces().map(faceCenterX);
    expect(xs).toHaveLength(3);
    // Middle face sits on the off-plot anchor; nothing was clamped to >= 0.
    expect(Math.min(...xs)).toBeLessThan(0);
    expect(xs[1]).toBeCloseTo(-5);
  });

  it('clips the overlay to the plot width', () => {
    setup({ plotWidth: PLOT_WIDTH, rightOffset: 0, range: FULL_RANGE });

    handleSetAvatarMarkers({ markers: [marker('a', 5)] });

    expect(overlay()?.style.overflow).toBe('hidden');
    expect(overlay()?.style.width).toBe(`${PLOT_WIDTH}px`);
  });

  it('keeps the same face element while a marker scrolls in and out', () => {
    const geometry: Geometry = {
      plotWidth: PLOT_WIDTH,
      rightOffset: rightOffsetFor(5, 100),
      range: FULL_RANGE,
    };
    setup(geometry);
    handleSetAvatarMarkers({ markers: [marker('a', 5)] });
    const [el] = visibleFaces();

    geometry.rightOffset = rightOffsetFor(5, 50);
    positionAvatarMarkers();

    expect(visibleFaces()).toEqual([el]);
    expect(faceCenterX(el)).toBeCloseTo(50);
  });

  describe('invalid frames', () => {
    it.each([
      ['plot width is 0', (g: Geometry) => (g.plotWidth = 0)],
      ['visible range is null', (g: Geometry) => (g.range = null)],
    ])('hides faces (keeping the elements) when %s', (_label, breakFrame) => {
      const geometry: Geometry = {
        plotWidth: PLOT_WIDTH,
        rightOffset: rightOffsetFor(5, 100),
        range: FULL_RANGE,
      };
      setup(geometry);
      handleSetAvatarMarkers({ markers: [marker('a', 5)] });
      const [el] = visibleFaces();

      breakFrame(geometry);
      positionAvatarMarkers();

      expect(faces()).toEqual([el]);
      expect(visibleFaces()).toHaveLength(0);

      // A valid frame re-shows the same element (no rebuild / image flash).
      geometry.plotWidth = PLOT_WIDTH;
      geometry.range = FULL_RANGE;
      positionAvatarMarkers();
      expect(visibleFaces()).toEqual([el]);
    });

    it('hides faces when OHLCV data is empty', () => {
      setup({
        plotWidth: PLOT_WIDTH,
        rightOffset: rightOffsetFor(5, 100),
        range: FULL_RANGE,
      });
      handleSetAvatarMarkers({ markers: [marker('a', 5)] });
      expect(visibleFaces()).toHaveLength(1);

      setOhlcvData([]);
      positionAvatarMarkers();

      expect(visibleFaces()).toHaveLength(0);
    });
  });
});
