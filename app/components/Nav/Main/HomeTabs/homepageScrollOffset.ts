import { makeMutable, type SharedValue } from 'react-native-reanimated';

/**
 * TMCU-1969 prototype: the floating search bar lives in MainNavigator, above
 * the native tab navigator, while the Home tab's scroll offset lives inside
 * the Wallet view. They share no ancestor provider, so the raw scroll
 * SharedValue is bridged through this module-level channel. The Wallet view
 * writes its homepage scroll offset here on every scroll event; MainNavigator
 * reads it to drive the search bar's scroll-driven hide/reveal.
 *
 * This is separate from `HomepageScrollContext`, which is analytics-only and
 * does not carry the raw scroll SharedValue.
 */
const homepageScrollOffset = makeMutable(0);

/** Writes the latest Home tab scroll offset. Called on the JS thread. */
export const setHomepageScrollOffset = (offset: number): void => {
  homepageScrollOffset.value = offset;
};

/**
 * Returns the shared Home tab scroll offset. The value is a no-op (stays 0)
 * on tabs other than Home, so consumers should only subscribe while the Home
 * tab is focused.
 */
export const useHomepageScrollOffset = (): SharedValue<number> =>
  homepageScrollOffset;
