import { HttpError } from '@metamask/controller-utils';
import { createEndpoints, type SocialRequest } from './index';

const options = {
  deadline: 1700000015000,
  signal: new AbortController().signal,
};
const addressOrId = 'trader/one';
const commentId = 'comment/one';
const cursor = '+/==&';
const targets = ['trader/one', 'trader+two'];
const reactionPath = '/api/v1/swap-comment/comment%2Fone/reaction';
const copyIntent = {
  origin: { kind: 'comment', id: commentId },
  copierAccount: {
    caip10: 'eip155:1:0x0000000000000000000000000000000000000001',
  },
  execution: { product: 'perps', oid: '12345' },
} as const;
const comment = {
  commentText: 'Opened a position',
  source: 'composer',
  tradeInFlight: {
    chain: 'hyperliquid',
    orderId: '12345',
    tokenAddress: 'BTC',
  },
} as const;

type Endpoints = ReturnType<typeof createEndpoints>;
type RouteCase = [
  operation: keyof Endpoints,
  invoke: (api: Endpoints) => Promise<unknown>,
  path: string,
  overrides?: Parameters<SocialRequest>[2],
];

describe('Social endpoints', () => {
  it.each<RouteCase>([
    [
      'fetchFeed',
      async (api): Promise<unknown> =>
        api.fetchFeed(
          {
            scope: 'all',
            chains: ['eip155:1', 'eip155:999'],
            assetIds: ['eip155:1/slip44:60', 'eip155:999/perp:BTC'],
            profileId: 'trader',
            commentedOnly: true,
            limit: 10,
            olderThan: cursor,
          },
          options,
        ),
      '/api/v1/feed?scope=all&chains=eip155%3A1&chains=eip155%3A999&assetIds=eip155%3A1%2Fslip44%3A60&assetIds=eip155%3A999%2Fperp%3ABTC&profileId=trader&commentedOnly=true&limit=10&olderThan=%2B%2F%3D%3D%26',
    ],
    [
      'fetchFeed',
      async (api): Promise<unknown> =>
        api.fetchFeed(
          { scope: 'trending', commentedOnly: false, chains: [] },
          options,
        ),
      '/api/v1/feed?scope=trending',
    ],
    [
      'fetchFeedItemByCommentId',
      async (api): Promise<unknown> =>
        api.fetchFeedItemByCommentId({ commentId }, options),
      '/api/v1/feed/items/by-comment/comment%2Fone',
    ],
    [
      'fetchTraderFeed',
      async (api): Promise<unknown> =>
        api.fetchTraderFeed(
          { addressOrId, commentedOnly: true, newerThan: cursor },
          options,
        ),
      '/api/v1/traders/trader%2Fone/feed?commentedOnly=true&newerThan=%2B%2F%3D%3D%26',
    ],
    [
      'fetchTokenFeed',
      async (api): Promise<unknown> =>
        api.fetchTokenFeed(
          {
            chain: 'hyperliquid',
            contractAddress: 'dex:BTC',
            status: 'open',
            limit: 5,
            olderThan: cursor,
          },
          options,
        ),
      '/api/v1/tokens/hyperliquid/dex%3ABTC/feed?status=open&limit=5&olderThan=%2B%2F%3D%3D%26',
    ],
    [
      'fetchLeaderboard',
      async (api): Promise<unknown> =>
        api.fetchLeaderboard(
          { sort: 'roi', chains: ['base', 'ethereum'], limit: 20 },
          options,
        ),
      '/api/v1/leaderboard?sort=roi&chains=base&chains=ethereum&limit=20',
    ],
    [
      'fetchTraderProfile',
      async (api): Promise<unknown> =>
        api.fetchTraderProfile({ addressOrId }, options),
      '/api/v1/traders/trader%2Fone/profile',
    ],
    [
      'fetchOpenPositions',
      async (api): Promise<unknown> =>
        api.fetchOpenPositions(
          { addressOrId, chain: 'base', sort: 'latest', limit: 10, page: 3 },
          options,
        ),
      '/api/v2/traders/trader%2Fone/positions/open?chain=base&limit=10&page=3',
    ],
    [
      'fetchClosedPositions',
      async (api): Promise<unknown> =>
        api.fetchClosedPositions(
          { addressOrId, chain: 'base', sort: 'latest', limit: 10, page: 3 },
          options,
        ),
      '/api/v1/traders/trader%2Fone/positions/closed?chain=base&sort=latest&limit=10&page=3',
    ],
    [
      'fetchPositionById',
      async (api): Promise<unknown> =>
        api.fetchPositionById({ positionId: 'position/one' }, options),
      '/api/v1/traders/position/position%2Fone',
    ],
    [
      'fetchFollowers',
      async (api): Promise<unknown> =>
        api.fetchFollowers({ addressOrId, mutuals: true }, options),
      '/api/v1/traders/trader%2Fone/followers?mutuals=true',
    ],
    [
      'fetchTraderFollowing',
      async (api): Promise<unknown> =>
        api.fetchTraderFollowing({ addressOrId }, options),
      '/api/v1/traders/trader%2Fone/following',
    ],
    [
      'fetchFollowing',
      async (api): Promise<unknown> => api.fetchFollowing(options),
      '/api/v1/users/me/following',
    ],
    [
      'fetchMyFollowers',
      async (api): Promise<unknown> => api.fetchMyFollowers(options),
      '/api/v1/users/me/followers',
    ],
    [
      'follow',
      async (api): Promise<unknown> => api.follow({ targets }, options),
      '/api/v1/users/me/follows',
      { method: 'PUT', body: { targets } },
    ],
    [
      'unfollow',
      async (api): Promise<unknown> => api.unfollow({ targets }, options),
      '/api/v1/users/me/follows?targets=trader%2Fone&targets=trader%2Btwo',
      { method: 'DELETE' },
    ],
    [
      'refreshNotificationPreferencesCache',
      async (api): Promise<unknown> =>
        api.refreshNotificationPreferencesCache(options),
      '/api/v1/notifications/preferences/cache-refresh',
      { method: 'POST', response: 'void' },
    ],
    [
      'block',
      async (api): Promise<unknown> =>
        api.block({ commentId, reason: 'spam' }, options),
      '/api/v1/moderation/block',
      { method: 'PUT', body: { commentId, reason: 'spam' }, response: 'void' },
    ],
    [
      'unblockProfile',
      async (api): Promise<unknown> =>
        api.unblockProfile({ profileId: addressOrId }, options),
      '/api/v1/moderation/blocks/profiles/trader%2Fone',
      { method: 'DELETE', response: 'void' },
    ],
    [
      'fetchBlockedProfiles',
      async (api): Promise<unknown> =>
        api.fetchBlockedProfiles({ cursor }, options),
      '/api/v1/moderation/blocks/profiles?cursor=%2B%2F%3D%3D%26',
    ],
    [
      'fetchBlockedContent',
      async (api): Promise<unknown> =>
        api.fetchBlockedContent(undefined, options),
      '/api/v1/moderation/blocks/content',
    ],
    [
      'fetchModerationStatus',
      async (api): Promise<unknown> => api.fetchModerationStatus(options),
      '/api/v1/moderation/status',
    ],
    [
      'reactToComment',
      async (api): Promise<unknown> =>
        api.reactToComment({ commentId, emotion: '👍' }, options),
      reactionPath,
      { method: 'PUT', body: { emotion: '👍' } },
    ],
    [
      'removeCommentReaction',
      async (api): Promise<unknown> =>
        api.removeCommentReaction({ commentId }, options),
      reactionPath,
      { method: 'DELETE' },
    ],
    [
      'translateComment',
      async (api): Promise<unknown> =>
        api.translateComment({ commentId, targetLanguage: 'es' }, options),
      '/api/v1/swap-comment/comment%2Fone/translate',
      { method: 'POST', body: { targetLanguage: 'es' } },
    ],
    [
      'createSwapComment',
      async (api): Promise<unknown> => api.createSwapComment(comment, options),
      '/api/v1/swap-comments',
      { method: 'POST', body: comment },
    ],
    [
      'createCopyTradeIntent',
      async (api): Promise<unknown> =>
        api.createCopyTradeIntent(copyIntent, options),
      '/api/v1/copy-trade-intents',
      { method: 'POST', body: copyIntent },
    ],
    [
      'fetchQuoteTokens',
      async (api): Promise<unknown> => api.fetchQuoteTokens(options),
      '/api/v1/tokens/quote-tokens',
    ],
    [
      'fetchSupportedNetworks',
      async (api): Promise<unknown> => api.fetchSupportedNetworks(options),
      '/api/v1/supportedNetworks',
    ],
    [
      'fetchTrendingGifs',
      async (api): Promise<unknown> =>
        api.fetchTrendingGifs(
          { page: 3, per_page: 10, locale: 'en_US' },
          options,
        ),
      '/api/v1/gifs/trending?page=3&per_page=10&locale=en_US',
    ],
    [
      'searchGifs',
      async (api): Promise<unknown> =>
        api.searchGifs(
          {
            q: 'cats & dogs',
            provider: 'klipy',
            enabled: false,
            offset: 0,
            unused: undefined,
          },
          options,
        ),
      '/api/v1/gifs/search?q=cats+%26+dogs&provider=klipy&enabled=false&offset=0',
    ],
  ])(
    'sends %s exactly once (case %#)',
    async (...[operation, invoke, path, overrides]: RouteCase) => {
      const request = jest.fn();
      const api = createEndpoints(request);

      await invoke(api);

      expect(request).toHaveBeenCalledTimes(1);
      expect(request).toHaveBeenCalledWith(operation, path, {
        ...options,
        ...overrides,
      });
    },
  );

  it('keeps fetchMyFollowing as an alias for the viewer’s following list', async () => {
    const request = jest.fn();
    const api = createEndpoints(request);

    await api.fetchMyFollowing(options);

    expect(request).toHaveBeenCalledWith(
      'fetchFollowing',
      '/api/v1/users/me/following',
      options,
    );
  });

  it('preserves the HTTP error for a shared post unavailable to the viewer', async () => {
    const error = new HttpError(404);
    const api = createEndpoints(jest.fn().mockRejectedValue(error));

    const result = api.fetchFeedItemByCommentId({ commentId });

    await expect(result).rejects.toBe(error);
  });

  it('does not replay a failed submission for an indexed position', async () => {
    const error = new HttpError(503);
    const request = jest.fn().mockRejectedValue(error);
    const body = { positionUid: 'position', commentText: 'Bought the dip' };

    const result = createEndpoints(request).createSwapComment(body);

    await expect(result).rejects.toBe(error);
    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith(
      'createSwapComment',
      '/api/v1/swap-comments',
      { method: 'POST', body },
    );
  });
});
