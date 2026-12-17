import {
  queryOptions,
  replaceEqualDeep,
  type InfiniteData,
  type QueryFunctionContext,
} from '@tanstack/react-query';
import { SocialApiError, SocialHttpError } from '../client/SocialApiError';
import type { FeedResponse } from '../client/types';
import { getSocialScope, isSocialReady } from '../session';
import { socialApiClient } from '../client/instance';
import { cachePolicy } from './cachePolicy';
import { FEED_PAGE_LIMIT } from './feedConstants';
import {
  getSocialFeedNextPageParam,
  getSocialFeedPreviousPageParam,
  reconcileFeedWindow,
} from './feedPagination';
import {
  requestOptions,
  socialRead,
  socialRequestPolicy,
} from './requestPolicy';
import type { SocialFeedRequest } from './socialFeedSource';

export * from './feedConstants';
export * from './socialFeedSource';
export * from './socialFeedRealtime';
export { feedWindowContains } from './feedPagination';

export const feedPrefix = (scope = getSocialScope()) =>
  [...scope, 'feed'] as const;

export const buildSocialFeedQueryKey = (
  request: SocialFeedRequest,
  limit: number,
  scope = getSocialScope(),
) =>
  [
    ...feedPrefix(scope),
    request.action,
    { ...request.options, limit },
    'infinite',
  ] as const;

export const followingFeedPrefixes = (scope = getSocialScope()) =>
  (['following', 'following_v1'] as const).map(
    (name) => [...feedPrefix(scope), 'fetchFeed', { scope: name }] as const,
  );

export async function invalidateFollowingFeed(
  options?: { refetchType?: 'none' },
  scope = getSocialScope(),
): Promise<void> {
  const { default: service } = await import('#app/core/ReactQueryService');
  await Promise.all(
    followingFeedPrefixes(scope).map(async (queryKey) =>
      service.queryClient.invalidateQueries({ queryKey, ...options }),
    ),
  );
}

export const isFeedUnavailable = (error: unknown): boolean =>
  (error instanceof SocialHttpError &&
    [401, 403, 404, 410].includes(error.httpStatus)) ||
  (error instanceof SocialApiError && error.kind === 'auth');

export const sharedPostOptions = (
  commentId: string,
  scope = getSocialScope(),
) =>
  queryOptions({
    queryKey: [...scope, 'sharedPost', { commentId }] as const,
    ...cachePolicy.sharedPost,
    ...socialRead(async (options) => {
      if (!isSocialReady() || getSocialScope() !== scope) {
        throw new SocialApiError('auth', false, options.deadline ?? Date.now());
      }
      try {
        return await socialApiClient.fetchFeedItemByCommentId(
          { commentId },
          options,
        );
      } catch (error) {
        // Replace a previously cached post, including on later offline visits.
        if (isFeedUnavailable(error)) return null;
        throw error;
      }
    }),
  });

/** Pagination and local engagement changes must not replay an old window
 * against events that arrived after that HTTP read. */
export type FeedWindow = FeedResponse & { reconciledAt?: number };
type Page = FeedWindow & { reconcile?: 'warm' | 'reset' };
type FeedData = InfiniteData<Page, string | undefined>;
type FeedContext = QueryFunctionContext<readonly unknown[], string | undefined>;

async function readPage(
  request: SocialFeedRequest,
  limit: number,
  cursor: string | undefined,
  backward: boolean,
  signal: AbortSignal,
): Promise<FeedResponse> {
  const paging = !cursor
    ? { limit }
    : backward
      ? { limit, newerThan: cursor }
      : { limit, olderThan: cursor };
  const options = requestOptions(signal);
  switch (request.action) {
    case 'fetchFeed':
      return socialApiClient.fetchFeed(
        { ...request.options, ...paging },
        options,
      );
    case 'fetchTraderFeed':
      return socialApiClient.fetchTraderFeed(
        { ...request.options, ...paging },
        options,
      );
    case 'fetchTokenFeed':
      return socialApiClient.fetchTokenFeed(
        { ...request.options, ...paging },
        options,
      );
    default:
      return request satisfies never;
  }
}

/** TanStack's ordinary refetch starts at the first retained cursor and walks
 * every page. Ask for one page, then reconcile it at commit time. A page
 * fetched by scrolling (or edited by a mutation) has no reconciliation tag. */
export function socialFeedOptions(
  request: SocialFeedRequest | null,
  limit = FEED_PAGE_LIMIT,
  scope = getSocialScope(),
  { reset = false, windowed = true } = {},
) {
  const queryKey = request
    ? buildSocialFeedQueryKey(request, limit, scope)
    : ([...scope, 'idleFeed'] as const);
  const { maxPages, ...policy } = cachePolicy.feed;
  return {
    queryKey,
    ...policy,
    ...socialRequestPolicy,
    pages: 1,
    // Only virtualized global feeds support scrolling back into evicted pages.
    ...(windowed
      ? { maxPages, getPreviousPageParam: getSocialFeedPreviousPageParam }
      : {}),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: getSocialFeedNextPageParam,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    queryFn: async ({
      client,
      signal,
      pageParam,
      direction,
    }: FeedContext): Promise<Page> => {
      if (!request || !isSocialReady() || scope !== getSocialScope()) {
        throw new SocialApiError('auth', false, Date.now());
      }
      const old = client.getQueryData<FeedData>(queryKey);
      const backward = direction === 'backward';
      const head =
        !backward &&
        (pageParam === undefined || pageParam === old?.pageParams[0]);
      try {
        const page = await readPage(
          request,
          limit,
          head ? undefined : pageParam,
          backward,
          signal,
        );
        return head
          ? {
              ...page,
              reconcile: reset ? 'reset' : 'warm',
              reconciledAt: Math.max(
                Date.now(),
                (old?.pages[0]?.reconciledAt ?? 0) + 1,
              ),
            }
          : page;
      } catch (error) {
        if (
          !signal.aborted &&
          scope === getSocialScope() &&
          old &&
          isFeedUnavailable(error)
        ) {
          client.setQueryData<FeedData>(
            queryKey,
            { pages: [], pageParams: [] },
            { updatedAt: 0 },
          );
        }
        throw error;
      }
    },
    structuralSharing: (previous: unknown, incoming: unknown): FeedData => {
      const next = incoming as FeedData;
      const old = previous as FeedData | undefined;
      const first = next.pages[0];
      if (next.pages.length !== 1 || !first?.reconcile) {
        return replaceEqualDeep(old, next);
      }
      const { reconcile, ...page } = first;
      return replaceEqualDeep(
        old,
        reconcileFeedWindow(
          reconcile === 'reset' ? undefined : old,
          page,
          windowed ? maxPages : undefined,
        ),
      );
    },
  };
}
