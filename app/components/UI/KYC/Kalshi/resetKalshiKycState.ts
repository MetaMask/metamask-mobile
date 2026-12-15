import Engine from '../../../../core/Engine';
import { clearRecordedKalshiOnboardingStatus } from '../../PredictNext';
import { KALSHI_KYC_VENDOR } from '../vendors/kalshi';
import { clearKalshiEmailCodeSent } from './kalshiEmailCodeSent';

/**
 * Forgets everything this device holds about the user's Kalshi KYC, so the
 * next visit to Predict starts onboarding from the beginning. Call it after
 * the user's encrypted identity data is deleted, when the saved step and
 * status no longer match anything MetaMask stores.
 *
 * Leaves the Predict device key alone: it signs for the Kalshi account the
 * user still holds, and a later onboarding links that account again.
 */
export const resetKalshiKycState = (): void => {
  Engine.context.VendorOnboardingController.reset({
    vendor: KALSHI_KYC_VENDOR.id,
  });
  clearKalshiEmailCodeSent();
  clearRecordedKalshiOnboardingStatus();
};
