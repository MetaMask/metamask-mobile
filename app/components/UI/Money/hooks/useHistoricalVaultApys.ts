import { useCallback } from 'react';
import type { ApyHistoryResponse } from '@metamask/money-account-api-data-service';
import { useQuery } from '@metamask/react-data-query';
import { useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { useSelector } from 'react-redux';
import { selectMoneyAccountVaultConfig } from '../../../../selectors/featureFlagController/moneyAccount';
import { MoneyAccountApiDataServiceQueryKeys } from '../queryKeys';
import { getMoneyVaultChainId } from '../utils/getMoneyVaultChainId';

export interface UseHistoricalVaultApysOptions {
  enabled?: boolean;
}

export type UseHistoricalVaultApysResult = Omit<
  UseQueryResult<ApyHistoryResponse>,
  'refetch'
> & {
  refresh: () => Promise<void>;
};

/**
 * Fetches historical APYs for the configured Money vault.
 *
 * @param options - Optional query enablement.
 * @returns Query state plus a refresh function that invalidates both caches.
 */
export const useHistoricalVaultApys = ({
  enabled = true,
}: UseHistoricalVaultApysOptions = {}): UseHistoricalVaultApysResult => {
  const vaultConfig = useSelector(selectMoneyAccountVaultConfig);
  const queryClient = useQueryClient();
  const normalizedVaultAddress = vaultConfig?.boringVault?.toLowerCase();
  const chainId = getMoneyVaultChainId(vaultConfig);
  const isEnabled =
    enabled && Boolean(normalizedVaultAddress && chainId !== undefined);

  const queryResult = useQuery<ApyHistoryResponse>({
    queryKey: [
      MoneyAccountApiDataServiceQueryKeys.FETCH_APY_HISTORY,
      {
        chainId: chainId as number,
        vaultAddress: normalizedVaultAddress as string,
      },
    ],
    enabled: isEnabled,
  });

  const refresh = useCallback(async (): Promise<void> => {
    if (!normalizedVaultAddress || chainId === undefined) {
      return;
    }

    await queryClient.invalidateQueries(
      {
        queryKey: [
          MoneyAccountApiDataServiceQueryKeys.FETCH_APY_HISTORY,
          {
            chainId,
            vaultAddress: normalizedVaultAddress,
          },
        ],
      },
      { throwOnError: true },
    );
  }, [chainId, normalizedVaultAddress, queryClient]);

  const { refetch: _refetch, ...queryState } = queryResult;

  return { ...queryState, refresh };
};
