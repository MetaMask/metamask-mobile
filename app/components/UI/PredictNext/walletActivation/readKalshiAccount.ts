import { createKalshiActivationClient } from './createKalshiActivationClient';
import {
  ACTIVATION_STATUS_READ_TIMEOUT_MS,
  readStatusWithDeadline,
} from './useKalshiActivationStatus';

/** Wallet Home needs only account existence, not the activation flow or its poll. */
export const readKalshiAccount = async (
  signal: AbortSignal,
): Promise<boolean> => {
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal.addEventListener('abort', abort);
  try {
    const { state } = await readStatusWithDeadline(
      createKalshiActivationClient(),
      controller,
      ACTIVATION_STATUS_READ_TIMEOUT_MS,
    );
    if (state === 'inconsistent') {
      throw new Error('Kalshi account status inconclusive');
    }
    return state === 'active';
  } finally {
    signal.removeEventListener('abort', abort);
  }
};
