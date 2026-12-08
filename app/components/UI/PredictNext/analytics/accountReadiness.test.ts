import type { KycStep, KycStepStatus } from '@metamask/kyc-controller';
import type { RootState } from '../../../../reducers';
import {
  KALSHI_ONBOARDING_STATES,
  type KalshiOnboardingState,
} from '../contracts/v1/onboarding';
import {
  getKalshiAccountReadiness,
  getKalshiOnboardingStateFromKyc,
  selectPredictAccountReadiness,
} from './accountReadiness';
import type { PredictAccountReadiness } from './sharedProperties';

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
    ['kalshi_phone_link', 'pending', 'link_pending'],
    ['sumsub', 'none', 'kyc_pending'],
    ['sumsub', 'retry', 'kyc_pending'],
    ['decision', 'pending', 'kyc_review'],
    // Approved KYC cannot tell `approved` from `active`.
    ['decision', 'approved', undefined],
    ['decision', 'rejected', 'unsupported'],
    ['error', 'none', 'inconsistent'],
  ])('reads step %s with status %s as %s', (step, status, state) => {
    expect(getKalshiOnboardingStateFromKyc(step, status)).toBe(state);
  });
});

describe('selectPredictAccountReadiness', () => {
  const stateWith = ({
    kalshi,
    selectedAccount = 'account-1',
  }: {
    kalshi?: { step: KycStep | null; status: KycStepStatus | null };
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
        stateWith({ kalshi: { step: 'sumsub', status: 'none' } }),
        'kalshi',
      ),
    ).toBe('setup_in_progress');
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
