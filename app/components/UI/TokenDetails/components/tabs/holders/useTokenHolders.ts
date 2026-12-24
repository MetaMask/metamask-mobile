import { useCallback, useMemo } from 'react';
import { useSelector } from 'react-redux';
import {
  useInfiniteQuery,
  useQueryClient,
  type InfiniteData,
} from '@tanstack/react-query';
import type { FeedItem } from '@metamask/social-controllers';
import type { CaipAssetType } from '@metamask/utils';
import { selectIsUnlocked } from '../../../../../../selectors/keyringController';
import {
  formatSocialQueryErrorMessage,
  useLogSocialQueryError,
} from '../../../../../../util/social/socialServiceTelemetry';
import type { TraderFeedRow } from '../../../../SocialFeed/types';
import { mapFeedItem } from '../../../../SocialFeed/utils/mapFeedItem';
import {
  buildFollowingTokenPositionsQueryKey,
  useFollowedTokenPositions,
} from '../../../../Charts/socialMarkers';
import {
  EMPTY_HOLDERS_PAGE,
  buildTokenHoldersQueryKey,
  fetchTokenHoldersPage,
  getTokenHoldersNextPageParam,
  type TokenHoldersPage,
} from './tokenHoldersQueries';

export interface UseTokenHoldersOptions {
  /** CAIP-19 id of the token whose holders are listed. Idle without one. */
  assetId?: CaipAssetType;
  /** Gate the query (defaults to enabled). Always additionally gated on unlock. */
  enabled?: boolean;
  /**
   * List only the followed traders holding the token, from `followed-by-me`,
   * instead of every holder. Defaults to false.
   */
  followingOnly?: boolean;
}

export interface TokenHoldersState {
  /** Loaded holders, each mapped item paired with its raw API row. */
  rows: TraderFeedRow[];
  /** True during the first fetch only. */
  isLoading: boolean;
  /** True while any request is in flight, including a refresh. */
  isFetching: boolean;
  /** True once a fetch has settled, successfully or not. */
  hasFetched: boolean;
  /** True while a follow-up page is being fetched. */
  isFetchingNextPage: boolean;
  /** True when another page can be requested. */
  hasNextPage: boolean;
  /** Request the next page; no-op if none remain, one is in flight, or errored. */
  loadMore: () => void;
  /** Normalised error message, or `null`. */
  error: string | null;
  /** Reset to the first page and refetch -- also the recovery path after an error. */
  refresh: () => Promise<void>;
}

const EMPTY_ROWS: TraderFeedRow[] = [];

/**
 * Holders of one token: the traders holding it, with their position size and
 * unrealized P&L.
 *
 * Modelled on `useSocialFeed` -- the holders routes return the same shape as a
 * feed response (a list of positions with the trader attached), so rows go
 * through the same `mapFeedItem`. Every holder by default; with `followingOnly`
 * the followed traders' positions instead, read from the shared
 * `followed-by-me` query. Owns the whole data path: the unlock gate,
 * page-by-page loading, refresh to the first page and Sentry telemetry.
 */
