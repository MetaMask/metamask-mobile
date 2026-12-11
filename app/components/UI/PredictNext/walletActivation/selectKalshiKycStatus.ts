import type { KycStepStatus } from '@metamask/kyc-controller';
import type { RootState } from '../../../../reducers';
import { KALSHI_KYC_VENDOR } from '../../KYC/vendors/kalshi';

/**
 * The Kalshi KYC status kyc-api last answered, as Redux mirrors it from
 * `VendorOnboardingController`. The controller keeps it fresh on its own
 * while a decision is open, so Predict never needs to read kyc-api for it.
 *
 * @param state - The root state.
 * @returns The status, or nullish before kyc-api has answered.
 */
export const selectKalshiKycStatus = (
  state: RootState,
): KycStepStatus | null | undefined =>
  state.engine.backgroundState.VendorOnboardingController?.vendors?.[
    KALSHI_KYC_VENDOR.id
  ]?.status;
