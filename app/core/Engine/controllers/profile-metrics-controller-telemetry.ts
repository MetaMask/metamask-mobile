/* eslint-disable @typescript-eslint/naming-convention -- Analytics and Sentry payload keys are snake_case to match the existing event schema. */
import { captureException } from '@sentry/react-native';
import { analyticsControllerSelectors } from '@metamask/analytics-controller';
import type {
  ProfileMetricsFailure,
  ProfileMetricsSyncQueueResult,
  ProofReconciliationResult,
} from '@metamask/profile-metrics-controller';
import { MetaMetricsEvents } from '../../Analytics';
import { buildAndTrackEvent } from '../utils/analytics';
import type { ProfileMetricsControllerInitMessenger } from '../messengers/profile-metrics-controller-messenger';

export const SYNC_QUEUE_FAILURES_MESSAGE =
  'Profile metrics sync queue reported failures';
export const PROOF_RECONCILIATION_FAILED_MESSAGE =
  'Profile metrics proof reconciliation failed';
export const PROOF_RECONCILIATION_PARTIAL_MESSAGE =
  'Profile metrics proof reconciliation partially failed';

const SENTRY_FEATURE_TAG = 'profile-metrics';

/**
 * Failure groups can overlap across stages, so their `account_count` values
 * must not be summed into a unique failed-account count.
 */
export interface ProfileMetricsFailureProperties {
  stage: ProfileMetricsFailure['stage'];
  error_category: ProfileMetricsFailure['errorCategory'];
  namespace: ProfileMetricsFailure['namespace'];
  account_count: number;
  http_status?: number;
  breaker_status?: 'open';
}

/**
 * Counts describe one poll tick. Repeated events can describe retries of the
 * same queued accounts, and "submitted" means the service accepted the
 * submission, not that backend verification completed.
 */
export interface ProfileMetricsSyncQueueProperties {
  attempted_account_count: number;
  proof_eligible_account_count: number;
  proof_created_count: number;
  submitted_account_count: number;
  submitted_with_proofs_account_count: number;
  failed_account_count: number;
  remaining_account_count: number;
  failures: ProfileMetricsFailureProperties[];
}

/**
 * Counts describe one recovery batch. `null` means the stage did not complete,
 * so the count is unknown.
 */
export interface ProofReconciliationProperties {
  outcome: ProofReconciliationResult['outcome'];
  candidate_count: number;
  missing_count: number | null;
  proof_created_count: number | null;
  proof_submitted_count: number | null;
  failures: ProfileMetricsFailureProperties[];
}

const toFailureProperties = (
  failures: ProfileMetricsFailure[],
): ProfileMetricsFailureProperties[] =>
  failures.map(
    ({
      stage,
      errorCategory,
      namespace,
      accountCount,
      httpStatus,
      breakerStatus,
    }) => ({
      stage,
      error_category: errorCategory,
      namespace,
      account_count: accountCount,
      ...(httpStatus === undefined ? {} : { http_status: httpStatus }),
      ...(breakerStatus === undefined ? {} : { breaker_status: breakerStatus }),
    }),
  );

export const getSyncQueueProcessedProperties = (
  result: ProfileMetricsSyncQueueResult,
): ProfileMetricsSyncQueueProperties => ({
  attempted_account_count: result.attemptedAccountCount,
  proof_eligible_account_count: result.proofEligibleAccountCount,
  proof_created_count: result.proofCreatedCount,
  submitted_account_count: result.submittedAccountCount,
  submitted_with_proofs_account_count: result.submittedWithProofsAccountCount,
  failed_account_count: result.failedAccountCount,
  remaining_account_count: result.remainingAccountCount,
  failures: toFailureProperties(result.failures),
});

export const getProofReconciliationProperties = (
  result: ProofReconciliationResult,
): ProofReconciliationProperties => ({
  outcome: result.outcome,
  candidate_count: result.candidateCount,
  missing_count: result.missingCount,
  proof_created_count: result.proofCreatedCount,
  proof_submitted_count: result.proofSubmittedCount,
  failures: toFailureProperties(result.failures),
});

const isAnalyticsEnabled = (
  initMessenger: ProfileMetricsControllerInitMessenger,
): boolean =>
  analyticsControllerSelectors.selectEnabled(
    initMessenger.call('AnalyticsController:getState'),
  );

const reportToSentry = (
  message: string,
  tags: Record<string, string>,
  extra: ProfileMetricsSyncQueueProperties | ProofReconciliationProperties,
): void => {
  captureException(new Error(message), {
    level: 'warning',
    tags: { feature: SENTRY_FEATURE_TAG, ...tags },
    extra: { ...extra },
  });
};

const isCircuitBreakerFailure = ({
  error_category,
}: ProfileMetricsFailureProperties): boolean =>
  error_category === 'circuit_breaker';

