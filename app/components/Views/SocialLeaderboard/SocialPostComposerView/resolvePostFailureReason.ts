import { extractSocialHttpStatus } from '#app/core/Social';
import type { SocialPostFailureReason } from '../analytics/socialEvents';
import { isPositionClosedCutoffError } from './closedPositionCutoff';

export const resolvePostFailureReason = (
  error: unknown,
): SocialPostFailureReason => {
  if (isPositionClosedCutoffError(error)) {
    return 'closed_cutoff';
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
