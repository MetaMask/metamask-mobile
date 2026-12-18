import { useMemo, useCallback, useEffect, useRef } from 'react';
import { hashKey, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  getSocialScope,
  isSocialReady,
  isTraderDataUnavailable,
  leaderboardOptions,
  useSocialReady,
  useSocialScope,
  type FetchLeaderboardOptions,
} from '#app/core/Social';
import { useNetworkTier } from '#app/hooks/useNetworkTier';
import {
  useFollowToggleMany,
  type FollowToggleAnalyticsContext,
} from '../../../../../hooks/useFollowToggle';
import type { TopTrader } from '../types';
import { ensureError } from '#app/util/errorUtils';
import { useSocialBlockLists } from '../../../../../UI/SocialFeed/hooks/useSocialBlockLists';
import { readXHandle } from '../../../../../UI/SocialFeed/utils/xHandle';
import { isProfileVerified } from '../../../../../UI/SocialFeed/utils/profileVerified';
import {
  measureSocialDataFetch,
  type SocialCacheState,
  type SocialDataFetchTab,
} from '#app/components/UI/SocialLeaderboard/socialPerformance';

export interface UseTopTradersResult {
  traders: TopTrader[];
  isLoading: boolean;
  isFetching: boolean;
  hasFetched: boolean;
  cacheState: SocialCacheState;
  error: string | null;
  /**
   * TanStack `dataUpdatedAt` for the leaderboard query. `0` until the first
   * successful response. Popular traders uses a change here as a refetch.
   */
  leaderboardFetchedAt: number;
  refresh: () => Promise<void>;
  toggleFollow: (
    addressOrId: string,
    analyticsContext?: FollowToggleAnalyticsContext,
  ) => Promise<void>;
}

interface UseTopTradersOptions {
  limit?: number;
  chains?: string[];
  /** Ranking metric forwarded to the API. Defaults to the server's own order. */
  sort?: FetchLeaderboardOptions['sort'];
  /**
   * Which trailing window the reported PnL and ROI come from. The API returns
   * both windows in one response, so switching this remaps the loaded entries
   * without refetching.
   */
  timeframe?: '7d' | '30d';
  enabled?: boolean;
  /** Social V1-only tracing for the first real leaderboard request. */
  performance?: Readonly<{ tab: SocialDataFetchTab }>;
  /**
   * Keep the previous ranking on screen while a new chain set loads, so the
   * rows can slide to their new order instead of remounting from a skeleton.
   */
  keepPreviousRanking?: boolean;
}

export const useTopTraders = (
  options?: UseTopTradersOptions,
): UseTopTradersResult => {
  const scope = useSocialScope();
  const ready = useSocialReady();
  const offline = useNetworkTier() === 'NONE';
  const queryClient = useQueryClient();
  const initialRequestAccountedForRef = useRef(false);

  const { limit, chains, sort, timeframe = '7d', performance } = options ?? {};
  const keepPreviousRanking = options?.keepPreviousRanking;
  const query = useMemo(
    () =>
      leaderboardOptions({ limit, chains, sort }, scope, {
        keepPreviousRanking,
      }),
    [limit, chains, sort, scope, keepPreviousRanking],
  );
  const queryHash = hashKey(query.queryKey);
  const isQueryEnabled = (options?.enabled ?? true) && ready && !offline;
  const resolveCacheState = (): SocialCacheState =>
    queryClient.getQueryData(query.queryKey) === undefined ? 'cold' : 'warm';
  const cacheStateRef = useRef<SocialCacheState>('cold');
  const cacheStateQueryKeyRef = useRef<string | undefined>(undefined);
  const wasQueryEnabledRef = useRef(isQueryEnabled);
  const shouldResolveCacheState =
    isQueryEnabled &&
    (cacheStateQueryKeyRef.current !== queryHash ||
      !wasQueryEnabledRef.current);
  if (shouldResolveCacheState) {
    cacheStateRef.current = resolveCacheState();
    cacheStateQueryKeyRef.current = queryHash;
  }
  wasQueryEnabledRef.current = isQueryEnabled;
  const cacheState = cacheStateRef.current;
  const { data, isLoading, isFetching, isFetched, error, dataUpdatedAt } =
    useQuery({
      ...query,
      enabled: isQueryEnabled,
    });

  useEffect(() => {
    if (
      !performance ||
      !isQueryEnabled ||
      initialRequestAccountedForRef.current
    ) {
      return;
    }
    // Observe the shared operation; the UI bridge owns dispatch and retries
    // are internal to the service.
    const pending = queryClient.getQueryCache().get(queryHash)?.promise;
    if (isFetching && pending) {
      initialRequestAccountedForRef.current = true;
      measureSocialDataFetch({
        tab: performance.tab,
        cacheState,
        request: async () => pending,
      }).catch(() => undefined);
    } else if (data !== undefined && !isFetching) {
      initialRequestAccountedForRef.current = true;
    }
  }, [
    cacheState,
    data,
    isFetching,
    isQueryEnabled,
    performance,
    queryClient,
    queryHash,
  ]);

  const { isFollowing, isFollowReady, toggleFollow } = useFollowToggleMany();
  const { blockedProfileIds } = useSocialBlockLists();

  const traders: TopTrader[] = useMemo(() => {
    if (!data?.traders || isTraderDataUnavailable(error)) {
      return [];
    }

    const is30d = timeframe === '30d';
    const toWholePercent = (fraction: number | null | undefined) =>
      fraction == null ? null : fraction * 100;

    // Traders the viewer blocked leave every leaderboard; ranks keep their
    // server values, so the list can skip a number.
    return data.traders
      .filter((entry) => !blockedProfileIds.has(entry.profileId))
      .map((entry) => ({
        id: entry.profileId,
        address: entry.addresses?.[0] ?? '',
        rank: entry.rank,
        overallRank: entry.rank,
        username: entry.name,
        avatarUri: entry.imageUrl ?? undefined,
        // `roiPercent*` is already a whole-percent value from the API
        // (e.g. 20.98 → "20.98%"); do not multiply by 100.
        percentageChange:
          (is30d ? entry.roiPercent30d : entry.roiPercent7d) ?? 0,
        pnlValue: (is30d ? entry.pnl30d : entry.pnl7d) ?? 0,
        pnl30d: entry.pnl30d ?? null,
        winRatePercent: toWholePercent(
          is30d ? entry.winRate30d : entry.winRate7d,
        ),
        pnlPerChain: entry.pnlPerChain ?? {},
        followerCount: entry.followerCount ?? 0,
        isFollowing: isFollowing(entry.profileId),
        isFollowReady: isFollowReady(entry.profileId),
        xHandle: readXHandle(entry.socialHandles),
        verified: isProfileVerified(entry),
      }));
  }, [blockedProfileIds, data, error, isFollowing, isFollowReady, timeframe]);

  const refresh = useCallback(async () => {
    if (isQueryEnabled && isSocialReady() && scope === getSocialScope()) {
      await queryClient.invalidateQueries({
        queryKey: query.queryKey,
        exact: true,
      });
    }
  }, [isQueryEnabled, queryClient, query.queryKey, scope]);

  return useMemo(
    () => ({
      traders,
      isLoading,
      isFetching,
      hasFetched: isFetched,
      cacheState,
      error: error ? ensureError(error).message : null,
      leaderboardFetchedAt: dataUpdatedAt,
      refresh,
      toggleFollow,
    }),
    [
      cacheState,
      traders,
      isLoading,
      isFetching,
      isFetched,
      error,
      dataUpdatedAt,
      refresh,
      toggleFollow,
    ],
  );
};

export default useTopTraders;
