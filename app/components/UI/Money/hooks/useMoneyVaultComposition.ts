import { useCallback } from 'react';
import type { VaultCompositionResponse } from '@metamask/money-account-api-data-service';
import { useQuery } from '@metamask/react-data-query';
import { useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { useSelector } from 'react-redux';
import { selectMoneyAccountVaultConfig } from '../../../../selectors/featureFlagController/moneyAccount';
import { MoneyAccountApiDataServiceQueryKeys } from '../queryKeys';
import { getMoneyVaultChainId } from '../utils/getMoneyVaultChainId';

export interface UseMoneyVaultCompositionOptions {
  enabled?: boolean;
}

export type UseMoneyVaultCompositionResult = Omit<
  UseQueryResult<VaultCompositionResponse>,
  'refetch'
> & {
  refresh: () => Promise<void>;
};

/**
 * Fetches the latest published composition snapshot for a Money vault.
 *
 * @param options - Vault variant and optional query enablement.
 * @returns Query state plus a refresh function that invalidates both caches.
 */
export const useMoneyVaultComposition = ({
  enabled = true,
}: UseMoneyVaultCompositionOptions = {}): UseMoneyVaultCompositionResult => {
  const vaultConfig = useSelector(selectMoneyAccountVaultConfig);
  const queryClient = useQueryClient();
  const normalizedVaultAddress = vaultConfig?.boringVault?.toLowerCase();
  const chainId = getMoneyVaultChainId(vaultConfig);
  const isEnabled =
    enabled && Boolean(normalizedVaultAddress && chainId !== undefined);

  const queryResult = useQuery<VaultCompositionResponse>({
    queryKey: [
      MoneyAccountApiDataServiceQueryKeys.FETCH_VAULT_COMPOSITION,
      normalizedVaultAddress as string,
      { chainId: chainId as number },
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
          MoneyAccountApiDataServiceQueryKeys.FETCH_VAULT_COMPOSITION,
          normalizedVaultAddress,
          { chainId },
        ],
      },
      { throwOnError: true },
    );
  }, [chainId, normalizedVaultAddress, queryClient]);

  const { refetch: _refetch, ...queryState } = queryResult;

  return { ...queryState, refresh };
};
