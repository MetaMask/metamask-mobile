import { useEffect, useRef } from 'react';
import { useIsFocused } from '@react-navigation/native';

/** Wait between two reads of the Event while the result is not known. */
export const WINDOW_RESULT_REFRESH_MS = 5000;
/** Most reads for one window; after this, pull to refresh reads again. */
export const WINDOW_RESULT_MAX_ATTEMPTS = 24;

/**
 * Reads the Event again while a closed window waits for its result, so the
 * page shows the result and the settled price without a user action. Kalshi
 * determines a window a few seconds after the close, and rarely much later:
 * the reads stop after {@link WINDOW_RESULT_MAX_ATTEMPTS}. Only while the
 * screen is focused.
 */
export const useWindowResultRefresh = (
  isAwaitingResult: boolean,
  refetch: () => Promise<unknown>,
): void => {
  const isFocused = useIsFocused();
  const refetchRef = useRef(refetch);
  refetchRef.current = refetch;

  useEffect(() => {
    if (!isAwaitingResult || !isFocused) {
      return undefined;
    }
    let attempts = 0;
    const timer = setInterval(() => {
      attempts += 1;
      refetchRef.current().catch(() => undefined);
      if (attempts >= WINDOW_RESULT_MAX_ATTEMPTS) {
        clearInterval(timer);
      }
    }, WINDOW_RESULT_REFRESH_MS);
    return () => clearInterval(timer);
  }, [isAwaitingResult, isFocused]);
};
