/**
 * @jest-environment jsdom
 */
import { reportErrorToRN } from '../../../core/bridge';
import {
  PILL_SIZE,
  PILL_STEP,
  __resetFillPillsForTests,
  clusterMarkers,
  attachFillPillSync,
  barIndexForFill,
  wakeFillPills,
  setFillPillMarkers,
} from '../fillPills';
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

jest.mock('../../../core/bridge', () => ({
  ...jest.requireActual('../../../core/bridge'),
  reportErrorToRN: jest.fn(),
}));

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

describe('barIndexForFill', () => {
  it('returns the candle that contains the time, not the nearest open', () => {
    expect(barIndexForFill(bars, 60_000)).toBe(0);
    expect(barIndexForFill(bars, 119_000)).toBe(0);
    expect(barIndexForFill(bars, 121_000)).toBe(1);
  });

  it('ignores times before the first loaded candle', () => {
    expect(barIndexForFill(bars, 59_000)).toBe(-1);
  });

  it('ignores times after the last candle has ended', () => {
    expect(barIndexForFill(bars, 239_000)).toBe(2);
    expect(barIndexForFill(bars, 240_000)).toBe(-1);
  });

  it('returns -1 for an empty series or a non-finite time', () => {
    expect(barIndexForFill([], 1)).toBe(-1);
    expect(barIndexForFill(bars, Infinity)).toBe(-1);
  });
});

