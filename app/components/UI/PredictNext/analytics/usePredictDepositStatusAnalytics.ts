import { useEffect } from 'react';
import Engine from '../../../../core/Engine';
import { MetaMetricsEvents } from '../../../../core/Analytics';
import { PREDICT_ANALYTICS_VENUES } from './sharedProperties';
import type { PredictFundingServiceDepositStatusReportedEvent } from '../services/PredictFundingService';
import { buildDepositApiStatusProperties } from './fundingEvents';
import { usePredictAnalytics } from './usePredictAnalytics';

type DepositStatusReported =
  PredictFundingServiceDepositStatusReportedEvent['payload'][0];

/**
 * Sends `Predict Deposit` once for each status the Predict API reports for a
 * deposit, whichever screen is open: the service publishes each change once.
 * Mounted app-wide through {@link PredictDepositStatusAnalyticsBridge},
 * outside the Predict navigator, so a deposit that completes after the user
 * left Predict is still counted.
 */
export const usePredictDepositStatusAnalytics = (): void => {
  const { trackEvent } = usePredictAnalytics();

  useEffect(() => {
    const listener = ({ venueId, deposit }: DepositStatusReported) => {
      // Only a venue analytics may name; any other id sends nothing.
      const venue = PREDICT_ANALYTICS_VENUES.find(
        (candidate) => candidate === venueId,
      );
      if (venue === undefined) {
        return;
      }
      trackEvent(MetaMetricsEvents.PREDICT_DEPOSIT, {
        ...buildDepositApiStatusProperties(deposit),
        venue,
      });
    };
    try {
      Engine.controllerMessenger.subscribe(
        'PredictFundingService:depositStatusReported',
        listener,
      );
    } catch {
      return undefined;
    }
    return () => {
      try {
        Engine.controllerMessenger.unsubscribe(
          'PredictFundingService:depositStatusReported',
          listener,
        );
      } catch {
        // Already gone with the Engine.
      }
    };
  }, [trackEvent]);
};

/** Renders nothing; mounted in `Root` inside the query client and Redux
 * providers the shared analytics properties read. */
export const PredictDepositStatusAnalyticsBridge = (): null => {
  usePredictDepositStatusAnalytics();
  return null;
};
