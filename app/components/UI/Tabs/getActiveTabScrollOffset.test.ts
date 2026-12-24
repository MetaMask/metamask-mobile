import { GRID_GAP, THUMB_HEIGHT } from './Tabs.constants';
import { getActiveTabScrollOffset } from './getActiveTabScrollOffset';

describe('getActiveTabScrollOffset', () => {
  it('returns null when every tab fits in the grid', () => {
    expect(getActiveTabScrollOffset([{ id: 1 }, { id: 2 }], 2, 10)).toBeNull();
  });

  it('returns the active row offset when that row is below the fold', () => {
    const tabs = Array.from({ length: 6 }, (_, index) => ({
      id: index + 1,
    }));

    expect(getActiveTabScrollOffset(tabs, 6, 2)).toBe(
      2 * (THUMB_HEIGHT + GRID_GAP),
    );
  });

  it('uses the first row when the active id is missing', () => {
    const tabs = Array.from({ length: 4 }, (_, index) => ({
      id: index + 1,
    }));

    expect(getActiveTabScrollOffset(tabs, 99, 2)).toBe(0);
  });
});
