/**
 * @jest-environment jsdom
 */
import {
  PILL_SIZE,
  PILL_STEP,
  __resetFillPillsForTests,
  clusterMarkers,
  registerFillPillOverlay,
} from '../fillPills';
import { __resetTradeMarkerStateForTests, setLabelledMarkers } from '../state';
import {
  __resetStateForTests,
  setChartReady,
  setOhlcvData,
  setTheme,
  setWidget,
} from '../../../core/state';
import type {
  ChartTheme,
  OHLCVBar,
  TVChartingLibraryWidget,
} from '../../../core/types';
import type { TradeMarker } from '../../../messages/contract';

const bars: OHLCVBar[] = [
  { time: 60_000, open: 1, high: 90, low: 1, close: 5 },
  { time: 120_000, open: 1, high: 80, low: 1, close: 5 },
  { time: 180_000, open: 1, high: 70, low: 1, close: 5 },
];
const marker = (
  id: string,
  time: number,
  intent: 'enter' | 'exit',
): TradeMarker => ({
  id,
  time,
  intent,
  label: intent === 'enter' ? 'B' : 'S',
});

describe('fill pill overlay', () => {
  let frames: FrameRequestCallback[];

  beforeEach(() => {
    __resetStateForTests();
    __resetTradeMarkerStateForTests();
    __resetFillPillsForTests();
    document.body.innerHTML = '<div id="tv_chart_container"></div>';
    frames = [];
    jest
      .spyOn(window, 'requestAnimationFrame')
      .mockImplementation((cb: FrameRequestCallback) => {
        frames.push(cb);
        return frames.length;
      });
    setTheme({
      successColor: 'green',
      errorColor: 'red',
      successInverseColor: 'black',
      errorInverseColor: 'yellow',
    } as unknown as ChartTheme);
    setOhlcvData(bars);
    const chart = {
      getTimeScale: () => ({
        width: () => 240,
        barSpacing: () => 80,
        rightOffset: () => 0,
      }),
      getPanes: () => [
        {
          getHeight: () => 200,
          getMainSourcePriceScale: () => ({
            getVisiblePriceRange: () => ({ from: 0, to: 100 }),
            isInverted: () => false,
            getMode: () => 0,
          }),
        },
      ],
    };
    setWidget({
      activeChart: () => chart,
    } as unknown as TVChartingLibraryWidget);
    setChartReady(true);
    registerFillPillOverlay();
  });

  afterEach(() => {
    __resetFillPillsForTests();
    jest.restoreAllMocks();
  });

  it('stacks buys in front of sells above the candle high', () => {
    setLabelledMarkers([
      marker('b', 120_000, 'enter'),
      marker('s', 120_000, 'exit'),
    ]);
    frames.shift()?.(0);

    const pills = Array.from(
      document.querySelectorAll<HTMLDivElement>('#fill-pill-layer > div'),
    );
    expect(pills.map((p) => p.textContent)).toEqual(['B', 'S']);
    expect(pills.map((p) => p.style.color)).toEqual(['black', 'yellow']);
    // High 80 of 0-100 on a 200px pane is y = 40.
    const bottomTop = 40 - 4 - PILL_SIZE;
    expect(pills[0].style.top).toBe(`${bottomTop}px`);
    expect(pills[1].style.top).toBe(`${bottomTop - PILL_STEP}px`);
    // Bar 2 of 3: x = 240 - (0 + 0 + 0.5) * 80 - 80 = 120, centred on the candle.
    expect(pills[0].style.left).toBe(`${120 - PILL_SIZE / 2}px`);
    expect(Number(pills[0].style.zIndex)).toBeGreaterThan(
      Number(pills[1].style.zIndex),
    );
  });

  it('redraws when a new series of the same length arrives', () => {
    setLabelledMarkers([marker('b', 120_000, 'enter')]);
    frames.shift()?.(0);
    const pillTop = () =>
      document.querySelector<HTMLDivElement>('#fill-pill-layer > div')?.style
        .top;
    expect(pillTop()).toBe(`${40 - 4 - PILL_SIZE}px`);

    setOhlcvData(bars.map((bar) => ({ ...bar, high: 50 })));
    frames.shift()?.(0);

    // High 50 of 0-100 on a 200px pane is y = 100.
    expect(pillTop()).toBe(`${100 - 4 - PILL_SIZE}px`);
  });

  it('removes the layer when the markers are cleared', () => {
    setLabelledMarkers([marker('b', 120_000, 'enter')]);
    frames.shift()?.(0);
    expect(document.getElementById('fill-pill-layer')).not.toBeNull();

    setLabelledMarkers([]);

    expect(document.getElementById('fill-pill-layer')).toBeNull();
  });
});

describe('clusterMarkers', () => {
  const b = (id: string) => marker(id, 0, 'enter');
  const s = (id: string) => marker(id, 0, 'exit');

  it('keeps candles that are far enough apart separate', () => {
    const out = clusterMarkers(
      [
        { marker: b('1'), x: 10, highY: 100 },
        { marker: s('2'), x: 60, highY: 90 },
      ],
      PILL_SIZE,
    );
    expect(out).toHaveLength(2);
  });

  it('merges close candles into one stack above the highest candle', () => {
    const out = clusterMarkers(
      [
        { marker: s('2'), x: 40, highY: 120 },
        { marker: b('1'), x: 30, highY: 100 },
        { marker: b('3'), x: 45, highY: 80 },
      ],
      PILL_SIZE,
    );
    expect(out).toHaveLength(1);
    expect(out[0].x).toBe(37.5);
    expect(out[0].highY).toBe(80);
    expect(out[0].markers.map((m) => m.id)).toEqual(['1', '3', '2']);
  });

  it('stacks buys below sells on the same candle', () => {
    const out = clusterMarkers(
      [
        { marker: s('s'), x: 50, highY: 10 },
        { marker: b('b'), x: 50, highY: 10 },
      ],
      PILL_SIZE,
    );
    expect(out[0].markers.map((m) => m.id)).toEqual(['b', 's']);
  });
});
