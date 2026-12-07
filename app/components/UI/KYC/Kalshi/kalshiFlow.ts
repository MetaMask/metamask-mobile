import type { OnboardingVendorState } from '@metamask/kyc-controller';
import Engine from '../../../../core/Engine';
import Logger from '../../../../util/Logger';
import type { RootState } from '../../../../reducers';
import { KALSHI_KYC_VENDOR } from '../vendors/kalshi';

export const KALSHI_VENDOR = KALSHI_KYC_VENDOR.id;

export const selectKalshiFlow = (
  state: RootState,
): OnboardingVendorState | undefined =>
  state.engine.backgroundState.VendorOnboardingController?.vendors?.[
    KALSHI_VENDOR
  ];

export const logKalshiError = (error: unknown): void => {
  Logger.error(error as Error, {
    tags: { feature: KALSHI_KYC_VENDOR.loggerFeature },
  });
};

/**
 * Asks kyc-api for the step when a screen opens. A failure is logged and the
 * saved step stays on screen. An open decision keeps reading on its own.
 *
 * @returns Whether the read resolved. Never throws.
 */
export const refreshKalshiStep = async (): Promise<boolean> => {
  try {
    await Engine.context.VendorOnboardingController.refreshStep({
      vendor: KALSHI_VENDOR,
    });
    return true;
  } catch (error) {
    logKalshiError(error);
    return false;
  }
};
