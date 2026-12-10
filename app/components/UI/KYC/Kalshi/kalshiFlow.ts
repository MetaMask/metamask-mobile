import type {
  KycStepObject,
  OnboardingVendorState,
} from '@metamask/kyc-controller';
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
 * Asks kyc-api for the step. The read saves the step, so a step that moved
 * on routes away on its own. A failure is logged and the saved step stays on
 * screen. An open decision keeps reading on its own.
 *
 * KalshiOnboarding reads once when it opens. A step page reads again only
 * when a call says its step is stale, or when it can't tell where a call
 * left the session.
 *
 * @returns The step read, or `undefined` when the read failed.
 */
export const refreshKalshiStep = async (): Promise<
  KycStepObject | undefined
> => {
  try {
    return await Engine.context.VendorOnboardingController.refreshStep({
      vendor: KALSHI_VENDOR,
    });
  } catch (error) {
    logKalshiError(error);
    return undefined;
  }
};
