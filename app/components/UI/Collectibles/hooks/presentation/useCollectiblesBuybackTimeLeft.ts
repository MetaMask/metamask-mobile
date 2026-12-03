import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import useInterval from '../../../../hooks/useInterval';
import {
  BUYBACK_COUNTDOWN_REFRESH_MS,
  getBuybackTimeLeft,
  type BuybackTimeLeft,
} from '../../utils/buybackCountdown';

export interface UseBuybackTimeLeftResult {
  /** Time left, or null when the window is closed or its end is unknown. */
  timeLeft: BuybackTimeLeft | null;
  /** True once a known window has closed while the screen is open. */
  isExpired: boolean;
}

/**
 * Live countdown of a buyback window (BB-020, BB-021, BB-025): refreshed every
 * minute and when the app returns to the foreground, so the state changes at
 * the deadline even after a stay in the background.
 *
 * @param expiresAt - End of the window (epoch ms) from PackPartner's
 * `buybackExpiresAt`, or undefined when unknown.
 * @returns The time left and whether a known window has closed.
 */
export function useCollectiblesBuybackTimeLeft(
  expiresAt: number | undefined,
): UseBuybackTimeLeftResult {
  const [now, setNow] = useState(() => Date.now());

  useInterval(() => setNow(Date.now()), {
    delay: expiresAt === undefined ? null : BUYBACK_COUNTDOWN_REFRESH_MS,
  });

  useEffect(() => {
    if (expiresAt === undefined) return undefined;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') setNow(Date.now());
    });
    return () => subscription.remove();
  }, [expiresAt]);

  if (expiresAt === undefined) return { timeLeft: null, isExpired: false };
  const timeLeft = getBuybackTimeLeft(expiresAt, now);
  return { timeLeft, isExpired: timeLeft === null };
}
