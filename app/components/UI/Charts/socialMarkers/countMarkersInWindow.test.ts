import {
  countMarkersInWindow,
  filterMarkersInWindow,
} from './countMarkersInWindow';

const markers = [
  { id: 'a', time: 100 },
  { id: 'b', time: 200 },
  { id: 'c', time: 300 },
];

describe('filterMarkersInWindow', () => {
  it('keeps markers inside the window, bounds included', () => {
    const result = filterMarkersInWindow(markers, { fromMs: 200, toMs: 300 });

    expect(result.map(({ id }) => id)).toEqual(['b', 'c']);
  });

  it('treats a missing bound as open-ended', () => {
    expect(
      filterMarkersInWindow(markers, { fromMs: 150 }).map(({ id }) => id),
    ).toEqual(['b', 'c']);
    expect(
      filterMarkersInWindow(markers, { toMs: 150 }).map(({ id }) => id),
    ).toEqual(['a']);
    expect(filterMarkersInWindow(markers, {})).toHaveLength(3);
  });
});

describe('countMarkersInWindow', () => {
  it('counts the markers inside the window', () => {
    expect(countMarkersInWindow(markers, { fromMs: 150, toMs: 250 })).toBe(1);
  });

  it('returns 0 when no marker is inside the window', () => {
    expect(countMarkersInWindow(markers, { fromMs: 400 })).toBe(0);
  });
});
