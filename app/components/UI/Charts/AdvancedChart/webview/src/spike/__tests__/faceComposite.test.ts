/**
 * @jest-environment jsdom
 */
// SPIKE(P0) — throwaway tests for the face composite (ASSETS-4102).
import {
  badgeGeometry,
  clusterKeyOf,
  clusterLayout,
  compositeKeyOf,
  getFaceComposite,
  SPIKE_BADGE_INSET_PX,
  SPIKE_BADGE_RATIO,
  SPIKE_CLUSTER_COUNT_OVERLAP_RATIO,
  SPIKE_CLUSTER_COUNT_RATIO,
  SPIKE_CLUSTER_FACE_STEP_RATIO,
  SPIKE_CLUSTER_MARGIN_PX,
  SPIKE_COMPOSITE_PX,
  __resetFaceCompositeCacheForTests,
  type Circle,
  type ClusterLayout,
  type FaceSpec,
} from '../faceComposite';
import { SPIKE_MIN_SIZE, SPIKE_MIN_SIZE_FLOOR } from '../nativeMarksSpike';

const spec = (over: Partial<FaceSpec> = {}): FaceSpec => ({
  avatarKey: 'ini:AB',
  direction: 'buy',
  src: null,
  initials: 'AB',
  initialsBg: 'rgb(68,89,255)',
  initialsColor: 'white',
  buyColor: 'rgb(28,130,52)',
  sellColor: 'rgb(202,53,66)',
  outlineColor: 'rgb(18,19,20)',
  markPx: 20,
  ...over,
});

