import {
  KalshiOnboardingHttpError,
  KalshiOnboardingPolicyError,
} from '../adapters/remote/KalshiOnboardingClient';
import {
  describeWalletActivationFailure,
  initialWalletActivationState,
  walletActivationReducer,
} from './kalshiWalletActivationMachine';

describe('wallet activation machine', () => {
  it.each([
    [new KalshiOnboardingPolicyError('signing_unavailable'), 'generic', false],
    [
      new KalshiOnboardingHttpError(400, 'onboarding_wallet_invalid'),
      'wallet_invalid',
      false,
    ],
    [
      new KalshiOnboardingHttpError(404, 'venue_account_not_enabled'),
      'unsupported',
      false,
    ],
    [new KalshiOnboardingHttpError(401), 'generic', false],
    [new Error('offline'), 'generic', true],
  ] as const)('classifies activation failures', (error, message, retryable) => {
    expect(describeWalletActivationFailure(error)).toEqual({
      message,
      retryable,
    });
  });
  it('uses the rate limit cooldown', () => {
    expect(
      describeWalletActivationFailure(
        new KalshiOnboardingHttpError(429, 'onboarding_rate_limited'),
      ),
    ).toEqual({ message: 'rate_limited', retryable: true, cooldownSec: 30 });
  });
  it('offers retry after activation timeout', () => {
    expect(
      walletActivationReducer(initialWalletActivationState, {
        type: 'timed_out',
      }),
    ).toEqual({
      step: 'error',
      busy: false,
      retryable: true,
      message: 'activation_timeout',
    });
  });
});
