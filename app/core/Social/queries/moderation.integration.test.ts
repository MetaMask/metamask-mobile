import { buildSocialIntegrationHarness } from '../../../../tests/integration/harnesses/social';
import { createDeferredPromise } from '@metamask/utils';
import { waitFor } from '@testing-library/react-native';
import { socialScopeKey, getSocialScope, resetSocialSession } from '../session';
import {
  blockedIds,
  blockListOptions,
  changeSocialBlock,
  moderationStatusOptions,
  submitSocialAppeal,
} from './moderation';
import {
  createBlockedContentResponse,
  createBlockedProfilesResponse,
  createModerationStatusResponse,
  jsonResponse,
  setupSocialTestSession,
} from '../testUtils';

describe('Viewer moderation through Mobile React Query', () => {
  let harness: Awaited<ReturnType<typeof buildSocialIntegrationHarness>>;
  const viewer = 'viewer';
  const profile = createBlockedProfilesResponse().items[0];
  const comment = createBlockedContentResponse().items[0];
  const profileId = profile.profile.profileId;

  beforeEach(async () => {
    harness = await buildSocialIntegrationHarness(viewer);
  });

  afterEach(() => harness.destroy());

  it('follows opaque cursors, stops at null and excludes replies from comment IDs', async () => {
    const { queryClient, fetchMock } = harness;
    const cursor = '+/==&';
    fetchMock
      .mockResolvedValueOnce(
        jsonResponse(createBlockedProfilesResponse({ cursor })),
      )
      .mockResolvedValueOnce(
        jsonResponse(createBlockedProfilesResponse({ items: [] })),
      )
      .mockResolvedValueOnce(
        jsonResponse(
          createBlockedContentResponse({
            items: [{ ...comment, id: 'reply', type: 'reply' }],
            cursor,
          }),
        ),
      )
      .mockResolvedValueOnce(jsonResponse(createBlockedContentResponse()));

    const profiles = await queryClient.query(blockListOptions('profiles'));
    const comments = await queryClient.query(blockListOptions('comments'));

    expect(blockedIds(profiles)).toEqual(new Set([profileId]));
    expect(blockedIds(comments)).toEqual(new Set([comment.id]));
    expect(
      fetchMock.mock.calls.map(
        ([url]) => typeof url === 'string' && url.split('/blocks/')[1],
      ),
    ).toEqual([
      'profiles',
      'profiles?cursor=%2B%2F%3D%3D%26',
      'content',
      'content?cursor=%2B%2F%3D%3D%26',
    ]);
  });

  it.each(['profiles', 'comments'] as const)(
    'caps runaway %s pagination at 20 pages',
    async (kind) => {
      const { queryClient, fetchMock } = harness;
      fetchMock.mockImplementation(async () =>
        jsonResponse({ items: [], cursor: 'next' }),
      );

      await queryClient.query(blockListOptions(kind));

      expect(fetchMock).toHaveBeenCalledTimes(20);
    },
  );

  it('cancels a stale GET and holds suppression until a post-write read agrees', async () => {
    const { queryClient, fetchMock } = harness;
    const stale = createDeferredPromise<Response>();
    const options = blockListOptions('profiles');
    const empty = createBlockedProfilesResponse({ items: [] });
    fetchMock
      .mockReturnValueOnce(stale.promise)
      .mockResolvedValueOnce(jsonResponse(undefined, 204))
      .mockResolvedValueOnce(jsonResponse(empty))
      .mockResolvedValueOnce(jsonResponse(createBlockedProfilesResponse()))
      .mockResolvedValueOnce(jsonResponse(empty));
    const oldRead = queryClient.query(options).catch((error: unknown) => error);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

    await changeSocialBlock(queryClient, { block: { profileId } });
    stale.resolve(jsonResponse(empty));
    await oldRead;
    await waitFor(() =>
      expect(queryClient.getQueryState(options.queryKey)?.isInvalidated).toBe(
        true,
      ),
    );
    const lagging = await queryClient.query(options);

    expect(fetchMock.mock.calls[0][1]?.signal?.aborted).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(blockedIds(lagging).has(profileId)).toBe(true);
    await queryClient.invalidateQueries({ queryKey: options.queryKey });
    expect(blockedIds(await queryClient.query(options)).has(profileId)).toBe(
      true,
    );
    await queryClient.invalidateQueries({ queryKey: options.queryKey });
    expect(blockedIds(await queryClient.query(options)).has(profileId)).toBe(
      false,
    );
  });

  it('isolates concurrent targets, skips duplicate taps and rolls back only the denied block', async () => {
    const { queryClient, fetchMock } = harness;
    const denied = createDeferredPromise<Response>();
    const { queryKey } = blockListOptions('profiles');
    const status = moderationStatusOptions().queryKey;
    queryClient.setQueryData(status, createModerationStatusResponse());
    fetchMock
      .mockReturnValueOnce(denied.promise)
      .mockResolvedValueOnce(jsonResponse(undefined, 204));

    const first = changeSocialBlock(queryClient, { block: { profileId } });
    const duplicate = changeSocialBlock(queryClient, { block: { profileId } });
    await changeSocialBlock(queryClient, { block: { profileId: 'second' } });
    expect(blockedIds(queryClient.getQueryData(queryKey))).toEqual(
      new Set([profileId, 'second']),
    );
    denied.resolve(jsonResponse({}, 403));

    await expect(first).rejects.toMatchObject({ httpStatus: 403 });
    await expect(duplicate).resolves.toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(blockedIds(queryClient.getQueryData(queryKey))).toEqual(
      new Set(['second']),
    );
    expect(queryClient.getQueryState(status)?.isInvalidated).toBe(true);
  });

  it('reconciles both lists, feeds and only the reported shared comment for this viewer', async () => {
    const { queryClient, fetchMock } = harness;
    const scope = getSocialScope();
    const commentId = comment.id;
    const affected = [
      blockListOptions('profiles').queryKey,
      blockListOptions('comments').queryKey,
      [...socialScopeKey(scope), 'feed', { scope: 'following' }],
      [...socialScopeKey(scope), 'sharedPost', { commentId }],
    ];
    const unaffected = [
      [...socialScopeKey(scope), 'sharedPost', { commentId: 'other' }],
      ['social', scope.generation, 'another-viewer', 'feed'],
    ];
    for (const key of [...affected, ...unaffected]) {
      queryClient.setQueryData(key, { serverIds: [], changes: [] });
    }
    fetchMock.mockResolvedValueOnce(jsonResponse(undefined, 204));

    await changeSocialBlock(queryClient, {
      block: { commentId, reason: 'privacy' },
    });

    expect(fetchMock.mock.calls[0][1]).toMatchObject({
      method: 'PUT',
      body: JSON.stringify({ commentId, reason: 'privacy' }),
    });
    expect(
      blockedIds(
        queryClient.getQueryData(blockListOptions('comments').queryKey),
      ).has(commentId),
    ).toBe(true);
    await waitFor(() => {
      for (const key of affected) {
        expect(queryClient.getQueryState(key)?.isInvalidated).toBe(true);
      }
    });
    for (const key of unaffected) {
      expect(queryClient.getQueryState(key)?.isInvalidated).toBe(false);
    }
  });

  it('keeps a reply block separate from a comment with the same ID', async () => {
    const { queryClient, fetchMock } = harness;
    fetchMock.mockResolvedValueOnce(jsonResponse(undefined, 204));

    await changeSocialBlock(queryClient, { block: { replyId: comment.id } });

    expect(fetchMock.mock.calls[0][1]?.body).toBe(
      JSON.stringify({ replyId: comment.id }),
    );
    expect(
      blockedIds(
        queryClient.getQueryData(blockListOptions('comments').queryKey),
      ).size,
    ).toBe(0);
  });

  it('keeps posts suppressed until a successful unblock and invalidates shared posts', async () => {
    const { queryClient, fetchMock } = harness;
    const shared = [
      ...socialScopeKey(getSocialScope()),
      'sharedPost',
      { commentId: comment.id },
    ];
    queryClient.setQueryData(shared, {});
    const options = blockListOptions('profiles');
    const deletion = createDeferredPromise<Response>();
    fetchMock
      .mockResolvedValueOnce(jsonResponse(createBlockedProfilesResponse()))
      .mockReturnValueOnce(deletion.promise);
    await queryClient.query(options);

    const result = changeSocialBlock(queryClient, { unblock: { profileId } });
    expect(
      blockedIds(queryClient.getQueryData(options.queryKey)).has(profileId),
    ).toBe(true);
    deletion.resolve(jsonResponse(undefined, 204));

    await expect(result).resolves.toBe(true);
    expect(fetchMock.mock.calls[1][1]?.method).toBe('DELETE');
    expect(
      blockedIds(queryClient.getQueryData(options.queryKey)).has(profileId),
    ).toBe(false);
    expect(queryClient.getQueryState(shared)?.isInvalidated).toBe(true);
  });

  it('ignores a retired write even after the same viewer signs in again', async () => {
    const { queryClient, fetchMock } = harness;
    const response = createDeferredPromise<Response>();
    const oldKey = blockListOptions('profiles').queryKey;
    fetchMock.mockReturnValue(response.promise);
    const pending = changeSocialBlock(queryClient, { block: { profileId } });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

    resetSocialSession();
    await setupSocialTestSession(viewer);
    response.resolve(jsonResponse({}, 403));

    await expect(pending).resolves.toBe(false);
    expect(fetchMock.mock.calls[0][1]?.signal?.aborted).toBe(true);
    expect(queryClient.getQueryState(oldKey)).toBeUndefined();
    expect(
      queryClient.getQueryState(blockListOptions('profiles').queryKey),
    ).toBeUndefined();
  });

  describe('appeals', () => {
    const body = {
      email: 'alex@example.invalid',
      description: 'Please review',
      title: 'Appeal',
    };

    it('authenticates the ticket and discards support details after submission', async () => {
      const { queryClient, fetchMock, breadcrumb } = harness;
      fetchMock.mockResolvedValueOnce(jsonResponse({ ticketId: '42' }, 201));

      const result = await submitSocialAppeal(
        queryClient,
        body,
        new AbortController().signal,
      );

      expect(result).toEqual({ ticketId: '42' });
      expect(fetchMock.mock.calls[0][1]).toMatchObject({
        method: 'POST',
        headers: { Authorization: 'Bearer test-bearer' },
        body: JSON.stringify(body),
      });
      expect(queryClient.getMutationCache().getAll()).toHaveLength(0);
      expect(breadcrumb.mock.calls).toEqual([
        [
          {
            category: 'social_service',
            data: {
              operation: 'submitSocialAppeal',
              durationMs: expect.any(Number),
              outcome: 'success',
              httpStatus: 201,
            },
          },
        ],
      ]);
    });

    it.each([400, 401, 429, 502, 504])(
      'propagates HTTP %s without retrying',
      async (status) => {
        const { queryClient, fetchMock } = harness;
        fetchMock.mockResolvedValueOnce(jsonResponse({}, status));

        const result = submitSocialAppeal(
          queryClient,
          body,
          new AbortController().signal,
        );

        await expect(result).rejects.toMatchObject({ httpStatus: status });
        expect(fetchMock).toHaveBeenCalledTimes(1);
      },
    );

    it('does not submit without authentication', async () => {
      const { auth, fetchMock, queryClient } = harness;
      auth.getBearerToken.mockRejectedValueOnce(new Error('Unavailable'));

      const result = submitSocialAppeal(
        queryClient,
        body,
        new AbortController().signal,
      );

      await expect(result).rejects.toMatchObject({ kind: 'auth' });
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });
});
