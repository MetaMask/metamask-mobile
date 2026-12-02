import { useEffect } from 'react';
import { useSelector } from 'react-redux';
import { useQueryClient, type QueryKey } from '@tanstack/react-query';
import type { CaipAssetType } from '@metamask/utils';
import { useNetworkTier } from '../../../../hooks/useNetworkTier';
import { getHardwareTier } from '../../../../util/deviceCapability';
import { selectIsUnlocked } from '../../../../selectors/keyringController';
import {
  selectSocialLeaderboardEnabled,
  selectSocialLeaderboardPerpsEnabled,
} from '../../../../selectors/featureFlagController/socialLeaderboard';
import { HYPERLIQUID_CAIP2_CHAIN_ID } from '../../SocialFeed/data/feed-constants';
import {
  FEED_PAGE_LIMIT,
  buildSocialFeedQueryKey,
  fetchSocialFeedPage,
  getSocialFeedNextPageParam,
} from '../../SocialFeed/data/socialFeedQueries';
import { toSocialFeedRequest } from '../../SocialFeed/data/socialFeedSource';
import { resolveSocialLeaderboardSource } from '../../SocialLeaderboard/data/socialLeaderboardSource';
import {
  buildTokenHoldersQueryKey,
  fetchTokenHoldersPage,
  getTokenHoldersNextPageParam,
} from '../../TokenDetails/components/tabs/holders/tokenHoldersQueries';

/** Chains of the Perps Feed query, shared by the tab and this prefetch. */
export const PERPS_FEED_CHAINS = [HYPERLIQUID_CAIP2_CHAIN_ID];

/**
 * How long a prefetched page stays fresh. The tabs' observers use the default
 * `staleTime` of 0, so without this they would refetch as soon as they mount.
 */
const PREFETCH_STALE_TIME_MS = 60_000;

interface UsePerpsSocialTabsPrefetchParams {
  symbol: string | undefined;
  /** Asset ids of the Perps feed query. `null` when the market has no feed. */
  feedAssetIds: readonly CaipAssetType[] | null;
  /** Social tabs are mounted and the screen is ready. */
  enabled: boolean;
}

/**
 * Warms the first page of the Feed and Holders tabs while the user is on
 * Overview, so opening either tab shows rows instead of a skeleton.
 *
 * Runs once per market when enabled, fetches page 1 only, and writes into the
 * same cache entries the tabs read. In-flight prefetches are cancelled on
 * unmount. A failed prefetch is ignored: the tab fetches when it opens.
 *
 * Skipped on `LOW` hardware and on `NONE` / `SLOW_CELLULAR` networks; unknown
 * (`null`) tiers prefetch.
 */
export const usePerpsSocialTabsPrefetch = ({
  symbol,
  feedAssetIds,
  enabled,
}: UsePerpsSocialTabsPrefetchParams): void => {
  const queryClient = useQueryClient();
  const isUnlocked = useSelector(selectIsUnlocked);
  const isLeaderboardEnabled = useSelector(selectSocialLeaderboardEnabled);
  const isLeaderboardPerpsEnabled = useSelector(
    selectSocialLeaderboardPerpsEnabled,
  );
  const networkTier = useNetworkTier();

  useEffect(() => {
    if (
      !enabled ||
      !isUnlocked ||
      !symbol ||
      getHardwareTier() === 'LOW' ||
      networkTier === 'NONE' ||
      networkTier === 'SLOW_CELLULAR'
    ) {
      return;
    }

    const queryKeys: QueryKey[] = [];
    const feedRequest = feedAssetIds
      ? toSocialFeedRequest({
          scope: 'all',
          chains: PERPS_FEED_CHAINS,
          assetIds: feedAssetIds,
        })
      : null;
    if (feedRequest) {
      const queryKey = buildSocialFeedQueryKey(feedRequest, FEED_PAGE_LIMIT);
      queryKeys.push(queryKey);
      queryClient.setQueryDefaults(queryKey, {
        staleTime: PREFETCH_STALE_TIME_MS,
      });
      queryClient
        .infiniteQuery({
          queryKey,
          queryFn: async ({ pageParam }: { pageParam?: string }) =>
            fetchSocialFeedPage(feedRequest, FEED_PAGE_LIMIT, pageParam),
          initialPageParam: undefined as string | undefined,
          getNextPageParam: getSocialFeedNextPageParam,
          staleTime: PREFETCH_STALE_TIME_MS,
          retry: false,
          pages: 1,
        })
        .catch(() => undefined);
    }

    const holders = resolveSocialLeaderboardSource(
      { kind: 'perp', symbol },
      { isPerpsEnabled: isLeaderboardPerpsEnabled },
    );
    const holdersAssetId =
      isLeaderboardEnabled && holders.status === 'holders'
        ? holders.assetId
        : null;
    if (holdersAssetId) {
      const queryKey = buildTokenHoldersQueryKey(holdersAssetId);
      queryKeys.push(queryKey);
      queryClient.setQueryDefaults(queryKey, {
        staleTime: PREFETCH_STALE_TIME_MS,
      });
      queryClient
        .infiniteQuery({
          queryKey,
          queryFn: async ({
            pageParam,
            signal,
          }: {
            pageParam: number;
            signal: AbortSignal;
          }) =>
            fetchTokenHoldersPage(holdersAssetId, {
              page: pageParam,
              signal,
            }),
          initialPageParam: 1,
          getNextPageParam: getTokenHoldersNextPageParam,
          staleTime: PREFETCH_STALE_TIME_MS,
          retry: false,
          pages: 1,
        })
        .catch(() => undefined);
    }

    return () => {
      // Stop in-flight prefetches when leaving the screen.
      queryKeys.forEach((queryKey) => {
        queryClient.cancelQueries({ queryKey }).catch(() => undefined);
      });
    };
  }, [
    enabled,
    feedAssetIds,
    isLeaderboardEnabled,
    isLeaderboardPerpsEnabled,
    isUnlocked,
    networkTier,
    queryClient,
    symbol,
  ]);
};
