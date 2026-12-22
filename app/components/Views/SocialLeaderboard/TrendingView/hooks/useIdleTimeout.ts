import { useCallback, useEffect, useRef, useState } from 'react';

export interface UseIdleTimeoutResult {
  /** True once `timeoutMs` has passed with no activity while enabled. */
  isIdle: boolean;
  /** Records activity: wakes an idle host and restarts the countdown. */
  markActivity: () => void;
}

/**
 * Tracks whether the user has gone quiet. Activity restarts a countdown; when
 * it runs out, `isIdle` turns true until the next activity.
 *
 * While `enabled` is false no countdown runs and `isIdle` is false. Becoming
 * enabled counts as activity, so the countdown starts fresh.
 *
 * `markActivity` runs on every touch, so it only re-renders when `isIdle`
 * flips.
 */
export const useIdleTimeout = (
  timeoutMs: number,
  enabled: boolean,
): UseIdleTimeoutResult => {
  const [isIdle, setIsIdle] = useState(false);
  const isIdleRef = useRef(false);
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const markActivity = useCallback(() => {
    if (!enabledRef.current) {
      return;
    }
    clearTimer();
    if (isIdleRef.current) {
      isIdleRef.current = false;
      setIsIdle(false);
    }
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      isIdleRef.current = true;
      setIsIdle(true);
    }, timeoutMs);
  }, [clearTimer, timeoutMs]);

  useEffect(() => {
    if (!enabled) {
      clearTimer();
      if (isIdleRef.current) {
        isIdleRef.current = false;
        setIsIdle(false);
      }
      return undefined;
    }
    markActivity();
    return clearTimer;
  }, [clearTimer, enabled, markActivity]);

  return { isIdle, markActivity };
};
