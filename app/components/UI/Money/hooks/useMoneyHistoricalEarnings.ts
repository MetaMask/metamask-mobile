import { useCallback } from 'react';
import { useSelector } from 'react-redux';
import type { InterestHistoryResponse } from '@metamask/money-account-api-data-service';
import { useQuery } from '@metamask/react-data-query';
import { useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { selectMoneyAccountVaultConfig } from '../../../../selectors/featureFlagController/moneyAccount';
import { selectPrimaryMoneyAccount } from '../../../../selectors/moneyAccountController';
import { MoneyAccountApiDataServiceQueryKeys } from '../queryKeys';
import { getMoneyVaultChainId } from '../utils/getMoneyVaultChainId';

export interface UseMoneyHistoricalEarningsOptions {
  enabled?: boolean;
}

/**
 * Query state without `refetch`, which callers must not use directly because it
 * bypasses only the UI cache and still serves service-side cached data. Use
 * the co-returned `refresh` instead.
 */
export type UseMoneyHistoricalEarningsResult = Omit<
  UseQueryResult<InterestHistoryResponse>,
  'refetch'
> & {
  refresh: () => Promise<void>;
};

export const getMoneyHistoricalEarningsQueryKey = (
  normalizedAddress: string,
  chainId: number,
) =>
  [
    MoneyAccountApiDataServiceQueryKeys.FETCH_INTEREST_HISTORY,
    normalizedAddress,
    { chainId },
  ] as const;

/**
 * Fetches historical earnings for the primary Money account.
 *
 * @returns Query state (without `refetch`) plus a `refresh` function that
 * invalidates both the service-side and UI-side caches before refetching.
 * Use `refresh` for user-initiated retries so the service-side cache is
 * bypassed.
 */
export const useMoneyHistoricalEarnings = ({
  enabled = true,
}: UseMoneyHistoricalEarningsOptions = {}): UseMoneyHistoricalEarningsResult => {
  const primaryMoneyAccount = useSelector(selectPrimaryMoneyAccount);
  const vaultConfig = useSelector(selectMoneyAccountVaultConfig);
  const queryClient = useQueryClient();
  const normalizedAddress = primaryMoneyAccount?.address?.toLowerCase();
  const chainId = getMoneyVaultChainId(vaultConfig);
  const isEnabled =
    enabled && Boolean(normalizedAddress && chainId !== undefined);

  const queryResult = useQuery<InterestHistoryResponse>({
    queryKey: getMoneyHistoricalEarningsQueryKey(
      normalizedAddress as string,
      chainId as number,
    ),
    enabled: isEnabled,
  });

  const refresh = useCallback(async (): Promise<void> => {
    if (!normalizedAddress || chainId === undefined) {
      return;
    }

    await queryClient.invalidateQueries(
      {
        queryKey: getMoneyHistoricalEarningsQueryKey(
          normalizedAddress,
          chainId,
        ),
      },
      { throwOnError: true },
    );
  }, [chainId, normalizedAddress, queryClient]);

  // Strip `refetch` — it only bypasses the UI cache; the service-side cache
  // still serves cached data. Use `refresh` instead.
  const { refetch: _refetch, ...queryState } = queryResult;

  return { ...queryState, refresh };
};

export default useMoneyHistoricalEarnings;
