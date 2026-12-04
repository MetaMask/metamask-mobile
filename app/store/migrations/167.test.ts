import { captureException } from '@sentry/react-native';
import migrate, { migrationVersion } from './167';
import { ensureValidState } from './util';

jest.mock('@sentry/react-native', () => ({
  captureException: jest.fn(),
}));

jest.mock('./util', () => ({
  ensureValidState: jest.fn(),
}));

const mockedCaptureException = jest.mocked(captureException);
const mockedEnsureValidState = jest.mocked(ensureValidState);

interface TestState {
  engine: {
    backgroundState: Record<string, unknown>;
  };
}

const createState = (
  profileMetricsState: Record<string, unknown>,
): TestState => ({
  engine: {
    backgroundState: {
      ProfileMetricsController: profileMetricsState,
      OtherController: { preserved: true },
    },
  },
});

describe(`Migration ${migrationVersion}: reset ProfileMetricsController proof backfill state`, () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockedEnsureValidState.mockReturnValue(true);
  });

  it('reports migration version 167', () => {
    expect(migrationVersion).toBe(167);
  });

  it('returns state unchanged when ensureValidState fails', () => {
    mockedEnsureValidState.mockReturnValue(false);
    const state = { some: 'state' };

    expect(migrate(state)).toBe(state);
    expect(mockedEnsureValidState).toHaveBeenCalledWith(state, 167);
  });

  it('returns state unchanged when ProfileMetricsController is missing', () => {
    const state = {
      engine: { backgroundState: { OtherController: { preserved: true } } },
    };

    expect(migrate(state)).toBe(state);
  });

  it('returns state unchanged when ProfileMetricsController is not an object', () => {
    const state = {
      engine: {
        backgroundState: {
          ProfileMetricsController: 'invalid',
          OtherController: { preserved: true },
        },
      },
    };

    expect(migrate(state)).toBe(state);
  });

  it('returns state unchanged when proof backfill state is already reset', () => {
    const state = createState({
      initialEnqueueCompleted: true,
      initialDelayEndTimestamp: 1700000000000,
      accountSourceBackfillEnqueued: true,
      proofBackfillEnqueued: false,
      reportedAccounts: [],
      syncQueue: {},
    });

    expect(migrate(state)).toBe(state);
  });

  it('resets proofBackfillEnqueued, reportedAccounts, and syncQueue while preserving other fields', () => {
    const state = createState({
      initialEnqueueCompleted: true,
      initialDelayEndTimestamp: 1700000000000,
      accountSourceBackfillEnqueued: true,
      proofBackfillEnqueued: true,
      reportedAccounts: ['0x1234', '0x5678'],
      syncQueue: {
        'entropy-1': [{ address: '0x1234', scopes: ['eip155:0'] }],
      },
    });

    const result = migrate(state) as typeof state;

    expect(
      result.engine.backgroundState.ProfileMetricsController,
    ).toStrictEqual({
      initialEnqueueCompleted: true,
      initialDelayEndTimestamp: 1700000000000,
      accountSourceBackfillEnqueued: true,
      proofBackfillEnqueued: false,
      reportedAccounts: [],
      syncQueue: {},
    });
    expect(result.engine.backgroundState.OtherController).toStrictEqual({
      preserved: true,
    });
  });

  it('resets state even when only reportedAccounts is non-empty', () => {
    const state = createState({
      proofBackfillEnqueued: false,
      reportedAccounts: ['0x1234'],
      syncQueue: {},
    });

    const result = migrate(state) as typeof state;

    expect(
      result.engine.backgroundState.ProfileMetricsController,
    ).toStrictEqual({
      proofBackfillEnqueued: false,
      reportedAccounts: [],
      syncQueue: {},
    });
  });

  it('handles legacy state missing reportedAccounts', () => {
    const state = createState({
      initialEnqueueCompleted: true,
      proofBackfillEnqueued: true,
      syncQueue: {},
    });

    const result = migrate(state) as typeof state;

    expect(
      result.engine.backgroundState.ProfileMetricsController,
    ).toStrictEqual({
      initialEnqueueCompleted: true,
      proofBackfillEnqueued: false,
      reportedAccounts: [],
      syncQueue: {},
    });
  });

  it('is idempotent on repeated runs', () => {
    const state = createState({
      proofBackfillEnqueued: true,
      reportedAccounts: ['0x1234'],
      syncQueue: { 'entropy-1': [] },
    });

    const first = migrate(state);
    const second = migrate(first);

    expect(second).toBe(first);
  });

  it('does not mutate the input state', () => {
    const state = createState({
      proofBackfillEnqueued: true,
      reportedAccounts: ['0x1234'],
      syncQueue: {
        'entropy-1': [{ address: '0x1234', scopes: ['eip155:0'] }],
      },
    });
    const before = JSON.parse(JSON.stringify(state));

    migrate(state);

    expect(state).toStrictEqual(before);
  });

  it('reports the error and returns state unchanged when accessing state throws', () => {
    const state = createState({});
    Object.defineProperty(
      state.engine.backgroundState.ProfileMetricsController,
      'proofBackfillEnqueued',
      {
        get: () => {
          throw new Error('boom');
        },
      },
    );

    expect(migrate(state)).toBe(state);
    expect(mockedCaptureException).toHaveBeenCalledTimes(1);
  });
});
