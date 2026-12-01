import type { AvatarMarker } from '../../../messages/contract';
import {
  bucketByCandle,
  clampGroupX,
  countBadgeLabel,
  fanStepPx,
  groupKeyOf,
  groupWidthPx,
  mergeOverlappingGroups,
  pickFaces,
  planGroupRender,
  type MarkerLayout,
} from '../grouping';
import {
  AVATAR_FAN_PX,
  AVATAR_SIZE,
  GROUP_GAP_PX,
  HYSTERESIS_PX,
  MAX_FACES,
  MIN_FAN_PX,
} from '../constants';

const MAX_WIDTH = AVATAR_SIZE + (MAX_FACES - 1) * AVATAR_FAN_PX;

let nextId = 0;
const layout = (
  overrides: {
    barIdx?: number;
    x?: number;
    anchorPrice?: number | null;
    time?: number;
    trader?: string;
    id?: string;
  } = {},
): MarkerLayout => {
  const id = overrides.id ?? `m${nextId++}`;
  const marker: AvatarMarker = {
    id,
    time: overrides.time ?? nextId,
    intent: 'enter',
    traderName: overrides.trader ?? `trader-${id}`,
  };
  return {
    marker,
    barIdx: overrides.barIdx ?? 0,
    x: overrides.x ?? 100,
    anchorPrice:
      overrides.anchorPrice === undefined ? 10 : overrides.anchorPrice,
  };
};

/** `n` markers on one candle with distinct traders. */
const candle = (
  barIdx: number,
  x: number,
  n: number,
  high = 10,
): MarkerLayout[] =>
  Array.from({ length: n }, (_, i) =>
    layout({ barIdx, x, anchorPrice: high, time: barIdx * 1000 + i }),
  );

