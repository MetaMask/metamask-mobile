import { captureException } from '@sentry/react-native';
import {
  MOCK_ANY_NAMESPACE,
  Messenger,
  type MockAnyNamespace,
} from '@metamask/messenger';
import {
  AnalyticsController,
  type AnalyticsPlatformAdapter,
} from '@metamask/analytics-controller';
import type {
  ProfileMetricsControllerProofReconciliationCompletedEvent,
  ProfileMetricsControllerSyncQueueProcessedEvent,
  ProfileMetricsFailure,
  ProfileMetricsSyncQueueResult,
  ProofReconciliationResult,
} from '@metamask/profile-metrics-controller';
import { getProfileMetricsControllerInitMessenger } from '../messengers/profile-metrics-controller-messenger';
import {
  PROOF_RECONCILIATION_FAILED_MESSAGE,
  PROOF_RECONCILIATION_PARTIAL_MESSAGE,
  SYNC_QUEUE_FAILURES_MESSAGE,
  subscribeToProfileMetricsTelemetry,
} from './profile-metrics-controller-telemetry';

jest.mock('../../../store', () => ({
  store: { getState: jest.fn(() => ({})) },
}));

const mockCaptureException = jest.mocked(captureException);

const SYNC_QUEUE_EVENT = 'Profile Metrics Sync Queue Processed';
const RECONCILIATION_EVENT = 'Profile Metrics Proof Reconciliation Completed';

const failures: ProfileMetricsFailure[] = [
  {
    stage: 'submit',
    errorCategory: 'http',
    namespace: 'eip155',
    accountCount: 2,
    httpStatus: 503,
  },
  {
    stage: 'fetch_nonces',
    errorCategory: 'circuit_breaker',
    namespace: 'solana',
    accountCount: 1,
    breakerStatus: 'open',
  },
  {
    stage: 'sign',
    errorCategory: 'signing_failed',
    namespace: 'multiple',
    accountCount: 1,
  },
];

const expectedFailureProperties = [
  {
    stage: 'submit',
    error_category: 'http',
    namespace: 'eip155',
    account_count: 2,
    http_status: 503,
  },
  {
    stage: 'fetch_nonces',
    error_category: 'circuit_breaker',
    namespace: 'solana',
    account_count: 1,
    breaker_status: 'open',
  },
  {
    stage: 'sign',
    error_category: 'signing_failed',
    namespace: 'multiple',
    account_count: 1,
  },
];

const buildSyncQueueResult = (
  overrides: Partial<ProfileMetricsSyncQueueResult> = {},
): ProfileMetricsSyncQueueResult => ({
  attemptedAccountCount: 5,
  proofEligibleAccountCount: 4,
  proofCreatedCount: 3,
  submittedAccountCount: 5,
  submittedWithProofsAccountCount: 3,
  failedAccountCount: 0,
  remainingAccountCount: 0,
  failures,
  ...overrides,
});

const buildReconciliationResult = (
  overrides: Partial<ProofReconciliationResult> = {},
): ProofReconciliationResult => ({
  outcome: 'success',
  candidateCount: 3,
  missingCount: 2,
  proofCreatedCount: 2,
  proofSubmittedCount: 2,
  failures: [],
  ...overrides,
});

interface TelemetryTestContext {
  trackEvent: jest.Mock;
  setOptedIn: (value: boolean) => void;
  publishSyncQueueProcessed: (result: ProfileMetricsSyncQueueResult) => void;
  publishProofReconciliationCompleted: (
    result: ProofReconciliationResult,
  ) => void;
}

/**
 * Wire the real messenger hierarchy: the controller publishes on its own
 * messenger, the root forwards to the init messenger, and the root serves
 * the AnalyticsController actions.
 *
 * @param options - Setup options.
 * @param options.optedIn - Initial analytics consent.
 * @param options.trackEvent - Handler for `AnalyticsController:trackEvent`.
 * @returns Helpers to publish events and change consent.
 */
