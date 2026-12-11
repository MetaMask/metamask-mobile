import { Dimensions } from 'react-native';
import Device from '../../../util/device';
import {
  GRID_COLUMNS,
  GRID_GAP,
  GRID_PADDING,
  THUMB_HEIGHT,
} from './Tabs.constants';

const NAVBAR_SIZE = Device.isIphoneX() ? 88 : 64;

/** How many thumbnails fit in the grid before the active row needs a scroll. */
export const BROWSER_TABS_VISIBLE =
  Math.floor(
    (Dimensions.get('window').height - NAVBAR_SIZE - GRID_PADDING) /
      (THUMB_HEIGHT + GRID_GAP),
  ) * GRID_COLUMNS;

export interface BrowserTabScrollItem {
  id: number;
}

/**
 * Y offset of the active tab's row once the grid content has a height.
 * Returns null while every open tab already fits on screen.
 */
export const getActiveTabScrollOffset = (
  tabs: readonly BrowserTabScrollItem[],
  activeTab: number | null | undefined,
  visibleTabLimit: number,
): number | null => {
  if (tabs.length <= visibleTabLimit) {
    return null;
  }

  let index = 0;
  tabs.forEach((tab, tabIndex) => {
    if (tab.id === activeTab) {
      index = tabIndex;
    }
  });

  const row = Math.floor(index / GRID_COLUMNS);
  return row * (THUMB_HEIGHT + GRID_GAP);
};
