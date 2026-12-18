import { extractSocialHttpStatus, isSocialTimeout } from '#app/core/Social';
import type { SocialPostFailureReason } from '../analytics/socialEvents';

export const resolvePostFailureReason = (
  error: unknown,
): SocialPostFailureReason => {
  if (isSocialTimeout(error)) {
    return 'timeout';
  }
  const status = extractSocialHttpStatus(error);
  if (status === 403) {
    return 'ban';
  }
  if (status === 402) {
    return 'min_balance';
  }
  return 'unknown';
};