const setup = ({
  optedIn = true,
  trackEvent = jest.fn(),
}: {
  optedIn?: boolean;
  trackEvent?: jest.Mock;
} = {}): TelemetryTestContext => {
  const rootMessenger = new Messenger<MockAnyNamespace, never, never>({
    namespace: MOCK_ANY_NAMESPACE,
  });
  const analyticsState = { optedIn };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const root = rootMessenger as any;
  root.registerActionHandler('AnalyticsController:getState', () => ({
    ...analyticsState,
  }));
  root.registerActionHandler('AnalyticsController:trackEvent', trackEvent);

  const initMessenger = getProfileMetricsControllerInitMessenger(root);
  subscribeToProfileMetricsTelemetry(initMessenger);

  const controllerMessenger = new Messenger<
    'ProfileMetricsController',
    never,
    | ProfileMetricsControllerSyncQueueProcessedEvent
    | ProfileMetricsControllerProofReconciliationCompletedEvent
  >({
    namespace: 'ProfileMetricsController',
    parent: root,
  });

  return {
    trackEvent,
    setOptedIn: (value: boolean): void => {
      analyticsState.optedIn = value;
    },
    publishSyncQueueProcessed: (result: ProfileMetricsSyncQueueResult): void =>
      controllerMessenger.publish(
        'ProfileMetricsController:syncQueueProcessed',
        result,
      ),
    publishProofReconciliationCompleted: (
      result: ProofReconciliationResult,
    ): void =>
      controllerMessenger.publish(
        'ProfileMetricsController:proofReconciliationCompleted',
        result,
      ),
  };
};

