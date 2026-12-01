/**
 * @jest-environment jsdom
 */
import {
  __resetAvatarMarkerRefreshForTests,
  clearAvatarMarkers,
  handleSetAvatarMarkers,
  positionAvatarMarkers,
  resolveLiveBarAnchor,
} from '../index';
import { __resetAvatarMarkerStateForTests } from '../state';
import { LIVE_ANCHOR_SNAP_PX, OVERLAY_ID } from '../constants';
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

const PLOT_WIDTH = 1000;
const BAR_SPACING = 80;
/** 400 px pane over a 0..100 price range → 4 px per price unit. */
const PANE_HEIGHT = 400;

const makeBars = (lastHigh: number): OHLCVBar[] =>
  Array.from({ length: 10 }, (_, i) => ({
    time: (i + 1) * 60_000,
    open: 1,
    high: i === 9 ? lastHigh : 50,
    low: 1,
    close: 40,
  }));

function setup(): void {
  const chart = {
    getVisibleBarsRange: () => ({ from: 60, to: 600 }),
    getTimeScale: () => ({
      width: () => PLOT_WIDTH,
      barSpacing: () => BAR_SPACING,
      rightOffset: () => 0,
    }),
    getPanes: () => [
      {
        getHeight: () => PANE_HEIGHT,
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
  setOhlcvData(makeBars(50));
  const container = document.createElement('div');
  container.id = 'tv_chart_container';
  document.body.appendChild(container);
}

function marker(id: string, barIdx: number): AvatarMarker {
  return {
    id,
    time: (barIdx + 1) * 60_000,
    intent: 'enter',
    traderName: id,
  };
}

function firstFace(): HTMLElement {
  const face = document.getElementById(OVERLAY_ID)
    ?.firstElementChild as HTMLElement | null;
  if (!face) throw new Error('no face rendered');
  return face;
}

function faceCenterY(el: HTMLElement): number {
  const match = /calc\(([-\d.e]+)px - 50%\)\)$/.exec(el.style.transform);
  return match ? Number(match[1]) : Number.NaN;
}

function touch(
  el: HTMLElement,
  type: 'touchstart' | 'touchend' | 'touchcancel',
  x: number,
  y: number,
): void {
  const event = new Event(type, { bubbles: true, cancelable: true });
  const point = { clientX: x, clientY: y };
  Object.defineProperty(event, 'touches', {
    value: type === 'touchstart' ? [point] : [],
  });
  Object.defineProperty(event, 'changedTouches', { value: [point] });
  el.dispatchEvent(event);
}

describe('avatar marker interaction', () => {
  const postMessage = jest.fn();

  beforeEach(() => {
    __resetStateForTests();
    __resetAvatarMarkerStateForTests();
    __resetAvatarMarkerRefreshForTests();
    __resetPaneMarginsForTests();
    clearAvatarMarkers();
    document.body.innerHTML = '';
    postMessage.mockClear();
    window.ReactNativeWebView = { postMessage };
    jest.spyOn(Date, 'now').mockReturnValue(1_000_000);
    setup();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  const pressedMessages = (): unknown[] =>
    postMessage.mock.calls
      .map(([raw]) => JSON.parse(String(raw)))
      .filter((msg: { type: string }) => msg.type === 'AVATAR_MARKER_PRESSED');

  describe('tap vs pan', () => {
    it('posts AVATAR_MARKER_PRESSED for a stationary tap', () => {
      handleSetAvatarMarkers({ markers: [marker('a', 2)] });
      const face = firstFace();

      touch(face, 'touchstart', 100, 100);
      touch(face, 'touchend', 104, 103);

      expect(pressedMessages()).toEqual([
        { type: 'AVATAR_MARKER_PRESSED', payload: { ids: ['a'] } },
      ]);
    });

    it('ignores a touch that moved more than the tap tolerance (pan)', () => {
      handleSetAvatarMarkers({ markers: [marker('a', 2)] });
      const face = firstFace();

      touch(face, 'touchstart', 100, 100);
      touch(face, 'touchend', 140, 100);

      expect(pressedMessages()).toEqual([]);
    });

    it('ignores a cancelled touch', () => {
      handleSetAvatarMarkers({ markers: [marker('a', 2)] });
      const face = firstFace();

      touch(face, 'touchstart', 100, 100);
      touch(face, 'touchcancel', 100, 100);
      touch(face, 'touchend', 100, 100);

      expect(pressedMessages()).toEqual([]);
    });
  });

  describe('live candle anchor', () => {
    it('keeps the face still while the live high ticks within the snap threshold', () => {
      handleSetAvatarMarkers({ markers: [marker('live', 9)] });
      const initialY = faceCenterY(firstFace());
      expect(Number.isFinite(initialY)).toBe(true);

      // +1 price unit = 4 px, below the 6 px snap threshold.
      setOhlcvData(makeBars(51));
      positionAvatarMarkers();

      expect(faceCenterY(firstFace())).toBe(initialY);
    });

    it('moves the face once the live high drifts past the snap threshold', () => {
      handleSetAvatarMarkers({ markers: [marker('live', 9)] });
      const initialY = faceCenterY(firstFace());

      // +5 price units = 20 px.
      setOhlcvData(makeBars(55));
      positionAvatarMarkers();

      expect(faceCenterY(firstFace())).toBeCloseTo(initialY - 20);
    });

    it('anchors non-live candles straight to their high', () => {
      handleSetAvatarMarkers({ markers: [marker('old', 2)] });
      const y = faceCenterY(firstFace());

      setOhlcvData(makeBars(51));
      positionAvatarMarkers();

      expect(faceCenterY(firstFace())).toBe(y);
    });
  });
});

describe('resolveLiveBarAnchor', () => {
  /** 4 px per price unit, like a 400 px pane showing a 0..100 range. */
  const pixelDistance = (a: number, b: number): number => Math.abs(a - b) * 4;

  it('starts at the bar high when nothing is cached', () => {
    expect(resolveLiveBarAnchor(null, 1000, 50, pixelDistance)).toEqual({
      barTime: 1000,
      price: 50,
    });
  });

  it('keeps the cached anchor while the high drifts less than the snap threshold', () => {
    const prev = { barTime: 1000, price: 50 };
    const smallMove = 50 + (LIVE_ANCHOR_SNAP_PX - 1) / 4;

    expect(resolveLiveBarAnchor(prev, 1000, smallMove, pixelDistance)).toBe(
      prev,
    );
  });

  it('snaps to the new high once it drifts past the threshold', () => {
    const prev = { barTime: 1000, price: 50 };

    expect(resolveLiveBarAnchor(prev, 1000, 53, pixelDistance)).toEqual({
      barTime: 1000,
      price: 53,
    });
  });

  it('starts a fresh anchor when a new live bar opens', () => {
    const prev = { barTime: 1000, price: 50 };

    expect(resolveLiveBarAnchor(prev, 2000, 50.5, pixelDistance)).toEqual({
      barTime: 2000,
      price: 50.5,
    });
  });

  it('follows the high when the price scale is unusable', () => {
    const prev = { barTime: 1000, price: 50 };

    expect(resolveLiveBarAnchor(prev, 1000, 50.1, () => null)).toEqual({
      barTime: 1000,
      price: 50.1,
    });
  });
});
