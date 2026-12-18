import { buildSocialIntegrationHarness } from '../../../../tests/integration/harnesses/social';
import { createDeferredPromise } from '@metamask/utils';
import { CancelledError, type InfiniteData } from '@tanstack/react-query';
import { waitFor } from '@testing-library/react-native';
import { getSocialScope, resetSocialSession } from '../session/lifecycle';
import { changeCommentReaction, requestCommentTranslation } from './engagement';
import {
  buildSocialFeedQueryKey,
  sharedPostOptions,
  type FeedWindow,
} from './feed';
import { moderationStatusOptions } from './moderation';
import type { SocialFeedRequest } from './socialFeedSource';
import {
  createAuthorComment,
  createCommentEngagement,
  createCommentTranslation,
  createFeedItem,
  createFeedResponse,
  createModerationStatusResponse,
  jsonResponse,
  setupSocialTestSession,
} from '../testUtils';

const requests: SocialFeedRequest[] = [
  { action: 'fetchFeed', options: { scope: 'trending', chains: [] } },
  {
    action: 'fetchTraderFeed',
    options: { addressOrId: 'trader', commentedOnly: true },
  },
  {
    action: 'fetchTokenFeed',
    options: { chain: 'hyperliquid', contractAddress: 'FOLD' },
  },
];
const fire = { emotion: '🔥', count: 2, profiles: [] };
const heart = { emotion: '❤️', count: 1, profiles: [] };
const post = createFeedItem({
  authorComment: createAuthorComment({
    engagement: createCommentEngagement({
      reactions: [fire, heart],
      userReaction: '🔥',
      replyCount: 3,
    }),
  }),
});
const commentId = createAuthorComment().uid;
const intent = { commentId, emotion: '❤️' };
const translation = { commentId, targetLanguage: 'fr' };
const viewer = 'viewer';

