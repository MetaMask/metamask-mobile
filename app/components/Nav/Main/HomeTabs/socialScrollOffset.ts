import { makeMutable, type SharedValue } from 'react-native-reanimated';

/**
 * TMCU-1969 prototype: bridges the Social tab's vertical scroll offset to
 * MainNavigator so the floating search bar hides on scroll down and reveals
 * on scroll up, matching the Homepage.
 */
export const socialScrollOffset = makeMutable(0);

/** Returns the shared Social tab scroll offset. */
export const useSocialScrollOffset = (): SharedValue<number> =>
  socialScrollOffset;
