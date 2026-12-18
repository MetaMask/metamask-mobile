import { useEffect, useMemo } from 'react';
import { useSelector } from 'react-redux';
import { useInfiniteQuery } from '@tanstack/react-query';
import {
  followingTokenPositionsOptions,
  getSocialScope,
  isTraderDataUnavailable,
  isSocialReady,
  selectFollowingTokenPositions,
  useSocialReady,
  useSocialScope,
  type LargestPositionsResponse,
} from '#app/core/Social';
import { selectIsUnlocked } from '#app/selectors/keyringController';

export interface UseFollowingTokenPositionsOptions {
  enabled?: boolean;
  /** Offline charts can still show this viewer's cached markers. */
  canFetch?: boolean;
  /** Lower the background pager's cap on constrained devices or networks. */
  maxPages?: number;
}

export interface UseFollowingTokenPositionsResult {
  data: LargestPositionsResponse | undefined;
  isLoading: boolean;
  error: unknown;
}

export const useFollowingTokenPositions = (
  assetId: string,
  {
    enabled = true,
    canFetch = true,
    maxPages,
  }: UseFollowingTokenPositionsOptions = {},
): UseFollowingTokenPositionsResult => {
  const isUnlocked = useSelector(selectIsUnlocked);
  const scope = useSocialScope();
  const ready = useSocialReady();
  const active = enabled && isUnlocked && ready && Boolean(assetId);
  const canPage = active && canFetch;
  const {
    data,
    isLoading,
    error,
    hasNextPage,
    isFetching,
    isFetchNextPageError,
    fetchNextPage,
  } = useInfiniteQuery({
    ...followingTokenPositionsOptions(assetId, maxPages, scope),
    enabled: canPage,
  });
  const unavailable = isTraderDataUnavailable(error);
  const positions = useMemo(
    () => data && selectFollowingTokenPositions(data),
    [data],
  );

  // Each page is immediately usable. A fast request can finish in a single
  // batched notification, so advance even if isFetching never changed.
  useEffect(() => {
    if (
      canPage &&
      hasNextPage &&
      !isFetching &&
      !isFetchNextPageError &&
      !unavailable &&
      scope === getSocialScope() &&
      isSocialReady()
    ) {
      fetchNextPage({ cancelRefetch: false }).catch(() => undefined);
    }
  }, [
    canPage,
    data?.pages.length,
    fetchNextPage,
    hasNextPage,
    isFetching,
    isFetchNextPageError,
    unavailable,
    scope,
  ]);

  return {
    data: active && !unavailable ? positions : undefined,
    isLoading: canPage && isLoading,
    error,
  };
};

export default useFollowingTokenPositions;