describe('fill pill overlay', () => {
  let frames: FrameRequestCallback[];

  beforeEach(() => {
    __resetStateForTests();
    __resetFillPillsForTests();
    document.body.innerHTML = '<div id="tv_chart_container"></div>';
    frames = [];
    // Freeze the clock so the settle window never expires mid-test.
    jest.spyOn(Date, 'now').mockReturnValue(1_000);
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
  });

  afterEach(() => {
    __resetFillPillsForTests();
    jest.restoreAllMocks();
  });

  it('stacks buys in front of sells above the candle high', () => {
    setFillPillMarkers([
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
    // Bar 2 of 3: x = 240 - (0 + 0 + 0.5) * 80 - 80 = 120, centred on the candle.
    const left = 120 - PILL_SIZE / 2;
    expect(pills[0].style.transform).toBe(
      `translate(${left}px,${bottomTop}px)`,
    );
    expect(pills[1].style.transform).toBe(
      `translate(${left}px,${bottomTop - PILL_STEP}px)`,
    );
    expect(Number(pills[0].style.zIndex)).toBeGreaterThan(
      Number(pills[1].style.zIndex),
    );
  });

  it('redraws when a new series of the same length arrives', () => {
    setFillPillMarkers([marker('b', 120_000, 'enter')]);
    frames.shift()?.(0);
    const pillTop = () =>
      document
        .querySelector<HTMLDivElement>('#fill-pill-layer > div')
        ?.style.transform.split(',')[1];
    expect(pillTop()).toBe(`${40 - 4 - PILL_SIZE}px)`);

    setOhlcvData(bars.map((bar) => ({ ...bar, high: 50 })));
    frames.shift()?.(0);

    // High 50 of 0-100 on a 200px pane is y = 100.
    expect(pillTop()).toBe(`${100 - 4 - PILL_SIZE}px)`);
  });

  it('draws nothing for fills older than the loaded history', () => {
    setFillPillMarkers([marker('old', 1_000, 'enter')]);
    frames.shift()?.(0);

    expect(document.querySelectorAll('#fill-pill-layer > div')).toHaveLength(0);
  });

  it('reports the first drawing error only once', () => {
    setWidget({
      activeChart: () => {
        throw new Error('boom');
      },
    } as unknown as TVChartingLibraryWidget);

    setFillPillMarkers([marker('b', 120_000, 'enter')]);
    frames.shift()?.(0);
    frames.shift()?.(0);

    expect(reportErrorToRN).toHaveBeenCalledTimes(1);
  });

  it('reuses pill elements across frames', () => {
    setFillPillMarkers([marker('b', 120_000, 'enter')]);
    frames.shift()?.(0);
    const first = document.querySelector('#fill-pill-layer > div');

    frames.shift()?.(0);

    expect(document.querySelector('#fill-pill-layer > div')).toBe(first);
    expect(document.querySelectorAll('#fill-pill-layer > div')).toHaveLength(1);
  });

  it('hides pills whose candle is not in the loaded range', () => {
    setFillPillMarkers([marker('b', 120_000, 'enter')]);
    frames.shift()?.(0);
    const pill = document.querySelector<HTMLDivElement>(
      '#fill-pill-layer > div',
    );
    expect(pill?.style.display).toBe('');

    setOhlcvData(bars.slice(2));
    frames.shift()?.(0);

    expect(pill?.style.display).toBe('none');
  });

  describe('off-screen candles next to visible ones', () => {
    // Bars 10px apart so neighbouring fills fall into one cluster.
    const useChart = (rightOffset: number): void => {
      const chart = {
        getTimeScale: () => ({
          width: () => 240,
          barSpacing: () => 10,
          rightOffset: () => rightOffset,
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
    };
    it('keeps the visible fill when its neighbour high is above the price scale', () => {
      useChart(0);
      setOhlcvData([
        { time: 60_000, open: 1, high: 150, low: 1, close: 5 },
        { time: 120_000, open: 1, high: 80, low: 1, close: 5 },
        { time: 180_000, open: 1, high: 70, low: 1, close: 5 },
      ]);
      setFillPillMarkers([
        marker('clipped', 60_000, 'enter'),
        marker('visible', 120_000, 'exit'),
      ]);
      frames.shift()?.(0);

      const pills = Array.from(
        document.querySelectorAll<HTMLDivElement>('#fill-pill-layer > div'),
      );
      const visible = pills.filter((p) => p.style.display !== 'none');
      expect(visible).toHaveLength(1);
      expect(visible[0].textContent).toBe('S');
      // High 80 of 0-100 on a 200px pane is y = 40, so the pill is not clipped.
      expect(visible[0].style.transform).toContain(`${40 - 4 - PILL_SIZE}px`);
    });

    it('keeps the visible fill when its neighbour candle is past the left edge', () => {
      // Bar 0 centre x = -5, bar 1 centre x = 5.
      useChart(22);
      setOhlcvData([
        { time: 60_000, open: 1, high: 90, low: 1, close: 5 },
        { time: 120_000, open: 1, high: 80, low: 1, close: 5 },
        { time: 180_000, open: 1, high: 70, low: 1, close: 5 },
      ]);
      setFillPillMarkers([
        marker('offscreen', 60_000, 'enter'),
        marker('visible', 120_000, 'exit'),
      ]);
      frames.shift()?.(0);

      const visible = Array.from(
        document.querySelectorAll<HTMLDivElement>('#fill-pill-layer > div'),
      ).filter((p) => p.style.display !== 'none');
      expect(visible).toHaveLength(1);
      expect(visible[0].textContent).toBe('S');
      expect(visible[0].style.transform).toContain(`${40 - 4 - PILL_SIZE}px`);
    });
  });

  it('stops the frame loop once it has settled and restarts on wake', () => {
    const now = jest.spyOn(Date, 'now').mockReturnValue(1_000);
    setFillPillMarkers([marker('b', 120_000, 'enter')]);
    frames.shift()?.(0);
    expect(frames).toHaveLength(1);

    now.mockReturnValue(1_000 + 10_000);
    frames.shift()?.(0);
    expect(frames).toHaveLength(0);

    wakeFillPills();
    expect(frames).toHaveLength(1);
  });

  it('wakes on pan, zoom and touch signals from the chart', () => {
    const handlers: Record<string, () => void> = {};
    const sub = (name: string) => ({
      subscribe: (_scope: unknown, cb: () => void) => {
        handlers[name] = cb;
      },
    });
    const chart = {
      onVisibleRangeChanged: () => sub('range'),
      onDataLoaded: () => sub('data'),
      getTimeScale: () => ({
        barSpacingChanged: () => sub('zoom'),
        rightOffsetChanged: () => sub('pan'),
      }),
    };
    const widget = {
      subscribe: (name: string, cb: () => void) => {
        handlers[name] = cb;
      },
    };
    const now = jest.spyOn(Date, 'now').mockReturnValue(1_000);
    setFillPillMarkers([marker('b', 120_000, 'enter')]);
    attachFillPillSync(
      widget as unknown as TVChartingLibraryWidget,
      chart as never,
    );

    expect(Object.keys(handlers).sort()).toEqual(
      [
        'data',
        'mouse_down',
        'mouse_up',
        'pan',
        'panes_height_changed',
        'range',
        'zoom',
      ].sort(),
    );

    // While a finger is down the loop keeps running past the settle time.
    handlers.mouse_down();
    now.mockReturnValue(1_000 + 10_000);
    frames.shift()?.(0);
    expect(frames).toHaveLength(1);
    handlers.mouse_up();
  });

  it('removes the layer when the markers are cleared', () => {
    setFillPillMarkers([marker('b', 120_000, 'enter')]);
    frames.shift()?.(0);
    expect(document.getElementById('fill-pill-layer')).not.toBeNull();

    setFillPillMarkers([]);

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
    expect(out[0].x).toBe(45);
    expect(out[0].highY).toBe(80);
    expect(out[0].markers.map((m) => m.id)).toEqual(['1', '3', '2']);
  });

  it('keeps neighbouring stacks at least one pill apart', () => {
    const out = clusterMarkers(
      [
        { marker: b('1'), x: 0, highY: 100 },
        { marker: b('2'), x: 18, highY: 100 },
        { marker: b('3'), x: 20, highY: 100 },
      ],
      PILL_SIZE,
    );
    expect(out).toHaveLength(2);
    expect(out[1].x - out[0].x).toBeGreaterThanOrEqual(PILL_SIZE);
  });

  it('draws each stack on its highest candle, at least one pill apart', () => {
    const out = clusterMarkers(
      [
        { marker: b('1'), x: 0, highY: 100 },
        { marker: b('2'), x: 19, highY: 50 },
        { marker: b('3'), x: 30, highY: 80 },
        { marker: b('4'), x: 40, highY: 40 },
      ],
      PILL_SIZE,
    );
    expect(out.map((s) => [s.x, s.highY])).toEqual([
      [19, 50],
      [40, 40],
    ]);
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
