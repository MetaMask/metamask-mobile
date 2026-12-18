import {
  CancelledError,
  infiniteQueryOptions,
  queryOptions,
  type InfiniteData,
  type QueryClient,
} from '@tanstack/react-query';
import type { Position, PositionsResponse } from '../types';
import { getSocialScope, scopeKey } from '../session/lifecycle';
import { resolveSocialProfileId } from '../session/resolveSocialProfileId';
import { assertCurrentScope } from '../session/assertCurrentScope';
import { cachePolicy } from './cachePolicy';
import { readQueryOptions } from './queryOptions';
import { readQueryKey } from './queryKeys';

export function perpsShareProfileOptions(
  {
    getSessionProfile,
    fetchAndUpdateProfile,
    isProfileNotFoundError,
  }: {
    getSessionProfile: () => Promise<
      Parameters<typeof resolveSocialProfileId>[0]
    >;
    fetchAndUpdateProfile: (profileId: string) => Promise<unknown>;
    isProfileNotFoundError: (error: unknown) => boolean;
  },
  scope = getSocialScope(),
) {
  return queryOptions({
    queryKey: [...scopeKey(scope), 'perpsShareProfile'] as const,
    ...cachePolicy.identity,
    retry: false,
    queryFn: async () => {
      assertCurrentScope(scope);
      const profileId = resolveSocialProfileId(await getSessionProfile());
      assertCurrentScope(scope);
      // An unavailable or changed session is not a cacheable "no profile".
      if (!profileId || profileId !== scope.profileId) {
        throw new CancelledError();
      }
      try {
        await fetchAndUpdateProfile(profileId);
        return profileId;
      } catch (error) {
        if (isProfileNotFoundError(error)) {
          return null;
        }
        throw error;
      }
    },
  });
}

export const traderProfileOptions = (
  addressOrId: string,
  scope = getSocialScope(),
) => readQueryOptions('fetchTraderProfile', scope, { addressOrId });

export type TraderPositionsStatus = 'open' | 'closed';
export type TraderPositionsInfiniteData = InfiniteData<
  PositionsResponse,
  number
>;

function positionsRequest(status: TraderPositionsStatus, addressOrId: string) {
  const family = status === 'open' ? 'openPositions' : 'closedPositions';
  const method =
    status === 'open' ? 'fetchOpenPositions' : 'fetchClosedPositions';
  const params = {
    addressOrId,
    limit: 100,
    ...(status === 'closed' && { sort: 'latest' as const }),
  };
  return { family, params, method } as const;
}

export function traderPositionsOptions(
  status: TraderPositionsStatus,
  addressOrId: string,
  scope = getSocialScope(),
) {
  const { params, method } = positionsRequest(status, addressOrId);
  return readQueryOptions(method, scope, { ...params, page: 1 });
}

export function paginatedTraderPositionsOptions(
  status: TraderPositionsStatus,
  addressOrId: string,
  scope = getSocialScope(),
) {
  const { family, params } = positionsRequest(status, addressOrId);
  return infiniteQueryOptions({
    queryKey: [...scopeKey(scope), family, params, 'infinite'] as const,
    ...cachePolicy[family],
    retry: false,
    queryFn: async ({ pageParam }) => {
      const { default: Engine } = await import('#app/core/Engine');
      assertCurrentScope(scope);
      const input = { ...params, page: pageParam };
      return status === 'open'
        ? Engine.controllerMessenger.call(
            'SocialDataService:fetchOpenPositions',
            scope,
            input,
          )
        : Engine.controllerMessenger.call(
            'SocialDataService:fetchClosedPositions',
            scope,
            input,
          );
    },
    initialPageParam: 1,
    getNextPageParam: ({ pagination }, _pages, page) =>
      pagination.hasMore &&
      pagination.nextPage !== undefined &&
      pagination.nextPage > page
        ? pagination.nextPage
        : undefined,
    getPreviousPageParam: (_first, _pages, page) =>
      page > 1 ? page - 1 : undefined,
    // Automatic refresh would replay the whole history. The hook revalidates
    // just the first page on a warm return and on its foreground interval.
    refetchOnMount: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}

export async function prefetchTraderProfileData(
  client: QueryClient,
  addressOrId: string,
  paginated = false,
  scope = getSocialScope(),
): Promise<void> {
  const warm = async (status: TraderPositionsStatus): Promise<void> => {
    if (!paginated) {
      await client.prefetchQuery(
        traderPositionsOptions(status, addressOrId, scope),
      );
      return;
    }
    const options = paginatedTraderPositionsOptions(status, addressOrId, scope);
    // Never truncate a warm list or refetch every page during background work.
    if (!client.getQueryData(options.queryKey)) {
      await client.prefetchInfiniteQuery(options);
    }
  };
  await Promise.allSettled([
    client.prefetchQuery(traderProfileOptions(addressOrId, scope)),
    warm('open'),
    warm('closed'),
  ]);
}

export async function invalidateTraderPositions(
  client: QueryClient,
  addressOrId: string,
  scope = getSocialScope(),
): Promise<void> {
  await Promise.all(
    (['open', 'closed'] as const).flatMap((status) => {
      const { method, family } = positionsRequest(status, addressOrId);
      return [
        readQueryKey(method, scope, { addressOrId }),
        [...scopeKey(scope), family, { addressOrId }],
      ].map(async (queryKey) =>
        client.invalidateQueries({ queryKey, refetchType: 'none' }),
      );
    }),
  );
}

export const getTraderPositionKey = (position: Position): string =>
  position.positionId ?? `${position.tokenAddress}-${position.chain}`;

/** Rows can move between pages during trading. Keep the newest occurrence. */
export function flattenTraderPositionPages(
  pages: readonly PositionsResponse[] | undefined,
): Position[] {
  const seen = new Set<string>();
  const positions: Position[] = [];
  for (const page of pages ?? []) {
    for (const position of page.positions) {
      const key = getTraderPositionKey(position);
      if (!seen.has(key)) {
        seen.add(key);
        positions.push(position);
      }
    }
  }
  return positions;
}

/** Never treat the first retained page as page one after eviction. */
export function replaceFirstTraderPositionsPage(
  data: TraderPositionsInfiniteData | undefined,
  firstPage: PositionsResponse,
  reset = false,
): TraderPositionsInfiniteData | undefined {
  if (reset) {
    return { pages: [firstPage], pageParams: [1] };
  }
  if (!data) {
    return undefined;
  }
  const index = data.pageParams.indexOf(1);
  if (index === -1) {
    return undefined;
  }
  const pages = data.pages.slice();
  pages[index] = firstPage;
  return { pages, pageParams: data.pageParams };
}
