const HOUR_MS = 60 * 60_000;
const MINUTE_MS = 60_000;
const WINDOW_HOURS = 72;

/** Time left on a buyback offer, in the unit the countdown displays. */
export type BuybackTimeLeft =
  | { unit: 'hours'; value: number }
  | { unit: 'minutes'; value: number };

/**
 * Time left before a buyback window closes (BB-017 to BB-021). Hours are
 * rounded up and clamped to 72 ("72h left" right after opening, "71h left"
 * exactly one hour later). Under one hour the countdown is in minutes, rounded
 * up. "0h left" and "0m left" are never produced: the window is closed instead.
 *
 * @param expiresAt - End of the window (epoch ms), from PackPartner's
 * `buybackExpiresAt`.
 * @param now - Current time (epoch ms).
 * @returns The time left, or null once the window is closed.
 */
export const getBuybackTimeLeft = (
  expiresAt: number,
  now: number,
): BuybackTimeLeft | null => {
  const remaining = expiresAt - now;
  if (!Number.isFinite(remaining) || remaining <= 0) return null;
  if (remaining < HOUR_MS) {
    return { unit: 'minutes', value: Math.ceil(remaining / MINUTE_MS) };
  }
  return {
    unit: 'hours',
    value: Math.min(WINDOW_HOURS, Math.ceil(remaining / HOUR_MS)),
  };
};

/** Countdown refresh interval: at least once a minute (BB-020). */
export const BUYBACK_COUNTDOWN_REFRESH_MS = MINUTE_MS;
