import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';

import {
  recordKalshiOnboardingRead,
  recordKalshiOnboardingStatus,
} from '../accountReadiness';
import type { KalshiActivationApi } from './useKalshiWalletActivation';

export type KalshiActivationStatus =
  | 'idle'
  | 'loading'
  | 'approved'
  | 'active'
  | 'other'
  | 'error';

interface UseKalshiActivationStatusOptions {
  client?: KalshiActivationApi;
  enabled: boolean;
}

export interface KalshiActivationStatusRead {
  status: KalshiActivationStatus;
  refresh: () => void;
}

/**
 * Reads the Kalshi onboarding status whenever Home gains focus. `approved`
 * means the wallet can be registered; `active` means it already is. Each
 * answer, and where the read is, is recorded for Account Readiness. Mount it
 * once: Home owns the read and hands it to the activation card.
 */
export const useKalshiActivationStatus = ({
  client,
  enabled,
}: UseKalshiActivationStatusOptions): KalshiActivationStatusRead => {
  const [status, setStatus] = useState<KalshiActivationStatus>('idle');
  const request = useRef(0);

  const refresh = useCallback(() => {
    const id = ++request.current;
    if (!enabled || !client) {
      recordKalshiOnboardingRead('unavailable');
      setStatus('idle');
      return;
    }
    recordKalshiOnboardingRead('reading');
    // Keep an actionable status while a focus refresh is in flight. Dropping
    // to `loading` unmounts the card (and the activation hook) on every focus,
    // cancelling an in-flight activation and losing its pinned idempotency key.
    setStatus((current) =>
      current === 'approved' || current === 'active' ? current : 'loading',
    );
    client
      .getStatus()
      .then((result) => {
        if (request.current !== id) {
          return;
        }
        // Lets account readiness tell an approved KYC decision apart.
        recordKalshiOnboardingStatus(result.state);
        setStatus(
          result.state === 'approved' || result.state === 'active'
            ? result.state
            : 'other',
        );
      })
      .catch(() => {
        if (request.current === id) {
          recordKalshiOnboardingRead('failed');
          // A failed refresh does not undo the last answer: an approved user
          // keeps the activation card, the entry point to finish setup.
          setStatus((current) =>
            current === 'approved' || current === 'active' ? current : 'error',
          );
        }
      });
  }, [client, enabled]);

  useFocusEffect(
    useCallback(() => {
      refresh();
      return () => {
        request.current += 1;
      };
    }, [refresh]),
  );

  return { status, refresh };
};
