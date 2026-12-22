import type {
  ProfileMetricsFailure,
  ProfileMetricsSyncResult,
  ProofReconciliationResult,
} from '@metamask/profile-metrics-controller';

export const failure = (
  overrides: Partial<ProfileMetricsFailure> = {},
): ProfileMetricsFailure => ({
  stage: 'submit',
  errorCategory: 'http',
  namespace: 'eip155',
  accountCount: 1,
  ...overrides,
});

export const reconciliation = (
  overrides: Partial<ProofReconciliationResult> = {},
): ProofReconciliationResult => ({
  outcome: 'success',
  candidateCount: 2,
  missingCount: 2,
  proofCreatedCount: 2,
  proofSubmittedCount: 2,
  failures: [],
  ...overrides,
});

export const completed = (
  overrides: Partial<
    Extract<ProfileMetricsSyncResult, { status: 'completed' }>
  > = {},
): ProfileMetricsSyncResult => ({
  status: 'completed',
  queue: null,
  reconciliation: [],
  ...overrides,
});

export const COMPLETED_OK: ProfileMetricsSyncResult = completed();

export const COMPLETED_WITH_HTTP_FAILURE: ProfileMetricsSyncResult = completed({
  reconciliation: [
    reconciliation({
      outcome: 'failed',
      candidateCount: 1,
      missingCount: 1,
      proofCreatedCount: null,
      proofSubmittedCount: null,
      failures: [
        failure({
          stage: 'fetch_nonces',
          httpStatus: 503,
        }),
      ],
    }),
  ],
});
