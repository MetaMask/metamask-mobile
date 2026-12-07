import { useCallback, useEffect, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import Engine from '../../../../core/Engine';
import ReactQueryService from '../../../../core/ReactQueryService';
import { ensureError } from '../../../../util/errorUtils';
import Logger from '../../../../util/Logger';
import { selectMoneyAccountDisplayAddress } from '../../../../selectors/moneyAccountLifecycleController';
import { invalidateMoneyAccountBalanceCaches } from '../../../UI/Money/utils/invalidateMoneyAccountBalanceCaches';
import { MoneyAccountApiDataServiceQueryKeys } from '../../../UI/Money/queryKeys';

const REFRESHED_QUERY_KEYS = [
  MoneyAccountApiDataServiceQueryKeys.FETCH_INTEREST,
  MoneyAccountApiDataServiceQueryKeys.FETCH_POSITIONS,
] as const;

/**
 * Clears the service cache, then the screen cache, for one query. The screen
 * cache clears even when the service cache fails. Then the next read does not
 * return the old value, and the error still reaches the caller.
 */
const refreshQuery = async (queryKey: string): Promise<void> => {
  try {
    await Engine.controllerMessenger.call(
      'MoneyAccountApiDataService:invalidateQueries',
      { queryKey: [queryKey] },
    );
  } finally {
    await ReactQueryService.queryClient.invalidateQueries({
      queryKey: [queryKey],
      refetchType: 'all',
    });
  }
};

/**
 * Refreshes the earnings, the APY, and the balance of the selected Money
 * account. Each part runs on its own. A failed part does not stop the others.
 *
 * @param moneyAccountAddress - The selected Money account, if there is one.
 */
const refreshMoneyData = async (
  moneyAccountAddress: string | undefined,
): Promise<void> => {
  const results = await Promise.allSettled([
    ...REFRESHED_QUERY_KEYS.map(refreshQuery),
    moneyAccountAddress
      ? invalidateMoneyAccountBalanceCaches(moneyAccountAddress)
      : Promise.resolve(),
  ]);

  const failed = results.find(
    (result): result is PromiseRejectedResult => result.status === 'rejected',
  );
  if (failed) {
    throw failed.reason;
  }
};

export interface ProHubRefreshState {
  /** True while a pull to refresh runs. */
  refreshing: boolean;
  /** Reloads the membership, its benefits, the earnings, the APY, and the balance. */
  onRefresh: () => Promise<void>;
}

/**
 * Pull to refresh for Pro Hub.
 *
 * A failed part does not stop the other parts. The error goes to the log
 * and the loading indicator stops.
 *
 * @returns The refreshing flag and the refresh handler.
 */
export const useProHubRefresh = (): ProHubRefreshState => {
  const moneyAccountAddress = useSelector(selectMoneyAccountDisplayAddress);
  const [refreshing, setRefreshing] = useState(false);
  const isRefreshingRef = useRef(false);
  const isMountedRef = useRef(false);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const onRefresh = useCallback(async () => {
    if (isRefreshingRef.current) {
      return;
    }

    isRefreshingRef.current = true;
    setRefreshing(true);

    try {
      // getSubscriptions also reloads the benefits of an active member.
      const results = await Promise.allSettled([
        Engine.context.SubscriptionController.getSubscriptions(),
        refreshMoneyData(moneyAccountAddress),
      ]);

      results.forEach((result) => {
        if (result.status === 'rejected') {
          Logger.error(ensureError(result.reason, 'useProHubRefresh'), {
            tags: { feature: 'money_account_plus', operation: 'refresh' },
          });
        }
      });
    } finally {
      isRefreshingRef.current = false;
      if (isMountedRef.current) {
        setRefreshing(false);
      }
    }
  }, [moneyAccountAddress]);

  return { refreshing, onRefresh };
};
