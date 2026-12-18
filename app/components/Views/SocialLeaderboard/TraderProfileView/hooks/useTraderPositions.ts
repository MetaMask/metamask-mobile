import { useCallback, useEffect, useMemo } from 'react';
import {
  focusManager,
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import {
  flattenTraderPositionPages,
  getSocialScope,
  isSocialReady,
  isTraderDataUnavailable,
  paginatedTraderPositionsOptions,
  replaceFirstTraderPositionsPage,
  traderPositionsOptions,
  useSocialReady,
  useSocialScope,
  type Position,
  type TraderPositionsInfiniteData,
  type TraderPositionsStatus,
} from '#app/core/Social';
import { formatSocialQueryErrorMessage } from '#app/components/UI/SocialLeaderboard/errors/formatSocialQueryErrorMessage';

const EMPTY_POSITIONS: Position[] = [];

export interface UseTraderPositionsOptions {
  enabled?: boolean;
  /** Social V1 scrolls through numbered pages. Other surfaces need page one. */
  paginated?: boolean;
  refetchInterval?: number;
}

export interface UseTraderPositionsResult {
  openPositions: Position[];
  closedPositions: Position[];
  isLoadingOpen: boolean;
  isLoadingClosed: boolean;
  error: string | null;
  openError: string | null;
  closedError: string | null;
  refetch: () => Promise<void>;
  refetchOpen: () => Promise<void>;
  hasMoreOpen?: boolean;
  hasMoreClosed?: boolean;
  isFetchingMoreOpen?: boolean;
  isFetchingMoreClosed?: boolean;
  loadMoreOpen?: () => void;
  loadMoreClosed?: () => void;
}

function usePositionsTab(
  status: TraderPositionsStatus,
  addressOrId: string,
  {
    enabled = true,
    paginated = false,
    refetchInterval,
  }: UseTraderPositionsOptions,
) {
  const client = useQueryClient();
  const scope = useSocialScope();
  const ready = useSocialReady();
  const active = enabled && Boolean(addressOrId) && ready;
  const options = useMemo(
    () => paginatedTraderPositionsOptions(status, addressOrId, scope),
    [status, addressOrId, scope],
  );
  const single = useQuery({
    ...traderPositionsOptions(status, addressOrId, scope),
    enabled: active && !paginated,
    refetchInterval: paginated ? false : refetchInterval,
  });
  const list = useInfiniteQuery({ ...options, enabled: active && paginated });
  const { refetch: reloadFirst } = single;

  // An explicit refetch always reads the network, including just after a Perps
  // fill. Concurrent polls share it. Never write a late result into a new session.
  const refresh = useCallback(
    async (reset = false) => {
      if (!active || !isSocialReady() || scope !== getSocialScope()) {
        return;
      }
      const result = await reloadFirst({ cancelRefetch: false });
      if (paginated && reset && result.isSuccess) {
        // A pending load-more otherwise appends to its old snapshot after reset.
        await client.cancelQueries({ queryKey: options.queryKey, exact: true });
      }
      if (
        paginated &&
        result.isSuccess &&
        scope === getSocialScope() &&
        isSocialReady()
      ) {
        client.setQueryData<TraderPositionsInfiniteData>(
          options.queryKey,
          (data) => replaceFirstTraderPositionsPage(data, result.data, reset),
        );
      }
    },
    [active, scope, reloadFirst, paginated, client, options],
  );

  useEffect(() => {
    if (!active || !paginated) {
      return undefined;
    }
    const poll = (onlyStale: boolean) => {
      const state = client.getQueryState<TraderPositionsInfiniteData>(
        options.queryKey,
      );
      if (
        !focusManager.isFocused() ||
        !state?.data?.pageParams.includes(1) ||
        state.fetchStatus !== 'idle'
      ) {
        return;
      }
      if (
        !onlyStale ||
        state.isInvalidated ||
        (typeof options.staleTime === 'number' &&
          Date.now() - state.dataUpdatedAt >= options.staleTime)
      ) {
        refresh().catch(() => undefined);
      }
    };
    poll(true);
    if (!refetchInterval) {
      return undefined;
    }
    const timer = setInterval(() => poll(false), refetchInterval);
    const unsubscribe = focusManager.subscribe((focused) => {
      if (focused) {
        poll(true);
      }
    });
    return () => {
      clearInterval(timer);
      unsubscribe();
    };
  }, [active, paginated, refetchInterval, client, options, refresh]);

  const { hasNextPage, fetchNextPage, isFetchingNextPage } = list;
  const loadMore = useCallback(() => {
    if (
      active &&
      paginated &&
      hasNextPage &&
      !isFetchingNextPage &&
      scope === getSocialScope() &&
      isSocialReady()
    ) {
      fetchNextPage({ cancelRefetch: false }).catch(() => undefined);
    }
  }, [
    active,
    paginated,
    hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
    scope,
  ]);

  const pages = list.data?.pages;
  const positions = useMemo(
    () =>
      paginated
        ? flattenTraderPositionPages(pages)
        : (single.data?.positions ?? EMPTY_POSITIONS),
    [paginated, pages, single.data],
  );
  const error = paginated
    ? (list.error ??
      (single.errorUpdatedAt >= list.dataUpdatedAt ? single.error : null))
    : single.error;
  const unavailable = isTraderDataUnavailable(error);

  return {
    positions: unavailable ? EMPTY_POSITIONS : positions,
    error: formatSocialQueryErrorMessage(error),
    isLoading: paginated ? list.isLoading : single.isLoading,
    hasMore: paginated && !unavailable && hasNextPage,
    isFetchingMore: paginated && isFetchingNextPage,
    loadMore,
    refresh,
  };
}

export const useTraderPositions = (
  addressOrId: string,
  options: UseTraderPositionsOptions = {},
): UseTraderPositionsResult => {
  const open = usePositionsTab('open', addressOrId, options);
  const closed = usePositionsTab('closed', addressOrId, options);
  const { refresh: refetchOpen } = open;
  const { refresh: refetchClosed } = closed;
  const refetch = useCallback(async () => {
    const results = await Promise.allSettled([
      refetchOpen(true),
      refetchClosed(true),
    ]);
    for (const result of results) {
      if (result.status === 'rejected') {
        throw result.reason;
      }
    }
  }, [refetchOpen, refetchClosed]);

  return {
    openPositions: open.positions,
    closedPositions: closed.positions,
    isLoadingOpen: open.isLoading,
    isLoadingClosed: closed.isLoading,
    error: open.error ?? closed.error,
    openError: open.error,
    closedError: closed.error,
    refetch,
    refetchOpen,
    hasMoreOpen: open.hasMore,
    hasMoreClosed: closed.hasMore,
    isFetchingMoreOpen: open.isFetchingMore,
    isFetchingMoreClosed: closed.isFetchingMore,
    loadMoreOpen: open.loadMore,
    loadMoreClosed: closed.loadMore,
  };
};

export default useTraderPositions;
