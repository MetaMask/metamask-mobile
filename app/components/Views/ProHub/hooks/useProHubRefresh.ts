import { useCallback, useEffect, useRef, useState } from 'react';
import Engine from '../../../../core/Engine';
import ReactQueryService from '../../../../core/ReactQueryService';
import { ensureError } from '../../../../util/errorUtils';
import Logger from '../../../../util/Logger';
import { MoneyAccountApiDataServiceQueryKeys } from '../../../UI/Money/queryKeys';
import { CARD_EARNINGS_SUMMARY_QUERY_KEY } from './useProHubCardEarnings';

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
      // Cached queries of other accounts and of screens that are not mounted
      // refetch when they mount again, so they do not need a request now.
      refetchType: 'active',
    });
  }
};

/**
 * Refreshes the earnings, the APY, and the balance of the selected Money
 * account. Each part runs on its own. A failed part does not stop the others.
 *
 * @param refetchBalance - Reloads the balance. It comes from the balance hook,
 * which holds the account and enabled checks.
 */
const refreshMoneyData = async (
  refetchBalance: () => Promise<void>,
): Promise<void> => {
  const results = await Promise.allSettled([
    ...REFRESHED_QUERY_KEYS.map(refreshQuery),
    refetchBalance(),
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
 * @param refetchBalance - Reloads the Money balance, from `useMoneyAccountBalance`.
 * @returns The refreshing flag and the refresh handler.
 */
export const useProHubRefresh = (
  refetchBalance: () => Promise<void>,
): ProHubRefreshState => {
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
        refreshMoneyData(refetchBalance),
        ReactQueryService.queryClient.invalidateQueries({
          queryKey: CARD_EARNINGS_SUMMARY_QUERY_KEY,
          refetchType: 'active',
        }),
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
  }, [refetchBalance]);

  return { refreshing, onRefresh };
};
