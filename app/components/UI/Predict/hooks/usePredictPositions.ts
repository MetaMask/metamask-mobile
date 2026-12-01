import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSelector } from 'react-redux';
import type { PredictPosition } from '../types';
import { usePredictNetworkManagement } from './usePredictNetworkManagement';
import { usePredictLivePositions } from './usePredictLivePositions';
import { getEvmAccountFromSelectedAccountGroup } from '../utils/accounts';
import { isPositionsSettling } from '../utils/positionsSettling';
import { predictQueries } from '../queries';
import { selectSelectedAccountGroupId } from '../../../../selectors/multichainAccounts/accountTreeController';

const OPTIMISTIC_POLL_INTERVAL = 2_000;
const EMPTY_POSITIONS: PredictPosition[] = [];

interface UsePredictPositionsOptions {
  enabled?: boolean;
  refetchInterval?: number | false;
  claimable?: boolean;
  marketId?: string;
  childMarketIds?: string[];
  /** When non-empty, takes precedence over `marketId` / `childMarketIds`. */
  marketIds?: string[];
  livePriceUpdates?: boolean;
}

function buildSelect(
  claimable?: boolean,
  marketId?: string,
  childMarketIds?: string[],
  marketIds?: string[],
) {
  return (data: PredictPosition[]) => {
    let result = data;

    if (claimable === true) {
      result = result.filter((p) => p.claimable);
    } else if (claimable === false) {
      result = result.filter((p) => !p.claimable);
    }

    if (marketIds && marketIds.length > 0) {
      const validIds = new Set(marketIds);
      result = result.filter((p) => validIds.has(p.marketId));
    } else if (marketId) {
      if (childMarketIds && childMarketIds.length > 0) {
        const validIds = new Set(childMarketIds);
        result = result.filter((p) => validIds.has(p.marketId));
      } else {
        result = result.filter((p) => p.marketId === marketId);
      }
    }

    return result;
  };
}

export function usePredictPositions(options: UsePredictPositionsOptions = {}) {
  const {
    enabled = true,
    refetchInterval,
    claimable,
    marketId,
    childMarketIds,
    marketIds,
    livePriceUpdates = false,
  } = options;

  const { ensurePolygonNetworkExists } = usePredictNetworkManagement();
  // Subscribe to account group changes so the hook re-renders when the user switches accounts
  useSelector(selectSelectedAccountGroupId);
  const evmAccount = getEvmAccountFromSelectedAccountGroup();
  const address = evmAccount?.address;
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!enabled) return;
    ensurePolygonNetworkExists().catch(() => undefined);
  }, [enabled, ensurePolygonNetworkExists]);

  const queryOpts = predictQueries.positions.options({
    address: address ?? '',
  });

  const cachedData = queryClient.getQueryData<PredictPosition[]>(
    queryOpts.queryKey,
  );
  const hasOptimistic = (cachedData ?? []).some(
    (p: PredictPosition) => p.optimistic,
  );

  const query = useQuery({
    ...queryOpts,
    enabled: enabled && Boolean(address),
    refetchInterval: (positionsQuery) =>
      hasOptimistic ||
      (address !== undefined &&
        isPositionsSettling(address, positionsQuery.state.data))
        ? OPTIMISTIC_POLL_INTERVAL
        : (refetchInterval ?? false),
    select: buildSelect(claimable, marketId, childMarketIds, marketIds),
  });

  usePredictLivePositions(query.data ?? EMPTY_POSITIONS, {
    enabled: enabled && livePriceUpdates && Boolean(address),
    cacheAddress: address ?? '',
  });

  return query;
}
