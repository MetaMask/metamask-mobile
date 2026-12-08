import { useCallback } from 'react';
import { useSelector } from 'react-redux';
import { useFocusEffect } from '@react-navigation/native';
import type { KycStepStatus } from '@metamask/kyc-controller';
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
 * Maps the status kyc-api reports to the banner to show. The step does not
 * matter here: only the status decides.
 *
 * - No status yet (`null` or unset): no session has been started, so the
 * entry banner.
 * - `none`: a session has started and the user has not finished it, so resume.
 * - `retry`: Kalshi asks for another identity check.
 * - `pending`: the review is under way.
 * - `approved`: verified.
 * - `rejected`: Kalshi can't verify the user.
 *
 * @param status - The status from the onboarding controller.
 * @returns The banner state.
 */
export const getKalshiBannerState = (
  status: KycStepStatus | null | undefined,
): KalshiBannerState => {
  switch (status) {
    case 'none':
      return 'needMoreInfo';
    case 'retry':
      return 'stepUp';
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
  return getKalshiBannerState(vendor?.status);
};

/**
 * The Kalshi banner state for the current screen. Asks kyc-api for the status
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