describe('Social comment engagement', () => {
  let harness: Awaited<ReturnType<typeof buildSocialIntegrationHarness>>;

  beforeEach(async () => {
    harness = await buildSocialIntegrationHarness(viewer);
  });

  afterEach(() => harness.destroy());

  it('reconciles samples and counts across all loaded feeds and the shared post without refreshing HTTP age', async () => {
    const { queryClient, fetchMock } = harness;
    const keys = requests.map((request) =>
      buildSocialFeedQueryKey(request, 30),
    );
    const shared = sharedPostOptions(commentId).queryKey;
    const other = createFeedItem({
      authorComment: createAuthorComment({ uid: 'other' }),
    });
    const first = createFeedResponse({ items: [other] });
    const second = {
      ...createFeedResponse({ items: [post, other] }),
      reconciledAt: 37,
    };
    const data = { pages: [first, second], pageParams: [undefined, 'next'] };
    const otherViewer = buildSocialFeedQueryKey(requests[0], 30, {
      ...getSocialScope(),
      profileId: 'other',
    });
    for (const key of [...keys, otherViewer]) {
      queryClient.setQueryData(key, data, { updatedAt: 37 });
    }
    queryClient.setQueryData(shared, post, { updatedAt: 38 });
    const confirmedHeart = {
      ...heart,
      count: 9,
      profiles: [{ id: viewer, name: 'River' }],
    };
    const confirmedFire = { ...fire, count: 1 };
    const result = createCommentEngagement({
      reactions: [confirmedHeart, confirmedFire],
      userReaction: '❤️',
    });
    fetchMock.mockResolvedValueOnce(jsonResponse(result));

    await changeCommentReaction(queryClient, intent);

    const engagement = {
      reactions: [confirmedFire, confirmedHeart],
      userReaction: '❤️',
      replyCount: 3,
    };
    for (const key of keys) {
      const cached = queryClient.getQueryData<InfiniteData<FeedWindow>>(key);
      expect(cached?.pages[1].items[0].authorComment?.engagement).toEqual(
        engagement,
      );
      expect(cached?.pages[1].items[1]).toBe(other);
      expect(cached?.pages[0]).toBe(first);
      expect(cached?.pages[1].pagination).toBe(second.pagination);
      expect(cached?.pages[1].reconciledAt).toBe(37);
      expect(cached?.pageParams).toBe(data.pageParams);
      expect(queryClient.getQueryState(key)?.dataUpdatedAt).toBe(37);
    }
    expect(queryClient.getQueryData(shared)?.authorComment?.engagement).toEqual(
      engagement,
    );
    expect(queryClient.getQueryState(shared)?.dataUpdatedAt).toBe(38);
    expect(queryClient.getQueryData(otherViewer)).toBe(data);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('removes a reaction idempotently and never recreates missing posts', async () => {
    const { queryClient, fetchMock } = harness;
    const key = sharedPostOptions(commentId).queryKey;
    queryClient.setQueryData(key, post);
    const removed = createCommentEngagement({ reactions: [heart] });
    fetchMock.mockImplementation(async () => jsonResponse(removed));

    await changeCommentReaction(queryClient, { commentId });
    await changeCommentReaction(queryClient, { commentId });

    expect(queryClient.getQueryData(key)?.authorComment?.engagement).toEqual({
      ...removed,
      replyCount: 3,
    });
    expect(fetchMock.mock.calls.map(([, init]) => init?.method)).toEqual([
      'DELETE',
      'DELETE',
    ]);
    expect(
      queryClient.getQueryData(buildSocialFeedQueryKey(requests[0], 30)),
    ).toBeUndefined();
  });

  it('prevents an in-flight shared-post refresh from undoing a confirmed reaction', async () => {
    const { queryClient, fetchMock } = harness;
    const options = sharedPostOptions(commentId);
    const stale = createDeferredPromise<Response>();
    const write = createDeferredPromise<Response>();
    const saved = createCommentEngagement({
      userReaction: '❤️',
      reactions: [heart],
    });
    queryClient.setQueryData(options.queryKey, post, { updatedAt: 1 });
    fetchMock
      .mockReturnValueOnce(write.promise)
      .mockReturnValueOnce(stale.promise);

    const pending = changeCommentReaction(queryClient, intent);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    await queryClient.invalidateQueries({
      queryKey: options.queryKey,
      refetchType: 'none',
    });
    const refresh = queryClient.query(options);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    write.resolve(jsonResponse(saved));
    await pending;
    expect(queryClient.getQueryState(options.queryKey)?.fetchStatus).toBe(
      'idle',
    );
    stale.resolve(jsonResponse(post));
    await refresh;

    expect(
      queryClient.getQueryData(options.queryKey)?.authorComment?.engagement,
    ).toMatchObject(saved);
    expect(queryClient.getQueryState(options.queryKey)?.dataUpdatedAt).toBe(1);
  });

  it('rolls back only the denied reaction and keeps newer shared-post data', async () => {
    const { queryClient, fetchMock } = harness;
    const shared = sharedPostOptions(commentId).queryKey;
    const status = moderationStatusOptions().queryKey;
    const key = buildSocialFeedQueryKey(requests[0], 30);
    const second = createFeedItem({
      authorComment: createAuthorComment({ uid: 'second' }),
    });
    const data = {
      pages: [createFeedResponse({ items: [post, second] })],
      pageParams: [undefined],
    };
    queryClient.setQueryData(key, data, { updatedAt: 42 });
    queryClient.setQueryData(shared, post);
    queryClient.setQueryData(status, createModerationStatusResponse());
    const denied = createDeferredPromise<Response>();
    const accepted = createCommentEngagement({
      userReaction: '🔥',
      reactions: [fire],
    });
    fetchMock
      .mockReturnValueOnce(denied.promise)
      .mockResolvedValueOnce(jsonResponse(accepted));

    const pending = changeCommentReaction(queryClient, intent);
    await expect(
      changeCommentReaction(queryClient, intent),
    ).rejects.toBeInstanceOf(CancelledError);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(
      queryClient.getQueryData(shared)?.authorComment?.engagement,
    ).toMatchObject({
      reactions: [
        { ...fire, count: 1 },
        { ...heart, count: 2 },
      ],
      userReaction: '❤️',
    });
    await changeCommentReaction(queryClient, {
      commentId: 'second',
      emotion: '🔥',
    });
    queryClient.setQueryData(shared, createFeedItem({ revision: 2 }));
    const refreshed = queryClient.getQueryData(shared);
    denied.resolve(jsonResponse({}, 403));

    await expect(pending).rejects.toMatchObject({ httpStatus: 403 });
    const rows = queryClient.getQueryData<typeof data>(key)?.pages[0].items;
    expect(rows?.[0]).toEqual(post);
    expect(rows?.[1].authorComment?.engagement).toMatchObject(accepted);
    expect(queryClient.getQueryState(key)?.dataUpdatedAt).toBe(42);
    expect(queryClient.getQueryData(shared)).toBe(refreshed);
    await waitFor(() =>
      expect(queryClient.getQueryState(status)?.isInvalidated).toBe(true),
    );
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('aborts outstanding writes on reset and ignores old responses after the same viewer signs back in', async () => {
    const { queryClient, fetchMock } = harness;
    const key = sharedPostOptions(commentId).queryKey;
    queryClient.setQueryData(key, post);
    const late = createDeferredPromise<Response>();
    fetchMock.mockReturnValue(late.promise);
    const pending = Promise.allSettled([
      changeCommentReaction(queryClient, intent),
      requestCommentTranslation(queryClient, translation),
    ]);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));

    resetSocialSession();
    await setupSocialTestSession(viewer);
    const current = sharedPostOptions(commentId).queryKey;
    queryClient.setQueryData(current, post);
    late.resolve(jsonResponse({}, 403));

    expect((await pending).map(({ status }) => status)).toEqual([
      'rejected',
      'rejected',
    ]);
    expect(
      fetchMock.mock.calls.every(([, init]) => init?.signal?.aborted),
    ).toBe(true);
    expect(queryClient.getQueryState(key)).toBeUndefined();
    expect(queryClient.getQueryData(current)).toBe(post);
    expect(queryClient.getMutationCache().getAll()).toHaveLength(0);
  });

  it('guards duplicate translation taps without conflating languages', async () => {
    const { queryClient, fetchMock } = harness;
    const first = createDeferredPromise<Response>();
    const translated = createCommentTranslation();
    fetchMock
      .mockReturnValueOnce(first.promise)
      .mockResolvedValueOnce(jsonResponse({}, 429));

    const pending = requestCommentTranslation(queryClient, translation);
    await expect(
      requestCommentTranslation(queryClient, translation),
    ).rejects.toBeInstanceOf(CancelledError);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const second = requestCommentTranslation(queryClient, {
      ...translation,
      targetLanguage: 'es',
    });
    first.resolve(jsonResponse(translated));

    await expect(second).rejects.toMatchObject({ httpStatus: 429 });
    await expect(pending).resolves.toEqual(translated);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(queryClient.getMutationCache().getAll()).toHaveLength(0);
  });

  it('keeps signed-out writes away from auth and HTTP', async () => {
    const { queryClient, fetchMock, auth } = harness;
    resetSocialSession();

    const outcomes = await Promise.allSettled([
      changeCommentReaction(queryClient, intent),
      requestCommentTranslation(queryClient, translation),
    ]);

    expect(outcomes.map(({ status }) => status)).toEqual([
      'rejected',
      'rejected',
    ]);
    expect(auth.getBearerToken).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
