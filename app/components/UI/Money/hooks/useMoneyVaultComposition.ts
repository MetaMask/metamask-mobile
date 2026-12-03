import type { VaultCompositionResponse } from '@metamask/money-account-api-data-service';
import { useQuery } from '@metamask/react-data-query';
import type { UseQueryResult } from '@tanstack/react-query';
import { useSelector } from 'react-redux';
import { selectMoneyAccountVaultConfig } from '../../../../selectors/featureFlagController/moneyAccount';
import { MoneyAccountApiDataServiceQueryKeys } from '../queryKeys';
import { getMoneyVaultChainId } from '../utils/getMoneyVaultChainId';

export interface UseMoneyVaultCompositionOptions {
  enabled?: boolean;
}

/**
 * Fetches the latest published composition snapshot for a Money vault.
 *
 * @param options - Vault variant and optional query enablement.
 * @returns The TanStack Query result for vault composition.
 */
export const useMoneyVaultComposition = ({
  enabled = true,
}: UseMoneyVaultCompositionOptions = {}): UseQueryResult<VaultCompositionResponse> => {
  const vaultConfig = useSelector(selectMoneyAccountVaultConfig);
  const normalizedVaultAddress = vaultConfig?.boringVault?.toLowerCase();
  const chainId = getMoneyVaultChainId(vaultConfig);
  const isEnabled =
    enabled && Boolean(normalizedVaultAddress && chainId !== undefined);

  return useQuery({
    queryKey: [
      MoneyAccountApiDataServiceQueryKeys.FETCH_VAULT_COMPOSITION,
      normalizedVaultAddress as string,
      { chainId: chainId as number },
    ],
    enabled: isEnabled,
  }) as UseQueryResult<VaultCompositionResponse>;
};
