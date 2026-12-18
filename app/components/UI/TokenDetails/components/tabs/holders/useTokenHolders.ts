import { useCallback, useMemo } from 'react';
import { useSelector } from 'react-redux';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import type { CaipAssetType } from '@metamask/utils';
import {
  getSocialScope,
  isTraderDataUnavailable,
  tokenHoldersOptions,
  useSocialReady,
  useSocialScope,
} from '#app/core/Social';
import { selectIsUnlocked } from '#app/selectors/keyringController';
import { formatSocialQueryErrorMessage } from '#app/components/UI/SocialLeaderboard/errors/formatSocialQueryErrorMessage';
import type { TraderFeedRow } from '../../../../SocialFeed/types';
import { mapFeedItem } from '../../../../SocialFeed/utils/mapFeedItem';

export interface UseTokenHoldersOptions {
  /** CAIP-19 id of the token whose holders are listed. Idle without one. */
  assetId?: CaipAssetType;
  /** Gate the query (defaults to enabled). Always additionally gated on unlock. */
  enabled?: boolean;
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
 * through the same `mapFeedItem`. Every holder, not a follow-scoped slice.
 */
export const useTokenHolders = ({
  assetId,
  enabled = true,
}: UseTokenHoldersOptions): TokenHoldersState => {
  const isUnlocked = useSelector(selectIsUnlocked);
  const queryClient = useQueryClient();
  const scope = useSocialScope();
  const ready = useSocialReady();
  const active =
    enabled &&
    isUnlocked &&
    Boolean(assetId) &&
    (ready || scope.profileId === null);
  const options = useMemo(
    () => tokenHoldersOptions(assetId ?? '', scope),
    [assetId, scope],
  );
  const query = useInfiniteQuery({ ...options, enabled: active });
  const pages = isTraderDataUnavailable(query.error)
    ? undefined
    : query.data?.pages;

  const rows = useMemo(() => {
    if (!pages || pages.length === 0) {
      return EMPTY_ROWS;
    }
    return (
      pages
        .flatMap((page) => page.items ?? [])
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
  }, [pages]);

  const {
    hasNextPage,
    isFetching,
    isFetchingNextPage,
    fetchNextPage,
    isError,
    refetch,
  } = query;

  const loadMore = useCallback(() => {
    if (
      active &&
      hasNextPage &&
      !isFetching &&
      !isError &&
      scope === getSocialScope()
    ) {
      fetchNextPage({ cancelRefetch: false }).catch(() => undefined);
    }
  }, [active, fetchNextPage, hasNextPage, isError, isFetching, scope]);

  const refresh = useCallback(async () => {
    if (!active || scope !== getSocialScope()) return;
    // Empty pageParams restarts from initialPageParam after head eviction.
    queryClient.setQueryData(options.queryKey, (old) => {
      if (!old) return old;
      const first = old.pageParams.indexOf(1);
      return first < 0
        ? { pages: [], pageParams: [] }
        : { pages: [old.pages[first]], pageParams: [1] };
    });
    await refetch();
  }, [active, options, queryClient, refetch, scope]);

  return {
    rows,
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    hasFetched: query.isFetched,
    isFetchingNextPage,
    hasNextPage: active && hasNextPage && !isError,
    loadMore,
    error: formatSocialQueryErrorMessage(query.error),
    refresh,
  };
};
