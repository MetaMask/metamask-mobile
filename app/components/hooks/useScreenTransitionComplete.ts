import type { BottomTabNavigationEventMap } from '@react-navigation/bottom-tabs';
import {
  useNavigation,
  type NavigationProp,
  type NavigationState,
  type ParamListBase,
} from '@react-navigation/native';
import type { NativeStackNavigationEventMap } from '@react-navigation/native-stack';
import { useEffect, useState } from 'react';

type ScreenTransitionNavigationProp = NavigationProp<
  ParamListBase,
  string,
  string | undefined,
  NavigationState,
  object,
  {
    transitionEnd: {
      data:
        | NativeStackNavigationEventMap['transitionEnd']['data']
        | BottomTabNavigationEventMap['transitionEnd']['data'];
    };
  }
>;

/**
 * Delay, in ms, after which the screen is treated as settled when the navigator
 * never emits `transitionEnd` — the screen is the initial route, its animation
 * is disabled, or it is not rendered inside a native stack. Comfortably longer
 * than the native push animation so it only acts as a safety net.
 */
export const SCREEN_TRANSITION_FALLBACK_MS = 450;

/** Options for {@link useScreenTransitionComplete}. */
export interface ScreenTransitionCompleteOptions {
  /** Delay in ms before the screen counts as settled without a `transitionEnd`. `null` disables the fallback. */
  fallbackMs?: number | null;
}

/**
 * Tracks whether the screen's enter animation has finished, so callers can hold
 * back work that competes with it: showing the keyboard, or mounting an
 * expensive subtree. On iOS the keyboard paints its translucent background from
 * whatever sits behind it, so opening it mid-push makes it flash dark grey
 * before settling.
 *
 * Falls back to `fallbackMs` (default {@link SCREEN_TRANSITION_FALLBACK_MS}) so
 * the value always becomes `true`, even when no `transitionEnd` event is
 * emitted. Pass `fallbackMs: null` to wait for the native event only.
 *
 * @param options - Optional settings.
 * @param options.fallbackMs - Delay in ms before the screen counts as settled
 * without a `transitionEnd`, or `null` to disable the fallback.
 * @returns `true` once the transition has ended or the fallback has elapsed.
 */
export function useScreenTransitionComplete({
  fallbackMs = SCREEN_TRANSITION_FALLBACK_MS,
}: ScreenTransitionCompleteOptions = {}): boolean {
  const navigation = useNavigation<ScreenTransitionNavigationProp>();
  const [isTransitionComplete, setIsTransitionComplete] = useState(false);

  useEffect(() => {
    let fallbackTimeout: ReturnType<typeof setTimeout>;
    const markComplete = () => setIsTransitionComplete(true);

    const armFallback = () => {
      clearTimeout(fallbackTimeout);
      if (fallbackMs === null) {
        return;
      }
      fallbackTimeout = setTimeout(() => {
        if (navigation.isFocused()) {
          markComplete();
        }
      }, fallbackMs);
    };

    armFallback();

    const unsubscribeFocus = navigation.addListener('focus', armFallback);
    const unsubscribeTransition = navigation.addListener(
      'transitionEnd',
      (event) => {
        // `closing` belongs to the screen leaving the stack. JS bottom tabs send no data.
        if (event.data?.closing) {
          return;
        }
        markComplete();
      },
    );

    return () => {
      clearTimeout(fallbackTimeout);
      unsubscribeFocus();
      unsubscribeTransition();
    };
  }, [navigation, fallbackMs]);

  return isTransitionComplete;
}

export default useScreenTransitionComplete;
