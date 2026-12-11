import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';

import { recordKalshiOnboardingStatus } from '../analytics/accountReadiness';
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

/**
 * Reads the Kalshi onboarding status whenever Home gains focus. `approved`
 * means the wallet can be registered; `active` means it already is.
 */
export const useKalshiActivationStatus = ({
  client,
  enabled,
}: UseKalshiActivationStatusOptions) => {
  const [status, setStatus] = useState<KalshiActivationStatus>('idle');
  const request = useRef(0);

  const refresh = useCallback(() => {
    const id = ++request.current;
    if (!enabled || !client) {
      setStatus('idle');
      return;
    }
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
          setStatus('error');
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
