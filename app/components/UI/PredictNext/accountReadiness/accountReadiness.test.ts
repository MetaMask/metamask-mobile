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
  recordKalshiOnboardingRead,
  recordKalshiOnboardingStatus,
  resetKalshiOnboardingStatusForTesting,
  selectPredictAccountReadiness,
  subscribeToKalshiOnboardingStatus,
} from './accountReadiness';
import type { PredictAccountReadiness } from '../analytics/sharedProperties';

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

describe('recorded Kalshi onboarding status', () => {
  afterEach(() => resetKalshiOnboardingStatusForTesting());

  it('notifies listeners when it changes, once', () => {
    const listener = jest.fn();
    const unsubscribe = subscribeToKalshiOnboardingStatus(listener);

    recordKalshiOnboardingStatus('approved');
    recordKalshiOnboardingStatus('approved');

    expect(getRecordedKalshiOnboardingStatus()).toBe('approved');
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
    recordKalshiOnboardingStatus('active');
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('keeps the recorded state and publishes a stable snapshot for each read phase', () => {
    recordKalshiOnboardingStatus('active');
    const settled = getKalshiOnboardingStatusSnapshot();
    const listener = jest.fn();
    const unsubscribe = subscribeToKalshiOnboardingStatus(listener);

    recordKalshiOnboardingRead('reading');
    const reading = getKalshiOnboardingStatusSnapshot();
    recordKalshiOnboardingRead('reading');

    expect(settled).toEqual({ state: 'active', read: 'idle' });
    expect(reading).toEqual({ state: 'active', read: 'reading' });
    expect(getKalshiOnboardingStatusSnapshot()).toBe(reading);
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
  });

  it('resets the read phase after recording another successful read', () => {
    recordKalshiOnboardingRead('failed');

    recordKalshiOnboardingStatus('approved');

    expect(getKalshiOnboardingStatusSnapshot()).toEqual({
      state: 'approved',
      read: 'idle',
    });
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
      recordKalshiOnboardingStatus(onboardingStatus);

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
