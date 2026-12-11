import { useCallback } from 'react';
import { useSelector } from 'react-redux';
import { useFocusEffect } from '@react-navigation/native';
import type { KycStepStatus } from '@metamask/kyc-controller';
import Engine from '../../../../core/Engine';
import Logger from '../../../../util/Logger';
import type { RootState } from '../../../../reducers';
import { KALSHI_KYC_VENDOR } from '../vendors/kalshi';
import { planKalshiRetry, type KalshiRetryScreen } from './kalshiRetryPlan';

/**
 * What the Kalshi banner shows: one entry per status, and for `retry` one per
 * retry screen, plus the step-up.
 */
export type KalshiBannerState =
  | 'getStarted'
  | 'needMoreInfo'
  | 'retryStepUp'
  | 'retryIdentity'
  | 'retrySelfie'
  | 'retryDetails'
  | 'retryGeneric'
  | 'retryList'
  | 'verifying'
  | 'cantVerify'
  | 'verified';

const RETRY_BANNER_STATE: Record<KalshiRetryScreen, KalshiBannerState> = {
  identity: 'retryIdentity',
  selfie: 'retrySelfie',
  details: 'retryDetails',
  generic: 'retryGeneric',
  list: 'retryList',
};

/**
 * Maps the status (and retry reasons) kyc-api reports to the banner to show.
 * The step does not matter here: only the status and reasons decide.
 *
 * - No status yet (`null` or unset): no session has been started, so the
 * entry banner.
 * - `none`: a session has started and the user has not finished it, so resume.
 * - `retry`: Kalshi asks for another identity check. A step-up (an approved
 * user re-checked) has its own banner, since the tap first confirms it's the
 * user; any other retry names the retry screen (see `planKalshiRetry`).
 * - `pending`: the review is under way.
 * - `approved`: verified.
 * - `rejected`: Kalshi can't verify the user (final, never names the reason).
 *
 * @param status - The status from the onboarding controller.
 * @param reasons - Retry or failure reasons from the onboarding controller.
 * @returns The banner state.
 */
export const getKalshiBannerState = (
  status: KycStepStatus | null | undefined,
  reasons?: readonly string[] | null,
): KalshiBannerState => {
  switch (status) {
    case 'none':
      return 'needMoreInfo';
    case 'retry': {
      const plan = planKalshiRetry(reasons);
      return plan.isStepUp ? 'retryStepUp' : RETRY_BANNER_STATE[plan.screen];
    }
    case 'pending':
      return 'verifying';
    case 'approved':
      return 'verified';
    case 'rejected':
      return 'cantVerify';
    default:
      return 'getStarted';
  }
};

const selectKalshiBannerState = (state: RootState): KalshiBannerState => {
  const vendor =
    state.engine.backgroundState.VendorOnboardingController?.vendors?.[
      KALSHI_KYC_VENDOR.id
    ];
  return getKalshiBannerState(vendor?.status, vendor?.reasons);
};

/**
 * Whether the vendor status and reasons represent a step-up: a `retry` whose
 * reasons include `edd_required`.
 */
export const isKalshiStepUp = (
  status: KycStepStatus | null | undefined,
  reasons?: readonly string[] | null,
): boolean => status === 'retry' && planKalshiRetry(reasons).isStepUp;

/**
 * Asks kyc-api where Kalshi is right now and reports whether the answer is a
 * step-up. A funding screen can be opened long after the last Home focus, so
 * the cached step is not evidence about a refusal that just happened: the
 * caller reads the step at the moment it is refused.
 *
 * A failed read answers `false`. A refusal is not an identity refusal unless
 * kyc-api says so, and the caller falls back to its own error.
 *
 * @returns `true` when the freshly read vendor status and reasons represent a step-up.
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
  return isKalshiStepUp(vendor?.status, vendor?.reasons);
};

/**
 * The Kalshi banner state for the current screen. Asks kyc-api for the step
 * each time the screen gains focus, so a user who finished on another device,
 * before a reinstall, or in the onboarding flow sees where they really are.
 *
 * @returns The banner state.
 */
export const useKalshiBannerState = (): KalshiBannerState => {
  const banner = useSelector(selectKalshiBannerState);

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

  return banner;
};
