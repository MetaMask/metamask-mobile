import { strings } from '../../../../../../locales/i18n';

const SECONDS_PER_MINUTE = 60;
const MS_PER_MINUTE = 60_000;

/**
 * The last stretch of a window. The card and the Event page turn red for it,
 * and a screen reader says "less than 1 minute" for it.
 */
export const WINDOW_FINAL_STRETCH_MS = 60_000;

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

/**
 * The time left as a screen reader says it: whole minutes, and one value for
 * the last minute. It changes at most once a minute, so a focused screen
 * reader is not interrupted each second, and it is never read as a clock
 * time ("two fourteen").
 */
export const formatSpokenTimeLeft = (remainingMs: number): string => {
  if (remainingMs <= WINDOW_FINAL_STRETCH_MS) {
    return strings('predict_next.up_down.time_left_under_one_minute');
  }
  const minutes = Math.floor(remainingMs / MS_PER_MINUTE);
  return minutes === 1
    ? strings('predict_next.up_down.time_left_one_minute')
    : strings('predict_next.up_down.time_left_minutes', { minutes });
};

/**
 * The time until a moment as a screen reader says it, with the same rounding
 * as {@link formatSpokenTimeLeft}: "4 minutes", "1 minute", "less than 1
 * minute".
 */
export const formatSpokenTimeUntil = (remainingMs: number): string => {
  if (remainingMs <= WINDOW_FINAL_STRETCH_MS) {
    return strings('predict_next.up_down.time_under_one_minute');
  }
  const minutes = Math.floor(remainingMs / MS_PER_MINUTE);
  return minutes === 1
    ? strings('predict_next.up_down.time_one_minute')
    : strings('predict_next.up_down.time_minutes', { minutes });
};
