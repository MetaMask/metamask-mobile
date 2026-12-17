import { makeMutable, type SharedValue } from 'react-native-reanimated';

/**
 * TMCU-1969 prototype: bridges the active Explore tab's vertical scroll offset
 * to MainNavigator so the floating search bar hides on scroll down and reveals
 * on scroll up, matching the Homepage.
 */
const exploreScrollOffset = makeMutable(0);

/** Writes the latest Explore tab scroll offset. Called on the JS thread. */
export const setExploreScrollOffset = (offset: number): void => {
  exploreScrollOffset.value = offset;
};

/**
 * Returns the shared Explore tab scroll offset. Consumers should only
 * subscribe while the Explore (`Routes.TRENDING_VIEW`) tab is focused.
 */
export const useExploreScrollOffset = (): SharedValue<number> =>
  exploreScrollOffset;
