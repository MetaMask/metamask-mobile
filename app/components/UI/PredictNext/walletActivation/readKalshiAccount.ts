import type { KalshiOnboardingState } from '../contracts/v1/onboarding';
import { createKalshiActivationClient } from './createKalshiActivationClient';
import {
  ACTIVATION_STATUS_READ_TIMEOUT_MS,
  readStatusWithDeadline,
} from './useKalshiActivationStatus';

/** Wallet Home needs the onboarding state, not the activation flow or its poll. */
export const readKalshiAccount = async (
  signal: AbortSignal,
): Promise<KalshiOnboardingState> => {
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal.addEventListener('abort', abort);
  try {
    const { state } = await readStatusWithDeadline(
      createKalshiActivationClient(),
      controller,
      ACTIVATION_STATUS_READ_TIMEOUT_MS,
    );
    return state;
  } finally {
    signal.removeEventListener('abort', abort);
  }
};
