import { type SharedValue, makeMutable } from 'react-native-reanimated';

/**
 * TMCU-1969 prototype: the floating trade pill nav lives above the native tab
 * bar, while the Trade tab's scroll offset lives inside the Swap, Perps,
 * Predictions, and Collectibles surfaces. They share no ancestor provider, so
 * the raw scroll SharedValue is bridged through this module-level channel.
 * The active Trade surface writes its scroll offset here on every scroll
 * event; PrototypeTradeTabScene reads it to drive the pill nav's scroll-driven
 * hide/reveal.
 */
const tradeScrollOffset: SharedValue<number> = makeMutable(0);

/** Writes the latest Trade tab scroll offset. Called on the UI or JS thread. */
export const setTradeScrollOffset = (offset: number): void => {
  'worklet';
  tradeScrollOffset.value = offset;
};

/** Resets the Trade tab scroll offset, revealing the pill nav. */
export const resetTradeScrollOffset = (): void => {
  'worklet';
  tradeScrollOffset.value = 0;
};

/**
 * Returns the shared Trade tab scroll offset. The value is only meaningful
 * while a Trade surface is mounted; consumers should only subscribe while the
 * Trade tab is focused.
 */
export const useTradeScrollOffset = (): SharedValue<number> =>
  tradeScrollOffset;
