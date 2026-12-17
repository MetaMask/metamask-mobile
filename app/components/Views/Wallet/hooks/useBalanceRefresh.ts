import { useCallback, useState } from 'react';
import { useSelector } from 'react-redux';
import Engine from '../../../../core/Engine';
import Logger from '../../../../util/Logger';
import { useNetworkEnablement } from '../../../hooks/useNetworkEnablement/useNetworkEnablement';
import { selectUseNftDetection } from '../../../../selectors/preferencesController';

const REFRESH_TIMEOUT_MS = 5000;
const REFRESH_TIMEOUT_ERROR_MESSAGE = 'Balance refresh timed out';

const isRefreshTimeoutError = (error: unknown): error is Error =>
  error instanceof Error && error.message === REFRESH_TIMEOUT_ERROR_MESSAGE;

const awaitTasksWithTimeout = async (
  tasks: Promise<unknown>[],
): Promise<void> => {
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      Promise.allSettled(tasks),
      new Promise((_, reject) => {
        timeoutId = setTimeout(
          () => reject(new Error(REFRESH_TIMEOUT_ERROR_MESSAGE)),
          REFRESH_TIMEOUT_MS,
        );
      }),
    ]);
  } finally {
    if (timeoutId !== undefined) {
      clearTimeout(timeoutId);
    }
  }
};

/**
 * Hook to manage non-fungible refresh for the Wallet screen (NFT detection).
 * Fungible balances are refreshed by `TokensSection`.
 * @returns Object containing:
 * - refreshBalance: Function to refresh balance without managing loading state
 * - handleRefresh: Function to refresh balance with loading state management
 * - refreshing: Boolean indicating if a refresh is in progress.
 */
export const useBalanceRefresh = () => {
  const [refreshing, setRefreshing] = useState(false);
  const { popularEvmNetworks: evmChainIds } = useNetworkEnablement();

  const isNftDetectionEnabled = useSelector(selectUseNftDetection);

  const refreshBalance = useCallback(async () => {
    const { NftDetectionController } = Engine.context;

    try {
      // Fungible balances are force-refreshed once per pull-to-refresh by
      // `TokensSection` (via `useRefreshTokens`), so they are not fetched here.
      const refreshTasks: Promise<unknown>[] = [];

      if (isNftDetectionEnabled) {
        refreshTasks.push(
          NftDetectionController.detectNfts(evmChainIds, {
            firstPageOnly: true,
          }),
        );
      }

      if (refreshTasks.length === 0) {
        return;
      }

      await awaitTasksWithTimeout(refreshTasks);
    } catch (error) {
      if (isRefreshTimeoutError(error)) {
        Logger.log(REFRESH_TIMEOUT_ERROR_MESSAGE);
        return;
      }

      Logger.error(error as Error, 'Error refreshing balance');
    }
  }, [evmChainIds, isNftDetectionEnabled]);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    await refreshBalance();
    setRefreshing(false);
  }, [refreshBalance]);

  return {
    refreshBalance,
    handleRefresh,
    refreshing,
  };
};
