import { infiniteQueryOptions, type InfiniteData } from '@tanstack/react-query';
import type { LargestPositionsResponse } from '../client/endpoints';
import { SocialApiError } from '../client/SocialApiError';
import { socialScopeKey, getSocialScope, isSocialReady } from '../session';
import { socialApiClient } from '../client/instance';
import { cachePolicy } from './cachePolicy';
import { markerPrefix } from './rankings';
import { requestOptions, socialRequestPolicy } from './requestPolicy';

function rankingPagination(cap: number) {
  return {
    initialPageParam: 1,
    getNextPageParam: (
      { pagination }: LargestPositionsResponse,
      _pages: LargestPositionsResponse[],
      page: number,
    ) => {
      const next = pagination.nextPage ?? page + 1;
      return pagination.hasMore &&
        Number.isInteger(next) &&
        next > page &&
        next <= cap
        ? next
        : undefined;
    },
    getPreviousPageParam: (
      _first: LargestPositionsResponse,
      _pages: LargestPositionsResponse[],
      page: number,
    ) => (page > 1 ? page - 1 : undefined),
    // Foreground/reconnect can precede the wallet's lock notification.
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  };
}

export function tokenHoldersOptions(assetId: string, scope = getSocialScope()) {
  return infiniteQueryOptions({
    queryKey: [
      ...socialScopeKey(scope),
      'holders',
      assetId,
      'infinite',
    ] as const,
    ...cachePolicy.holders,
    ...socialRequestPolicy,
    ...rankingPagination(cachePolicy.holders.maxPages),
    queryFn: async ({ pageParam, signal }) => {
      const anonymous = scope.profileId === null;
      if (scope !== getSocialScope() || (!anonymous && !isSocialReady())) {
        throw new SocialApiError('auth', false, Date.now());
      }
      // Even a best-effort token lookup can sign a passive viewer in.
      return socialApiClient.fetchTokenHoldersPage(
        { assetId, page: pageParam, anonymous },
        requestOptions(signal),
      );
    },
  });
}

export function followingTokenPositionsOptions(
  assetId: string,
  maxPages: number = cachePolicy.markers.maxPages,
  scope = getSocialScope(),
) {
  const cap = Math.min(Math.max(1, maxPages), cachePolicy.markers.maxPages);
  return infiniteQueryOptions({
    queryKey: [...markerPrefix(scope), assetId, 'infinite'] as const,
    ...cachePolicy.markers,
    ...socialRequestPolicy,
    ...rankingPagination(cap),
    queryFn: async ({ pageParam, signal }) => {
      if (scope !== getSocialScope() || !isSocialReady()) {
        throw new SocialApiError('auth', false, Date.now());
      }
      return socialApiClient.fetchFollowingTokenPositions(
        { assetId, page: pageParam },
        requestOptions(signal),
      );
    },
  });
}

/** Pages are largest first. Keep the first trade history when a trader moves
 * across a page boundary between reads. Leave the cached wire pages intact. */
export function selectFollowingTokenPositions({
  pages,
}: InfiniteData<LargestPositionsResponse>): LargestPositionsResponse {
  const seen = new Set<string>();
  const items: LargestPositionsResponse['items'] = [];
  for (const page of pages) {
    for (const item of page.items) {
      const key = item.actor?.profileId
        ? `profile:${item.actor.profileId}`
        : item.positionId && `position:${item.positionId}`;
      if (key && seen.has(key)) continue;
      if (key) seen.add(key);
      items.push(item);
    }
  }
  return { items, pagination: pages.at(-1)?.pagination ?? { hasMore: false } };
}
