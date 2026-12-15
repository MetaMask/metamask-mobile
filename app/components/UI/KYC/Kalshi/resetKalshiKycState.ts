import Engine from '../../../../core/Engine';
import { KALSHI_KYC_VENDOR } from '../vendors/kalshi';
import { clearKalshiEmailCodeSent } from './kalshiEmailCodeSent';

/**
 * Forgets what this device holds about the user's Kalshi KYC onboarding, so
 * the next visit to Predict starts onboarding from the saved step kyc-api
 * reports. Call it after the user's encrypted identity data is deleted.
 *
 * Leaves the Predict device key and Predict's read of the Kalshi account
 * alone: they describe the Kalshi account, which deleting MetaMask's
 * encrypted copy does not close.
 */
export const resetKalshiKycState = (): void => {
  Engine.context.VendorOnboardingController.reset({
    vendor: KALSHI_KYC_VENDOR.id,
  });
  clearKalshiEmailCodeSent();
};
