import type {
  ProfileMetricsFailure,
  ProfileMetricsSyncResult,
  ProofReconciliationResult,
} from '@metamask/profile-metrics-controller';
import {
  failedSummary,
  getAccountVerificationErrorKey,
  summarizeSyncResult,
} from './accountVerification';

const failure = (
  overrides: Partial<ProfileMetricsFailure> = {},
): ProfileMetricsFailure => ({
  stage: 'submit',
  errorCategory: 'http',
  namespace: 'eip155',
  accountCount: 1,
  ...overrides,
});

const reconciliation = (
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

const completed = (
  overrides: Partial<
    Extract<ProfileMetricsSyncResult, { status: 'completed' }>
  >,
): ProfileMetricsSyncResult => ({
  status: 'completed',
  queue: null,
  reconciliation: [],
  ...overrides,
});

describe('summarizeSyncResult', () => {
  it.each(['not_opted_in', 'locked', 'initial_delay'] as const)(
    'fails with the skip reason %s',
    (reason) => {
      expect(summarizeSyncResult({ status: 'skipped', reason })).toEqual({
        isSuccess: false,
        failureReason: reason,
        failures: [],
        attemptedAccountCount: 0,
        submittedAccountCount: 0,
      });
    },
  );

  it('succeeds when the run finished with no failures and nothing to do', () => {
    expect(
      summarizeSyncResult(
        completed({
          reconciliation: [
            reconciliation({
              outcome: 'no_work',
              missingCount: 0,
              proofSubmittedCount: 0,
            }),
          ],
        }),
      ),
    ).toMatchObject({ isSuccess: true, failures: [] });
  });

  it('counts accounts from the queue and the proof recovery', () => {
    const summary = summarizeSyncResult(
      completed({
        queue: {
          attemptedAccountCount: 3,
          proofEligibleAccountCount: 3,
          proofCreatedCount: 3,
          submittedAccountCount: 2,
          submittedWithProofsAccountCount: 2,
          failedAccountCount: 0,
          remainingAccountCount: 0,
          failures: [],
        },
        reconciliation: [
          reconciliation({ missingCount: 4, proofSubmittedCount: 4 }),
          reconciliation({ missingCount: null, proofSubmittedCount: null }),
        ],
      }),
    );

    expect(summary.attemptedAccountCount).toBe(7);
    expect(summary.submittedAccountCount).toBe(6);
  });

  it('fails with the first failure category found in the queue', () => {
    const summary = summarizeSyncResult(
      completed({
        queue: {
          attemptedAccountCount: 1,
          proofEligibleAccountCount: 1,
          proofCreatedCount: 0,
          submittedAccountCount: 0,
          submittedWithProofsAccountCount: 0,
          failedAccountCount: 1,
          remainingAccountCount: 0,
          failures: [failure({ errorCategory: 'network', stage: 'submit' })],
        },
        reconciliation: [
          reconciliation({
            outcome: 'failed',
            failures: [failure({ errorCategory: 'signing_failed' })],
          }),
        ],
      }),
    );

    expect(summary.isSuccess).toBe(false);
    expect(summary.failureReason).toBe('network');
    expect(summary.failures).toHaveLength(2);
  });

  it('fails on a recovery failure when the queue has none', () => {
    const summary = summarizeSyncResult(
      completed({
        reconciliation: [
          reconciliation({
            outcome: 'partial',
            failures: [
              failure({ errorCategory: 'signing_failed', stage: 'sign' }),
            ],
          }),
        ],
      }),
    );

    expect(summary).toMatchObject({
      isSuccess: false,
      failureReason: 'signing_failed',
    });
  });
});

describe('failedSummary', () => {
  it('has no counts and no failure groups', () => {
    expect(failedSummary('timeout')).toEqual({
      isSuccess: false,
      failureReason: 'timeout',
      failures: [],
      attemptedAccountCount: 0,
      submittedAccountCount: 0,
    });
  });
});

describe('getAccountVerificationErrorKey', () => {
  it.each([
    ['timeout', 'verification_error_timeout'],
    ['network', 'verification_error_network'],
    ['http', 'verification_error_service'],
    ['circuit_breaker', 'verification_error_service'],
    ['signing_failed', 'verification_error_signing'],
    ['unknown', 'verification_error_unknown'],
    ['locked', 'verification_error_unknown'],
    [undefined, 'verification_error_unknown'],
  ] as const)('maps %s to %s', (reason, key) => {
    expect(getAccountVerificationErrorKey(reason)).toBe(
      `social_leaderboard.profile_onboarding.${key}`,
    );
  });

  it('never tells the user to check their connection for a service or signing failure', () => {
    for (const reason of [
      'http',
      'circuit_breaker',
      'signing_failed',
    ] as const) {
      expect(getAccountVerificationErrorKey(reason)).not.toContain('network');
    }
  });
});
