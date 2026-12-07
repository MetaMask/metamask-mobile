import type { ApyHistoryResponse } from '@metamask/money-account-api-data-service';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { useSelector } from 'react-redux';
import { selectMoneyAccountVaultConfig } from '../../../../selectors/featureFlagController/moneyAccount';
import { MoneyAccountApiDataServiceQueryKeys } from '../queryKeys';
import { getMoneyVaultChainId } from '../utils/getMoneyVaultChainId';

const FIVE_MINUTES_IN_MS = 5 * 60 * 1000;

export interface UseHistoricalVaultApysOptions {
  enabled?: boolean;
}

/**
 * Fetches historical APYs for the configured Money vault.
 *
 * @param options - Optional query enablement.
 * @returns The TanStack Query result for vault APY history.
 */
export const useHistoricalVaultApys = ({
  enabled = true,
}: UseHistoricalVaultApysOptions = {}): UseQueryResult<ApyHistoryResponse> => {
  const vaultConfig = useSelector(selectMoneyAccountVaultConfig);
  const normalizedVaultAddress = vaultConfig?.boringVault?.toLowerCase();
  const chainId = getMoneyVaultChainId(vaultConfig);
  const isEnabled =
    enabled && Boolean(normalizedVaultAddress && chainId !== undefined);

  return useQuery({
    queryKey: [
      MoneyAccountApiDataServiceQueryKeys.FETCH_APY_HISTORY,
      {
        chainId: chainId as number,
        vaultAddress: normalizedVaultAddress as string,
      },
    ],
    enabled: isEnabled,
    staleTime: FIVE_MINUTES_IN_MS,
    retry: false,
  }) as UseQueryResult<ApyHistoryResponse>;
};
