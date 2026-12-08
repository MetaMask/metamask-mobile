import type { KycStepStatus } from '@metamask/kyc-controller';
import type { KycStepData } from '../../KYC/Kalshi/kalshiStep';
import StorageWrapper from '../../../../store/storage-wrapper';
import type { KalshiOnboardingState } from '../contracts/v1/onboarding';
import type { PredictConfiguredVenue } from '../implementation/types';
import {
  PREDICT_ACCOUNT_READINESS,
  type PredictAccountReadiness,
} from './sharedProperties';

/**
 * `readiness_reason` of `Predict Account Readiness Changed`. Reserved, not
 * sent: `step_up_required`, `account_recovered`. `account_not_enabled` and
 * `venue_unavailable` are in the vocabulary but nothing reads them into
 * readiness yet.
 */
export type PredictReadinessReason =
  | 'setup_completed'
  | 'kyc_pending'
  | 'kyc_approved'
  | 'kyc_rejected'
  | 'setup_cancelled'
  | 'eligibility_changed'
  | 'mapping_broken'
  | 'account_not_enabled'
  | 'venue_unavailable';

/**
 * Why Kalshi readiness changed, from the KYC step that changed it. A step-up
 * (`sumsub` with `retry`) is still `kyc_pending`: the user is in progress,
 * not blocked.
 */
export const getKalshiReadinessReason = ({
  step,
  status,
  onboardingState,
  previous,
}: {
  step: KycStepData | null | undefined;
  status: KycStepStatus | null | undefined;
  onboardingState: KalshiOnboardingState | undefined;
  previous: PredictAccountReadiness;
}): PredictReadinessReason => {
  // Ready to trade is the end of setup, whichever step got there.
  if (onboardingState === 'active') {
    return 'setup_completed';
  }
  if (step?.id === 'decision' && status === 'approved') {
    return 'kyc_approved';
  }
  switch (onboardingState) {
    case 'unsupported':
      return step?.id === 'decision' ? 'kyc_rejected' : 'eligibility_changed';
    case 'inconsistent':
      return 'mapping_broken';
    case 'link_pending':
    case 'kyc_pending':
    case 'kyc_review':
    case 'approved':
      return 'kyc_pending';
    case 'none':
    case 'cancelled':
      return previous === 'setup_in_progress'
        ? 'setup_cancelled'
        : 'eligibility_changed';
    default:
      return 'eligibility_changed';
  }
};

/**
 * Readiness follows the KYC of the wallet's primary Secret Recovery Phrase
 * (its profile), not the selected account, so the last report is kept per
 * Venue and per primary keyring. A wallet reset or a new phrase starts over.
 */
export interface PredictReadinessOwner {
  venue: PredictConfiguredVenue;
  /** The primary HD keyring's id. Local only; never sent. */
  keyringId: string;
}

const storageKey = ({ venue, keyringId }: PredictReadinessOwner) =>
  `predict.account-readiness.${venue}.${keyringId}`;

/** This run's copy, for when storage cannot be read synchronously. */
const lastReported = new Map<string, PredictAccountReadiness>();

/**
 * The readiness Predict last reported for this owner, kept across app
 * restarts so a change made while Predict was closed is seen on the next open.
 */
export const readLastPredictAccountReadiness = (
  owner: PredictReadinessOwner,
): PredictAccountReadiness | undefined => {
  const key = storageKey(owner);
  const inMemory = lastReported.get(key);
  if (inMemory !== undefined) {
    return inMemory;
  }
  const value = StorageWrapper.getItemSync(key);
  return (PREDICT_ACCOUNT_READINESS as readonly string[]).includes(value ?? '')
    ? (value as PredictAccountReadiness)
    : undefined;
};

export const writeLastPredictAccountReadiness = (
  owner: PredictReadinessOwner,
  readiness: PredictAccountReadiness,
): void => {
  const key = storageKey(owner);
  lastReported.set(key, readiness);
  StorageWrapper.setItem(key, readiness).catch(() => undefined);
};

/** Forgets this run's copy. For tests. */
export const resetLastPredictAccountReadinessForTesting = (): void => {
  lastReported.clear();
};
