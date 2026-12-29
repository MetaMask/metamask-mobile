import { useEffect, useMemo } from 'react';
import { useNetworkTier } from '../../../../../../hooks/useNetworkTier';
import { usePositions } from '../../../hooks/usePositions';
import { PORTFOLIO_PAGE_LIMIT } from '../../../queries/portfolioQueries';
import type {
  PredictEntityId,
  PredictOutcomeSide,
  PredictPosition,
  PredictVenueId,
} from '../../../types';
import { dedupeLatestPositions } from '../../../utils/positions';
import { findOppositeOpenPosition } from './oppositePositionNote';

/** Matches the Event Screen's bounded discovery of venue-wide Positions. */
const MAX_DISCOVERY_PAGES = 5;
const POSITIONS_PAGE_PARAMS = { limit: PORTFOLIO_PAGE_LIMIT };

interface OppositePositionParams {
  venueId: PredictVenueId;
  marketId: PredictEntityId;
  /** The side being bought. */
  side: PredictOutcomeSide;
  /** Whether the Order flow needs the Position: buys only. */
  enabled: boolean;
}

/**
 * The Predict User's open Position on the opposite side of `side` in
 * `marketId`, read from the shared venue-wide Positions cache. Pages beyond
 * the first are discovered up to the Event Screen's bound so a Position is
 * found on the same terms wherever the buy sheet was opened from.
 */
export const useOppositePosition = ({
  venueId,
  marketId,
  side,
  enabled,
}: OppositePositionParams): PredictPosition | undefined => {
  const networkTier = useNetworkTier();
  const canFetch = enabled && networkTier !== 'NONE';
  const { data, isError, isFetching, hasNextPage, fetchNextPage } =
    usePositions(venueId, POSITIONS_PAGE_PARAMS, { enabled: canFetch });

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
    // Do not cancel a shared refresh or retry a failed next page. A
    // successful service refetch can resume discovery through the same cache.
    fetchNextPage({ cancelRefetch: false }).catch(() => undefined);
  }, [canFetch, data, fetchNextPage, hasNextPage, isError, isFetching]);

  return useMemo(() => {
    if (!data) {
      return undefined;
    }
    return findOppositeOpenPosition(dedupeLatestPositions(data.pages), {
      venueId,
      marketId,
      side,
    });
  }, [data, marketId, side, venueId]);
};
