import { strings } from '../../../../../locales/i18n';

const MINUTE_MS = 60_000;

/**
 * The status line after a manual check that found no change: "just now"
 * for the first minute, then whole minutes since the check. A clock that
 * moved backwards reads as just now.
 */
export const formatLastChecked = (checkedAt: number, now: number): string => {
  const minutes = Math.floor(Math.max(now - checkedAt, 0) / MINUTE_MS);
  return minutes < 1
    ? strings('predict_next.order_receipt.check_unchanged_just_now')
    : strings('predict_next.order_receipt.check_unchanged_minutes', {
        count: minutes,
      });
};
