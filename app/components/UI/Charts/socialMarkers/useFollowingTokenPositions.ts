import { useEffect, useMemo } from 'react';
import { useSelector } from 'react-redux';
import { useInfiniteQuery, type InfiniteData } from '@tanstack/react-query';
import { selectIsUnlocked } from '../../../../selectors/keyringController';
import { fetchFollowingTokenPositions } from './fetchFollowingTokenPositions';
import { buildFollowingTokenPositionsQueryKey } from './followingTokenPositionsQueries';
import { DEFAULT_MAX_PAGES } from './socialMarkersDevicePolicy';
import type {
  FollowingPositionItem,
  FollowingTokenPositionsResponse,
} from './types';

/** Positions only move when followed traders trade; avoid refetch churn. */
const FOLLOWING_TOKEN_POSITIONS_STALE_TIME_MS = 60_000;

/**
 * Server cap on `?page` for `followed-by-me` (20 items/page → 500 positions).
 * The auto-pager never asks past it, even if the API still reports `hasMore`.
 */
export const MAX_FOLLOWING_POSITIONS_PAGES = DEFAULT_MAX_PAGES;

export interface UseFollowingTokenPositionsOptions {
  /** Master gate (feature flag). When false the query stays disabled. */
  enabled?: boolean;
  /**
   * Whether new requests may be sent (e.g. false while offline). Unlike
   * `enabled`, already-cached pages keep rendering when this is false.
   */
  canFetch?: boolean;
  /**
   * Page cap for the background pager (device policy), clamped to
   * {@link MAX_FOLLOWING_POSITIONS_PAGES}.
   */
  maxPages?: number;
}

export interface UseFollowingTokenPositionsResult {
  data: FollowingTokenPositionsResponse | undefined;
  isLoading: boolean;
  error: unknown;
}

/** Next 1-based page, or undefined once the API (or our cap) says stop. */
export const getNextFollowingPositionsPageParam = (
  lastPage: FollowingTokenPositionsResponse,
  allPages: FollowingTokenPositionsResponse[],
  maxPages: number = MAX_FOLLOWING_POSITIONS_PAGES,
): number | undefined => {
  const cap = Math.min(Math.max(1, maxPages), MAX_FOLLOWING_POSITIONS_PAGES);
  if (!lastPage.pagination?.hasMore) return undefined;
  if (allPages.length >= cap) return undefined;
  const next = lastPage.pagination.nextPage ?? allPages.length + 1;
  return next <= cap ? next : undefined;
};

const positionKeyOf = (item: FollowingPositionItem): string | undefined =>
  item.actor?.profileId
    ? `profile:${item.actor.profileId}`
    : item.positionId
      ? `position:${item.positionId}`
      : undefined;

/**
 * Concatenates the loaded pages into one response, keeping the first
 * occurrence of each trader (pages are ordered largest-first and can shift
 * between requests, so a trader may reappear on a later page). `pagination`
 * mirrors the last loaded page.
 */
export const flattenFollowingPositionsPages = (
  pages: readonly FollowingTokenPositionsResponse[],
): FollowingTokenPositionsResponse => {
  const seen = new Set<string>();
  const items: FollowingPositionItem[] = [];
  for (const page of pages) {
    for (const item of page.items) {
      const key = positionKeyOf(item);
      if (key) {
        if (seen.has(key)) continue;
        seen.add(key);
      }
      items.push(item);
    }
  }
  return {
    items,
    pagination: pages[pages.length - 1]?.pagination ?? { hasMore: false },
  };
};

/**
 * Fetches followed traders' open positions in `assetId`
 * (`GET /api/v1/positions/{assetId}/followed-by-me`), paging through every
 * page in the background (up to {@link MAX_FOLLOWING_POSITIONS_PAGES}).
 * `data` is available as soon as page 1 lands and grows as later pages
 * arrive, so the chart is never blocked on the full set.
 *
 * Gated on unlock + the caller's `enabled` flag; `canFetch: false` (offline)
 * stops new requests but keeps serving cached pages, and `maxPages` lowers the
 * pager's cap (device policy). A page-1 failure leaves
 * `data` undefined (no markers); a later-page failure keeps the pages already
 * loaded and stops paging.
 */
export const useFollowingTokenPositions = (
  assetId: string,
  {
    enabled = true,
    canFetch = true,
    maxPages = MAX_FOLLOWING_POSITIONS_PAGES,
  }: UseFollowingTokenPositionsOptions = {},
): UseFollowingTokenPositionsResult => {
  const isUnlocked = useSelector(selectIsUnlocked);
  /** Whether the markers are wanted at all (cached data may render). */
  const isActive = enabled && isUnlocked && Boolean(assetId);
  /** Whether new requests may go out. */
  const isQueryEnabled = isActive && canFetch;

  const {
    data,
    isLoading,
    error,
    hasNextPage,
    isFetching,
    isFetchNextPageError,
    fetchNextPage,
  } = useInfiniteQuery<
    FollowingTokenPositionsResponse,
    Error,
    InfiniteData<FollowingTokenPositionsResponse, number>,
    ReturnType<typeof buildFollowingTokenPositionsQueryKey>,
    number
  >({
    queryKey: buildFollowingTokenPositionsQueryKey(assetId),
    queryFn: async ({ pageParam, signal }) =>
      fetchFollowingTokenPositions(assetId, signal, pageParam),
    initialPageParam: 1,
    getNextPageParam: (lastPage, allPages) =>
      getNextFollowingPositionsPageParam(lastPage, allPages, maxPages),
    enabled: isQueryEnabled,
    staleTime: FOLLOWING_TOKEN_POSITIONS_STALE_TIME_MS,
    // Markers are decorative: don't hammer the API on failure, and don't
    // refetch on focus/reconnect, which can fire after auto-lock before
    // `enabled: false` commits (and would re-walk every loaded page).
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  // Background auto-pager: one page at a time, only while idle, and never
  // after a next-page failure (keeps the pages already loaded). Reuse an
  // in-flight fetch rather than cancelling it. `loadedPageCount` is a dep
  // because a fast page can start and finish inside one batched notify, so
  // `isFetching` may never be observed as true between two renders.
  const loadedPageCount = data?.pages.length ?? 0;
  useEffect(() => {
    if (!isQueryEnabled || !hasNextPage || isFetching || isFetchNextPageError) {
      return;
    }
    fetchNextPage({ cancelRefetch: false }).catch(() => undefined);
  }, [
    isQueryEnabled,
    hasNextPage,
    isFetching,
    isFetchNextPageError,
    fetchNextPage,
    loadedPageCount,
  ]);

  const pages = data?.pages;
  const flattened = useMemo(
    () => (pages ? flattenFollowingPositionsPages(pages) : undefined),
    [pages],
  );

  return {
    data: isActive ? flattened : undefined,
    isLoading: isQueryEnabled && isLoading,
    error: error ?? null,
  };
};

export default useFollowingTokenPositions;