describe('faceComposite', () => {
  beforeEach(() => __resetFaceCompositeCacheForTests());

  it.each([SPIKE_MIN_SIZE_FLOOR, 20, SPIKE_MIN_SIZE, 32])(
    'badge is tangent to / within the clip circle at 45° (mark %ipx)',
    (markPx) => {
      const g = badgeGeometry(SPIKE_COMPOSITE_PX, markPx);
      const centreDist = Math.hypot(g.cx - g.avatarR, g.cy - g.avatarR);
      // Outer badge edge to avatar edge, converted back to mark px.
      const gapMarkPx = ((g.avatarR - (centreDist + g.r)) * markPx) / g.size;
      // Never past the clip circle (TV would cut it).
      expect(centreDist + g.r).toBeLessThanOrEqual(g.avatarR + 1e-9);
      expect(gapMarkPx).toBeCloseTo(Math.max(0, SPIKE_BADGE_INSET_PX), 5);
      // Diameter ratio + 45° (bottom-right) placement.
      expect((2 * g.r) / g.size).toBeCloseTo(SPIKE_BADGE_RATIO, 5);
      expect(g.cx).toBeCloseTo(g.cy, 5);
      expect(g.cx).toBeGreaterThan(g.avatarR);
    },
  );

  it('default inset = tangent; negative insets clamp to tangent', () => {
    expect(SPIKE_BADGE_INSET_PX).toBe(0);
    const g = badgeGeometry(64, 20, SPIKE_BADGE_RATIO, -3);
    const outer = Math.hypot(g.cx - g.avatarR, g.cy - g.avatarR) + g.r;
    expect(outer).toBeCloseTo(g.avatarR, 9);
    // Positive inset moves it inward.
    const inset = badgeGeometry(64, 20, SPIKE_BADGE_RATIO, 2);
    expect(inset.cx).toBeLessThan(g.cx);
  });

  describe('cluster layout', () => {
    const inside = (l: ClusterLayout, c: Circle) =>
      Math.hypot(c.cx - l.clipR, c.cy - l.clipR) + c.r;

    it.each([
      [1, true],
      [2, false],
      [2, true],
      [3, false],
      [3, true],
    ])('%i faces (count=%s) all inside the TV clip circle', (n, hasCount) => {
      const l = clusterLayout(n, hasCount);
      expect(l.faces).toHaveLength(n);
      for (const c of [...l.faces, ...(l.count ? [l.count] : [])]) {
        expect(inside(l, c)).toBeLessThanOrEqual(
          l.clipR - SPIKE_CLUSTER_MARGIN_PX + 1e-9,
        );
      }
      // One vertical column, centred.
      for (const c of l.faces) expect(c.cx).toBe(l.clipR);
    });

    it('stacks faces bottom -> top with the overlay overlap ratio', () => {
      const l = clusterLayout(3, true);
      const [a, b, c] = l.faces;
      expect(b.cy).toBeLessThan(a.cy);
      expect(c.cy).toBeLessThan(b.cy);
      // Step = 17/28 of the face diameter -> faces overlap (~40%).
      expect(a.cy - b.cy).toBeCloseTo(
        SPIKE_CLUSTER_FACE_STEP_RATIO * l.faceD,
        6,
      );
      expect(a.cy - b.cy).toBeLessThan(l.faceD);
    });

    it('count disc overlaps the top face (overlay: 10px of 28)', () => {
      const l = clusterLayout(3, true);
      const top = l.faces[2];
      const count = l.count as Circle;
      expect(count.cy).toBeLessThan(top.cy);
      const overlap = count.cy + count.r - (top.cy - top.r);
      expect(overlap).toBeCloseTo(
        SPIKE_CLUSTER_COUNT_OVERLAP_RATIO * l.faceD,
        6,
      );
      expect(overlap).toBeGreaterThan(0);
      expect(count.r * 2).toBeCloseTo(SPIKE_CLUSTER_COUNT_RATIO * l.faceD, 6);
    });

    it('faces at the 52px cluster mark stay readable (>= 16px)', () => {
      const l = clusterLayout(3, true);
      const facePx = (l.faceD / l.size) * 52;
      expect(facePx).toBeGreaterThanOrEqual(16);
    });
  });

  it('cluster cache key = ordered face keys + directions + count', () => {
    const a = spec({ avatarKey: 'img:a', direction: 'buy' });
    const b = spec({ avatarKey: 'img:b', direction: 'sell' });
    const k = clusterKeyOf({ faces: [a, b], countLabel: '5' });
    expect(k).toBe('cluster|buy|img:a,sell|img:b|n=5');
    expect(clusterKeyOf({ faces: [b, a], countLabel: '5' })).not.toBe(k);
    expect(clusterKeyOf({ faces: [a, b], countLabel: '6' })).not.toBe(k);
    expect(
      clusterKeyOf({ faces: [a, { ...b, direction: 'buy' }], countLabel: '5' }),
    ).not.toBe(k);
  });

  it('badge ratio is 30-35% of the mark diameter', () => {
    expect(SPIKE_BADGE_RATIO).toBeGreaterThanOrEqual(0.3);
    expect(SPIKE_BADGE_RATIO).toBeLessThanOrEqual(0.35);
  });

  it('cache key distinguishes avatar and direction', () => {
    expect(compositeKeyOf('img:u1', 'buy')).toBe('buy|img:u1');
    expect(compositeKeyOf('img:u1', 'sell')).not.toBe(
      compositeKeyOf('img:u1', 'buy'),
    );
    expect(compositeKeyOf('img:u2', 'buy')).not.toBe(
      compositeKeyOf('img:u1', 'buy'),
    );
  });

  it('returns null while building and never throws when canvas is unavailable', async () => {
    // No 2d context -> composite fails -> stays null (plain fallback).
    const getContext = jest
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockReturnValue(null);
    const onReady = jest.fn();
    expect(getFaceComposite(spec(), onReady)).toBeNull();
    await Promise.resolve();
    await Promise.resolve();
    expect(getFaceComposite(spec(), onReady)).toBeNull();
    expect(onReady).not.toHaveBeenCalled();
    getContext.mockRestore();
  });

  it('builds once per key and reports ready once', async () => {
    const getContext = jest
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockImplementation(
        () =>
          new Proxy(
            {},
            { get: () => jest.fn(), set: () => true },
          ) as unknown as CanvasRenderingContext2D,
      );
    const toDataURL = jest
      .spyOn(HTMLCanvasElement.prototype, 'toDataURL')
      .mockReturnValue('data:image/png;base64,OK');
    const onReady = jest.fn();

    expect(getFaceComposite(spec(), onReady)).toBeNull();
    expect(getFaceComposite(spec(), onReady)).toBeNull(); // pending, no rebuild
    await Promise.resolve();
    await Promise.resolve();
    expect(getFaceComposite(spec(), onReady)).toBe('data:image/png;base64,OK');
    expect(onReady).toHaveBeenCalledTimes(1);
    expect(toDataURL).toHaveBeenCalledTimes(1);
    // Other direction = separate composite.
    expect(getFaceComposite(spec({ direction: 'sell' }), onReady)).toBeNull();

    getContext.mockRestore();
    toDataURL.mockRestore();
  });

  it('falls back (null) when toDataURL throws', async () => {
    const getContext = jest
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockImplementation(
        () =>
          new Proxy(
            {},
            { get: () => jest.fn(), set: () => true },
          ) as unknown as CanvasRenderingContext2D,
      );
    const toDataURL = jest
      .spyOn(HTMLCanvasElement.prototype, 'toDataURL')
      .mockImplementation(() => {
        throw new Error('tainted');
      });
    const onReady = jest.fn();
    getFaceComposite(spec(), onReady);
    await Promise.resolve();
    await Promise.resolve();
    expect(getFaceComposite(spec(), onReady)).toBeNull();
    expect(onReady).not.toHaveBeenCalled();
    getContext.mockRestore();
    toDataURL.mockRestore();
  });
});
