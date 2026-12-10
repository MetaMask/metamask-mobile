import { useCallback, useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { useFocusEffect } from '@react-navigation/native';
import type { KycStepObject, KycStepStatus } from '@metamask/kyc-controller';
import Engine from '../../../../../../core/Engine';
import { MetaMetricsEvents } from '../../../../../../core/Analytics';
import type { RootState } from '../../../../../../reducers';
import type { KalshiBannerState } from '../../../../KYC/Kalshi/kalshiBannerState';
import { KALSHI_KYC_VENDOR } from '../../../../KYC/vendors/kalshi';
import { usePredictAnalytics } from '../../../analytics';
import {
  claimPredictBannerPrompt,
  getPredictBannerState,
  getPredictKycFlowId,
  getPredictKycResult,
  markPredictKycStarted,
  takePredictKycReturn,
  type PredictAccountSetupStatus,
} from '../../../analytics/accountSetup';

interface KycStepRead {
  step?: KycStepObject | null;
  status?: KycStepStatus | null;
  reasons?: readonly string[] | null;
}

/** The step kyc-api last answered, as the controller holds it. */
const readControllerKalshiStep = (): KycStepRead | undefined =>
  Engine.context.VendorOnboardingController?.state?.vendors?.[
    KALSHI_KYC_VENDOR.id
  ];

/** Reasons as a comparable key: order and repeats do not count as a change. */
const reasonsKey = (reasons?: readonly string[] | null): string =>
  Array.from(new Set(reasons ?? []))
    .sort()
    .join(',');

const selectReduxKalshiStep = (state: RootState): KycStepRead | undefined =>
  state.engine.backgroundState.VendorOnboardingController?.vendors?.[
    KALSHI_KYC_VENDOR.id
  ];

export interface VerificationCardAnalytics {
  /** The user tapped a card that opens the KYC onboarding. */
  trackStarted: () => void;
  /** The user closed the card. */
  trackDismissed: () => void;
}

/**
 * `Predict Account Setup` for the verification card on Predict Home.
 *
 * Each time Home comes into view it waits for the step kyc-api answers, as the
 * card does, so it reports the card the user is about to see rather than the
 * one saved from the last visit. Then:
 * - `returned`, once, when the user is back from the KYC onboarding, with the
 * decision they came back to (`kyc_result`), if any.
 * - `prompted`, once per card state per visit. The same state on a later
 * focus sends nothing; a new state sends a new `prompted`.
 *
 * Every event carries the visit's `kyc_flow_id` and `trigger_action:
 * get_started_banner`. `banner_state` is the card shown, from the same
 * mapping the card renders.
 *
 * @param bannerState - The card state the banner renders.
 * @param isShown - Whether the card is on screen (not closed by the user).
 */
export const useVerificationCardAnalytics = (
  bannerState: KalshiBannerState,
  isShown: boolean,
): VerificationCardAnalytics => {
  const reduxKyc = useSelector(selectReduxKalshiStep);
  const { trackEvent } = usePredictAnalytics({
    component: 'get_started_banner',
  });
  // Whether kyc-api has answered since Home last came into view.
  const [isFresh, setIsFresh] = useState(false);

  const track = useCallback(
    (
      status: PredictAccountSetupStatus,
      properties: Record<string, string | undefined> = {},
    ) => {
      trackEvent(MetaMetricsEvents.PREDICT_ACCOUNT_SETUP, {
        status,
        trigger_action: 'get_started_banner',
        kyc_flow_id: getPredictKycFlowId(),
        ...properties,
      });
    },
    [trackEvent],
  );

  useFocusEffect(
    useCallback(() => {
      let isActive = true;
      const settle = () => {
        if (isActive) {
          setIsFresh(true);
        }
      };
      // Joins the read the card starts on focus; kyc-api is asked once.
      Promise.resolve(
        Engine.context.VendorOnboardingController.refreshStep({
          vendor: KALSHI_KYC_VENDOR.id,
        }),
      ).then(settle, settle);
      return () => {
        isActive = false;
        setIsFresh(false);
      };
    }, []),
  );

  useEffect(() => {
    if (!isFresh) {
      return;
    }
    // Redux mirrors the controller up to a batch later. `account_readiness`
    // is read from Redux when the event is sent, so wait until Redux holds
    // the answer the controller has: the card, its result and the readiness
    // then all come from the same step, status and reasons.
    const latest = readControllerKalshiStep();
    if (
      latest &&
      (latest.step?.id !== reduxKyc?.step?.id ||
        latest.status !== reduxKyc?.status ||
        reasonsKey(latest.reasons) !== reasonsKey(reduxKyc?.reasons))
    ) {
      return;
    }
    const kycReturn = takePredictKycReturn();
    if (kycReturn) {
      track('returned', {
        // The trip's own id, even when the visit ended while the user was away.
        kyc_flow_id: kycReturn.kycFlowId,
        kyc_result: getPredictKycResult(reduxKyc?.step, reduxKyc?.status),
      });
    }
    if (!isShown) {
      return;
    }
    const shownState = getPredictBannerState(
      bannerState,
      reduxKyc?.status,
      reduxKyc?.reasons,
    );
    if (claimPredictBannerPrompt(shownState)) {
      track('prompted', { banner_state: shownState });
    }
  }, [bannerState, isFresh, isShown, reduxKyc, track]);

  return {
    trackStarted: () => {
      const shownState = getPredictBannerState(
        bannerState,
        reduxKyc?.status,
        reduxKyc?.reasons,
      );
      track('started', { banner_state: shownState });
      markPredictKycStarted(shownState, getPredictKycFlowId());
    },
    trackDismissed: () => {
      track('dismissed', {
        banner_state: getPredictBannerState(
          bannerState,
          reduxKyc?.status,
          reduxKyc?.reasons,
        ),
      });
    },
  };
};
