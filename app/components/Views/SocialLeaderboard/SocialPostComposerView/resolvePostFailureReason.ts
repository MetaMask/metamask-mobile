import { extractHttpStatus } from '../../../../util/social/socialServiceTelemetry';
import type { SocialPostFailureReason } from '../analytics/socialEvents';
import { isPositionClosedCutoffError } from './closedPositionCutoff';
import { CreateSwapCommentTimeoutError } from './createSwapCommentTimeout';

const MIN_BALANCE_MESSAGE =
  /minimum|min(?:imum)? balance|\$10|at least 10|below 10/i;

export const resolvePostFailureReason = (
  error: unknown,
): SocialPostFailureReason => {
  if (error instanceof CreateSwapCommentTimeoutError) {
    return 'timeout';
  }
  if (isPositionClosedCutoffError(error)) {
    return 'closed_cutoff';
  }
  const status = extractHttpStatus(error);
  if (status === 403) {
    return 'ban';
  }
  const message = error instanceof Error ? error.message : '';
  if (status === 402 || MIN_BALANCE_MESSAGE.test(message)) {
    return 'min_balance';
  }
  return 'unknown';
};
