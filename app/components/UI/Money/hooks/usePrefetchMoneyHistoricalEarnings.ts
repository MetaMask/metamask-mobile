import { useEffect } from 'react';
import { useSelector } from 'react-redux';
import { useQueryClient } from '@tanstack/react-query';
import { selectMoneyAccountVaultConfig } from '../../../../selectors/featureFlagController/moneyAccount';
import { selectPrimaryMoneyAccount } from '../../../../selectors/moneyAccountController';
import { useNetworkTierState } from '../../../../hooks/useNetworkTier';
import Logger from '../../../../util/Logger';
import { getMoneyVaultChainId } from '../utils/getMoneyVaultChainId';
import { getMoneyHistoricalEarningsQueryKey } from './useMoneyHistoricalEarnings';

interface UsePrefetchMoneyHistoricalEarningsOptions {
  enabled: boolean;
}

/**
 * Warms historical earnings without subscribing Money Home to query updates.
 */
export const usePrefetchMoneyHistoricalEarnings = ({
  enabled,
}: UsePrefetchMoneyHistoricalEarningsOptions): void => {
  const primaryMoneyAccount = useSelector(selectPrimaryMoneyAccount);
  const vaultConfig = useSelector(selectMoneyAccountVaultConfig);
  const queryClient = useQueryClient();
  const { tier: networkTier, isResolved: networkIsResolved } =
    useNetworkTierState();
  const normalizedAddress = primaryMoneyAccount?.address?.toLowerCase();
  const chainId = getMoneyVaultChainId(vaultConfig);

  useEffect(() => {
    if (
      !enabled ||
      !networkIsResolved ||
      networkTier === 'NONE' ||
      networkTier === 'SLOW_CELLULAR' ||
      !normalizedAddress ||
      chainId === undefined
    ) {
      return;
    }

    queryClient
      .query({
        queryKey: getMoneyHistoricalEarningsQueryKey(
          normalizedAddress,
          chainId,
        ),
      })
      .catch((error: unknown) => {
        Logger.error(
          error instanceof Error ? error : new Error(String(error)),
          '[usePrefetchMoneyHistoricalEarnings] Failed to prefetch historical earnings',
        );
      });
  }, [
    chainId,
    enabled,
    networkIsResolved,
    networkTier,
    normalizedAddress,
    queryClient,
  ]);
};

export default usePrefetchMoneyHistoricalEarnings;
