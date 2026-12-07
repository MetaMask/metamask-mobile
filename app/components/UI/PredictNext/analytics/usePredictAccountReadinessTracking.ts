import { useEffect, useSyncExternalStore } from 'react';
import { useSelector } from 'react-redux';
import { MetaMetricsEvents } from '../../../../core/Analytics';
import type { RootState } from '../../../../reducers';
import { KALSHI_KYC_VENDOR } from '../../KYC/vendors/kalshi';
import type { PredictConfiguredVenue } from '../implementation/types';
import {
  getKalshiAccountReadiness,
  getKalshiOnboardingStateFromKyc,
  getRecordedKalshiOnboardingStatus,
  subscribeToKalshiOnboardingStatus,
} from './accountReadiness';
import {
  getKalshiReadinessReason,
  readLastPredictAccountReadiness,
  writeLastPredictAccountReadiness,
} from './accountReadinessChange';
import { usePredictAnalytics } from './usePredictAnalytics';

const selectKalshiKyc = (state: RootState) =>
  state.engine.backgroundState.VendorOnboardingController?.vendors?.[
    KALSHI_KYC_VENDOR.id
  ];

/**
 * Sends `Predict Account Readiness Changed` once each time the Kalshi
 * account's readiness to trade changes, while Predict is open. The last
 * readiness reported is stored, so a change made while Predict was closed is
 * sent on the next open, and the first readiness ever seen is only stored.
 *
 * Readiness the app cannot tell yet (`unknown` before any read) is not a
 * change: an approved KYC reads as `unknown` until Predict's onboarding read
 * answers, and reporting it would send a false drop on every open.
 *
 * @param venue - The Venue of the PredictNext branch. Only Kalshi is tracked;
 * Polymarket readiness is the legacy stack's.
 */
export const usePredictAccountReadinessTracking = (
  venue: PredictConfiguredVenue,
): void => {
  const isTracked = venue === 'kalshi';
  const kyc = useSelector(selectKalshiKyc);
  const onboardingStatus = useSyncExternalStore(
    subscribeToKalshiOnboardingStatus,
    getRecordedKalshiOnboardingStatus,
    getRecordedKalshiOnboardingStatus,
  );
  const { trackEvent } = usePredictAnalytics();

  const step = kyc?.step;
  const status = kyc?.status;
  const onboardingState = getKalshiOnboardingStateFromKyc(
    step,
    status,
    onboardingStatus,
  );
  const readiness = getKalshiAccountReadiness(onboardingState);

  useEffect(() => {
    if (!isTracked || onboardingState === undefined) {
      return;
    }
    const previous = readLastPredictAccountReadiness(venue);
    if (previous === readiness) {
      return;
    }
    writeLastPredictAccountReadiness(venue, readiness);
    if (previous === undefined) {
      return;
    }
    trackEvent(MetaMetricsEvents.PREDICT_ACCOUNT_READINESS_CHANGED, {
      venue,
      previous_readiness: previous,
      new_readiness: readiness,
      readiness_reason: getKalshiReadinessReason({
        step,
        status,
        onboardingState,
        previous,
      }),
      venue_onboarding_state: onboardingState,
    });
  }, [isTracked, onboardingState, readiness, status, step, trackEvent, venue]);
};