/**
 * Describe a set of failures independently of their order. Account counts are
 * optional so that growing or shrinking queues don't look like a new failure
 * when only the kind of failure matters.
 *
 * @param failures - The sanitized failures.
 * @param includeAccountCount - Whether `account_count` is part of the signature.
 * @returns A stable string, empty when there are no failures.
 */
const getFailureSignature = (
  failures: ProfileMetricsFailureProperties[],
  includeAccountCount: boolean,
): string =>
  failures
    .map(
      ({
        stage,
        error_category,
        namespace,
        account_count,
        http_status,
        breaker_status,
      }) =>
        [
          stage,
          error_category,
          namespace,
          http_status ?? '',
          breaker_status ?? '',
          includeAccountCount ? account_count : '',
        ].join(':'),
    )
    .sort()
    .join('|');

/**
 * Remembers the last failure signature so a failing queue is reported when its
 * failure state changes, not on every poll tick. While the server is down or
 * rate limiting, the controller republishes the same failures every poll (and,
 * with the circuit breaker open, for up to 30 minutes).
 */
const createFailureChangeTracker = (): {
  hasChanged: (signature: string) => boolean;
  reset: () => void;
} => {
  let lastSignature = '';
  return {
    hasChanged: (signature) => {
      const changed = signature !== lastSignature;
      lastSignature = signature;
      return changed;
    },
    reset: () => {
      lastSignature = '';
    },
  };
};

/**
 * Forward the controller's proof-of-ownership telemetry to analytics and
 * report failures to Sentry. Consent is checked when each event arrives, so
 * withdrawing it stops reporting without touching polling or retries.
 *
 * Repeated queue events with an unchanged failure state are not forwarded
 * again, and circuit breaker failures are never sent to Sentry because they
 * only echo an outage that was already reported.
 *
 * @param initMessenger - The ProfileMetricsController init messenger.
 */
export const subscribeToProfileMetricsTelemetry = (
  initMessenger: ProfileMetricsControllerInitMessenger,
): void => {
  const analyticsFailureTracker = createFailureChangeTracker();
  const sentryFailureTracker = createFailureChangeTracker();

  initMessenger.subscribe(
    'ProfileMetricsController:syncQueueProcessed',
    (result) => {
      if (!isAnalyticsEnabled(initMessenger)) {
        return;
      }
      const properties = getSyncQueueProcessedProperties(result);
      const { failures } = properties;

      // Summaries without failures describe distinct batches, so they are
      // always forwarded and they end the previous failure state.
      if (failures.length === 0) {
        analyticsFailureTracker.reset();
        sentryFailureTracker.reset();
      }
      if (
        failures.length === 0 ||
        analyticsFailureTracker.hasChanged(getFailureSignature(failures, true))
      ) {
        buildAndTrackEvent(
          initMessenger,
          MetaMetricsEvents.PROFILE_METRICS_SYNC_QUEUE_PROCESSED,
          { ...properties },
        );
      }

      // Failures are reported even when every account was submitted, since
      // a failed proof stage still leaves accounts without proofs. Ticks that
      // only fail on an open circuit breaker leave the state untouched, so
      // the same outage isn't reported again once the breaker closes.
      const reportableFailures = failures.filter(
        (failure) => !isCircuitBreakerFailure(failure),
      );
      if (
        reportableFailures.length > 0 &&
        sentryFailureTracker.hasChanged(
          getFailureSignature(reportableFailures, false),
        )
      ) {
        reportToSentry(
          SYNC_QUEUE_FAILURES_MESSAGE,
          { profile_metrics_event: 'sync_queue_processed' },
          properties,
        );
      }
    },
  );

  initMessenger.subscribe(
    'ProfileMetricsController:proofReconciliationCompleted',
    (result) => {
      if (!isAnalyticsEnabled(initMessenger)) {
        return;
      }
      const properties = getProofReconciliationProperties(result);
      buildAndTrackEvent(
        initMessenger,
        MetaMetricsEvents.PROFILE_METRICS_PROOF_RECONCILIATION_COMPLETED,
        { ...properties },
      );
      // Reconciliation runs once per unlock. A failure that is only the open
      // circuit breaker repeats an outage that is already reported.
      const onlyCircuitBreakerFailures =
        properties.failures.length > 0 &&
        properties.failures.every(isCircuitBreakerFailure);
      if (
        (properties.outcome === 'failed' || properties.outcome === 'partial') &&
        !onlyCircuitBreakerFailures
      ) {
        reportToSentry(
          properties.outcome === 'failed'
            ? PROOF_RECONCILIATION_FAILED_MESSAGE
            : PROOF_RECONCILIATION_PARTIAL_MESSAGE,
          {
            profile_metrics_event: 'proof_reconciliation_completed',
            outcome: properties.outcome,
          },
          properties,
        );
      }
    },
  );
};
