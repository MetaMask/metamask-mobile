import { useCallback } from 'react';
import { MetaMetricsEvents } from '../../../../core/Analytics';
import { useAnalytics } from '../../../hooks/useAnalytics/useAnalytics';
import { PredictErrorCode } from '../errors';
import type { PredictVenueId } from '../types';

/** The actions a location rule blocks. Cash Out, Claim and Withdraw never
 * are: a Predict User can always leave a Venue. */
export type PredictRestrictedAction = 'buy' | 'deposit' | 'setup';

/**
 * Sends `Predict Blocked` (PRED-1273) for one blocked attempt with
 * `block_reason: geo_blocked`. Country is added by the platform.
 */
export const usePredictBlockedTracking = () => {
  const analytics = useAnalytics();
  return useCallback(
    (venueId: PredictVenueId, attemptedAction: PredictRestrictedAction) => {
      analytics.trackEvent(
        analytics
          .createEventBuilder(MetaMetricsEvents.PREDICT_BLOCKED)
          .addProperties({
            venue: venueId,
            predict_implementation: 'next',
            block_reason: 'geo_blocked',
            error_code: PredictErrorCode.GEO_BLOCKED,
            attempted_action: attemptedAction,
          })
          .build(),
      );
    },
    [analytics],
  );
};
