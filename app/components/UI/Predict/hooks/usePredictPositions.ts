import { useEffect, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSelector } from 'react-redux';
import Engine from '../../../../core/Engine';
import type { PredictPosition } from '../types';
import { usePredictNetworkManagement } from './usePredictNetworkManagement';
import { usePredictLivePositions } from './usePredictLivePositions';
import { getEvmAccountFromSelectedAccountGroup } from '../utils/accounts';
import { predictQueries } from '../queries';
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

  // The provider ends settling inside a positions read (or on timeout), so
  // depending on `dataUpdatedAt` re-renders and re-reads it after every fetch.
  const settling = isPositionsSettling(address);
  const lastSettlingRef = useRef({ address, settling });

  useEffect(() => {
    const previous = lastSettlingRef.current;
    lastSettlingRef.current = { address, settling };
    if (previous.address !== address || !previous.settling || settling) {
      return;
    }
    queryClient
      .invalidateQueries({ queryKey: predictQueries.positions.keys.all() })
      .catch(() => undefined);
    queryClient
      .invalidateQueries({ queryKey: predictQueries.balance.keys.all() })
      .catch(() => undefined);
  }, [address, settling, query.dataUpdatedAt, queryClient]);

  usePredictLivePositions(query.data ?? EMPTY_POSITIONS, {
    enabled: enabled && livePriceUpdates && Boolean(address),
    cacheAddress: address ?? '',
  });

  return query;
}
