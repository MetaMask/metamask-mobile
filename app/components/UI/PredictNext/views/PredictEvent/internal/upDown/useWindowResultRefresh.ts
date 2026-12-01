import { useCallback, useEffect, useRef, useState } from 'react';
import { useIsFocused } from '@react-navigation/native';
import {
  useNetworkTier,
  type NetworkTier,
} from '../../../../../../../hooks/useNetworkTier';
import { useAppActive } from '../../../../events/window';

/** Wait between two reads of the Event while the page waits for data. */
export const WINDOW_RESULT_REFRESH_MS = 5000;
/** The rare read the device-capability matrix asks for on a 2G or 3G link. */
export const WINDOW_RESULT_SLOW_REFRESH_MS = 15_000;
/**
 * Most reads per wait, per visit to the page: leaving the Event and opening
 * it again starts a new count. After this, pull to refresh starts again.
 */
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

export interface WindowResultRefresh {
  /** The reads stopped at {@link WINDOW_RESULT_MAX_ATTEMPTS} and the wait goes on. */
  isExhausted: boolean;
  /** Starts a new count of reads (pull to refresh). */
  restart: () => void;
}

/**
 * Reads the Event again while the page waits on the backend: a new window's
 * price to beat, a closed window's result, or a resolved window's settled
 * price. Kalshi usually answers within seconds, and rarely much later: the
 * reads stop after {@link WINDOW_RESULT_MAX_ATTEMPTS} and `isExhausted` lets
 * the page say so. Only while the screen is focused, the app is in the
 * foreground, and a network is available. A pause keeps the count of reads
 * already made.
 */
export const useWindowResultRefresh = (
  isAwaiting: boolean,
  refetch: () => Promise<unknown>,
): WindowResultRefresh => {
  const isFocused = useIsFocused();
  const isAppActive = useAppActive();
  const periodMs = getWindowResultRefreshMs(useNetworkTier());
  const refetchRef = useRef(refetch);
  refetchRef.current = refetch;
  const attemptsRef = useRef(0);
  const [isExhausted, setIsExhausted] = useState(false);
  // Bumped by `restart` so the effect schedules a fresh count.
  const [generation, setGeneration] = useState(0);

  if (!isAwaiting) {
    attemptsRef.current = 0;
  }
  if (!isAwaiting && isExhausted) {
    setIsExhausted(false);
  }

  const restart = useCallback(() => {
    attemptsRef.current = 0;
    setIsExhausted(false);
    setGeneration((value) => value + 1);
  }, []);

  useEffect(() => {
    if (
      !isAwaiting ||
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
        setIsExhausted(true);
      }
    }, periodMs);
    return () => clearInterval(timer);
  }, [isAwaiting, isFocused, isAppActive, periodMs, generation]);

  return { isExhausted: isAwaiting && isExhausted, restart };
};
