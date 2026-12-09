import type { VaultCompositionResponse } from '@metamask/money-account-api-data-service';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { MoneyAccountApiDataServiceQueryKeys } from '../queryKeys';
import useMoneyVaultState, {
  CurrentVaultReadiness,
} from './useMoneyVaultState';

const FIFTEEN_MINUTES_IN_MS = 15 * 60 * 1000;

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
  const { currentVaultAddress, currentVaultChainId, currentVaultReadiness } =
    useMoneyVaultState();
  const normalizedVaultAddress = currentVaultAddress?.toLowerCase();
  const isEnabled =
    enabled &&
    currentVaultReadiness === CurrentVaultReadiness.Ready &&
    Boolean(normalizedVaultAddress && currentVaultChainId !== undefined);

  return useQuery({
    queryKey: [
      MoneyAccountApiDataServiceQueryKeys.FETCH_VAULT_COMPOSITION,
      normalizedVaultAddress as string,
      { chainId: currentVaultChainId as number },
    ],
    enabled: isEnabled,
    staleTime: FIFTEEN_MINUTES_IN_MS,
    retry: false,
  }) as UseQueryResult<VaultCompositionResponse>;
};
