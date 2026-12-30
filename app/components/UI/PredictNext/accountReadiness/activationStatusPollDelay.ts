import type { NetworkTier } from '../../../../util/deviceCapability/types';

/**
 * The pace of the Kalshi onboarding status poll, the same as the
 * `VendorOnboardingController` decision wait: every 5 seconds for the first
 * minute, every 15 seconds for the next six, then every 30 seconds.
 */
export const ACTIVATION_POLL_QUICK_READS = 12;
export const ACTIVATION_POLL_MIDDLE_READS = 24;
export const ACTIVATION_POLL_QUICK_DELAY_MS = 5_000;
export const ACTIVATION_POLL_MIDDLE_DELAY_MS = 15_000;
export const ACTIVATION_POLL_SLOW_DELAY_MS = 30_000;

/** Each step is doubled on a 2G or 3G link, to spare the radio. */
export const ACTIVATION_POLL_SLOW_CELLULAR_MULTIPLIER = 2;

/**
 * The delay before the next onboarding status read. The hardware tier does
 * not change it: a read is one small request and never runs on mount. An
 * unknown network tier keeps the default pace. The caller does not poll at
 * all on `NONE`.
 *
 * @param readsSoFar - Reads this poll has made.
 * @param networkTier - The current network tier.
 * @returns The delay in milliseconds.
 */
export const activationStatusPollDelayMs = (
  readsSoFar: number,
  networkTier: NetworkTier | null,
): number => {
  const step =
    readsSoFar < ACTIVATION_POLL_QUICK_READS
      ? ACTIVATION_POLL_QUICK_DELAY_MS
      : readsSoFar < ACTIVATION_POLL_QUICK_READS + ACTIVATION_POLL_MIDDLE_READS
        ? ACTIVATION_POLL_MIDDLE_DELAY_MS
        : ACTIVATION_POLL_SLOW_DELAY_MS;
  return networkTier === 'SLOW_CELLULAR'
    ? step * ACTIVATION_POLL_SLOW_CELLULAR_MULTIPLIER
    : step;
};