describe('avatar marker grouping', () => {
  beforeEach(() => {
    nextId = 0;
  });

  describe('groupWidthPx', () => {
    it('is fixed once a group reaches MAX_FACES, whatever its size', () => {
      expect(groupWidthPx(1)).toBe(AVATAR_SIZE);
      expect(groupWidthPx(2)).toBe(AVATAR_SIZE + AVATAR_FAN_PX);
      expect(groupWidthPx(3)).toBe(MAX_WIDTH);
      expect(groupWidthPx(100)).toBe(MAX_WIDTH);
    });
  });

  describe('fanStepPx', () => {
    it('keeps the design fan while bars are too narrow to hold a group', () => {
      expect(fanStepPx(6)).toBe(AVATAR_FAN_PX);
      expect(fanStepPx(40)).toBe(AVATAR_FAN_PX);
    });

    it('shrinks the fan so a full group fits one bar slot with split clearance', () => {
      for (const barSpacing of [48, 50, 60]) {
        const step = fanStepPx(barSpacing);
        expect(step).toBeGreaterThanOrEqual(MIN_FAN_PX);
        expect(groupWidthPx(MAX_FACES, step)).toBeLessThanOrEqual(
          barSpacing - GROUP_GAP_PX - HYSTERESIS_PX,
        );
      }
    });

    it('caps at the design fan once bars are wide', () => {
      expect(fanStepPx(200)).toBe(AVATAR_FAN_PX);
    });
  });

  describe('bucketByCandle', () => {
    it('collapses every trade on one candle into a single group', () => {
      const groups = bucketByCandle(candle(5, 200, 100));

      expect(groups).toHaveLength(1);
      expect(groups[0].members).toHaveLength(100);
      expect(groups[0].x).toBe(200);
    });

    it('creates one group per candle, sorted by x, with the max high as anchor', () => {
      const groups = bucketByCandle([
        layout({ barIdx: 2, x: 300, anchorPrice: 5 }),
        layout({ barIdx: 1, x: 100, anchorPrice: 7 }),
        layout({ barIdx: 2, x: 300, anchorPrice: 9 }),
      ]);

      expect(groups.map((g) => g.minBarIdx)).toEqual([1, 2]);
      expect(groups[1].anchorPrice).toBe(9);
    });
  });

  describe('mergeOverlappingGroups', () => {
    it('merges neighbouring candles whose footprints overlap', () => {
      const groups = bucketByCandle([
        ...candle(0, 100, 3, 10),
        ...candle(1, 110, 2, 20),
      ]);

      const merged = mergeOverlappingGroups(groups);

      expect(merged).toHaveLength(1);
      expect(merged[0].members).toHaveLength(5);
      // Drawn over the tallest candle (x=110, high 20), not between candles.
      expect(merged[0].x).toBe(110);
      expect(merged[0].anchorPrice).toBe(20);
    });

    it('anchors a merged group on its tallest candle, whichever side it is on', () => {
      const groups = bucketByCandle([
        ...candle(0, 100, 3, 30),
        ...candle(1, 110, 3, 20),
        ...candle(2, 120, 3, 10),
      ]);

      const merged = mergeOverlappingGroups(groups);

      expect(merged).toHaveLength(1);
      expect(merged[0].x).toBe(100);
      expect(merged[0].anchorPrice).toBe(30);
    });

    it('prefers an on-plot candle over a taller off-plot one as anchor', () => {
      const plotWidth = 400;
      const groups = bucketByCandle([
        ...candle(0, -5, 3, 30),
        ...candle(1, 5, 3, 20),
      ]);

      const merged = mergeOverlappingGroups(groups, { plotWidth });

      expect(merged).toHaveLength(1);
      expect(merged[0].x).toBe(5);
      expect(merged[0].anchorPrice).toBe(20);
    });

    it('splits neighbouring candles sooner with the bar-spacing fan step', () => {
      const barSpacing = 50;
      const groups = bucketByCandle([
        ...candle(0, 100, 3),
        ...candle(1, 100 + barSpacing, 3),
      ]);

      expect(mergeOverlappingGroups(groups)).toHaveLength(1);
      expect(
        mergeOverlappingGroups(groups, { fanPx: fanStepPx(barSpacing) }),
      ).toHaveLength(2);
    });

    it('keeps groups apart once the gap exceeds the threshold (zoomed in)', () => {
      const spacing = MAX_WIDTH + GROUP_GAP_PX + 1;
      const groups = bucketByCandle([
        ...candle(0, 100, 3),
        ...candle(1, 100 + spacing, 3),
      ]);

      expect(mergeOverlappingGroups(groups)).toHaveLength(2);
    });

    it('never splits a single candle regardless of size', () => {
      const merged = mergeOverlappingGroups(bucketByCandle(candle(0, 100, 50)));

      expect(merged).toHaveLength(1);
      expect(merged[0].members).toHaveLength(50);
    });

    it('cascades merges when a merged group then touches its neighbour', () => {
      const groups = bucketByCandle([
        ...candle(0, 100, 3),
        ...candle(1, 140, 3),
        ...candle(2, 180, 3),
      ]);

      expect(mergeOverlappingGroups(groups)).toHaveLength(1);
    });

    it('applies hysteresis: a pair merged last frame needs extra clearance to split', () => {
      // Gap between footprints sits just above GROUP_GAP_PX but below
      // GROUP_GAP_PX + HYSTERESIS_PX.
      const gap = GROUP_GAP_PX + HYSTERESIS_PX / 2;
      const groups = bucketByCandle([
        ...candle(0, 100, 3),
        ...candle(1, 100 + MAX_WIDTH + gap, 3),
      ]);
      const prevKey = groupKeyOf({
        ...groups[0],
        members: [...groups[0].members, ...groups[1].members],
      });

      expect(mergeOverlappingGroups(groups)).toHaveLength(2);
      expect(
        mergeOverlappingGroups(groups, {
          gapPx: GROUP_GAP_PX,
          prevMergedKeys: new Set([prevKey]),
        }),
      ).toHaveLength(1);
    });

    it('measures footprints by drawn faces, not member count', () => {
      // One trader with 3 trades draws ONE face, so its footprint is
      // AVATAR_SIZE wide (not MAX_WIDTH): the neighbour clears it.
      const solo = [0, 1, 2].map((i) =>
        layout({ barIdx: 0, x: 100, trader: 'solo', time: i }),
      );
      const neighbourX = 100 + AVATAR_SIZE + GROUP_GAP_PX + 1;
      const groups = bucketByCandle([
        ...solo,
        layout({ barIdx: 1, x: neighbourX }),
      ]);

      expect(mergeOverlappingGroups(groups)).toHaveLength(2);
    });

    it('merges using the rendered (edge-clamped) X, matching planGroupRender', () => {
      // Two 2-face groups near the left edge. Raw centers are far enough
      // apart, but the left group's fan is nudged inward when rendered,
      // closing the gap below GROUP_GAP_PX — so they must merge.
      const plotWidth = 400;
      const width2 = AVATAR_SIZE + AVATAR_FAN_PX;
      const leftX = 10;
      const leftRendered = clampGroupX(leftX, width2, plotWidth);
      expect(leftRendered).toBeGreaterThan(leftX);
      // Raw gap = GROUP_GAP_PX + 1 (no merge); rendered gap is smaller.
      const rightX = leftX + width2 + GROUP_GAP_PX + 1;
      const groups = bucketByCandle([
        ...candle(0, leftX, 2),
        ...candle(1, rightX, 2),
      ]);

      expect(mergeOverlappingGroups(groups)).toHaveLength(2);
      const merged = mergeOverlappingGroups(groups, { plotWidth });
      expect(merged).toHaveLength(1);

      // Without the merge, planGroupRender would have drawn them overlapping.
      const plan = planGroupRender(groups, plotWidth);
      const xs = plan.faces.map((f) => f.x as number);
      const leftRightEdge = xs[1] + AVATAR_SIZE / 2;
      const rightLeftEdge = xs[2] - AVATAR_SIZE / 2;
      expect(rightLeftEdge - leftRightEdge).toBeLessThan(GROUP_GAP_PX);
    });
  });

  describe('clampGroupX', () => {
    const plotWidth = 300;

    it('leaves a group centered well inside the plot untouched', () => {
      expect(clampGroupX(150, MAX_WIDTH, plotWidth)).toBe(150);
    });

    it('still clamps an on-plot edge group so its whole fan stays inside', () => {
      // Anchor 20px in: shift needed (MAX_WIDTH/2 - 20) is within the fan
      // half-spread, so the full footprint ends up inside the plot.
      expect(clampGroupX(20, MAX_WIDTH, plotWidth)).toBe(MAX_WIDTH / 2);
      expect(clampGroupX(plotWidth - 20, MAX_WIDTH, plotWidth)).toBe(
        plotWidth - MAX_WIDTH / 2,
      );
    });

    it('never shifts the fan past its anchor (outermost face covers the candle)', () => {
      const maxShift = (MAX_WIDTH - AVATAR_SIZE) / 2;
      for (const x of [1, 5, 10, 14, 20, 30]) {
        const cx = clampGroupX(x, MAX_WIDTH, plotWidth);
        expect(cx - x).toBeLessThanOrEqual(maxShift);
        expect(cx - maxShift).toBeLessThanOrEqual(x);
        const rx = clampGroupX(plotWidth - x, MAX_WIDTH, plotWidth);
        expect(rx + maxShift).toBeGreaterThanOrEqual(plotWidth - x);
      }
    });

    it('tapers the shift to zero as the anchor reaches the edge (no jump)', () => {
      expect(clampGroupX(0, MAX_WIDTH, plotWidth)).toBe(0);
      expect(clampGroupX(plotWidth, MAX_WIDTH, plotWidth)).toBe(plotWidth);
      expect(clampGroupX(1, MAX_WIDTH, plotWidth)).toBe(2);
    });

    it('never moves a single face (no fan spread)', () => {
      expect(clampGroupX(3, AVATAR_SIZE, plotWidth)).toBe(3);
      expect(clampGroupX(plotWidth - 3, AVATAR_SIZE, plotWidth)).toBe(
        plotWidth - 3,
      );
    });

    it('never pulls an off-plot anchor back in', () => {
      expect(clampGroupX(-1, MAX_WIDTH, plotWidth)).toBe(-1);
      expect(clampGroupX(-300, MAX_WIDTH, plotWidth)).toBe(-300);
      expect(clampGroupX(plotWidth + 1, MAX_WIDTH, plotWidth)).toBe(
        plotWidth + 1,
      );
      expect(clampGroupX(plotWidth * 2, MAX_WIDTH, plotWidth)).toBe(
        plotWidth * 2,
      );
    });
  });

  describe('pickFaces', () => {
    it('returns at most MAX_FACES distinct traders, most recent, in time order', () => {
      const members = [
        layout({ trader: 'a', time: 1 }),
        layout({ trader: 'b', time: 2 }),
        layout({ trader: 'c', time: 3 }),
        layout({ trader: 'd', time: 4 }),
        layout({ trader: 'd', time: 5 }),
      ];

      const faces = pickFaces(members);

      expect(faces.map((f) => f.marker.traderName)).toEqual(['b', 'c', 'd']);
      expect(faces[2].marker.time).toBe(5);
    });

    it('shows a trader once even with several trades', () => {
      const members = [1, 2, 3].map((time) => layout({ trader: 'solo', time }));

      expect(pickFaces(members)).toHaveLength(1);
    });
  });

  describe('countBadgeLabel', () => {
    it('shows the total only when trades outnumber drawn faces', () => {
      expect(countBadgeLabel(3)).toBeNull();
      expect(countBadgeLabel(4)).toBe('4');
      expect(countBadgeLabel(100)).toBe('99+');
      expect(countBadgeLabel(3, 1)).toBe('3');
    });
  });

  describe('planGroupRender', () => {
    it('draws at most 3 faces + a total badge, and taps report all members', () => {
      const groups = mergeOverlappingGroups(
        bucketByCandle(candle(0, 150, 100)),
      );

      const plan = planGroupRender(groups, 400);

      expect(plan.faces).toHaveLength(MAX_FACES);
      expect(plan.badgeByFaceKey.size).toBe(1);
      expect([...plan.badgeByFaceKey.values()]).toEqual(['99+']);
      expect(plan.badgeByFaceKey.has(plan.faces[1].key)).toBe(true);
      const tapped = plan.tapIdsByMarkerId.get(String(plan.faces[0].marker.id));
      expect(tapped).toHaveLength(100);
      expect(plan.tapIdsByMarkerId.size).toBe(100);
    });

    it('fans faces around the clamped center and omits the badge for small groups', () => {
      // Anchor 20px in: the 2-face fan is nudged inward until it fits.
      const groups = bucketByCandle(candle(0, 20, 2));

      const plan = planGroupRender(groups, 400);

      const cx = (AVATAR_SIZE + AVATAR_FAN_PX) / 2;
      expect(plan.faces.map((f) => f.x)).toEqual([
        cx - AVATAR_FAN_PX / 2,
        cx + AVATAR_FAN_PX / 2,
      ]);
      expect(plan.badgeByFaceKey.size).toBe(0);
    });

    it('does not pull a partially off-plot group back in', () => {
      const plotWidth = 400;
      const left = planGroupRender(bucketByCandle(candle(0, -5, 3)), plotWidth);
      expect(left.faces.map((f) => f.x)).toEqual([
        -5 - AVATAR_FAN_PX,
        -5,
        -5 + AVATAR_FAN_PX,
      ]);

      const right = planGroupRender(
        bucketByCandle(candle(0, plotWidth + 5, 3)),
        plotWidth,
      );
      expect(right.faces[1].x).toBe(plotWidth + 5);
    });

    it('uses face keys that stay stable when only positions change', () => {
      const a = planGroupRender(bucketByCandle(candle(0, 100, 4)), 400);
      nextId = 0;
      const b = planGroupRender(bucketByCandle(candle(0, 180, 4)), 400);

      expect(a.faces.map((f) => f.key)).toEqual(b.faces.map((f) => f.key));
    });

    it('fans faces with the given step', () => {
      const plan = planGroupRender(bucketByCandle(candle(0, 200, 3)), 400, 7);

      expect(plan.faces.map((f) => f.x)).toEqual([193, 200, 207]);
    });
  });
});
