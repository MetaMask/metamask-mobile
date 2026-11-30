/**
 * @jest-environment jsdom
 */
// SPIKE(P0) — throwaway tests for the native bar-marks spike (ASSETS-4102).
import {
  buildDemoTrades,
  buildMarks,
  computeSpikeHeadroom,
  countLabel,
  demoTargetOffsets,
  fitMinSize,
  markIdOf,
  markStackHeightPx,
  maxStackSize,
  spikeGetMarks,
  SPIKE_CLUSTER_MIN_SIZE,
  SPIKE_MAX_TOP_MARGIN_PERCENT,
  SPIKE_MIN_SIZE,
  SPIKE_MIN_SIZE_FLOOR,
  __resetNativeMarksSpikeForTests,
} from '../nativeMarksSpike';
import type { ClusterSpec, FaceSpec } from '../faceComposite';
import type { AvatarMarker } from '../../messages/contract';
import type { ChartTheme, OHLCVBar, SymbolInfo } from '../../core/types';

const theme = {
  backgroundColor: 'rgb(0,0,0)',
  borderColor: 'rgb(1,1,1)',
  textColor: 'rgb(255,255,255)',
  successColor: 'rgb(0,255,0)',
  errorColor: 'rgb(255,0,0)',
  primaryColor: 'rgb(0,0,255)',
} as ChartTheme;

const MIN = 60_000;
const data: OHLCVBar[] = [0, 1, 2].map((i) => ({
  time: 1_700_000_000_000 + i * MIN,
  open: 1,
  high: 2,
  low: 0,
  close: 1,
}));

const trade = (
  id: string,
  time: number,
  traderName: string,
  intent: AvatarMarker['intent'] = 'enter',
) => ({
  postId: id,
  marker: { id, time, intent, traderName, avatarUrl: `u:${traderName}` },
});

