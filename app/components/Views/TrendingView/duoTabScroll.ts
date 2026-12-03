// LOCAL-DUO: lets each Explore tab page tell the Duo header how far it has
// scrolled (so the tab switcher scrolls away) and how much top space to leave
// for the native bar and the tab switcher. Null off the Duo.
import { createContext, useContext } from 'react';

export interface ExploreDuoTabScroll {
  /** Native bar bottom + tab switcher height + gap to the first row. */
  topInset: number;
  onScrollY: (y: number) => void;
}

export const ExploreDuoTabScrollContext =
  createContext<ExploreDuoTabScroll | null>(null);

export const useExploreDuoTabScroll = () =>
  useContext(ExploreDuoTabScrollContext);
