import { useCallback, useMemo } from 'react';
import Engine from '../../../../core/Engine';
import { type ToggleTestnetResult } from '@metamask/perps-controller';
import { PerpsConnectionManager } from '../services/PerpsConnectionManager';

/**
 * Hook for network and provider configuration
 * Provides methods for switching networks
 */
export function usePerpsNetworkConfig() {
  const toggleTestnet = useCallback(async (): Promise<ToggleTestnetResult> => {
    const controller = Engine.context.PerpsController;
    return PerpsConnectionManager.runWithContextChangePreparation(() =>
      controller.toggleTestnet(),
    );
  }, []);

  const getCurrentNetwork = useCallback((): 'mainnet' | 'testnet' => {
    const controller = Engine.context.PerpsController;
    return controller.getCurrentNetwork();
  }, []);

  const disconnect = useCallback(async (): Promise<void> => {
    const controller = Engine.context.PerpsController;
    return controller.disconnect();
  }, []);

  return useMemo(
    () => ({
      toggleTestnet,
      getCurrentNetwork,
      disconnect,
    }),
    [toggleTestnet, getCurrentNetwork, disconnect],
  );
}
