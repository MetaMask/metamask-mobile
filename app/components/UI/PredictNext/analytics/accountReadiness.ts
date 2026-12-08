import type { KycStep, KycStepStatus } from '@metamask/kyc-controller';
import type { RootState } from '../../../../reducers';
import { selectSelectedInternalAccount } from '../../../../selectors/accountsController';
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

/**
 * The Kalshi onboarding state the KYC step already in the app stands for,
 * without another onboarding lookup. A step kyc-api has not answered yet is
 * `undefined`. KYC cannot see the payout wallet, so an approved decision may
 * be `approved` or `active`: it is `undefined` too, rather than reporting a
 * trader who can trade as still in setup.
 */
export const getKalshiOnboardingStateFromKyc = (
  step: KycStep | null | undefined,
  status: KycStepStatus | null | undefined,
): KalshiOnboardingState | undefined => {
  switch (step) {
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
        return undefined;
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
  const vendor =
    state.engine.backgroundState.VendorOnboardingController?.vendors?.[
      KALSHI_KYC_VENDOR.id
    ];
  return getKalshiAccountReadiness(
    getKalshiOnboardingStateFromKyc(vendor?.step, vendor?.status),
  );
};
