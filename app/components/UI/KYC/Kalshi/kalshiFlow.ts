import type {
  KycStepObject,
  OnboardingVendorState,
} from '@metamask/kyc-controller';
import Engine from '../../../../core/Engine';
import EngineService from '../../../../core/EngineService';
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
 * Hands the step the controller just saved to Redux now. Controller state
 * reaches Redux in 250 ms batches, and until it does the router still shows
 * the page that finished, with its buttons back on. Call it once an action
 * has saved its step and before the page stops showing it is busy. A failed
 * flush is logged and never fails the action: the batch delivers the step
 * a moment later.
 */
export const flushKalshiState = (): void => {
  try {
    EngineService.flushState();
  } catch (error) {
    logKalshiError(error);
  }
};

/**
 * Asks kyc-api for the step. The read saves the step, so a step that moved
 * on routes away on its own, as soon as the read is flushed to Redux. A failure is logged and the saved step stays on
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
    const step = await Engine.context.VendorOnboardingController.refreshStep({
      vendor: KALSHI_VENDOR,
    });
    flushKalshiState();
    return step;
  } catch (error) {
    logKalshiError(error);
    return undefined;
  }
};
