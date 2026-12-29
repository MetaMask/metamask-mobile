import {
  KalshiOnboardingHttpError,
  KalshiOnboardingPolicyError,
} from '../adapters/remote/KalshiOnboardingClient';

export type WalletActivationMessage =
  | 'generic'
  | 'wallet_invalid'
  | 'rate_limited'
  | 'unsupported'
  | 'activation_timeout';
export interface WalletActivationState {
  step: 'wallet' | 'working' | 'done' | 'error';
  busy: boolean;
  retryable: boolean;
  message?: WalletActivationMessage;
  cooldownSec?: number;
}
export type WalletActivationFailure = Pick<
  WalletActivationState,
  'message' | 'retryable' | 'cooldownSec'
>;
export type WalletActivationEvent =
  | { type: 'busy' }
  | { type: 'activated' }
  | { type: 'failed'; failure: WalletActivationFailure }
  | { type: 'timed_out' };
export const initialWalletActivationState: WalletActivationState = {
  step: 'wallet',
  busy: false,
  retryable: false,
};
export const walletActivationReducer = (
  _state: WalletActivationState,
  event: WalletActivationEvent,
): WalletActivationState => {
  switch (event.type) {
    case 'busy':
      return { step: 'working', busy: true, retryable: false };
    case 'activated':
      return { step: 'done', busy: false, retryable: false };
    case 'failed':
      return { step: 'error', busy: false, ...event.failure };
    case 'timed_out':
      return {
        step: 'error',
        busy: false,
        retryable: true,
        message: 'activation_timeout',
      };
  }
};
export const describeWalletActivationFailure = (
  error: unknown,
): WalletActivationFailure => {
  if (error instanceof KalshiOnboardingPolicyError)
    return { message: 'generic', retryable: false };
  if (error instanceof KalshiOnboardingHttpError) {
    if (error.code === 'onboarding_wallet_invalid')
      return { message: 'wallet_invalid', retryable: false };
    if (error.code === 'onboarding_rate_limited')
      return {
        message: 'rate_limited',
        retryable: true,
        cooldownSec: error.retryAfterSec ?? 30,
      };
    if (
      error.code === 'venue_account_not_enabled' ||
      error.code === 'onboarding_not_found'
    )
      return { message: 'unsupported', retryable: false };
    if (error.status === 401) return { message: 'generic', retryable: false };
  }
  return { message: 'generic', retryable: true };
};
