import { useCallback } from 'react';
import { useSelector } from 'react-redux';
import type { InterestHistoryResponse } from '@metamask/money-account-api-data-service';
import {
  useQuery,
  useQueryClient,
  type UseQueryResult,
} from '@tanstack/react-query';
import { selectMoneyAccountVaultConfig } from '../../../../selectors/featureFlagController/moneyAccount';
import { selectPrimaryMoneyAccount } from '../../../../selectors/moneyAccountController';
import { MoneyAccountApiDataServiceQueryKeys } from '../queryKeys';
import { getMoneyVaultChainId } from '../utils/getMoneyVaultChainId';

export interface UseMoneyHistoricalEarningsOptions {
  enabled?: boolean;
}

/**
 * Query state without `refetch`, which callers must not use directly because it
 * bypasses only the UI cache and still serves stale service-side data. Use the
 * co-returned `refresh` instead.
 */
export type UseMoneyHistoricalEarningsResult = Omit<
  UseQueryResult<InterestHistoryResponse>,
  'refetch'
> & {
  refresh: () => Promise<void>;
};

const FIFTEEN_MINUTES_IN_MS = 15 * 60 * 1000;

/**
 * Fetches account-wide historical earnings on the configured Money chain,
 * independent of which vault currently holds funds.
 *
 * @returns Query state (without `refetch`) plus a `refresh` function that
 * invalidates both the service-side and UI-side caches before refetching.
 * Use `refresh` for user-initiated retries so the service-side 30 s cache
 * is bypassed.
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

  const queryResult = useQuery({
    queryKey: [
      MoneyAccountApiDataServiceQueryKeys.FETCH_INTEREST_HISTORY,
      normalizedAddress as string,
      { chainId: chainId as number },
    ],
    staleTime: FIFTEEN_MINUTES_IN_MS,
    retry: false,
    enabled: isEnabled,
  }) as UseQueryResult<InterestHistoryResponse>;

  const refresh = useCallback(async (): Promise<void> => {
    if (!normalizedAddress) {
      return;
    }

    await queryClient.invalidateQueries({
      queryKey: [
        MoneyAccountApiDataServiceQueryKeys.FETCH_INTEREST_HISTORY,
        normalizedAddress,
      ],
      refetchType: 'all',
    });
  }, [normalizedAddress, queryClient]);

  // Strip `refetch` — it only bypasses the UI cache; the service-side
  // 30 s stale window still serves cached data. Use `refresh` instead.
  const { refetch: _refetch, ...queryState } = queryResult;

  return { ...queryState, refresh };
};

export default useMoneyHistoricalEarnings;
