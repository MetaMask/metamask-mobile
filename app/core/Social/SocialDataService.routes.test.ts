import { buildTestService, viewer } from './testUtils/dataService';
import { jsonResponse } from './testUtils';
import type { SocialDataService } from './SocialDataService';

let harness: ReturnType<typeof buildTestService>;
beforeEach(() => {
  harness = buildTestService();
});
afterEach(() => harness.service.destroy());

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

type RouteCase = [
  operation: keyof SocialDataService,
  invoke: (service: SocialDataService) => Promise<unknown>,
  path: string,
  overrides?: { method: string; body?: unknown; response?: 'void' },
];

describe('SocialDataService routes', () => {
  it.each<RouteCase>([
    [
      'fetchFeed',
      async (service): Promise<unknown> =>
        service.fetchFeed(viewer, {
          scope: 'all',
          chains: ['eip155:1', 'eip155:999'],
          assetIds: ['eip155:1/slip44:60', 'eip155:999/perp:BTC'],
          profileId: 'trader',
          commentedOnly: true,
          limit: 10,
          olderThan: cursor,
        }),
      '/api/v1/feed?scope=all&chains=eip155%3A1&chains=eip155%3A999&assetIds=eip155%3A1%2Fslip44%3A60&assetIds=eip155%3A999%2Fperp%3ABTC&profileId=trader&commentedOnly=true&limit=10&olderThan=%2B%2F%3D%3D%26',
    ],
    [
      'fetchFeed',
      async (service): Promise<unknown> =>
        service.fetchFeed(viewer, {
          scope: 'trending',
          commentedOnly: false,
          chains: [],
        }),
      '/api/v1/feed?scope=trending',
    ],
    [
      'fetchFeedItemByCommentId',
      async (service): Promise<unknown> =>
        service.fetchFeedItemByCommentId(viewer, { commentId }),
      '/api/v1/feed/items/by-comment/comment%2Fone',
    ],
    [
      'fetchTraderFeed',
      async (service): Promise<unknown> =>
        service.fetchTraderFeed(viewer, {
          addressOrId,
          commentedOnly: true,
          newerThan: cursor,
        }),
      '/api/v1/traders/trader%2Fone/feed?commentedOnly=true&newerThan=%2B%2F%3D%3D%26',
    ],
    [
      'fetchTokenFeed',
      async (service): Promise<unknown> =>
        service.fetchTokenFeed(viewer, {
          chain: 'hyperliquid',
          contractAddress: 'dex:BTC',
          status: 'open',
          limit: 5,
          olderThan: cursor,
        }),
      '/api/v1/tokens/hyperliquid/dex%3ABTC/feed?status=open&limit=5&olderThan=%2B%2F%3D%3D%26',
    ],
    [
      'fetchLeaderboard',
      async (service): Promise<unknown> =>
        service.fetchLeaderboard(viewer, {
          sort: 'roi',
          chains: ['base', 'ethereum'],
          limit: 20,
        }),
      '/api/v1/leaderboard?sort=roi&chains=base&chains=ethereum&limit=20',
    ],
    [
      'fetchTraderProfile',
      async (service): Promise<unknown> =>
        service.fetchTraderProfile(viewer, { addressOrId }),
      '/api/v1/traders/trader%2Fone/profile',
    ],
    [
      'fetchOpenPositions',
      async (service): Promise<unknown> =>
        service.fetchOpenPositions(viewer, {
          addressOrId,
          chain: 'base',
          sort: 'latest',
          limit: 10,
          page: 3,
        }),
      '/api/v2/traders/trader%2Fone/positions/open?chain=base&limit=10&page=3',
    ],
    [
      'fetchClosedPositions',
      async (service): Promise<unknown> =>
        service.fetchClosedPositions(viewer, {
          addressOrId,
          chain: 'base',
          sort: 'latest',
          limit: 10,
          page: 3,
        }),
      '/api/v1/traders/trader%2Fone/positions/closed?chain=base&sort=latest&limit=10&page=3',
    ],
    [
      'fetchPositionById',
      async (service): Promise<unknown> =>
        service.fetchPositionById(viewer, { positionId: 'position/one' }),
      '/api/v1/traders/position/position%2Fone',
    ],
    [
      'fetchFollowers',
      async (service): Promise<unknown> =>
        service.fetchFollowers(viewer, { addressOrId, mutuals: true }),
      '/api/v1/traders/trader%2Fone/followers?mutuals=true',
    ],
    [
      'fetchTraderFollowing',
      async (service): Promise<unknown> =>
        service.fetchTraderFollowing(viewer, { addressOrId }),
      '/api/v1/traders/trader%2Fone/following',
    ],
    [
      'fetchFollowing',
      async (service): Promise<unknown> => service.fetchFollowing(viewer),
      '/api/v1/users/me/following',
    ],
    [
      'fetchMyFollowers',
      async (service): Promise<unknown> => service.fetchMyFollowers(viewer),
      '/api/v1/users/me/followers',
    ],
    [
      'follow',
      async (service): Promise<unknown> => service.follow(viewer, { targets }),
      '/api/v1/users/me/follows',
      { method: 'PUT', body: { targets } },
    ],
    [
      'unfollow',
      async (service): Promise<unknown> =>
        service.unfollow(viewer, { targets }),
      '/api/v1/users/me/follows?targets=trader%2Fone&targets=trader%2Btwo',
      { method: 'DELETE' },
    ],
    [
      'refreshNotificationPreferencesCache',
      async (service): Promise<unknown> =>
        service.refreshNotificationPreferencesCache(viewer),
      '/api/v1/notifications/preferences/cache-refresh',
      { method: 'POST', response: 'void' },
    ],
    [
      'block',
      async (service): Promise<unknown> =>
        service.block(viewer, { commentId, reason: 'spam' }),
      '/api/v1/moderation/block',
      { method: 'PUT', body: { commentId, reason: 'spam' }, response: 'void' },
    ],
    [
      'unblockProfile',
      async (service): Promise<unknown> =>
        service.unblockProfile(viewer, { profileId: addressOrId }),
      '/api/v1/moderation/blocks/profiles/trader%2Fone',
      { method: 'DELETE', response: 'void' },
    ],
    [
      'fetchBlockedProfiles',
      async (service): Promise<unknown> =>
        service.fetchBlockedProfiles(viewer, { cursor }),
      '/api/v1/moderation/blocks/profiles?cursor=%2B%2F%3D%3D%26',
    ],
    [
      'fetchBlockedContent',
      async (service): Promise<unknown> =>
        service.fetchBlockedContent(viewer, {}),
      '/api/v1/moderation/blocks/content',
    ],
    [
      'fetchModerationStatus',
      async (service): Promise<unknown> =>
        service.fetchModerationStatus(viewer),
      '/api/v1/moderation/status',
    ],
    [
      'reactToComment',
      async (service): Promise<unknown> =>
        service.reactToComment(viewer, { commentId, emotion: '👍' }),
      reactionPath,
      { method: 'PUT', body: { emotion: '👍' } },
    ],
    [
      'removeCommentReaction',
      async (service): Promise<unknown> =>
        service.removeCommentReaction(viewer, { commentId }),
      reactionPath,
      { method: 'DELETE' },
    ],
    [
      'translateComment',
      async (service): Promise<unknown> =>
        service.translateComment(viewer, { commentId, targetLanguage: 'es' }),
      '/api/v1/swap-comment/comment%2Fone/translate',
      { method: 'POST', body: { targetLanguage: 'es' } },
    ],
    [
      'createSwapComment',
      async (service): Promise<unknown> =>
        service.createSwapComment(viewer, comment),
      '/api/v1/swap-comments',
      { method: 'POST', body: comment },
    ],
    [
      'createCopyTradeIntent',
      async (service): Promise<unknown> =>
        service.createCopyTradeIntent(viewer, copyIntent),
      '/api/v1/copy-trade-intents',
      { method: 'POST', body: copyIntent },
    ],
    [
      'fetchQuoteTokens',
      async (service): Promise<unknown> => service.fetchQuoteTokens(viewer),
      '/api/v1/tokens/quote-tokens',
    ],
    [
      'fetchSupportedNetworks',
      async (service): Promise<unknown> =>
        service.fetchSupportedNetworks(viewer),
      '/api/v1/supportedNetworks',
    ],
    [
      'fetchTrendingGifs',
      async (service): Promise<unknown> =>
        service.fetchTrendingGifs(viewer, {
          page: 3,
          per_page: 10,
          locale: 'en_US',
        }),
      '/api/v1/gifs/trending?page=3&per_page=10&locale=en_US',
    ],
    [
      'searchGifs',
      async (service): Promise<unknown> =>
        service.searchGifs(viewer, {
          q: 'cats & dogs',
          provider: 'klipy',
          enabled: false,
          offset: 0,
          unused: undefined,
        }),
      '/api/v1/gifs/search?q=cats+%26+dogs&provider=klipy&enabled=false&offset=0',
    ],
  ])(
    'sends %s exactly once (case %#)',
    async (...[operation, invoke, path, overrides]: RouteCase) => {
      const { request, service, onAttempt } = harness;
      request.mockResolvedValueOnce(jsonResponse({}));

      const result = await invoke(service);

      expect(result).toEqual(overrides?.response === 'void' ? undefined : {});
      expect(request).toHaveBeenCalledTimes(1);
      expect(request).toHaveBeenCalledWith(
        `https://social.example.invalid${path}`,
        expect.objectContaining({
          method: overrides?.method ?? 'GET',
          body: JSON.stringify(overrides?.body),
        }),
      );
      expect(onAttempt).toHaveBeenCalledWith(
        expect.objectContaining({ operation }),
      );
    },
  );

  it('preserves the HTTP error for a shared post unavailable to the viewer', async () => {
    harness.request.mockResolvedValueOnce(jsonResponse({}, 404));

    const result = harness.service.fetchFeedItemByCommentId(viewer, {
      commentId,
    });

    await expect(result).rejects.toMatchObject({ httpStatus: 404 });
  });

  it('does not replay a failed submission for an indexed position', async () => {
    harness.request.mockResolvedValueOnce(jsonResponse({}, 503));
    const body = { positionUid: 'position', commentText: 'Bought the dip' };

    const result = harness.service.createSwapComment(viewer, body);

    await expect(result).rejects.toMatchObject({ httpStatus: 503 });
    expect(harness.request).toHaveBeenCalledTimes(1);
  });
});
