import { useCallback, useEffect, useState } from 'react';
import { useStore } from 'react-redux';
import { useFocusEffect } from '@react-navigation/native';
import type { KycStep, KycStepStatus } from '@metamask/kyc-controller';
import Engine from '../../../../../../core/Engine';
import { MetaMetricsEvents } from '../../../../../../core/Analytics';
import type { RootState } from '../../../../../../reducers';
import {
  getKalshiBannerState,
  type KalshiBannerState,
} from '../../../../KYC/Kalshi/kalshiBannerState';
import { KALSHI_KYC_VENDOR } from '../../../../KYC/vendors/kalshi';
import { usePredictAnalytics } from '../../../analytics';
import {
  claimPredictBannerPrompt,
  getPredictKycFlowId,
  getPredictKycResult,
  markPredictKycStarted,
  PREDICT_BANNER_STATE,
  takePredictKycReturn,
  type PredictAccountSetupStatus,
} from '../../../analytics/accountSetup';

interface KycStepRead {
  step?: KycStep | null;
  status?: KycStepStatus | null;
}

/**
 * The step kyc-api last answered. The controller holds it before Redux does
 * (Redux updates are batched), so it is read there first.
 */
const readKalshiStep = (state: RootState): KycStepRead | undefined =>
  Engine.context.VendorOnboardingController?.state?.vendors?.[
    KALSHI_KYC_VENDOR.id
  ] ??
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
  const store = useStore<RootState>();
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
        if (!isActive) {
          return;
        }
        if (takePredictKycReturn()) {
          const kyc = readKalshiStep(store.getState());
          track('returned', {
            kyc_result: getPredictKycResult(kyc?.step, kyc?.status),
          });
        }
        setIsFresh(true);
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
    }, [store, track]),
  );

  useEffect(() => {
    if (!isFresh || !isShown) {
      return;
    }
    // The card Redux is about to render, when the controller already holds
    // a newer answer; otherwise the one rendered.
    const kyc = readKalshiStep(store.getState());
    const shownState =
      PREDICT_BANNER_STATE[
        kyc ? getKalshiBannerState(kyc.step, kyc.status) : bannerState
      ];
    if (claimPredictBannerPrompt(shownState)) {
      track('prompted', { banner_state: shownState });
    }
  }, [bannerState, isFresh, isShown, store, track]);

  return {
    trackStarted: () => {
      const shownState = PREDICT_BANNER_STATE[bannerState];
      track('started', { banner_state: shownState });
      markPredictKycStarted(shownState);
    },
    trackDismissed: () => {
      track('dismissed', { banner_state: PREDICT_BANNER_STATE[bannerState] });
    },
  };
};