describe('nativeMarksSpike', () => {
  beforeEach(() => __resetNativeMarksSpikeForTests());

  it('snaps to bar seconds and caps faces with a count mark', () => {
    const bar = data[1].time;
    const trades = ['A', 'B', 'C', 'D', 'E'].map((name, i) =>
      trade(`t${i}`, bar + 1000 * i, name, i % 2 ? 'exit' : 'enter'),
    );

    const { marks, tradeIdsByMarkId } = buildMarks({
      trades,
      data,
      resolution: '1',
      fromSec: 0,
      toSec: Number.MAX_SAFE_INTEGER,
      theme,
      avatarTable: { 'u:A': 'data:image/png;base64,AAA' },
    });

    const barSec = bar / 1000;
    expect(marks.map((m) => m.time)).toEqual([barSec, barSec, barSec, barSec]);
    expect(marks.map((m) => m.id)).toEqual([
      markIdOf('1', barSec, 0),
      markIdOf('1', barSec, 1),
      markIdOf('1', barSec, 2),
      markIdOf('1', barSec, 'n'),
    ]);
    expect(marks[3].label).toBe('5');
    expect(marks[3].imageUrl).toBeUndefined();
    expect(tradeIdsByMarkId.get('1|' + barSec + '|n')).toEqual([
      't0',
      't1',
      't2',
      't3',
      't4',
    ]);
  });

  it('count label = plain total (no "+"), 1..99, capped at 99', () => {
    expect(countLabel(1)).toBe('1');
    expect(countLabel(9)).toBe('9');
    expect(countLabel(12)).toBe('12');
    expect(countLabel(99)).toBe('99');
    expect(countLabel(100)).toBe('99');
    expect(countLabel(1234)).toBe('99');
    expect(countLabel(0)).toBe('');
    for (let n = 1; n <= 500; n++) {
      expect(countLabel(n)).not.toContain('+');
      expect(countLabel(n).length).toBeLessThanOrEqual(2);
    }
  });

  it('uses the face composite as imageUrl when ready; count mark never gets one', () => {
    const bar = data[1].time;
    const trades = ['A', 'B', 'C', 'D'].map((name, i) =>
      trade(`t${i}`, bar + i, name, i % 2 ? 'exit' : 'enter'),
    );
    const faceImage = jest.fn(
      (spec: FaceSpec) => `data:image/png;base64,${spec.direction}`,
    );
    const { marks } = buildMarks({
      trades,
      data,
      resolution: '1',
      fromSec: 0,
      toSec: Number.MAX_SAFE_INTEGER,
      theme,
      avatarTable: {},
      faceImage,
    });
    expect(faceImage).toHaveBeenCalledTimes(3);
    // Newest first: D(exit) C(enter) B(exit) + count "4".
    expect(marks.map((m) => m.imageUrl)).toEqual([
      'data:image/png;base64,sell',
      'data:image/png;base64,buy',
      'data:image/png;base64,sell',
      undefined,
    ]);
    expect(faceImage.mock.calls[0][0]).toMatchObject({
      avatarKey: 'ini:D',
      direction: 'sell',
      src: null,
      buyColor: theme.successColor,
      sellColor: theme.errorColor,
    });
  });

  describe('cluster composite (option A)', () => {
    const bar = data[1].time;
    const five = ['A', 'B', 'C', 'D', 'E'].map((name, i) =>
      trade(`t${i}`, bar + i, name, i % 2 ? 'exit' : 'enter'),
    );
    const solo = trade('s', data[0].time, 'Solo Kid', 'exit');
    const build = (clusterImage?: (s: ClusterSpec) => string | null) =>
      buildMarks({
        trades: [solo, ...five],
        data,
        resolution: '1',
        fromSec: 0,
        toSec: Number.MAX_SAFE_INTEGER,
        theme,
        avatarTable: {},
        clusterComposite: true,
        clusterImage,
      });

    it('one mark per multi-trade group, mapped to ALL its trades; singles unchanged', () => {
      const clusterImage = jest.fn(() => 'data:image/png;base64,CLUSTER');
      const { marks, tradeIdsByMarkId } = build(clusterImage);
      const barSec = bar / 1000;
      expect(marks.map((m) => m.id)).toEqual([
        markIdOf('1', data[0].time / 1000, 0),
        markIdOf('1', barSec, 'c'),
      ]);
      expect(tradeIdsByMarkId.get(markIdOf('1', barSec, 'c'))).toEqual([
        't0',
        't1',
        't2',
        't3',
        't4',
      ]);
      const cluster = marks[1];
      expect(cluster.imageUrl).toBe('data:image/png;base64,CLUSTER');
      expect(cluster.minSize).toBe(SPIKE_CLUSTER_MIN_SIZE);
      expect(cluster.color).toEqual({
        border: 'rgba(0,0,0,0)',
        background: 'rgba(0,0,0,0)',
      });
      expect(cluster.label).toBe('5');
      // Single face mark keeps the side ring.
      expect(marks[0].color).toMatchObject({ border: theme.errorColor });
    });

    it('cluster spec: faces bottom->top oldest->newest (max 3) + total count', () => {
      const clusterImage = jest.fn((_s: ClusterSpec) => null);
      build(clusterImage);
      const s = clusterImage.mock.calls[0][0];
      // Newest 3 distinct traders are E, D, C -> drawn bottom->top C, D, E.
      expect(s.faces.map((f) => f.initials)).toEqual(['C', 'D', 'E']);
      expect(s.faces.map((f) => f.direction)).toEqual(['buy', 'sell', 'buy']);
      expect(s.countLabel).toBe('5');
    });

    it('no count disc when every trade has a face', () => {
      const clusterImage = jest.fn((_s: ClusterSpec) => null);
      buildMarks({
        trades: five.slice(0, 2),
        data,
        resolution: '1',
        fromSec: 0,
        toSec: Number.MAX_SAFE_INTEGER,
        theme,
        avatarTable: {},
        clusterComposite: true,
        clusterImage,
      });
      expect(clusterImage.mock.calls[0][0].countLabel).toBe('');
    });

    it('pending composite -> plain count disc at the normal size', () => {
      const { marks } = build(() => null);
      const cluster = marks[1];
      expect(cluster.imageUrl).toBeUndefined();
      expect(cluster.minSize).toBe(SPIKE_MIN_SIZE);
      expect(cluster.color).toEqual({
        border: theme.borderColor,
        background: theme.backgroundColor,
      });
    });

    it('headroom reserves one mark of the cluster size', () => {
      const h = computeSpikeHeadroom({
        trades: [solo, ...five],
        data,
        barSpacing: 6,
        paneHeight: 400,
        clusterComposite: true,
      });
      expect(h.clusterMinSize).toBe(SPIKE_CLUSTER_MIN_SIZE);
      expect(h.px).toBe(markStackHeightPx(1, 6, SPIKE_CLUSTER_MIN_SIZE));
      // Separate marks: 4-mark stack.
      const off = computeSpikeHeadroom({
        trades: [solo, ...five],
        data,
        barSpacing: 6,
        paneHeight: 600,
        clusterComposite: false,
      });
      expect(off.px).toBe(markStackHeightPx(4, 6, SPIKE_MIN_SIZE));
      expect(h.px).toBeLessThan(off.px);
    });
  });

  it('falls back to initials (no imageUrl) when no composite is ready', () => {
    const { marks } = buildMarks({
      trades: [trade('x', data[0].time, 'Jo Doe', 'exit')],
      data,
      resolution: '1',
      fromSec: 0,
      toSec: Number.MAX_SAFE_INTEGER,
      theme,
      avatarTable: {},
    });
    expect(marks).toHaveLength(1);
    expect(marks[0].label).toBe('JD');
    expect(marks[0].imageUrl).toBeUndefined();
    expect(marks[0].color).toEqual({
      border: theme.errorColor,
      background: theme.primaryColor,
    });
  });

  it('maxStackSize counts faces + count mark on the tallest bar, capped', () => {
    const bar = data[1].time;
    const five = ['A', 'B', 'C', 'D', 'E'].map((name, i) =>
      trade(`t${i}`, bar + i, name),
    );
    const one = [trade('s', data[0].time, 'Solo')];
    expect(maxStackSize([], data)).toBe(0);
    expect(maxStackSize(one, data)).toBe(1);
    expect(maxStackSize([...one, ...five], data)).toBe(4);
    expect(maxStackSize(five, data, 12)).toBe(5);
  });

  it('markStackHeightPx follows TV bar-mark layout and is 0 without marks', () => {
    expect(markStackHeightPx(0, 6)).toBe(0);
    // minSize 22, narrow bars: step = 1.4 * 22 = 30.8, size = 22.
    // top = 30.8 * (3 + 0.85) + 11 + pad(4) = 133.58 -> 134
    expect(markStackHeightPx(4, 6, 22)).toBe(134);
    // Wide bars: step = 40 + 4, size = 0.8 * 40 = 32.
    expect(markStackHeightPx(1, 40, 22)).toBe(Math.ceil(44 * 0.85 + 16 + 4));
  });

  it('fitMinSize shrinks marks so a full stack fits the top-margin cap', () => {
    // Unknown pane / no marks -> default size.
    expect(fitMinSize(4, 6, 0)).toBe(SPIKE_MIN_SIZE);
    expect(fitMinSize(0, 6, 200)).toBe(SPIKE_MIN_SIZE);
    // Cap = TV's 30% setMargins limit.
    expect(SPIKE_MAX_TOP_MARGIN_PERCENT).toBe(30);
    // Tall pane: 134px stack fits 30% of 500 (150px).
    expect(fitMinSize(4, 6, 500)).toBe(SPIKE_MIN_SIZE);
    // ~400px pane: 30% = 120px -> shrink until it fits.
    const s = fitMinSize(4, 6, 400);
    expect(s).toBeLessThan(SPIKE_MIN_SIZE);
    expect(s).toBeGreaterThanOrEqual(SPIKE_MIN_SIZE_FLOOR);
    expect(markStackHeightPx(4, 6, s)).toBeLessThanOrEqual(
      (400 * SPIKE_MAX_TOP_MARGIN_PERCENT) / 100,
    );
    // A single mark (cluster mode) fits a ~185px pane at full size.
    expect(fitMinSize(1, 6, 185)).toBe(SPIKE_MIN_SIZE);
    // Tiny pane: never below the floor.
    expect(fitMinSize(4, 6, 40)).toBe(SPIKE_MIN_SIZE_FLOOR);
  });

  it('per-candle grouping: trades on adjacent candles never stack together', () => {
    const many: OHLCVBar[] = Array.from({ length: 20 }, (_, i) => ({
      time: 1_700_000_000_000 + i * MIN,
      open: 1,
      high: 2,
      low: 0,
      close: 1,
    }));
    // 5 traders on 5 adjacent candles (5..9) + a lone trade far away (18).
    const trades = [
      ...['A', 'B', 'C', 'D', 'E'].map((name, i) =>
        trade(`t${i}`, many[5 + i].time, name),
      ),
      trade('far', many[18].time, 'Far'),
    ];
    const { marks } = buildMarks({
      trades,
      data: many,
      resolution: '1',
      fromSec: 0,
      toSec: Number.MAX_SAFE_INTEGER,
      theme,
      avatarTable: {},
    });
    // One single mark per candle, side by side -> nothing stacks.
    expect(new Set(marks.map((m) => m.time)).size).toBe(6);
    expect(marks).toHaveLength(6);
    expect(maxStackSize(trades, many)).toBe(1);
  });

  it('demo targets: fixed offsets, adjacent run is consecutive', () => {
    expect(demoTargetOffsets()).toEqual({
      twenty: 4,
      adjacent: [8, 9, 10],
      single: 14,
      initials: 18,
    });
  });

  // SPIKE(P0) strict per-candle grouping.
  describe('per-candle grouping', () => {
    const many: OHLCVBar[] = Array.from({ length: 40 }, (_, i) => ({
      time: 1_700_000_000_000 + i * MIN,
      open: 1,
      high: 2,
      low: 0,
      close: 1,
    }));
    const secOf = (i: number) => many[i].time / 1000;
    // 20 trades (6 traders, mixed sides) on candle 10; adjacent 20/21/22
    // with 2/4/3 trades; a lone trade on 30.
    const names = ['A', 'B', 'C', 'D', 'E', 'F'];
    const twenty = Array.from({ length: 20 }, (_, i) =>
      trade(
        `tw${i}`,
        many[10].time + i,
        names[i % 6],
        i % 2 ? 'exit' : 'enter',
      ),
    );
    const adj = [
      [20, 2],
      [21, 4],
      [22, 3],
    ].flatMap(([bar, n]) =>
      Array.from({ length: n }, (_, i) =>
        trade(`a${bar}-${i}`, many[bar].time + i, names[i % 3]),
      ),
    );
    const lone = trade('lone', many[30].time, 'Lone');
    const all = [...twenty, ...adj, lone];

    const build = (clusterComposite: boolean) =>
      buildMarks({
        trades: all,
        data: many,
        resolution: '1',
        fromSec: 0,
        toSec: Number.MAX_SAFE_INTEGER,
        theme,
        avatarTable: {},
        clusterComposite,
        clusterImage: () => 'data:image/png;base64,C',
      });

    it.each([true, false])(
      'composite=%s: adjacent candles stay separate, exact id maps',
      (composite) => {
        const { marks, tradeIdsByMarkId } = build(composite);
        const times = new Set(marks.map((m) => m.time));
        expect(times).toEqual(
          new Set([10, 20, 21, 22, 30].map((i) => secOf(i))),
        );
        // 20 trades on ONE candle -> count "20".
        const on10 = marks.filter((m) => m.time === secOf(10));
        expect(on10.at(-1)?.label).toBe('20');
        if (composite) expect(on10).toHaveLength(1);
        else expect(on10.map((m) => m.label)).toEqual(['B', 'A', 'F', '20']);
        // Every mark maps to exactly its own candle's trades.
        const expectIds = (i: number, ids: string[]) => {
          for (const m of marks.filter((x) => x.time === secOf(i))) {
            expect(tradeIdsByMarkId.get(String(m.id))).toEqual(ids);
          }
        };
        expectIds(
          10,
          twenty.map((t) => t.postId),
        );
        for (const bar of [20, 21, 22]) {
          expectIds(
            bar,
            adj
              .filter((t) => t.postId.startsWith(`a${bar}-`))
              .map((t) => t.postId),
          );
        }
        expectIds(30, ['lone']);
      },
    );

    it('headroom matches per-candle stacks', () => {
      const off = computeSpikeHeadroom({
        trades: [...adj, lone],
        data: many,
        barSpacing: 6,
        paneHeight: 600,
        clusterComposite: false,
      });
      // Tallest per-candle stack: candle 21 = 3 faces + "4".
      expect(off.px).toBe(markStackHeightPx(4, 6, SPIKE_MIN_SIZE));
      const on = computeSpikeHeadroom({
        trades: [...adj, lone],
        data: many,
        barSpacing: 6,
        paneHeight: 400,
        clusterComposite: true,
      });
      expect(on.px).toBe(markStackHeightPx(1, 6, SPIKE_CLUSTER_MIN_SIZE));
    });

    it('demo data: 20 on one candle, 3 adjacent candles, single + initials', () => {
      const demo = buildDemoTrades(many, [], {
        'u:x': 'data:image/png;base64,X',
      });
      const t = demoTargetOffsets();
      const barFromEnd = (k: number) => many[many.length - 1 - k].time;
      const countAt = (k: number) =>
        demo.filter(
          (d) =>
            d.marker.time >= barFromEnd(k) &&
            d.marker.time < barFromEnd(k) + MIN,
        );
      expect(countAt(t.twenty)).toHaveLength(20);
      expect(
        new Set(countAt(t.twenty).map((d) => d.marker.traderName)).size,
      ).toBeGreaterThan(3);
      expect(new Set(countAt(t.twenty).map((d) => d.marker.intent))).toEqual(
        new Set(['enter', 'exit']),
      );
      expect(t.adjacent.map((k) => countAt(k).length)).toEqual([2, 4, 3]);
      expect(countAt(t.single)).toHaveLength(1);
      expect(countAt(t.single)[0].marker.avatarUrl).toBeDefined();
      expect(countAt(t.initials)).toHaveLength(1);
      expect(countAt(t.initials)[0].marker.avatarUrl).toBeUndefined();

      // 6 separate groups (one per candle).
      const groups = buildMarks({
        trades: demo,
        data: many,
        resolution: '1',
        fromSec: 0,
        toSec: Number.MAX_SAFE_INTEGER,
        theme,
        avatarTable: {},
        clusterComposite: true,
      }).marks;
      expect(groups).toHaveLength(6);
    });
  });

  it('getMarks calls back exactly once with [] before data loads', () => {
    const cb = jest.fn();
    spikeGetMarks({} as SymbolInfo, 0, 1, cb, '1');
    expect(cb).toHaveBeenCalledTimes(1);
    expect(cb).toHaveBeenCalledWith([]);
  });
});
