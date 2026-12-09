import { useEffect, useRef } from 'react';
import { useRefreshTokens } from '../../../Tokens/hooks/useRefreshTokens';

interface UseWalletHomeOnboardingBalanceRefreshEffectParams {
  enabled: boolean;
}

export function useWalletHomeOnboardingBalanceRefreshEffect({
  enabled,
}: UseWalletHomeOnboardingBalanceRefreshEffectParams): void {
  const { refresh } = useRefreshTokens();
  const refreshRequestedRef = useRef(false);

  useEffect(() => {
    if (!enabled || refreshRequestedRef.current) {
      return;
    }

    refreshRequestedRef.current = true;
    void refresh();
  }, [enabled, refresh]);
}
