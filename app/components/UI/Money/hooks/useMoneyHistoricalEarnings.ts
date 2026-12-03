import { useSelector } from 'react-redux';
import type { InterestHistoryResponse } from '@metamask/money-account-api-data-service';
import { useQuery } from '@metamask/react-data-query';
import type { UseQueryResult } from '@tanstack/react-query';
import { selectMoneyAccountVaultConfig } from '../../../../selectors/featureFlagController/moneyAccount';
import { selectPrimaryMoneyAccount } from '../../../../selectors/moneyAccountController';
import { MoneyAccountApiDataServiceQueryKeys } from '../queryKeys';
import { getMoneyVaultChainId } from '../utils/getMoneyVaultChainId';

export interface UseMoneyHistoricalEarningsOptions {
  enabled?: boolean;
}

/**
 * Fetches historical earnings for the primary Money account.
 *
 * @returns The TanStack Query result for historical earnings.
 */
export const useMoneyHistoricalEarnings = ({
  enabled = true,
}: UseMoneyHistoricalEarningsOptions = {}): UseQueryResult<InterestHistoryResponse> => {
  const primaryMoneyAccount = useSelector(selectPrimaryMoneyAccount);
  const vaultConfig = useSelector(selectMoneyAccountVaultConfig);
  const normalizedAddress = primaryMoneyAccount?.address?.toLowerCase();
  const chainId = getMoneyVaultChainId(vaultConfig);
  const isEnabled =
    enabled && Boolean(normalizedAddress && chainId !== undefined);

  return useQuery({
    queryKey: [
      MoneyAccountApiDataServiceQueryKeys.FETCH_INTEREST_HISTORY,
      normalizedAddress as string,
      { chainId: chainId as number },
    ],
    enabled: isEnabled,
  }) as UseQueryResult<InterestHistoryResponse>;
};

export default useMoneyHistoricalEarnings;
