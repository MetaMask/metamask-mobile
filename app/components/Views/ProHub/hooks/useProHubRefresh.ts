import { useCallback, useEffect, useRef, useState } from 'react';
import Engine from '../../../../core/Engine';
import ReactQueryService from '../../../../core/ReactQueryService';
import { ensureError } from '../../../../util/errorUtils';
import Logger from '../../../../util/Logger';
import { MoneyAccountApiDataServiceQueryKeys } from '../../../UI/Money/queryKeys';

const REFRESHED_QUERY_KEYS = [
  MoneyAccountApiDataServiceQueryKeys.FETCH_INTEREST,
  MoneyAccountApiDataServiceQueryKeys.FETCH_POSITIONS,
] as const;

/**
 * Clears the service cache, then the screen cache, for the earnings and the
 * APY. Both caches must clear. Otherwise the next read returns the old value.
 */
const refreshMoneyQueries = async (): Promise<void> => {
  await Promise.all(
    REFRESHED_QUERY_KEYS.map(async (queryKey) =>
      Engine.controllerMessenger.call(
        'MoneyAccountApiDataService:invalidateQueries',
        { queryKey: [queryKey] },
      ),
    ),
  );

  await Promise.all(
    REFRESHED_QUERY_KEYS.map(async (queryKey) =>
      ReactQueryService.queryClient.invalidateQueries({
        queryKey: [queryKey],
        refetchType: 'all',
      }),
    ),
  );
};

export interface ProHubRefreshState {
  /** True while a pull to refresh runs. */
  refreshing: boolean;
  /** Reloads the membership, its benefits, the earnings, and the APY. */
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
        refreshMoneyQueries(),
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
  }, []);

  return { refreshing, onRefresh };
};
