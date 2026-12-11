import { useMemo } from 'react';
import type { PositionsPageParams } from '../queries/portfolioQueries';
import type { PredictVenueId } from '../types';
import { usePositions } from './usePositions';

/** Home's open-Positions read, so this answer shares its cache. */
const OPEN_POSITIONS_PARAMS: PositionsPageParams = {
  status: ['open'],
  limit: 50,
};

/**
 * Whether the user holds an open Position on the Venue: `undefined` while it
 * loads or when the read fails. One page answers it, since a non-empty first
 * page is enough.
 */
export const useHasOpenPositions = (
  venueId: PredictVenueId,
): boolean | undefined => {
  const { data, isError } = usePositions(venueId, OPEN_POSITIONS_PARAMS);
  return useMemo(() => {
    const firstPage = data?.pages[0];
    if (isError || !firstPage) {
      return undefined;
    }
    return firstPage.positions.some(
      (position) => position.venueId === venueId && position.status === 'open',
    );
  }, [data, isError, venueId]);
};
