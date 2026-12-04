import { SCREEN_TRANSITION_FALLBACK_MS } from '../../../hooks/useScreenTransitionComplete';

/**
 * Navigation surface used to wait out one focus visit.
 * `closing` belongs to the screen leaving the stack. Tab navigators omit `data`.
 */
export interface FocusedTransitionNavigation {
  isFocused: () => boolean;
  addListener: (
    event: 'transitionEnd',
    callback: (event: { data?: { closing?: boolean } }) => void,
  ) => () => void;
}

/**
 * Runs `task` after this focus visit's opening transition.
 *
 * Each call arms its own `transitionEnd` listener and the shared
 * {@link SCREEN_TRANSITION_FALLBACK_MS} fallback. Call it from a focus effect
 * so the next visit waits again, and cancel the handle on blur. `task` runs
 * only while the screen is still focused. A closing transition ends the wait
 * without running `task`.
 *
 * @param navigation - Focused screen navigation.
 * @param task - Work to run once the opening transition has settled.
 * @returns A handle that cancels the listener and the fallback.
 */
export function runAfterFocusedTransition(
  navigation: FocusedTransitionNavigation,
  task: () => void,
): { cancel: () => void } {
  let ran = false;
  let cancelled = false;
  let unsubscribe = () => {};

  const finish = () => {
    if (cancelled || ran) {
      return;
    }
    if (!navigation.isFocused()) {
      cancelled = true;
      return;
    }
    ran = true;
    task();
  };

  const timeoutId = setTimeout(finish, SCREEN_TRANSITION_FALLBACK_MS);
  unsubscribe = navigation.addListener('transitionEnd', (event) => {
    if (cancelled || ran) {
      return;
    }
    clearTimeout(timeoutId);
    if (event.data?.closing) {
      cancelled = true;
      return;
    }
    finish();
  });

  return {
    cancel: () => {
      cancelled = true;
      clearTimeout(timeoutId);
      unsubscribe();
    },
  };
}
