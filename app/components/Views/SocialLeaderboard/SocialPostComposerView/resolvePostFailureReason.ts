import { extractSocialHttpStatus } from '#app/core/Social';
import type { SocialPostFailureReason } from '../analytics/socialEvents';

export const resolvePostFailureReason = (
  error: unknown,
): SocialPostFailureReason => {
  const status = extractSocialHttpStatus(error);
  if (status === 403) {
    return 'ban';
  }
  if (status === 402) {
    return 'min_balance';
  }
  return 'unknown';
};