describe('subscribeToProfileMetricsTelemetry', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('ProfileMetricsController:syncQueueProcessed', () => {
    it('forwards the summary counts and failures to analytics', () => {
      const { trackEvent, publishSyncQueueProcessed } = setup();

      publishSyncQueueProcessed(buildSyncQueueResult());

      expect(trackEvent).toHaveBeenCalledTimes(1);
      expect(trackEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          name: SYNC_QUEUE_EVENT,
          properties: {
            attempted_account_count: 5,
            proof_eligible_account_count: 4,
            proof_created_count: 3,
            submitted_account_count: 5,
            submitted_with_proofs_account_count: 3,
            failed_account_count: 0,
            remaining_account_count: 0,
            failures: expectedFailureProperties,
          },
        }),
      );
    });

    it('tracks every summary without failures, since each describes a distinct batch', () => {
      const { trackEvent, publishSyncQueueProcessed } = setup();

      publishSyncQueueProcessed(buildSyncQueueResult({ failures: [] }));
      publishSyncQueueProcessed(buildSyncQueueResult({ failures: [] }));

      expect(trackEvent).toHaveBeenCalledTimes(2);
      expect(mockCaptureException).not.toHaveBeenCalled();
    });

    describe('when the same failures repeat on every poll', () => {
      it('tracks an unchanged failure state only once', () => {
        const { trackEvent, publishSyncQueueProcessed } = setup();

        publishSyncQueueProcessed(buildSyncQueueResult());
        publishSyncQueueProcessed(buildSyncQueueResult());
        publishSyncQueueProcessed(buildSyncQueueResult());

        expect(trackEvent).toHaveBeenCalledTimes(1);
      });

      it('reports an unchanged failure state to Sentry only once', () => {
        const { publishSyncQueueProcessed } = setup();

        publishSyncQueueProcessed(buildSyncQueueResult());
        publishSyncQueueProcessed(buildSyncQueueResult());
        publishSyncQueueProcessed(buildSyncQueueResult());

        expect(mockCaptureException).toHaveBeenCalledTimes(1);
      });

      it('does not treat a changed account count as a new Sentry report', () => {
        const { publishSyncQueueProcessed } = setup();

        publishSyncQueueProcessed(
          buildSyncQueueResult({ failures: [failures[0]] }),
        );
        publishSyncQueueProcessed(
          buildSyncQueueResult({
            failures: [{ ...failures[0], accountCount: 7 }],
          }),
        );

        expect(mockCaptureException).toHaveBeenCalledTimes(1);
      });

      it('tracks a changed account count again, since the queue changed', () => {
        const { trackEvent, publishSyncQueueProcessed } = setup();

        publishSyncQueueProcessed(
          buildSyncQueueResult({ failures: [failures[0]] }),
        );
        publishSyncQueueProcessed(
          buildSyncQueueResult({
            failures: [{ ...failures[0], accountCount: 7 }],
          }),
        );

        expect(trackEvent).toHaveBeenCalledTimes(2);
      });

      it('tracks and reports again when the kind of failure changes', () => {
        const { trackEvent, publishSyncQueueProcessed } = setup();

        publishSyncQueueProcessed(
          buildSyncQueueResult({ failures: [failures[0]] }),
        );
        publishSyncQueueProcessed(
          buildSyncQueueResult({ failures: [failures[2]] }),
        );

        expect(trackEvent).toHaveBeenCalledTimes(2);
        expect(mockCaptureException).toHaveBeenCalledTimes(2);
      });

      it('ignores the order of failures when comparing states', () => {
        const { trackEvent, publishSyncQueueProcessed } = setup();

        publishSyncQueueProcessed(
          buildSyncQueueResult({ failures: [failures[0], failures[2]] }),
        );
        publishSyncQueueProcessed(
          buildSyncQueueResult({ failures: [failures[2], failures[0]] }),
        );

        expect(trackEvent).toHaveBeenCalledTimes(1);
        expect(mockCaptureException).toHaveBeenCalledTimes(1);
      });

      it('tracks and reports again after a recovery in between', () => {
        const { trackEvent, publishSyncQueueProcessed } = setup();

        publishSyncQueueProcessed(buildSyncQueueResult());
        publishSyncQueueProcessed(buildSyncQueueResult({ failures: [] }));
        publishSyncQueueProcessed(buildSyncQueueResult());

        expect(trackEvent).toHaveBeenCalledTimes(3);
        expect(mockCaptureException).toHaveBeenCalledTimes(2);
      });
    });

    describe('when the circuit breaker is open', () => {
      const breakerOnly = [failures[1]];

      it('never reports circuit breaker failures to Sentry', () => {
        const { publishSyncQueueProcessed } = setup();

        publishSyncQueueProcessed(
          buildSyncQueueResult({ failures: breakerOnly }),
        );

        expect(mockCaptureException).not.toHaveBeenCalled();
      });

      it('tracks a long run of breaker-only ticks as a single event', () => {
        const { trackEvent, publishSyncQueueProcessed } = setup();

        // 30 minutes of 10 second polls
        for (let tick = 0; tick < 180; tick += 1) {
          publishSyncQueueProcessed(
            buildSyncQueueResult({ failures: breakerOnly }),
          );
        }

        expect(trackEvent).toHaveBeenCalledTimes(1);
        expect(mockCaptureException).not.toHaveBeenCalled();
      });

      it('reports the failures that opened the breaker once, not again when it closes', () => {
        const { trackEvent, publishSyncQueueProcessed } = setup();
        const outage = [failures[0]];

        publishSyncQueueProcessed(buildSyncQueueResult({ failures: outage }));
        publishSyncQueueProcessed(
          buildSyncQueueResult({ failures: breakerOnly }),
        );
        publishSyncQueueProcessed(
          buildSyncQueueResult({ failures: breakerOnly }),
        );
        publishSyncQueueProcessed(buildSyncQueueResult({ failures: outage }));

        expect(mockCaptureException).toHaveBeenCalledTimes(1);
        // outage, breaker open, then the outage again
        expect(trackEvent).toHaveBeenCalledTimes(3);
      });

      it('still reports non-breaker failures that arrive alongside breaker failures', () => {
        const { publishSyncQueueProcessed } = setup();

        publishSyncQueueProcessed(
          buildSyncQueueResult({ failures: [failures[1], failures[2]] }),
        );

        expect(mockCaptureException).toHaveBeenCalledTimes(1);
      });
    });

    it('reports to Sentry when failures is nonempty even if every account was submitted', () => {
      const { publishSyncQueueProcessed } = setup();

      publishSyncQueueProcessed(
        buildSyncQueueResult({ failedAccountCount: 0 }),
      );

      expect(mockCaptureException).toHaveBeenCalledTimes(1);
      const [error, context] = mockCaptureException.mock.calls[0];
      expect(error).toStrictEqual(new Error(SYNC_QUEUE_FAILURES_MESSAGE));
      expect(context).toStrictEqual({
        level: 'warning',
        tags: {
          feature: 'profile-metrics',
          profile_metrics_event: 'sync_queue_processed',
        },
        extra: expect.objectContaining({
          failed_account_count: 0,
          failures: expectedFailureProperties,
        }),
      });
    });

    it('does not report to Sentry when there are no failures', () => {
      const { trackEvent, publishSyncQueueProcessed } = setup();

      publishSyncQueueProcessed(buildSyncQueueResult({ failures: [] }));

      expect(trackEvent).toHaveBeenCalledTimes(1);
      expect(mockCaptureException).not.toHaveBeenCalled();
    });
  });

  describe('ProfileMetricsController:proofReconciliationCompleted', () => {
    it('forwards the batch result to analytics, keeping unknown counts as null', () => {
      const { trackEvent, publishProofReconciliationCompleted } = setup();

      publishProofReconciliationCompleted(
        buildReconciliationResult({
          outcome: 'failed',
          missingCount: null,
          proofCreatedCount: null,
          proofSubmittedCount: null,
          failures: [failures[0]],
        }),
      );

      expect(trackEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          name: RECONCILIATION_EVENT,
          properties: {
            outcome: 'failed',
            candidate_count: 3,
            missing_count: null,
            proof_created_count: null,
            proof_submitted_count: null,
            failures: [expectedFailureProperties[0]],
          },
        }),
      );
    });

    it.each([
      {
        outcome: 'failed' as const,
        message: PROOF_RECONCILIATION_FAILED_MESSAGE,
      },
      {
        outcome: 'partial' as const,
        message: PROOF_RECONCILIATION_PARTIAL_MESSAGE,
      },
    ])(
      'reports a $outcome outcome to Sentry with a fixed message',
      ({ outcome, message }) => {
        const { publishProofReconciliationCompleted } = setup();

        publishProofReconciliationCompleted(
          buildReconciliationResult({ outcome, failures: [failures[0]] }),
        );

        expect(mockCaptureException).toHaveBeenCalledTimes(1);
        const [error, context] = mockCaptureException.mock.calls[0];
        expect(error).toStrictEqual(new Error(message));
        expect(context).toStrictEqual({
          level: 'warning',
          tags: {
            feature: 'profile-metrics',
            profile_metrics_event: 'proof_reconciliation_completed',
            outcome,
          },
          extra: expect.objectContaining({
            outcome,
            failures: [expectedFailureProperties[0]],
          }),
        });
      },
    );

    it('tracks but does not report to Sentry when only the circuit breaker failed', () => {
      const { trackEvent, publishProofReconciliationCompleted } = setup();

      publishProofReconciliationCompleted(
        buildReconciliationResult({
          outcome: 'failed',
          failures: [failures[1]],
        }),
      );

      expect(trackEvent).toHaveBeenCalledTimes(1);
      expect(mockCaptureException).not.toHaveBeenCalled();
    });

    it('still reports a partial outcome that has other failures next to the breaker', () => {
      const { publishProofReconciliationCompleted } = setup();

      publishProofReconciliationCompleted(
        buildReconciliationResult({
          outcome: 'partial',
          failures: [failures[1], failures[2]],
        }),
      );

      expect(mockCaptureException).toHaveBeenCalledTimes(1);
    });

    it.each(['success', 'no_work'] as const)(
      'does not report a %s outcome to Sentry',
      (outcome) => {
        const { trackEvent, publishProofReconciliationCompleted } = setup();

        publishProofReconciliationCompleted(
          buildReconciliationResult({ outcome }),
        );

        expect(trackEvent).toHaveBeenCalledTimes(1);
        expect(mockCaptureException).not.toHaveBeenCalled();
      },
    );
  });

  describe('sanitization', () => {
    it('forwards only allowlisted fields to analytics and Sentry', () => {
      const { trackEvent, publishSyncQueueProcessed } = setup();
      const leakyFailure = {
        ...failures[0],
        address: '0x0000000000000000000000000000000000000001',
        error: new Error(
          'raw message with 0x0000000000000000000000000000000000000001',
        ),
      } as ProfileMetricsFailure;

      publishSyncQueueProcessed(
        buildSyncQueueResult({ failures: [leakyFailure] }),
      );

      const serialized = JSON.stringify([
        trackEvent.mock.calls,
        mockCaptureException.mock.calls[0][1],
      ]);
      expect(serialized).not.toContain(
        '0x0000000000000000000000000000000000000001',
      );
      expect(serialized).not.toContain('raw message');
      expect(mockCaptureException.mock.calls[0][0]).toStrictEqual(
        new Error(SYNC_QUEUE_FAILURES_MESSAGE),
      );
    });
  });

  describe('consent', () => {
    it('stops analytics and Sentry reporting once consent is withdrawn', () => {
      const {
        trackEvent,
        setOptedIn,
        publishSyncQueueProcessed,
        publishProofReconciliationCompleted,
      } = setup({ optedIn: true });

      publishSyncQueueProcessed(buildSyncQueueResult());
      expect(trackEvent).toHaveBeenCalledTimes(1);
      expect(mockCaptureException).toHaveBeenCalledTimes(1);

      setOptedIn(false);
      // A changed failure state, so only consent can be what stops reporting.
      publishSyncQueueProcessed(
        buildSyncQueueResult({ failures: [failures[2]] }),
      );
      publishProofReconciliationCompleted(
        buildReconciliationResult({ outcome: 'failed' }),
      );

      expect(trackEvent).toHaveBeenCalledTimes(1);
      expect(mockCaptureException).toHaveBeenCalledTimes(1);
    });

    it('resumes reporting when consent is granted again', () => {
      const { trackEvent, setOptedIn, publishSyncQueueProcessed } = setup({
        optedIn: false,
      });

      publishSyncQueueProcessed(buildSyncQueueResult());
      expect(trackEvent).not.toHaveBeenCalled();

      setOptedIn(true);
      publishSyncQueueProcessed(buildSyncQueueResult());

      expect(trackEvent).toHaveBeenCalledTimes(1);
    });
  });

  describe('with a real AnalyticsController', () => {
    it('accepts the nested failures array and delivers it to the platform adapter', async () => {
      const platformAdapter: jest.Mocked<AnalyticsPlatformAdapter> = {
        track: jest.fn(),
        identify: jest.fn(),
        view: jest.fn(),
        onSetupCompleted: jest.fn(),
      };
      const analyticsMessenger = new Messenger<
        MockAnyNamespace,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        any,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        any
      >({ namespace: MOCK_ANY_NAMESPACE });
      analyticsMessenger.registerActionHandler(
        'ConfigRegistryController:getState',
        () => ({ configs: {} }),
      );
      const analyticsControllerMessenger = new Messenger({
        namespace: 'AnalyticsController',
        parent: analyticsMessenger,
      });
      analyticsMessenger.delegate({
        actions: ['ConfigRegistryController:getState'],
        events: ['ConfigRegistryController:stateChanged'],
        messenger: analyticsControllerMessenger,
      });
      const analyticsController = new AnalyticsController({
        messenger: analyticsControllerMessenger,
        platformAdapter,
        state: {
          analyticsId: '0f1a2b3c-6b7c-4d9e-8f5a-7b8c9d0e1f16',
          optedIn: true,
        },
      });
      await analyticsController.init();

      const { publishSyncQueueProcessed, publishProofReconciliationCompleted } =
        setup({
          trackEvent: jest.fn((event) => analyticsController.trackEvent(event)),
        });

      publishSyncQueueProcessed(buildSyncQueueResult());
      publishProofReconciliationCompleted(
        buildReconciliationResult({
          outcome: 'partial',
          missingCount: 2,
          proofCreatedCount: 1,
          proofSubmittedCount: 1,
          failures: [failures[2]],
        }),
      );

      const tracked = platformAdapter.track.mock.calls.map(
        ([eventName, properties]) => ({ eventName, properties }),
      );
      expect(tracked).toStrictEqual(
        expect.arrayContaining([
          {
            eventName: SYNC_QUEUE_EVENT,
            properties: expect.objectContaining({
              failures: expectedFailureProperties,
            }),
          },
          {
            eventName: RECONCILIATION_EVENT,
            properties: expect.objectContaining({
              outcome: 'partial',
              failures: [expectedFailureProperties[2]],
            }),
          },
        ]),
      );
    });
  });
});
