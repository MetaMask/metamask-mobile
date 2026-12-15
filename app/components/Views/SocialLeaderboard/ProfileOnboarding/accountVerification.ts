import type {
  ProfileMetricsFailure,
  ProfileMetricsSyncResult,
} from '@metamask/profile-metrics-controller';

/** How long onboarding waits for `syncNow` before offering a retry. */
export const ACCOUNT_VERIFICATION_TIMEOUT_MS = 30_000;

export type AccountVerificationStatus =
  | 'idle'
  | 'running'
  | 'succeeded'
  | 'failed'
  | 'timed_out';

export type AccountVerificationFailureReason =
  | Extract<ProfileMetricsSyncResult, { status: 'skipped' }>['reason']
  | ProfileMetricsFailure['errorCategory']
  | 'timeout';

/** One `syncNow` run: counts and categories, no addresses. */
export interface AccountVerificationSummary {
  isSuccess: boolean;
  failureReason?: AccountVerificationFailureReason;
  failures: ProfileMetricsFailure[];
  attemptedAccountCount: number;
  /** Accepted submissions, not confirmed backend verification. */
  submittedAccountCount: number;
}

const EMPTY_COUNTS = { attemptedAccountCount: 0, submittedAccountCount: 0 };

/**
 * Reads a `syncNow` result into one outcome. `completed` only means the run
 * finished, so any failure group makes it a failure.
 *
 * @param result - What `ProfileMetricsController:syncNow` returned.
 * @returns The outcome the screen acts on.
 */
export const summarizeSyncResult = (
  result: ProfileMetricsSyncResult,
): AccountVerificationSummary => {
  if (result.status === 'skipped') {
    return {
      isSuccess: false,
      failureReason: result.reason,
      failures: [],
      ...EMPTY_COUNTS,
    };
  }
  const failures = [
    ...(result.queue?.failures ?? []),
    ...result.reconciliation.flatMap((batch) => batch.failures),
  ];
  return {
    isSuccess: failures.length === 0,
    ...(failures.length > 0 && { failureReason: failures[0].errorCategory }),
    failures,
    attemptedAccountCount:
      (result.queue?.attemptedAccountCount ?? 0) +
      result.reconciliation.reduce(
        (total, batch) => total + (batch.missingCount ?? 0),
        0,
      ),
    submittedAccountCount:
      (result.queue?.submittedAccountCount ?? 0) +
      result.reconciliation.reduce(
        (total, batch) => total + (batch.proofSubmittedCount ?? 0),
        0,
      ),
  };
};

export const failedSummary = (
  failureReason: AccountVerificationFailureReason,
): AccountVerificationSummary => ({
  isSuccess: false,
  failureReason,
  failures: [],
  ...EMPTY_COUNTS,
});

/**
 * Locale key for the error shown to the user.
 *
 * @param reason - Why verification did not finish.
 * @returns A `social_leaderboard.profile_onboarding` string key.
 */
export const getAccountVerificationErrorKey = (
  reason: AccountVerificationFailureReason | undefined,
): string => {
  switch (reason) {
    case 'timeout':
      return 'social_leaderboard.profile_onboarding.verification_error_timeout';
    case 'network':
      return 'social_leaderboard.profile_onboarding.verification_error_network';
    case 'http':
    case 'circuit_breaker':
      return 'social_leaderboard.profile_onboarding.verification_error_service';
    case 'signing_failed':
      return 'social_leaderboard.profile_onboarding.verification_error_signing';
    default:
      return 'social_leaderboard.profile_onboarding.verification_error_unknown';
  }
};
