import { partialMatchKey } from '@tanstack/react-query';
import {
  FEED_PAGE_LIMIT,
  buildSocialFeedQueryKey,
  followingFeedPrefixes,
  feedPrefix,
  invalidateFollowingFeed,
  toSocialFeedRequest,
  type FeedScope,
  type SocialFeedRequest,
} from './feed';
import {
  getSocialFeedNextPageParam,
  getSocialFeedPreviousPageParam,
  reconcileFeedWindow,
} from './feedPagination';
import { createFeedResponse, createFeedItem } from '../testUtils';
const mockFeedResponse = (
  items: ReturnType<typeof createFeedItem>[],
  olderCursor: string | null = null,
) =>
  createFeedResponse({ items, pagination: { olderCursor, newerCursor: null } });
const mockInvalidateQueries = jest.fn().mockResolvedValue(undefined);
jest.mock('#app/core/ReactQueryService', () => ({
  __esModule: true,
  default: {
    queryClient: {
      invalidateQueries: (...args: unknown[]) => mockInvalidateQueries(...args),
    },
  },
}));

const feedQueryKeyFor = (scope: FeedScope, limit = FEED_PAGE_LIMIT) => {
  const request = toSocialFeedRequest({ scope });
  if (!request) {
    throw new Error('expected a request');
  }
  return buildSocialFeedQueryKey(request, limit);
};

const traderRequest: SocialFeedRequest = {
  action: 'fetchTraderFeed',
  options: { addressOrId: '0xab/cd', commentedOnly: true },
};

describe('socialFeedQueries', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('buildSocialFeedQueryKey', () => {
    it('keys on the action, the request options, the page size, and the infinite marker', () => {
      expect(buildSocialFeedQueryKey(traderRequest, 3)).toStrictEqual([
        ...feedPrefix(),
        'fetchTraderFeed',
        { addressOrId: '0xab/cd', commentedOnly: true, limit: 3 },
        'infinite',
      ]);
    });
  });

  describe('followingFeedPrefixes', () => {
    const matchesAnyPrefix = (key: readonly unknown[]) =>
      followingFeedPrefixes().some((prefix) => partialMatchKey(key, prefix));

    it.each(['following', 'following_v1'] as const)(
      'matches the %s feed at every page size',
      (scope) => {
        const keys = [feedQueryKeyFor(scope), feedQueryKeyFor(scope, 3)];

        const matches = keys.map(matchesAnyPrefix);

        expect(matches).toStrictEqual([true, true]);
      },
    );

    it.each(['trending', 'all', 'leaderboard'] as const)(
      'does not match the %s feed',
      (scope) => {
        const key = feedQueryKeyFor(scope);

        const matches = matchesAnyPrefix(key);

        expect(matches).toBe(false);
      },
    );

    it('does not match a trader feed', () => {
      const key = buildSocialFeedQueryKey(traderRequest, FEED_PAGE_LIMIT);

      const matches = matchesAnyPrefix(key);

      expect(matches).toBe(false);
    });
  });

  it('honors removals in the returned interval without losing older cards or opaque cursors', () => {
    const item = (id: string, second: number) =>
      createFeedItem({
        feedItemId: id,
        occurredAt: `2026-01-01T00:00:0${second}.000Z`,
      });
    const previous = {
      pages: [
        mockFeedResponse(
          [item('removed', 4), item('still-here', 3), item('pushed-off', 2)],
          'old-cursor',
        ),
        mockFeedResponse([item('tail', 1)], 'last-cursor'),
      ],
      pageParams: [undefined, 'old-cursor'],
    };

    const next = reconcileFeedWindow(
      previous,
      mockFeedResponse([item('new', 5), item('still-here', 3)], 'new-cursor'),
      10,
    );

    expect(
      next.pages.flatMap((page) => page.items.map((row) => row.feedItemId)),
    ).toEqual(['new', 'still-here', 'pushed-off', 'tail']);
    expect(next.pageParams).toEqual([undefined, 'new-cursor', 'old-cursor']);
    expect(getSocialFeedNextPageParam(next.pages[2])).toBe('last-cursor');
  });

  describe('invalidateFollowingFeed', () => {
    it('invalidates both following feeds', async () => {
      await invalidateFollowingFeed();

      expect(mockInvalidateQueries).toHaveBeenCalledTimes(2);
      expect(mockInvalidateQueries).toHaveBeenCalledWith({
        queryKey: [...feedPrefix(), 'fetchFeed', { scope: 'following' }],
      });
      expect(mockInvalidateQueries).toHaveBeenCalledWith({
        queryKey: [...feedPrefix(), 'fetchFeed', { scope: 'following_v1' }],
      });
    });

    it('marks both following feeds stale without refetching', async () => {
      await invalidateFollowingFeed({ refetchType: 'none' });

      expect(mockInvalidateQueries).toHaveBeenCalledWith({
        queryKey: [...feedPrefix(), 'fetchFeed', { scope: 'following' }],
        refetchType: 'none',
      });
      expect(mockInvalidateQueries).toHaveBeenCalledWith({
        queryKey: [...feedPrefix(), 'fetchFeed', { scope: 'following_v1' }],
        refetchType: 'none',
      });
    });
  });

  describe('getSocialFeedNextPageParam', () => {
    it('returns the older cursor, or undefined once the feed is exhausted', () => {
      expect(getSocialFeedNextPageParam(mockFeedResponse([], 'cursor-1'))).toBe(
        'cursor-1',
      );
      expect(getSocialFeedNextPageParam(mockFeedResponse([]))).toBeUndefined();
    });
  });

  describe('getSocialFeedPreviousPageParam', () => {
    const pageWithNewer = {
      items: [createFeedItem()],
      pagination: { olderCursor: 'older-2', newerCursor: 'newer-1' },
    };

    it('returns the newer cursor of a first page that was not the newest', () => {
      expect(
        getSocialFeedPreviousPageParam(pageWithNewer, [pageWithNewer], 'c-1'),
      ).toBe('newer-1');
    });

    it('stops at the newest page, an empty page, or a missing cursor', () => {
      expect(
        getSocialFeedPreviousPageParam(
          pageWithNewer,
          [pageWithNewer],
          undefined,
        ),
      ).toBeUndefined();
      const emptyPage = { ...pageWithNewer, items: [] };
      expect(
        getSocialFeedPreviousPageParam(emptyPage, [emptyPage], 'c-1'),
      ).toBeUndefined();
      const noCursor = mockFeedResponse([createFeedItem()]);
      expect(
        getSocialFeedPreviousPageParam(noCursor, [noCursor], 'c-1'),
      ).toBeUndefined();
    });
  });
});
