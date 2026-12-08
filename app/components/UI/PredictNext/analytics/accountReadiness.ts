import type { KycStepStatus } from '@metamask/kyc-controller';
import type { RootState } from '../../../../reducers';
import { selectSelectedInternalAccount } from '../../../../selectors/accountsController';
import type { KycStepData } from '../../KYC/Kalshi/kalshiStep';
import { KALSHI_KYC_VENDOR } from '../../KYC/vendors/kalshi';
import type { KalshiOnboardingState } from '../contracts/v1/onboarding';
import type { PredictConfiguredVenue } from '../implementation/types';
import type { PredictAccountReadiness } from './sharedProperties';

/**
 * The one mapping from a Kalshi onboarding state to `account_readiness`.
 * `approved` is still in progress: the payout wallet is not activated yet.
 * `undefined` is a state not read yet (signed out, loading).
 */
export const getKalshiAccountReadiness = (
  state: KalshiOnboardingState | undefined,
): PredictAccountReadiness => {
  switch (state) {
    case 'none':
    case 'cancelled':
      return 'setup_required';
    case 'link_pending':
    case 'kyc_pending':
    case 'kyc_review':
    case 'approved':
      return 'setup_in_progress';
    case 'active':
      return 'ready';
    case 'inconsistent':
    case undefined:
      return 'unknown';
    case 'unsupported':
    default:
      return 'ineligible';
  }
};

let onboardingStatusRead: KalshiOnboardingState | undefined;
const onboardingStatusListeners = new Set<() => void>();

/**
 * Records the Kalshi onboarding state Predict last read from its own API
 * (the wallet activation status read on Home). It tells an approved KYC
 * decision apart: `approved` (wallet not activated) or `active`.
 */
export const recordKalshiOnboardingStatus = (
  state: KalshiOnboardingState | undefined,
): void => {
  if (state === onboardingStatusRead) {
    return;
  }
  onboardingStatusRead = state;
  onboardingStatusListeners.forEach((listener) => listener());
};

export const getRecordedKalshiOnboardingStatus = ():
  | KalshiOnboardingState
  | undefined => onboardingStatusRead;

export const subscribeToKalshiOnboardingStatus = (
  listener: () => void,
): (() => void) => {
  onboardingStatusListeners.add(listener);
  return () => {
    onboardingStatusListeners.delete(listener);
  };
};

/**
 * The Kalshi onboarding state the KYC step already in the app stands for,
 * without another onboarding lookup. A step kyc-api has not answered yet is
 * `undefined`. KYC cannot see the payout wallet, so an approved decision is
 * `approved` or `active` only when Predict's own onboarding read said which;
 * otherwise it is `undefined` too, rather than reporting a trader who can
 * trade as still in setup.
 */
export const getKalshiOnboardingStateFromKyc = (
  step: KycStepData | null | undefined,
  status: KycStepStatus | null | undefined,
  onboardingStatus: KalshiOnboardingState | undefined = undefined,
): KalshiOnboardingState | undefined => {
  switch (step?.id) {
    case 'terms':
    case 'mfa':
      return 'none';
    case 'kalshi_email_link':
    case 'kalshi_phone_link':
      return 'link_pending';
    case 'sumsub':
      return 'kyc_pending';
    case 'decision':
      if (status === 'approved') {
        return onboardingStatus === 'approved' || onboardingStatus === 'active'
          ? onboardingStatus
          : undefined;
      }
      return status === 'rejected' ? 'unsupported' : 'kyc_review';
    // kyc-api never sends `error`: it is the client's reading of a step it
    // does not know, so the state is not consistent with any it can name.
    case 'error':
      return 'inconsistent';
    default:
      return undefined;
  }
};

/** The Kalshi onboarding state the app can tell, or `undefined`. */
export const selectKalshiOnboardingState = (
  state: RootState,
): KalshiOnboardingState | undefined => {
  const vendor =
    state.engine.backgroundState.VendorOnboardingController?.vendors?.[
      KALSHI_KYC_VENDOR.id
    ];
  return getKalshiOnboardingStateFromKyc(
    vendor?.step,
    vendor?.status,
    onboardingStatusRead,
  );
};

/**
 * `account_readiness` for a Venue, from the KYC and wallet state the app
 * already holds. Polymarket is ready once a wallet is selected.
 */
export const selectPredictAccountReadiness = (
  state: RootState,
  venue: PredictConfiguredVenue,
): PredictAccountReadiness => {
  if (venue === 'polymarket') {
    return selectSelectedInternalAccount(state) ? 'ready' : 'unknown';
  }
  return getKalshiAccountReadiness(selectKalshiOnboardingState(state));
};

/** Forgets the recorded onboarding read. For tests. */
export const resetKalshiOnboardingStatusForTesting = (): void => {
  onboardingStatusRead = undefined;
  onboardingStatusListeners.clear();
};
