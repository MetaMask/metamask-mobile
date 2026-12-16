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

export type OpenPositionCountState =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; count: number };

const LOADING: OpenPositionCountState = { status: 'loading' };
const ERROR: OpenPositionCountState = { status: 'error' };

/**
 * How many open Positions the user holds on the Venue. `loading` until the
 * count is known, including while further pages load. A failed read or
 * refresh is an `error`: the count cached from before it may be stale. A
 * refresh keeps the previous count until its pages land, so the count moves
 * once per change. Past {@link MAX_PAGES} pages it is one above the badge's
 * max. With `enabled: false` nothing is read and the count stays `loading`.
 */
export const useOpenPositionCount = (
  venueId: PredictVenueId,
  { enabled = true }: { enabled?: boolean } = {},
): OpenPositionCountState => {
  const { data, isError, hasNextPage, isFetchingNextPage, fetchNextPage } =
    usePositions(venueId, OPEN_POSITIONS_PARAMS, { enabled });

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
    enabled &&
    loadedCount !== undefined &&
    loadedCount <= POSITIONS_BADGE_MAX &&
    hasNextPage &&
    pageCount < MAX_PAGES;

  useEffect(() => {
    if (needsNextPage && !isFetchingNextPage && !isError) {
      fetchNextPage().catch(() => undefined);
    }
  }, [needsNextPage, isFetchingNextPage, isError, fetchNextPage]);

  return useMemo(() => {
    if (!enabled) return LOADING;
    if (isError) return ERROR;
    if (loadedCount === undefined || needsNextPage) return LOADING;
    return {
      status: 'ready',
      count:
        hasNextPage && loadedCount <= POSITIONS_BADGE_MAX
          ? POSITIONS_BADGE_MAX + 1
          : loadedCount,
    };
  }, [enabled, isError, loadedCount, needsNextPage, hasNextPage]);
};
