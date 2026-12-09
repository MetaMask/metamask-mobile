import { useEffect, useMemo, useRef } from 'react';
import { useNetworkTier } from '../../../../../../hooks/useNetworkTier';
import { usePositions } from '../../../hooks/usePositions';
import { PORTFOLIO_PAGE_LIMIT } from '../../../queries/portfolioQueries';
import type { PredictEvent, PredictMarket } from '../../../types';
import { dedupeLatestPositions } from '../../../utils/positions';
import { useEventScreenAnalytics } from './eventAnalytics';

const PAGE_PARAMS = { limit: PORTFOLIO_PAGE_LIMIT };
/** Includes the initial page, matching the existing Event Screen discovery bound. */
const MAX_DISCOVERY_PAGES = 5;

/**
 * Discovers available Event holdings through the shared venue-wide cache.
 * Only open holdings, which can be cashed out, unless `includeResolved`: an
 * Up/Down window keeps its claimable and settled holdings too, as the
 * Polymarket Up/Down page does, so a closed window still shows how it ended.
 */
export const useEventPositions = (
  event: PredictEvent,
  includeResolved = false,
) => {
  const networkTier = useNetworkTier();
  const canFetch = networkTier !== 'NONE';
  const { data, isError, isFetching, hasNextPage, fetchNextPage } =
    usePositions(event.venueId, PAGE_PARAMS, { enabled: canFetch });

  useEffect(() => {
    if (
      !canFetch ||
      !data ||
      isError ||
      isFetching ||
      !hasNextPage ||
      data.pages.length >= MAX_DISCOVERY_PAGES
    ) {
      return;
    }

    // Do not cancel a shared refresh or retry a failed next page. A successful
    // service refetch/invalidation can resume discovery through the same cache.
    fetchNextPage({ cancelRefetch: false }).catch(() => undefined);
  }, [canFetch, data, fetchNextPage, hasNextPage, isError, isFetching]);

  // Live quote ticks replace event.markets with new objects for the same IDs;
  // keep the ID set stable so holdings do not recompute on every price tick.
  const marketIdsRef = useRef<{
    ids: readonly PredictMarket['id'][];
    set: ReadonlySet<PredictMarket['id']>;
  } | null>(null);
  const marketIdSet = useMemo(() => {
    const prev = marketIdsRef.current;
    if (prev) {
      const ids = prev.ids;
      const sameLength = ids.length === event.markets.length;
      const sameOrder =
        sameLength && ids.every((id, index) => id === event.markets[index].id);
      if (sameOrder) {
        return prev.set;
      }
    }
    const ids = event.markets.map((market) => market.id);
    const set = new Set(ids);
    marketIdsRef.current = { ids, set };
    return set;
  }, [event.markets]);

  const positions = useMemo(() => {
    // The bound limits discovery, not usable pages already in the shared cache.
    // A repeated Position keeps its later copy: status and size can advance
    // across pages. Resolved holdings cannot be cashed out, so they stay on
    // Portfolio, except where the caller asks for them.
    const latest = dedupeLatestPositions(
      (data?.pages ?? []).map((page) => ({
        positions: page.positions.filter(
          (position) =>
            position.venueId === event.venueId &&
            marketIdSet.has(position.marketId),
        ),
      })),
    );
    return includeResolved
      ? latest
      : latest.filter((position) => position.status === 'open');
  }, [data, event.venueId, includeResolved, marketIdSet]);

  const { reportAssetView } = useEventScreenAnalytics();
  const eventRef = useRef(event);
  eventRef.current = event;
  const hasCompletePositions = data !== undefined && !hasNextPage;
  const hasFinishedDiscovery =
    hasCompletePositions ||
    !canFetch ||
    isError ||
    (data?.pages.length ?? 0) >= MAX_DISCOVERY_PAGES;
  const openPositionsCount = hasCompletePositions
    ? includeResolved
      ? positions.filter((position) => position.status === 'open').length
      : positions.length
    : undefined;
  useEffect(() => {
    if (hasFinishedDiscovery) {
      reportAssetView(eventRef.current, openPositionsCount);
    }
  }, [event.id, hasFinishedDiscovery, openPositionsCount, reportAssetView]);

  return positions;
};
