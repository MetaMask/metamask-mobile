import type { RootState } from '../../../../reducers';
import { KALSHI_KYC_VENDOR } from '../../KYC/vendors/kalshi';
import { PredictError, PredictErrorCode } from '../errors';
import type { PredictConfiguredVenue } from '../implementation/types';
import type { PredictVenueCapabilitiesUnavailableReason } from '../capabilities/types';
import type { PredictVenueId } from '../types';
import { getKalshiOnboardingStateFromKyc } from '../accountReadiness';
import { PREDICT_ANALYTICS_VENUES } from './sharedProperties';

/** What the user was doing when a Venue was unavailable or an action was
 * blocked. `sell` is a Cash Out. */
export type PredictAttemptedAction =
  | 'browse'
  | 'buy'
  | 'sell'
  | 'deposit'
  | 'withdraw'
  | 'claim'
  | 'setup';

/**
 * Why a Venue could not be shown. `venue_degraded` and `venue_down` are
 * reserved until a screen shows them.
 */
export type PredictVenueUnavailableReason =
  | 'catalog_unavailable'
  | 'no_supported_sections'
  | 'feed_screen_unavailable'
  | 'geo_blocked';

/** Why the Venue catalog could not be read; only on `catalog_unavailable`. */
export type PredictCatalogUnavailableReason =
  PredictVenueCapabilitiesUnavailableReason;

/**
 * Why an action was blocked. Reserved, not sent yet: `step_up_required`,
 * `capability_unsupported`, `state_restricted`, `market_restricted`.
 */
export type PredictBlockReason =
  | 'geo_blocked'
  | 'account_not_enabled'
  | 'kyc_required'
  | 'kyc_pending'
  | 'kyc_rejected'
  | 'venue_unavailable'
  | 'insufficient_balance'
  | 'app_update_required'
  | 'signing_refused'
  | 'deposit_in_progress'
  | 'unauthenticated';

/** What the blocked surface offered the user. `complete_step_up` is reserved. */
export type PredictResolutionOffered =
  | 'start_account_setup'
  | 'deposit'
  | 'switch_venue'
  | 'update_app'
  | 'retry'
  | 'none';

/** A Venue id as `venue` may name it, or `undefined` for one it may not. */
export const toPredictAnalyticsVenue = (
  venueId: PredictVenueId | PredictConfiguredVenue,
): PredictConfiguredVenue | undefined =>
  (PREDICT_ANALYTICS_VENUES as readonly string[]).includes(venueId)
    ? (venueId as PredictConfiguredVenue)
    : undefined;

// --- Predict Venue Unavailable --------------------------------------------

export interface PredictVenueUnavailableReport {
  venueId: PredictVenueId;
  reason: PredictVenueUnavailableReason;
  catalogReason?: PredictCatalogUnavailableReason;
  attemptedAction: PredictAttemptedAction;
}

// --- Predict Blocked ------------------------------------------------------

/** The product error codes that block an action, and why. Every other code
 * is a failure or an empty state, not a block. */
const BLOCK_REASON_BY_CODE: Partial<
  Record<PredictErrorCode, PredictBlockReason>
> = {
  [PredictErrorCode.GEO_BLOCKED]: 'geo_blocked',
  [PredictErrorCode.VENUE_ACCOUNT_NOT_ENABLED]: 'account_not_enabled',
  [PredictErrorCode.VENUE_UNAVAILABLE]: 'venue_unavailable',
  [PredictErrorCode.INSUFFICIENT_BALANCE]: 'insufficient_balance',
  [PredictErrorCode.APP_UPDATE_REQUIRED]: 'app_update_required',
  [PredictErrorCode.VENUE_SIGNING_REFUSED]: 'signing_refused',
  [PredictErrorCode.DEPOSIT_IN_PROGRESS]: 'deposit_in_progress',
  [PredictErrorCode.UNAUTHENTICATED]: 'unauthenticated',
};

/**
 * An "account not enabled" block, read from the KYC step the app already
 * holds: no decision yet, a decision pending, rejected; approved or unknown
 * stays `account_not_enabled`. Through the same onboarding mapping as
 * `account_readiness`, so the two never disagree.
 */
export const selectAccountNotEnabledReason = (
  state: RootState,
  venue: PredictConfiguredVenue,
): PredictBlockReason => {
  if (venue !== 'kalshi') {
    return 'account_not_enabled';
  }
  const vendor =
    state.engine.backgroundState.VendorOnboardingController?.vendors?.[
      KALSHI_KYC_VENDOR.id
    ];
  switch (getKalshiOnboardingStateFromKyc(vendor?.step, vendor?.status)) {
    // Onboarding's `kyc_pending` is the identity check still to do.
    case 'none':
    case 'link_pending':
    case 'kyc_pending':
      return 'kyc_required';
    case 'kyc_review':
      return 'kyc_pending';
    case 'unsupported':
      return 'kyc_rejected';
    default:
      return 'account_not_enabled';
  }
};

export interface PredictBlockedProperties {
  [name: string]: string | undefined;
  block_reason: PredictBlockReason;
  error_code: PredictErrorCode;
  attempted_action: PredictAttemptedAction;
  resolution_offered?: PredictResolutionOffered;
}

/** The `Predict Blocked` properties for an error, or `undefined` when the
 * error does not block (it is a failure, not a refusal). `blocked_by` is
 * left out: no product error says who blocked. */
export const describeBlockedAction = ({
  error,
  venue,
  state,
  attemptedAction,
  resolutionOffered,
}: {
  error: unknown;
  venue: PredictConfiguredVenue;
  state: RootState;
  attemptedAction: PredictAttemptedAction;
  resolutionOffered?: PredictResolutionOffered;
}): PredictBlockedProperties | undefined => {
  if (!(error instanceof PredictError)) {
    return undefined;
  }
  const reason = BLOCK_REASON_BY_CODE[error.code];
  if (!reason) {
    return undefined;
  }
  return {
    block_reason:
      reason === 'account_not_enabled'
        ? selectAccountNotEnabledReason(state, venue)
        : reason,
    error_code: error.code,
    attempted_action: attemptedAction,
    resolution_offered: resolutionOffered,
  };
};
