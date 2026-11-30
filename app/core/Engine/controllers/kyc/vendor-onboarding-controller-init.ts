import {
  VendorOnboardingController,
  type VendorOnboardingControllerMessenger,
} from '@metamask/kyc-controller';
import type { MessengerClientInitFunction } from '../../types';
import { createKalshiVendorRequestSigner } from '../../../../components/UI/KYC/Kalshi/kalshiVendorRequestSigner';

/**
 * Initialize the VendorOnboardingController.
 *
 * The controller follows the onboarding step kyc-api decides for a vendor and
 * keeps only that step and the session id. The signer for Kalshi calls the
 * relay forwards is injected. The signer does not send those calls.
 *
 * @param request - The request object.
 * @param request.controllerMessenger - The messenger for the controller.
 * @param request.persistedState - Persisted state to hydrate from.
 * @returns The initialized VendorOnboardingController.
 */
export const vendorOnboardingControllerInit: MessengerClientInitFunction<
  VendorOnboardingController,
  VendorOnboardingControllerMessenger
> = ({ controllerMessenger, persistedState }) => {
  const controller = new VendorOnboardingController({
    messenger: controllerMessenger,
    state: persistedState.VendorOnboardingController,
    kalshiRequestSigner: createKalshiVendorRequestSigner(),
  });

  return { controller };
};
