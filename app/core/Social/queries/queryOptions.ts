import type { QueryKey } from '@metamask/base-data-service';
import { queryOptions } from '@tanstack/react-query';
import type { SocialDataService } from '../SocialDataService';
import { readPolicies, type ReadMethod } from '../serviceCachePolicy';
import { cachePolicy } from './cachePolicy';
import { readQueryKey } from './queryKeys';

const uiReadPolicies: Partial<
  Record<ReadMethod, { staleTime: number; gcTime: number }>
> = {
  fetchLeaderboard: cachePolicy.leaderboard,
  fetchTraderProfile: cachePolicy.traderProfile,
  fetchPositionById: cachePolicy.position,
  fetchOpenPositionForAsset: cachePolicy.position,
  fetchOpenPositions: cachePolicy.openPositions,
  fetchClosedPositions: cachePolicy.closedPositions,
  fetchFollowing: cachePolicy.following,
  fetchMyFollowers: cachePolicy.followers,
  fetchFollowers: cachePolicy.followers,
  fetchTraderFollowing: cachePolicy.following,
  fetchModerationStatus: cachePolicy.moderation,
  fetchSupportedNetworks: cachePolicy.supportedNetworks,
  fetchQuoteTokens: cachePolicy.quoteTokens,
};

/** Messenger-backed UI options; retries belong to the service. */
export function readQueryOptions<Method extends ReadMethod>(
  method: Method,
  ...[viewer, ...args]: Parameters<SocialDataService[Method]>
) {
  type Result = Awaited<ReturnType<SocialDataService[Method]>>;
  return queryOptions<Result, Error, Result, QueryKey>({
    queryKey: readQueryKey(method, viewer, ...args),
    ...(uiReadPolicies[method] ?? {
      gcTime: readPolicies[method].gcTime,
      staleTime: 0,
    }),
    retry: false,
  });
}

export const writePolicy = { retry: false, networkMode: 'always' } as const;
