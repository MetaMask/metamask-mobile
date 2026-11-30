const SECONDS_PER_MINUTE = 60;

/**
 * The time left in a window as `MM:SS`, as the Up/Down card shows it (`04:18`).
 * The legacy `formatWindowCountdown` does not pad the minutes, and its output
 * stays as it is. Rounds up like it does, so the card shows `00:01` until the
 * close. `--:--` when the time left is unknown.
 */
export const formatWindowTimer = (remainingMs: number | undefined): string => {
  if (remainingMs === undefined || !Number.isFinite(remainingMs)) {
    return '--:--';
  }
  const totalSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
  const minutes = Math.floor(totalSeconds / SECONDS_PER_MINUTE);
  const seconds = totalSeconds % SECONDS_PER_MINUTE;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
};
