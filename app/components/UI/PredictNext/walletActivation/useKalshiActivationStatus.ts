import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';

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
    setStatus('loading');
    client
      .getStatus()
      .then((result) => {
        if (request.current !== id) {
          return;
        }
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
