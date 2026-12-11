import type { ApyHistoryResponse } from '@metamask/money-account-api-data-service';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { MoneyAccountApiDataServiceQueryKeys } from '../queryKeys';
import useMoneyVaultState, {
  CurrentVaultReadiness,
} from './useMoneyVaultState';

const FIFTEEN_MINUTES_IN_MS = 15 * 60 * 1000;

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
  const { currentVaultAddress, currentVaultChainId, currentVaultReadiness } =
    useMoneyVaultState();
  const normalizedVaultAddress = currentVaultAddress?.toLowerCase();
  const isEnabled =
    enabled &&
    currentVaultReadiness === CurrentVaultReadiness.Ready &&
    Boolean(normalizedVaultAddress && currentVaultChainId !== undefined);

  return useQuery({
    queryKey: [
      MoneyAccountApiDataServiceQueryKeys.FETCH_APY_HISTORY,
      {
        chainId: currentVaultChainId as number,
        vaultAddress: normalizedVaultAddress as string,
      },
    ],
    enabled: isEnabled,
    staleTime: FIFTEEN_MINUTES_IN_MS,
    retry: false,
  }) as UseQueryResult<ApyHistoryResponse>;
};
