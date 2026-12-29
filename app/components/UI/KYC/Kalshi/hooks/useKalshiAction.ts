import { useCallback, useState } from 'react';
import { KycApiError } from '@metamask/kyc-controller';
import { getMfaErrorCode } from '@metamask/profile-sync-controller/sdk';
import { strings } from '../../../../../../locales/i18n';
import { describeKalshiError, isStepStale } from '../kalshiErrors';
import {
  flushKalshiState,
  logKalshiError,
  refreshKalshiStep,
} from '../kalshiFlow';

/**
 * The text to show for a failed Kalshi action. A recognized Kalshi code gets
 * its own copy. Any other kyc-api failure gets the generic message, because its
 * text carries the request URL and session id. Other errors show their message,
 * which is copy the app wrote or a message the runtime raised.
 *
 * @param error - The failure.
 * @returns The message to show.
 */
export const errorMessage = (error: unknown): string => {
  const kalshiMessage = describeKalshiError(error);
  if (kalshiMessage) {
    return kalshiMessage;
  }
  if (error instanceof KycApiError) {
    return strings('kyc.kalshi_onboarding.generic_error');
  }
  if (error instanceof Error && error.message) {
    const { status, code } = error as Error & {
      status?: number;
      code?: string;
    };
    return [error.message, code, status].filter(Boolean).join(' · ');
  }
  return strings('kyc.kalshi_onboarding.generic_error');
};

export interface KalshiAction {
  /** Runs a controller action. Failures show on the page, not to the caller. */
  run: (action: () => Promise<unknown>) => void;
  busy: boolean;
  error?: string;
}

/**
 * Runs a page's controller actions. Every action saves the step it ended on,
 * so nothing is read after one. The saved step is flushed to Redux before the
 * page stops being busy, so the router shows the next page in the same render.
 *
 * @returns The runner, whether an action is running, and its error.
 */
export const useKalshiAction = (): KalshiAction => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const run = useCallback((action: () => Promise<unknown>) => {
    void (async () => {
      setBusy(true);
      setError(undefined);
      try {
        await action();
        flushKalshiState();
      } catch (caught) {
        if (getMfaErrorCode(caught) === 'flow_cancelled') {
          return;
        }
        logKalshiError(caught);
        if (isStepStale(caught)) {
          await refreshKalshiStep();
          return;
        }
        setError(errorMessage(caught));
      } finally {
        setBusy(false);
      }
    })();
  }, []);

  return { run, busy, error };
};