export const useTokenHolders = ({
  assetId,
  enabled = true,
  followingOnly = false,
}: UseTokenHoldersOptions): TokenHoldersState => {
  const isUnlocked = useSelector(selectIsUnlocked);
  const queryClient = useQueryClient();

  const queryKey = useMemo(() => buildTokenHoldersQueryKey(assetId), [assetId]);

  const followed = useFollowedTokenPositions(assetId ?? '', {
    enabled: enabled && followingOnly,
  });

  const query = useInfiniteQuery({
    queryKey,
    queryFn: ({
      pageParam,
      signal,
    }: {
      pageParam: number;
      signal: AbortSignal;
    }) =>
      // Guarded by `enabled` below: a token with no CAIP-19 id never runs this.
      assetId
        ? fetchTokenHoldersPage(assetId, { page: pageParam, signal })
        : Promise.resolve(EMPTY_HOLDERS_PAGE),
    getNextPageParam: getTokenHoldersNextPageParam,
    initialPageParam: 1,
    enabled: enabled && isUnlocked && Boolean(assetId) && !followingOnly,
    // ReactQueryService marks TanStack focused on foreground before React
    // commits enabled:false after auto-lock, so a focus or reconnect refetch
    // could run queryFn while the wallet is locked.
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
  });

  // The followed-by-me route serves the same enriched row shape as the holders
  // route. The local `FollowingPositionItem` models only the chart's fields,
  // so widen it here rather than fork the mapper.
  const holderItems: FeedItem[] | undefined = followingOnly
    ? (followed.data?.items as unknown as FeedItem[] | undefined)
    : query.data?.pages.flatMap((page) => page.items ?? []);

  const rows = useMemo(() => {
    if (!holderItems || holderItems.length === 0) {
      return EMPTY_ROWS;
    }
    return (
      holderItems
        // A holders list is current holdings: an exited position is not one.
        .filter((core) => core.isOpen === true)
        .map((core) => {
          const item = mapFeedItem(core);
          return item ? { item, core } : null;
        })
        .filter((row): row is TraderFeedRow => row !== null)
    );
    // Deliberately not sorted here. The route returns the list already sorted
    // by position value descending; sorting the loaded pages locally would
    // reorder rows across page boundaries and produce a wrong list.
  }, [holderItems]);

  const error = followingOnly ? followed.error : query.error;
  // No `token_details` surface exists in the shared telemetry enums, and they
  // live outside this module's ownership; `trader_feed` / `open_positions` are
  // the closest existing pair for a list of positions.
  useLogSocialQueryError(error ?? null, {
    surface: 'trader_feed',
    operation: 'fetch_token_holders',
    extraMessage: 'Token holders fetch failed',
    source: 'useTokenHolders',
    endpoint: 'open_positions',
    queryParams: { assetId: assetId ?? '' },
  });

  const { hasNextPage, isFetchingNextPage, fetchNextPage, isError, refetch } =
    query;

  const loadMore = useCallback(() => {
    if (hasNextPage && !isFetchingNextPage && !isError) {
      // Fire and forget: the query owns the result, and a failed page is
      // already surfaced through `error`. The catch is for an unexpected
      // rejection only -- without it this is a floating promise.
      fetchNextPage().catch(() => undefined);
    }
  }, [fetchNextPage, hasNextPage, isError, isFetchingNextPage]);

  const refresh = useCallback(async () => {
    if (followingOnly) {
      // The followed list is one page that the shared pager fills in the
      // background. Invalidating its key refetches the whole list from page 1.
      if (assetId) {
        await queryClient.invalidateQueries({
          queryKey: buildFollowingTokenPositionsQueryKey(assetId),
        });
      }
      return;
    }
    // Refetch only the first page (the stale list stays visible meanwhile, so
    // no skeleton flash), dropping any older pages loaded via pagination.
    queryClient.setQueryData<InfiniteData<TokenHoldersPage>>(queryKey, (old) =>
      old
        ? {
            pages: old.pages.slice(0, 1),
            pageParams: old.pageParams.slice(0, 1),
          }
        : old,
    );
    await refetch();
  }, [assetId, followingOnly, queryClient, queryKey, refetch]);

  if (followingOnly) {
    return {
      rows,
      isLoading: followed.isLoading,
      isFetching: followed.isFetching,
      hasFetched: followed.data !== undefined,
      isFetchingNextPage: false,
      // The shared pager loads every followed page in the background, so
      // there is never a next page to request by hand.
      hasNextPage: false,
      loadMore,
      error: formatSocialQueryErrorMessage(followed.error),
      refresh,
    };
  }

  return {
    rows,
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    hasFetched: query.isFetched,
    isFetchingNextPage,
    hasNextPage: hasNextPage === true && !isError,
    loadMore,
    error: formatSocialQueryErrorMessage(query.error),
    refresh,
  };
};
