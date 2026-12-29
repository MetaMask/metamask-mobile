import { usePredictEdgeBlocked } from './usePredictEdgeBlocked';
import { useEffect, useMemo } from 'react';
import {
  useInfiniteQuery,
  type InfiniteData,
  type UseInfiniteQueryResult,
} from '@tanstack/react-query';
import { useSelector } from 'react-redux';
import { PREDICT_CONSTANTS } from '../constants/errors';
import type { PredictActivity, PredictActivityPage } from '../types';
import { PREDICT_ACTIVITY_PAGE_SIZE } from '../constants/transactions';
import { usePredictNetworkManagement } from './usePredictNetworkManagement';
import { getEvmAccountFromSelectedAccountGroup } from '../utils/accounts';
import { predictQueries } from '../queries';
import { selectSelectedAccountGroupId } from '../../../../selectors/multichainAccounts/accountTreeController';
import { reportPredictError } from '../utils/predictErrorHandler';

export interface UsePredictActivityOptions {
  limit?: number;
  /**
   * When false, skip the activity fetch. Used to keep hidden history tabs
   * from hitting `getActivity` on mount (PredictPositionsView keeps both
   * tab contents mounted).
   */
  enabled?: boolean;
}

export interface UsePredictActivityResult
  extends Omit<
    UseInfiniteQueryResult<InfiniteData<PredictActivityPage>, Error>,
    'data'
  > {
  activity: PredictActivity[];
  data: PredictActivity[];
}

export function usePredictActivity({
  limit = PREDICT_ACTIVITY_PAGE_SIZE,
  enabled: requested = true,
}: UsePredictActivityOptions = {}): UsePredictActivityResult {
  const paused = usePredictEdgeBlocked();
  const enabled = requested && !paused;
  type PredictActivityQueryKey = ReturnType<
    typeof predictQueries.activity.keys.byAddress
  >;

  const { ensurePolygonNetworkExists } = usePredictNetworkManagement();
  // Subscribe to account group changes so the hook re-renders when the user switches accounts
  useSelector(selectSelectedAccountGroupId);
  const evmAccount = getEvmAccountFromSelectedAccountGroup();
  const address = evmAccount?.address;

  useEffect(() => {
    if (!enabled) {
      return;
    }
    ensurePolygonNetworkExists().catch(() => undefined);
  }, [enabled, ensurePolygonNetworkExists]);

  const queryResult = useInfiniteQuery({
    ...predictQueries.activity.options({ address: address ?? '', limit }),
    enabled: enabled && Boolean(address),
  });

  const activity = useMemo(() => {
    const seenActivityIds = new Set<string>();

    return (
      queryResult.data?.pages.flatMap((page) =>
        page.activities.filter((activityItem) => {
          if (seenActivityIds.has(activityItem.id)) {
            return false;
          }

          seenActivityIds.add(activityItem.id);
          return true;
        }),
      ) ?? []
    );
  }, [queryResult.data]);

  useEffect(() => {
    if (!queryResult.error) return;

    reportPredictError(queryResult.error, {
      tags: {
        feature: PREDICT_CONSTANTS.FEATURE_NAME,
        component: 'usePredictActivity',
      },
      context: {
        name: 'usePredictActivity',
        data: {
          method: 'queryFn',
          action: 'activity_load',
          operation: 'data_fetching',
          limit,
        },
      },
    });
  }, [limit, queryResult.error]);

  return {
    ...queryResult,
    activity,
    data: activity,
  };
}
