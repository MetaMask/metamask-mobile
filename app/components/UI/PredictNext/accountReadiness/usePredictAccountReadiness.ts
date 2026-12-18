import { useSyncExternalStore } from 'react';
import { useSelector } from 'react-redux';
import type { KycStepObject, KycStepStatus } from '@metamask/kyc-controller';
import type { RootState } from '../../../../reducers';
import { KALSHI_KYC_VENDOR } from '../../KYC/vendors/kalshi';
import { KALSHI_VENUE_ID } from '../adapters/remote/KalshiRemoteAdapter';
import type { PredictAccountReadiness } from '../analytics/sharedProperties';
import type { KalshiOnboardingState } from '../contracts/v1/onboarding';
import type { PredictVenueId } from '../types';
import {
  getKalshiAccountReadiness,
  getKalshiOnboardingStateFromKyc,
  getKalshiOnboardingStatusFor,
  getKalshiOnboardingStatusSnapshot,
  selectKalshiOnboardingStatusOwner,
  subscribeToKalshiOnboardingStatus,
  type KalshiOnboardingStatusReadPhase,
} from './accountReadiness';

const selectKalshiKyc = (
  state: RootState,
): Pick<KalshiOnboardingStateView, 'step' | 'status'> | undefined =>
  state.engine.backgroundState.VendorOnboardingController?.vendors?.[
    KALSHI_KYC_VENDOR.id
  ];

export interface KalshiOnboardingStateView {
  step: KycStepObject | null | undefined;
  status: KycStepStatus | null | undefined;
  /** The onboarding state the KYC step and Predict's own read stand for. */
  onboardingState: KalshiOnboardingState | undefined;
  /**
   * Predict's last answer, which can lag a KYC approval. It can also confirm
   * a Venue Account before KYC has loaded a step.
   */
  recordedState: KalshiOnboardingState | undefined;
  /** Where Predict's own onboarding read is. */
  read: KalshiOnboardingStatusReadPhase;
  /** Whether Predict's read has returned a state, including one KYC disagrees with. */
  hasRecordedStatus: boolean;
}

/**
 * The Kalshi onboarding state from the KYC step in Redux and Predict's own
 * onboarding read for the current wallet. Re-renders when either changes:
 * the read is kept outside Redux, so a selector alone would miss it.
 */
export const useKalshiOnboardingState = (): KalshiOnboardingStateView => {
  const kyc = useSelector(selectKalshiKyc);
  const owner = useSelector(selectKalshiOnboardingStatusOwner);
  const snapshot = useSyncExternalStore(
    subscribeToKalshiOnboardingStatus,
    getKalshiOnboardingStatusSnapshot,
    getKalshiOnboardingStatusSnapshot,
  );
  const recorded = getKalshiOnboardingStatusFor(snapshot, owner);
  return {
    step: kyc?.step,
    status: kyc?.status,
    onboardingState: getKalshiOnboardingStateFromKyc(
      kyc?.step,
      kyc?.status,
      recorded.state,
    ),
    recordedState: recorded.state,
    read: recorded.read,
    hasRecordedStatus: recorded.state !== undefined,
  };
};

/**
 * `idle` before a read starts, `checking` while Predict's own
 * onboarding read, the only source that tells an approved KYC decision
 * apart, has not answered yet. `failed` when that read failed and can be
 * asked again, `unavailable` when it cannot run here.
 */
export type PredictAccountReadinessCheck =
  | 'settled'
  | 'idle'
  | 'checking'
  | 'failed'
  | 'unavailable';

export interface PredictAccountReadinessView {
  readiness: PredictAccountReadiness;
  check: PredictAccountReadinessCheck;
}

const READY: PredictAccountReadinessView = {
  readiness: 'ready',
  check: 'settled',
};

const toCheck = (
  read: KalshiOnboardingStatusReadPhase,
  hasRecordedStatus: boolean,
): PredictAccountReadinessCheck => {
  switch (read) {
    case 'idle':
      // A completed read can lag an approved KYC decision (it answered
      // `kyc_review`). Nothing failed: the banner speaks for the account
      // until the next read catches up.
      return hasRecordedStatus ? 'settled' : 'idle';
    case 'reading':
      return 'checking';
    case 'failed':
      return 'failed';
    default:
      return 'unavailable';
  }
};

/**
 * Account Readiness for the Venue: whether the user can trade on it yet. The
 * one source Home decides its balance and portfolio actions from, so they
 * never follow a balance read failing. A Venue without Account Setup is
 * ready.
 *
 * Home and buy setup record their onboarding reads for every reader.
 *
 * @param venueId - The Venue Home shows.
 * @returns The readiness and whether it is final for now.
 */
export const usePredictAccountReadiness = (
  venueId: PredictVenueId,
): PredictAccountReadinessView => {
  const { step, status, onboardingState, read, hasRecordedStatus } =
    useKalshiOnboardingState();
  if (venueId !== KALSHI_VENUE_ID) {
    return READY;
  }
  const readiness = getKalshiAccountReadiness(onboardingState);
  // Only an approved decision waits on the onboarding read; any other
  // unknown is a step kyc-api has not named, which is set up from scratch.
  const awaitsOnboardingRead =
    readiness === 'unknown' && step?.id === 'decision' && status === 'approved';
  return {
    readiness,
    // Home can keep the last balance, but buys must wait for a refresh
    // even when the previous result was active.
    check:
      awaitsOnboardingRead || readiness === 'ready'
        ? toCheck(read, hasRecordedStatus)
        : 'settled',
  };
};
