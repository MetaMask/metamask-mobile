import { useCallback } from 'react';
import { useSelector } from 'react-redux';
import { useFocusEffect } from '@react-navigation/native';
import type { KycStepObject, KycStepStatus } from '@metamask/kyc-controller';
import Engine from '../../../../core/Engine';
import Logger from '../../../../util/Logger';
import type { RootState } from '../../../../reducers';
import { KALSHI_KYC_VENDOR } from '../vendors/kalshi';

/**
 * What the Kalshi banner shows, one entry per status it can be in.
 */
export type KalshiBannerState =
  | 'getStarted'
  | 'needMoreInfo'
  | 'stepUp'
  | 'verifying'
  | 'cantVerify'
  | 'verified';

/**
 * Maps where kyc-api says the user is to the banner to show.
 *
 * - No step yet: the entry banner. The user has not given any identity details
 * yet.
 * - Email link, the existing account's second code, phone link, or SumSub for
 * the first time: resume the flow.
 * - Status `retry` on any step but `decision`: Kalshi asks for another
 * identity check. kyc-api can restart the flow at whichever step the vendor
 * dropped, so the step name says nothing about the reason; only the status
 * does. The rule stays total rather than listing steps nobody re-verified.
 * - `decision`: approved is verified, rejected can't verify, anything else is
 * still under review.
 *
 * @param step - The vendor step from the onboarding controller.
 * @param status - The step's status from the onboarding controller.
 * @returns The banner state.
 */
export const getKalshiBannerState = (
  step: KycStepObject | null | undefined,
  status: KycStepStatus | null | undefined,
): KalshiBannerState => {
  if (step != null && status === 'retry' && step.id !== 'decision') {
    return 'stepUp';
  }
  switch (step?.id) {
    case 'kalshi_email_link':
    case 'kalshi_mfa_challenge':
    case 'kalshi_phone_link':
      return 'needMoreInfo';
    case 'sumsub':
      return 'needMoreInfo';
    // kyc-api never sends `error`; it is the client's fallback for a step it
    // does not know. The onboarding screen offers "Check again" for it, so
    // the banner sends the user back in rather than calling them rejected.
    case 'error':
      return 'needMoreInfo';
    case 'decision':
      if (status === 'approved') {
        return 'verified';
      }
      return status === 'rejected' ? 'cantVerify' : 'verifying';
    case 'mfa':
    case 'terms':
    default:
      return 'getStarted';
  }
};

const selectKalshiBannerState = (state: RootState): KalshiBannerState => {
  const vendor =
    state.engine.backgroundState.VendorOnboardingController?.vendors?.[
      KALSHI_KYC_VENDOR.id
    ];
  return getKalshiBannerState(vendor?.step, vendor?.status);
};

/**
 * Asks kyc-api where Kalshi is right now and reports whether the answer is a
 * step-up. A funding screen can be opened long after the last Home focus, so
 * the cached step is not evidence about a refusal that just happened: the
 * caller reads the step at the moment it is refused.
 *
 * A failed read answers `false`. A refusal is not an identity refusal unless
 * kyc-api says so, and the caller falls back to its own error.
 *
 * @returns `true` when the freshly read step is `stepUp`.
 */
export const readKalshiStepUpRequired = async (): Promise<boolean> => {
  const controller = Engine.context.VendorOnboardingController;
  try {
    await controller.refreshStep({ vendor: KALSHI_KYC_VENDOR.id });
  } catch (error) {
    Logger.error(error as Error, {
      tags: { feature: KALSHI_KYC_VENDOR.loggerFeature },
    });
    return false;
  }
  const vendor = controller.state.vendors?.[KALSHI_KYC_VENDOR.id];
  return getKalshiBannerState(vendor?.step, vendor?.status) === 'stepUp';
};

/**
 * The Kalshi banner state for the current screen. Asks kyc-api for the step
 * each time the screen gains focus, so a user who finished on another device,
 * before a reinstall, or in the onboarding flow sees where they really are.
 *
 * @returns The banner state.
 */
export const useKalshiBannerState = (): KalshiBannerState => {
  const bannerState = useSelector(selectKalshiBannerState);

  useFocusEffect(
    useCallback(() => {
      Engine.context.VendorOnboardingController.refreshStep({
        vendor: KALSHI_KYC_VENDOR.id,
      }).catch((error: unknown) => {
        Logger.error(error as Error, {
          tags: { feature: KALSHI_KYC_VENDOR.loggerFeature },
        });
      });
    }, []),
  );

  return bannerState;
};
