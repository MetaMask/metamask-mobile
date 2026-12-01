import { useEffect, useMemo } from 'react';
import { usePositions } from '../../../hooks/usePositions';
import type { PositionsPageParams } from '../../../queries/portfolioQueries';
import type { PredictVenueId } from '../../../types';
import { dedupeLatestPositions } from '../../../utils/positions';

/** The Positions badge reads `99+` above this count. */
export const POSITIONS_BADGE_MAX = 99;

/** The backend's largest Positions page. */
const OPEN_POSITIONS_PAGE_LIMIT = 50;
/** Enough pages to tell a count above the badge's max. */
const MAX_PAGES = Math.ceil(
  (POSITIONS_BADGE_MAX + 1) / OPEN_POSITIONS_PAGE_LIMIT,
);

const OPEN_POSITIONS_PARAMS: PositionsPageParams = {
  status: ['open'],
  limit: OPEN_POSITIONS_PAGE_LIMIT,
};

/**
 * How many open Positions the user holds on the Venue, for the Positions
 * badge. `undefined` until the count is known: while the first pages load,
 * and after a failed read or refresh, whose cached count may be stale. A
 * refresh keeps the previous count until its pages land, so the badge moves
 * once per change. Past {@link MAX_PAGES} pages it reports one above the max.
 */
export const useOpenPositionCount = (
  venueId: PredictVenueId,
): number | undefined => {
  const { data, isError, hasNextPage, isFetchingNextPage, fetchNextPage } =
    usePositions(venueId, OPEN_POSITIONS_PARAMS);

  const loadedCount = useMemo(
    () =>
      data
        ? dedupeLatestPositions(data.pages).filter(
            (position) =>
              position.venueId === venueId && position.status === 'open',
          ).length
        : undefined,
    [data, venueId],
  );
  const pageCount = data?.pages.length ?? 0;
  const needsNextPage =
    loadedCount !== undefined &&
    loadedCount <= POSITIONS_BADGE_MAX &&
    hasNextPage &&
    pageCount < MAX_PAGES;

  useEffect(() => {
    if (needsNextPage && !isFetchingNextPage && !isError) {
      fetchNextPage().catch(() => undefined);
    }
  }, [needsNextPage, isFetchingNextPage, isError, fetchNextPage]);

  if (isError || loadedCount === undefined || needsNextPage) {
    return undefined;
  }
  return hasNextPage && loadedCount <= POSITIONS_BADGE_MAX
    ? POSITIONS_BADGE_MAX + 1
    : loadedCount;
};
