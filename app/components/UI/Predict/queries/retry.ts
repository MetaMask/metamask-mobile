import { isPolymarketEdgeBlockedError } from '../providers/polymarket/edgeBlock';

/** Retries after the first attempt, matching the app-wide query default. */
export const PREDICT_QUERY_MAX_RETRIES = 2;

/**
 * Shared React Query retry rule for Predict reads. Edge blocks (HTTP 451) and
 * timeouts are final: retrying a blocked region only adds Sentry noise, and
 * retrying a 35s timeout multiplies the wait.
 *
 * @param failureCount - Failures so far.
 * @param error - The latest error.
 * @returns Whether React Query should retry.
 */
export const shouldRetryPredictQuery = (
  failureCount: number,
  error: unknown,
): boolean => {
  if (isPolymarketEdgeBlockedError(error)) {
    return false;
  }
  if (error instanceof Error && error.message.includes('timed out')) {
    return false;
  }
  return failureCount < PREDICT_QUERY_MAX_RETRIES;
};
