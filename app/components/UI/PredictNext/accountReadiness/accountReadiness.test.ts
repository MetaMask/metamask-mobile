import type {
  KycStep,
  KycStepObject,
  KycStepStatus,
} from '@metamask/kyc-controller';
import type { RootState } from '../../../../reducers';
import {
  KALSHI_ONBOARDING_STATES,
  type KalshiOnboardingState,
} from '../contracts/v1/onboarding';
import {
  getKalshiAccountReadiness,
  getKalshiOnboardingStateFromKyc,
  getKalshiOnboardingStatusSnapshot,
  getRecordedKalshiOnboardingStatus,
  invalidateKalshiOnboardingStatus,
  recordKalshiOnboardingRead,
  recordKalshiOnboardingStatus,
  resetKalshiOnboardingStatusForTesting,
  selectCanReadKalshiOnboarding,
  selectPredictAccountReadiness,
  subscribeToKalshiOnboardingStatus,
  type PredictAccountReadiness,
} from './accountReadiness';

describe('getKalshiAccountReadiness', () => {
  const expected: Record<KalshiOnboardingState, PredictAccountReadiness> = {
    none: 'setup_required',
    cancelled: 'setup_required',
    link_pending: 'setup_in_progress',
    kyc_pending: 'setup_in_progress',
    kyc_review: 'setup_in_progress',
    approved: 'setup_in_progress',
    active: 'ready',
    unsupported: 'ineligible',
    inconsistent: 'unknown',
  };

  it.each(KALSHI_ONBOARDING_STATES)('maps %s', (state) => {
    expect(getKalshiAccountReadiness(state)).toBe(expected[state]);
  });

  it('is unknown before the state is read', () => {
    expect(getKalshiAccountReadiness(undefined)).toBe('unknown');
  });

  it('is ineligible for a state it does not know', () => {
    expect(
      getKalshiAccountReadiness('frozen' as unknown as KalshiOnboardingState),
    ).toBe('ineligible');
  });
});

describe('getKalshiOnboardingStateFromKyc', () => {
  it.each<
    [KycStep | null, KycStepStatus | null, KalshiOnboardingState | undefined]
  >([
    [null, null, undefined],
    ['terms', 'none', 'none'],
    ['mfa', 'none', 'none'],
    ['kalshi_email_link', 'pending', 'link_pending'],
    ['kalshi_mfa_challenge', 'none', 'link_pending'],
    ['kalshi_phone_link', 'pending', 'link_pending'],
    ['sumsub', 'none', 'kyc_pending'],
    ['sumsub', 'retry', 'kyc_pending'],
    ['decision', 'pending', 'kyc_review'],
    // Approved KYC cannot tell `approved` from `active`.
    ['decision', 'approved', undefined],
    ['decision', 'rejected', 'unsupported'],
    ['error', 'none', 'inconsistent'],
  ])('reads step %s with status %s as %s', (step, status, state) => {
    expect(getKalshiOnboardingStateFromKyc(step && { id: step }, status)).toBe(
      state,
    );
  });

  it.each<
    [KalshiOnboardingState | undefined, KalshiOnboardingState | undefined]
  >([
    ['approved', 'approved'],
    ['active', 'active'],
    // An onboarding read that disagrees with the approval says nothing.
    ['kyc_review', undefined],
    [undefined, undefined],
  ])(
    'reads an approved decision with onboarding status %s as %s',
    (onboardingStatus, state) => {
      expect(
        getKalshiOnboardingStateFromKyc(
          { id: 'decision' },
          'approved',
          onboardingStatus,
        ),
      ).toBe(state);
    },
  );

  it('ignores the onboarding status before a decision', () => {
    expect(
      getKalshiOnboardingStateFromKyc({ id: 'sumsub' }, 'none', 'active'),
    ).toBe('kyc_pending');
  });
});

const OWNER = 'primary-keyring';

