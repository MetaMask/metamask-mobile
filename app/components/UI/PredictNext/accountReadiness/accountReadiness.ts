import type {
  KycStepObject,
  KycStepStatus,
  OnboardingVendorState,
} from '@metamask/kyc-controller';
import type { RootState } from '../../../../reducers';
import { selectSelectedInternalAccount } from '../../../../selectors/accountsController';
import { selectIsSignedIn } from '../../../../selectors/identity';
import {
  selectIsUnlocked,
  selectPrimaryHDKeyring,
} from '../../../../selectors/keyringController';
import { KALSHI_KYC_VENDOR } from '../../KYC/vendors/kalshi';
import { resolveVenueAuthProfile } from '../config/predictConfig';
import type { KalshiOnboardingState } from '../contracts/v1/onboarding';
import type { PredictConfiguredVenue } from '../implementation/types';
import { selectPredictConfig } from '../selectors/predictConfig';

/** Can this user trade yet. */
export const PREDICT_ACCOUNT_READINESS = [
  'ready',
  'setup_required',
  'setup_in_progress',
  'ineligible',
  'unknown',
] as const;
export type PredictAccountReadiness =
  (typeof PREDICT_ACCOUNT_READINESS)[number];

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
 * Where Predict's own onboarding read is. `idle` before the first read and
 * between reads, `reading` while one is in flight, `failed` when the last
 * one failed, `unavailable` while it cannot run (no auth profile, signed out
 * or locked).
 */
export type KalshiOnboardingStatusReadPhase =
  | 'idle'
  | 'reading'
  | 'failed'
  | 'unavailable';

/**
 * Whose onboarding the read is about: the primary keyring's id. KYC follows
 * the wallet's primary Secret Recovery Phrase, so switching accounts keeps
 * it, and a wallet reset or a different phrase starts over.
 */
export type KalshiOnboardingStatusOwner = string | undefined;

export interface KalshiOnboardingStatusSnapshot {
  owner: KalshiOnboardingStatusOwner;
  /** The state the last successful read answered, kept across reads. */
  state: KalshiOnboardingState | undefined;
  read: KalshiOnboardingStatusReadPhase;
}

const NO_STATUS_READ: KalshiOnboardingStatusSnapshot = {
  owner: undefined,
  state: undefined,
  read: 'idle',
};

let onboardingStatus = NO_STATUS_READ;
const onboardingStatusListeners = new Set<() => void>();

const setOnboardingStatus = (next: KalshiOnboardingStatusSnapshot): void => {
  if (
    next.owner === onboardingStatus.owner &&
    next.state === onboardingStatus.state &&
    next.read === onboardingStatus.read
  ) {
    return;
  }
  onboardingStatus = next;
  onboardingStatusListeners.forEach((listener) => listener());
};

/**
 * Records the Kalshi onboarding state Predict last read from its own API
 * (the wallet activation status read on Home) for `owner`. It tells an
 * approved KYC decision apart: `approved` (wallet not activated) or `active`.
 */
export const recordKalshiOnboardingStatus = (
  owner: KalshiOnboardingStatusOwner,
  state: KalshiOnboardingState | undefined,
): void => {
  if (owner !== undefined) {
    setOnboardingStatus({ owner, state, read: 'idle' });
  }
};

/**
 * Clears a cached Kalshi onboarding state after a venue refusal
 * (`VENUE_ACCOUNT_NOT_ENABLED`) so the next read re-verifies the account.
 */
export const invalidateKalshiOnboardingStatus = (
  owner: KalshiOnboardingStatusOwner,
): void => recordKalshiOnboardingStatus(owner, undefined);

/**
 * Records where `owner`'s onboarding read is, keeping the last state it read
 * for the same owner. A new owner starts with no state.
 */
export const recordKalshiOnboardingRead = (
  owner: KalshiOnboardingStatusOwner,
  read: KalshiOnboardingStatusReadPhase,
): void =>
  setOnboardingStatus({
    owner,
    state:
      owner === onboardingStatus.owner ? onboardingStatus.state : undefined,
    read,
  });

/** The recorded state and read phase, stable until any of them changes. */
export const getKalshiOnboardingStatusSnapshot =
  (): KalshiOnboardingStatusSnapshot => onboardingStatus;

/**
 * `snapshot` as `owner` may see it: another owner's read, such as the wallet
 * before a reset, counts as no read at all.
 */
export const getKalshiOnboardingStatusFor = (
  snapshot: KalshiOnboardingStatusSnapshot,
  owner: KalshiOnboardingStatusOwner,
): KalshiOnboardingStatusSnapshot =>
  snapshot.owner === owner ? snapshot : { ...NO_STATUS_READ, owner };

/** The state `owner`'s last successful onboarding read answered. */
export const getRecordedKalshiOnboardingStatus = (
  owner: KalshiOnboardingStatusOwner,
): KalshiOnboardingState | undefined =>
  getKalshiOnboardingStatusFor(onboardingStatus, owner).state;

/** The primary keyring's id: whose onboarding the read is about. */
export const selectKalshiOnboardingStatusOwner = (
  state: RootState,
): KalshiOnboardingStatusOwner =>
  state.engine.backgroundState.KeyringController?.keyrings
    ? selectPrimaryHDKeyring(state)?.metadata?.id
    : undefined;

/**
 * The Kalshi vendor state mirrored in Redux from `VendorOnboardingController`.
 * The controller refreshes it while a decision is open.
 */
export const selectKalshiKycVendor = (
  state: RootState,
): OnboardingVendorState | undefined =>
  state.engine.backgroundState.VendorOnboardingController?.vendors?.[
    KALSHI_KYC_VENDOR.id
  ];

/**
 * Whether this wallet can send authenticated Kalshi onboarding requests:
 * signed in, unlocked, and configured with a venue auth profile.
 */
export const selectCanReadKalshiOnboarding = (state: RootState): boolean =>
  Boolean(
    resolveVenueAuthProfile(selectPredictConfig(state)) &&
      selectIsSignedIn(state) &&
      selectIsUnlocked(state),
  );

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
  step: KycStepObject | null | undefined,
  status: KycStepStatus | null | undefined,
  recordedState?: KalshiOnboardingState,
): KalshiOnboardingState | undefined => {
  switch (step?.id) {
    case 'terms':
    case 'mfa':
      return 'none';
    case 'kalshi_email_link':
    case 'kalshi_mfa_challenge':
    case 'kalshi_phone_link':
      return 'link_pending';
    case 'sumsub':
      return 'kyc_pending';
    case 'decision':
      if (status === 'approved') {
        return recordedState === 'approved' || recordedState === 'active'
          ? recordedState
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
  const vendor = selectKalshiKycVendor(state);
  return getKalshiOnboardingStateFromKyc(
    vendor?.step,
    vendor?.status,
    getRecordedKalshiOnboardingStatus(selectKalshiOnboardingStatusOwner(state)),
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
  onboardingStatus = NO_STATUS_READ;
  onboardingStatusListeners.clear();
};
