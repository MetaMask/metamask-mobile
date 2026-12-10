import type { AvatarMarker } from '../../AdvancedChart/AdvancedChart.types';
import {
  LINE_AVATAR_SIZE,
  LINE_MARKER_GAP,
  LINE_MARKER_SLOT_PX,
  LINE_MIN_FACE_CENTER_Y,
} from '../constants';
import {
  groupLineAvatarMarkers,
  hitTestLineAvatarMarkers,
} from './groupLineAvatarMarkers';

const marker = (
  id: string,
  time: number,
  rank?: number,
  intent: AvatarMarker['intent'] = 'enter',
): AvatarMarker => ({ id, time, rank, intent });

/** 1 ms of trade time = 1 px; the line sits at y = 100. */
const project = (time: number) => (time < 0 ? null : { x: time, y: 100 });
const WIDTH = 400;
const HALF = LINE_AVATAR_SIZE / 2;

describe('groupLineAvatarMarkers', () => {
  it('returns no groups without markers or width', () => {
    expect(groupLineAvatarMarkers([], project, WIDTH)).toEqual([]);
    expect(groupLineAvatarMarkers([marker('a', 50)], project, 0)).toEqual([]);
  });

  it('groups trades within one slot and draws the lowest rank', () => {
    const groups = groupLineAvatarMarkers(
      [
        marker('a', 50, 2),
        marker('b', 50 + LINE_MARKER_SLOT_PX - 1, 0),
        marker('c', 55, 1),
      ],
      project,
      WIDTH,
    );

    expect(groups).toHaveLength(1);
    expect(groups[0].top.id).toBe('b');
    expect(groups[0].ids).toEqual(['a', 'c', 'b']);
  });

  it('breaks rank ties with the latest trade and sorts missing rank last', () => {
    const groups = groupLineAvatarMarkers(
      [marker('a', 50, 1), marker('b', 52, 1), marker('c', 54)],
      project,
      WIDTH,
    );

    expect(groups[0].top.id).toBe('b');
  });

  it('starts a new group one slot away from the first trade of the open group', () => {
    const groups = groupLineAvatarMarkers(
      [
        marker('a', 50),
        marker('b', 50 + LINE_MARKER_SLOT_PX - 1),
        marker('c', 50 + LINE_MARKER_SLOT_PX),
      ],
      project,
      WIDTH,
    );

    expect(groups.map((g) => g.ids)).toEqual([['a', 'b'], ['c']]);
  });

  it('places the face above the line at the first trade, inside the chart', () => {
    const [left, right] = groupLineAvatarMarkers(
      [marker('a', 0), marker('b', WIDTH)],
      project,
      WIDTH,
    );

    expect(left.cx).toBe(HALF);
    expect(right.cx).toBe(WIDTH - HALF);
    expect(left.cy).toBe(100 - LINE_MARKER_GAP - HALF);
  });

  it('groups trades by the clamped face position near the chart edges', () => {
    // Two slots apart on the raw axis, but the edge faces are pushed inward
    // and would overlap if grouped before clamping.
    const gap = LINE_MARKER_SLOT_PX + 2;
    const groups = groupLineAvatarMarkers(
      [
        marker('left-edge', 0),
        marker('left-next', gap),
        marker('right-prev', WIDTH - gap),
        marker('right-edge', WIDTH),
      ],
      project,
      WIDTH,
    );

    expect(groups.map((g) => g.ids)).toEqual([
      ['left-edge', 'left-next'],
      ['right-prev', 'right-edge'],
    ]);
    for (let i = 1; i < groups.length; i++) {
      expect(groups[i].cx - groups[i - 1].cx).toBeGreaterThanOrEqual(
        LINE_MARKER_SLOT_PX,
      );
    }
  });

  it('clamps the face below the chart top', () => {
    const [group] = groupLineAvatarMarkers(
      [marker('a', 50)],
      () => ({ x: 50, y: 0 }),
      WIDTH,
    );

    expect(group.cy).toBe(LINE_MIN_FACE_CENTER_Y);
  });

  it('skips trades the projector cannot place', () => {
    const groups = groupLineAvatarMarkers(
      [marker('off', -1), marker('nan', 10)],
      (time) => (time < 0 ? null : { x: Number.NaN, y: 0 }),
      WIDTH,
    );

    expect(groups).toEqual([]);
  });
});

describe('hitTestLineAvatarMarkers', () => {
  const groups = groupLineAvatarMarkers(
    [marker('a', 50), marker('b', 100)],
    project,
    WIDTH,
  );
  const cy = groups[0].cy;

  it('returns the group whose 44pt target holds the point', () => {
    expect(hitTestLineAvatarMarkers(groups, 50 + 20, cy - 20)?.ids).toEqual([
      'a',
    ]);
  });

  it('prefers the nearest face when targets overlap', () => {
    expect(hitTestLineAvatarMarkers(groups, 80, cy)?.ids).toEqual(['b']);
  });

  it('returns null off every face', () => {
    expect(hitTestLineAvatarMarkers(groups, 50, cy + 30)).toBeNull();
    expect(hitTestLineAvatarMarkers([], 50, cy)).toBeNull();
  });
});
