import { useEffect, useRef } from 'react';
import { useIsFocused } from '@react-navigation/native';
import {
  useNetworkTier,
  type NetworkTier,
} from '../../../../../../../hooks/useNetworkTier';
import { useAppActive } from '../../../../events/window';

/** Wait between two reads of the Event while the result is not known. */
export const WINDOW_RESULT_REFRESH_MS = 5000;
/** The rare read the device-capability matrix asks for on a 2G or 3G link. */
export const WINDOW_RESULT_SLOW_REFRESH_MS = 15_000;
/** Most reads for one window; after this, pull to refresh reads again. */
export const WINDOW_RESULT_MAX_ATTEMPTS = 24;

/**
 * The polling period on `networkTier`, or `undefined` when offline.
 * An unknown (`null`) tier uses the product default, never offline or slow.
 */
export const getWindowResultRefreshMs = (
  networkTier: NetworkTier | null,
): number | undefined => {
  switch (networkTier) {
    case 'NONE':
      return undefined;
    case 'SLOW_CELLULAR':
      return WINDOW_RESULT_SLOW_REFRESH_MS;
    default:
      return WINDOW_RESULT_REFRESH_MS;
  }
};

/**
 * Reads the Event again while a closed window waits for its result, so the
 * page shows the result and the settled price without a user action. Kalshi
 * determines a window a few seconds after the close, and rarely much later:
 * the reads stop after {@link WINDOW_RESULT_MAX_ATTEMPTS}. Only while the
 * screen is focused, the app is in the foreground, and a network is available.
 * A pause keeps the count of reads already made.
 */
export const useWindowResultRefresh = (
  isAwaitingResult: boolean,
  refetch: () => Promise<unknown>,
): void => {
  const isFocused = useIsFocused();
  const isAppActive = useAppActive();
  const periodMs = getWindowResultRefreshMs(useNetworkTier());
  const refetchRef = useRef(refetch);
  refetchRef.current = refetch;
  const attemptsRef = useRef(0);
  if (!isAwaitingResult) {
    attemptsRef.current = 0;
  }

  useEffect(() => {
    if (
      !isAwaitingResult ||
      !isFocused ||
      !isAppActive ||
      periodMs === undefined ||
      attemptsRef.current >= WINDOW_RESULT_MAX_ATTEMPTS
    ) {
      return undefined;
    }
    const timer = setInterval(() => {
      attemptsRef.current += 1;
      refetchRef.current().catch(() => undefined);
      if (attemptsRef.current >= WINDOW_RESULT_MAX_ATTEMPTS) {
        clearInterval(timer);
      }
    }, periodMs);
    return () => clearInterval(timer);
  }, [isAwaitingResult, isFocused, isAppActive, periodMs]);
};
