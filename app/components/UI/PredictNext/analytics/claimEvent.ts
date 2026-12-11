import { MetaMetricsEvents } from '../../../../core/Analytics';
import type { PredictConfiguredVenue } from '../implementation/types';
import type { PredictEventTracker } from './usePredictAnalytics';

/** Only Polymarket has Claims. Kalshi settles with no user action. */
const CLAIM_VENUES: readonly PredictConfiguredVenue[] = ['polymarket'];

export type PredictClaimFailureReason =
  | 'pending_resolution'
  | 'market_unavailable'
  | 'insufficient_gas'
  | 'network_error'
  | 'user_rejected'
  | 'unknown';

/**
 * One Claim attempt's state. `initiated` and `submitted` are progress; each
 * attempt ends in exactly one of `succeeded`, `failed` or `cancelled`.
 *
 * `claim_value_usd` and `positions_claimed_count` are deliberately absent.
 * Today's Polymarket Claim plans settled losers too (PRED-1688), so its
 * position count is inflated, and a large Claim fails on the relayer's delta
 * limit (PRED-1685). They join when the Claim moves to PredictNext
 * (PRED-1356) and plans only what it pays out.
 */
export type PredictClaimProperties = {
  /** The Claim's own operation id. Never a transaction hash. */
  operation_id?: string;
} & (
  | { status: 'initiated' | 'submitted' | 'succeeded' | 'cancelled' }
  | { status: 'failed'; failure_reason: PredictClaimFailureReason }
);

/**
 * Sends `Predict Claim` for a Venue that has Claims, and never for Kalshi.
 * Nothing calls it yet: the Claim moves to PredictNext in PRED-1356. Like any
 * Predict event it goes through the seam, which drops it while the Active
 * Venue resolves.
 *
 * @param tracker - The Predict tracker that adds the shared properties.
 * @param venue - The Venue the Claim is on.
 * @param properties - The attempt's state.
 */
export const trackPredictClaim = (
  tracker: PredictEventTracker,
  venue: PredictConfiguredVenue,
  properties: PredictClaimProperties,
): void => {
  if (!CLAIM_VENUES.includes(venue)) {
    return;
  }
  tracker.trackEvent(MetaMetricsEvents.PREDICT_CLAIM, {
    ...properties,
    venue,
  });
};
