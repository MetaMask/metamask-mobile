import { SocialApiError, SocialHttpError } from '#app/core/Social';
import type { SocialPostFailureReason } from '../analytics/socialEvents';

export const resolvePostFailureReason = (
  error: unknown,
): SocialPostFailureReason => {
  if (error instanceof SocialApiError && error.kind === 'timeout') {
    return 'timeout';
  }
  const status =
    error instanceof SocialHttpError ? error.httpStatus : undefined;
  if (status === 403) {
    return 'ban';
  }
  if (status === 402) {
    return 'min_balance';
  }
  return 'unknown';
};
