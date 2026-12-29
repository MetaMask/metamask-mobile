import { usePredictEdgeBlocked } from './usePredictEdgeBlocked';
import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSelector } from 'react-redux';
import Engine from '../../../../core/Engine';
import type { PredictPosition } from '../types';
import { usePredictNetworkManagement } from './usePredictNetworkManagement';
import { usePredictLivePositions } from './usePredictLivePositions';
import { getEvmAccountFromSelectedAccountGroup } from '../utils/accounts';
import { predictQueries } from '../queries';
import { consumeLastPositionsFetchSettling } from '../queries/positions';
import { selectSelectedAccountGroupId } from '../../../../selectors/multichainAccounts/accountTreeController';

const OPTIMISTIC_POLL_INTERVAL = 2_000;
const EMPTY_POSITIONS: PredictPosition[] = [];

const isPositionsSettling = (address: string | undefined): boolean =>
  Boolean(
    address && Engine.context.PredictController?.isPositionsSettling?.(address),
  );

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
    enabled: requested = true,
    refetchInterval,
    claimable,
    marketId,
    childMarketIds,
    marketIds,
    livePriceUpdates = false,
  } = options;

  const paused = usePredictEdgeBlocked();
  const enabled = requested && !paused;
  const { ensurePolygonNetworkExists } = usePredictNetworkManagement();
  // Subscribe to account group changes so the hook re-renders when the user switches accounts
  useSelector(selectSelectedAccountGroupId);
  const evmAccount = getEvmAccountFromSelectedAccountGroup();
  const address = evmAccount?.address;

  useEffect(() => {
    if (!enabled) return;
    ensurePolygonNetworkExists().catch(() => undefined);
  }, [enabled, ensurePolygonNetworkExists]);

  const queryOpts = predictQueries.positions.options({
    address: address ?? '',
  });

  const queryClient = useQueryClient();
  const isSettling =
    Boolean(enabled && address) && isPositionsSettling(address);

  const query = useQuery({
    ...queryOpts,
    enabled: enabled && Boolean(address),
    refetchInterval: (positionsQuery) =>
      (positionsQuery.state.data ?? []).some((p) => p.optimistic) ||
      isPositionsSettling(address)
        ? OPTIMISTIC_POLL_INTERVAL
        : (refetchInterval ?? false),
    select: buildSelect(claimable, marketId, childMarketIds, marketIds),
  });

  // If settling expired between polls (for example during a re-render at the
  // 60s timeout) without a fetch running after expiry, run one final refetch
  // so expired overlays (especially hidden REMOVE entries) clean up and show
  // current API state.
  const { isFetching: isFetchingPositions, refetch: refetchPositions } = query;
  useEffect(() => {
    if (
      enabled &&
      address &&
      !isSettling &&
      !isFetchingPositions &&
      consumeLastPositionsFetchSettling(queryClient, address)
    ) {
      refetchPositions().catch(() => undefined);
    }
  }, [
    address,
    enabled,
    isFetchingPositions,
    isSettling,
    queryClient,
    refetchPositions,
  ]);

  usePredictLivePositions(query.data ?? EMPTY_POSITIONS, {
    enabled: enabled && livePriceUpdates && Boolean(address),
    cacheAddress: address ?? '',
  });

  return query;
}