describe('recorded Kalshi onboarding status', () => {
  afterEach(() => resetKalshiOnboardingStatusForTesting());

  it('notifies listeners when it changes, once', () => {
    const listener = jest.fn();
    const unsubscribe = subscribeToKalshiOnboardingStatus(listener);

    recordKalshiOnboardingStatus(OWNER, 'approved');
    recordKalshiOnboardingStatus(OWNER, 'approved');

    expect(getRecordedKalshiOnboardingStatus(OWNER)).toBe('approved');
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
    recordKalshiOnboardingStatus(OWNER, 'active');
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('keeps the recorded state and publishes a stable snapshot for each read phase', () => {
    recordKalshiOnboardingStatus(OWNER, 'active');
    const settled = getKalshiOnboardingStatusSnapshot();
    const listener = jest.fn();
    const unsubscribe = subscribeToKalshiOnboardingStatus(listener);

    recordKalshiOnboardingRead(OWNER, 'reading');
    const reading = getKalshiOnboardingStatusSnapshot();
    recordKalshiOnboardingRead(OWNER, 'reading');

    expect(settled).toEqual({ owner: OWNER, state: 'active', read: 'idle' });
    expect(reading).toEqual({
      owner: OWNER,
      state: 'active',
      read: 'reading',
    });
    expect(getKalshiOnboardingStatusSnapshot()).toBe(reading);
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
  });

  it('resets the read phase after recording another successful read', () => {
    recordKalshiOnboardingRead(OWNER, 'failed');

    recordKalshiOnboardingStatus(OWNER, 'approved');

    expect(getKalshiOnboardingStatusSnapshot()).toEqual({
      owner: OWNER,
      state: 'approved',
      read: 'idle',
    });
  });

  it("does not show one wallet's recorded state to another", () => {
    recordKalshiOnboardingStatus(OWNER, 'active');

    expect(getRecordedKalshiOnboardingStatus('keyring-after-reset')).toBe(
      undefined,
    );
    expect(getRecordedKalshiOnboardingStatus(OWNER)).toBe('active');
  });

  it('does not store an answer without a primary keyring', () => {
    recordKalshiOnboardingStatus(undefined, 'active');

    expect(getRecordedKalshiOnboardingStatus(undefined)).toBeUndefined();
  });

  it("drops the previous wallet's state when another wallet starts a read", () => {
    recordKalshiOnboardingStatus(OWNER, 'active');

    recordKalshiOnboardingRead('keyring-after-reset', 'reading');

    expect(getKalshiOnboardingStatusSnapshot()).toEqual({
      owner: 'keyring-after-reset',
      state: undefined,
      read: 'reading',
    });
  });

  it('clears a recorded status when invalidated after a venue refusal', () => {
    recordKalshiOnboardingStatus(OWNER, 'active');

    invalidateKalshiOnboardingStatus(OWNER);

    expect(getKalshiOnboardingStatusSnapshot()).toEqual({
      owner: OWNER,
      state: undefined,
      read: 'idle',
    });
  });
});

describe('selectCanReadKalshiOnboarding', () => {
  const kalshiEnabled = {
    enabled: true,
    venues: { kalshi: { enabled: true }, polymarket: { enabled: false } },
    venueSelection: { enabled: false },
  };
  const authState = ({
    signedIn = true,
    unlocked = true,
    predictConfig = kalshiEnabled,
  }: {
    signedIn?: boolean;
    unlocked?: boolean;
    predictConfig?: unknown;
  } = {}): RootState =>
    ({
      engine: {
        backgroundState: {
          AuthenticationController: { isSignedIn: signedIn },
          KeyringController: { isUnlocked: unlocked },
          RemoteFeatureFlagController: {
            remoteFeatureFlags: { predictConfig },
          },
        },
      },
    }) as unknown as RootState;

  it('is true when signed in, unlocked, and configured with a Kalshi auth profile', () => {
    expect(selectCanReadKalshiOnboarding(authState())).toBe(true);
  });

  it.each([
    ['signed out', { signedIn: false }],
    ['locked', { unlocked: false }],
    [
      'missing Kalshi auth profile',
      {
        predictConfig: {
          ...kalshiEnabled,
          venues: { kalshi: { enabled: false }, polymarket: { enabled: true } },
        },
      },
    ],
  ])('is false when %s', (_, overrides) => {
    expect(selectCanReadKalshiOnboarding(authState(overrides))).toBe(false);
  });
});

describe('selectPredictAccountReadiness', () => {
  const stateWith = ({
    kalshi,
    selectedAccount = 'account-1',
  }: {
    kalshi?: { step: KycStepObject | null; status: KycStepStatus | null };
    selectedAccount?: string;
  }) =>
    ({
      engine: {
        backgroundState: {
          VendorOnboardingController: { vendors: kalshi ? { kalshi } : {} },
          KeyringController: {
            keyrings: [
              { type: 'HD Key Tree', accounts: [], metadata: { id: OWNER } },
            ],
          },
          AccountsController: {
            internalAccounts: {
              selectedAccount,
              accounts: selectedAccount
                ? {
                    [selectedAccount]: {
                      id: selectedAccount,
                      address: '0x0000000000000000000000000000000000000001',
                      metadata: { name: 'Account 1', keyring: { type: 'HD' } },
                      type: 'eip155:eoa',
                    },
                  }
                : {},
            },
          },
        },
      },
    }) as unknown as RootState;

  it('reads Kalshi readiness from the KYC step the app holds', () => {
    expect(
      selectPredictAccountReadiness(
        stateWith({ kalshi: { step: { id: 'sumsub' }, status: 'none' } }),
        'kalshi',
      ),
    ).toBe('setup_in_progress');
  });

  it.each([
    ['approved', 'setup_in_progress'],
    ['active', 'ready'],
  ] as const)(
    'reads an approved Kalshi KYC with onboarding status %s as %s',
    (onboardingStatus, readiness) => {
      recordKalshiOnboardingStatus(OWNER, onboardingStatus);

      expect(
        selectPredictAccountReadiness(
          stateWith({
            kalshi: { step: { id: 'decision' }, status: 'approved' },
          }),
          'kalshi',
        ),
      ).toBe(readiness);
      resetKalshiOnboardingStatusForTesting();
    },
  );

  it("ignores an onboarding status recorded for another wallet's keyring", () => {
    recordKalshiOnboardingStatus('keyring-before-reset', 'active');

    expect(
      selectPredictAccountReadiness(
        stateWith({ kalshi: { step: { id: 'decision' }, status: 'approved' } }),
        'kalshi',
      ),
    ).toBe('unknown');
    resetKalshiOnboardingStatusForTesting();
  });

  it('is unknown for Kalshi before kyc-api has answered', () => {
    expect(selectPredictAccountReadiness(stateWith({}), 'kalshi')).toBe(
      'unknown',
    );
  });

  it('is ready for Polymarket once a wallet is selected', () => {
    expect(selectPredictAccountReadiness(stateWith({}), 'polymarket')).toBe(
      'ready',
    );
  });

  it('is unknown for Polymarket without a selected wallet', () => {
    expect(
      selectPredictAccountReadiness(
        stateWith({ selectedAccount: '' }),
        'polymarket',
      ),
    ).toBe('unknown');
  });
});
