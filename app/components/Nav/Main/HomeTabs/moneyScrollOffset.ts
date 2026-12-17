import { makeMutable, type SharedValue } from 'react-native-reanimated';

/**
 * TMCU-1969 prototype: bridges the Money tab's vertical scroll offset to
 * MainNavigator so the floating search bar hides on scroll down and reveals
 * on scroll up, matching the Homepage.
 */
export const moneyScrollOffset = makeMutable(0);

/** Returns the shared Money tab scroll offset. */
export const useMoneyScrollOffset = (): SharedValue<number> =>
  moneyScrollOffset;
