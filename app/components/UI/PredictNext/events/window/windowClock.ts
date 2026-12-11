/**
 * Clock math for a timed window (for example a 15-minute Up/Down round).
 *
 * The input is a plain `{ startsAt, endsAt }` pair of ISO timestamps, which
 * `PredictEventLiveWindow` already carries. The function is pure.
 */

/**
 * Window bounds as ISO timestamps. Both fields are optional so that callers
 * with a missing value get a placeholder result instead of a throw.
 */
export interface WindowClockInput {
  startsAt?: string;
  endsAt?: string;
}

/**
 * Returns the time left until `endsAt` (never below 0), or `undefined` when
 * `endsAt` is missing or invalid.
 */
export const getWindowTimeRemainingMs = (
  { endsAt }: WindowClockInput,
  nowMs = Date.now(),
): number | undefined => {
  if (!endsAt) {
    return undefined;
  }

  const endMs = new Date(endsAt).getTime();
  return Number.isFinite(endMs) ? Math.max(0, endMs - nowMs) : undefined;
};
