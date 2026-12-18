import { buildSocialIntegrationHarness } from '../../../../tests/integration/harnesses/social';
import { createDeferredPromise } from '@metamask/utils';
import { onlineManager } from '@tanstack/react-query';
import { waitFor } from '@testing-library/react-native';
import { POSITION_CLOSED_CUTOFF_ERROR_CODE } from '../errors';
import { getSocialScope, resetSocialSession } from '../session/lifecycle';
import {
  createModerationStatusResponse,
  createPendingSwapCommentResponse,
  createSwapCommentResponse,
  jsonResponse,
} from '../testUtils';
import {
  createSwapComment,
  isCommentSubmissionUnconfirmed,
  pendingPostsOptions,
} from './comments';
import {
  socialFeedOptions,
  toSocialFeedRequest,
  type SocialFeedSource,
} from './feed';
import { moderationStatusOptions } from './moderation';

const body = {
  commentText: 'My first post',
  positionUid: 'position-1',
  source: 'metamask-mobile',
};

describe('comment creation', () => {
  let harness: Awaited<ReturnType<typeof buildSocialIntegrationHarness>>;

  beforeEach(async () => {
    harness = await buildSocialIntegrationHarness();
  });
  afterEach(() => {
    onlineManager.setOnline(true);
    harness.destroy();
  });

  it('invalidates all viewer feed variants on confirmation without touching a different generation', async () => {
    const { queryClient, fetchMock } = harness;
    const sources: SocialFeedSource[] = [
      { scope: 'trending' },
      { scope: 'all' },
      { kind: 'trader', addressOrId: 'viewer' },
      { kind: 'perp', symbol: 'ETH' },
    ];
    const keys = sources.map(
      (source) => socialFeedOptions(toSocialFeedRequest(source)).queryKey,
    );
    const viewer = getSocialScope();
    const otherKey = socialFeedOptions(toSocialFeedRequest(sources[0]), 30, {
      ...viewer,
      generation: viewer.generation + 1,
    }).queryKey;
    for (const key of [...keys, otherKey])
      queryClient.setQueryData(key, { pages: [], pageParams: [] });
    const response = createSwapCommentResponse(body);
    fetchMock.mockResolvedValueOnce(jsonResponse(response, 201));

    const created = await createSwapComment(queryClient, body);

    expect(created).toEqual(response);
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringMatching(/\/api\/v1\/swap-comments$/u),
      expect.objectContaining({ method: 'POST', body: JSON.stringify(body) }),
    );
    // Mobile wraps invalidation in an asynchronous data-service check.
    await waitFor(() => {
      for (const key of keys) {
        expect(queryClient.getQueryState(key)?.isInvalidated).toBe(true);
      }
    });
    expect(queryClient.getQueryState(otherKey)?.isInvalidated).toBe(false);
    expect(queryClient.getMutationCache().getAll()).toHaveLength(0);
  });

  it('returns a confirmed comment ID even when the order is not indexed yet', async () => {
    const response = createPendingSwapCommentResponse();
    harness.fetchMock.mockResolvedValueOnce(jsonResponse(response, 201));

    const created = await createSwapComment(harness.queryClient, {
      commentText: response.commentText,
      tradeInFlight: {
        chain: 'hyperliquid',
        orderId: '42',
        tokenAddress: 'FOLD',
      },
    });

    expect(created).toMatchObject({
      uid: response.uid,
      feedItem: null,
      positionUid: null,
    });
  });

  it.each([409, 503, 201])(
    'never infers a creation or replays a write after %i without a UID',
    async (status) => {
      const { queryClient, fetchMock } = harness;
      onlineManager.setOnline(false);
      fetchMock.mockResolvedValueOnce(jsonResponse({}, status));

      const result = await createSwapComment(queryClient, body).catch(
        (error: unknown) => error,
      );
      onlineManager.setOnline(true);
      await queryClient.resumePausedMutations();

      expect(isCommentSubmissionUnconfirmed(result)).toBe(true);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(
        queryClient.getQueryData(pendingPostsOptions().queryKey),
      ).toBeUndefined();
      expect(queryClient.getMutationCache().getAll()).toHaveLength(0);
    },
  );

  it.each(['auth', 'transport'] as const)(
    'distinguishes a lost response from a rejected sign-in on %s failure',
    async (kind) => {
      const { auth, fetchMock, queryClient, breadcrumb } = harness;
      if (kind === 'auth') {
        auth.getBearerToken.mockRejectedValueOnce(new Error('Unavailable'));
      } else {
        fetchMock.mockRejectedValueOnce(new Error('Connection lost'));
      }

      const result = await createSwapComment(queryClient, body).catch(
        (error: unknown) => error,
      );

      expect(result).toMatchObject({ kind });
      expect(isCommentSubmissionUnconfirmed(result)).toBe(kind === 'transport');
      expect(fetchMock).toHaveBeenCalledTimes(kind === 'transport' ? 1 : 0);
      expect(breadcrumb).not.toHaveBeenCalled();
    },
  );

  it('refreshes moderation status after a denied write', async () => {
    const { queryClient, fetchMock } = harness;
    const { queryKey } = moderationStatusOptions();
    queryClient.setQueryData(queryKey, createModerationStatusResponse());
    fetchMock.mockResolvedValueOnce(jsonResponse({}, 403));

    await expect(createSwapComment(queryClient, body)).rejects.toMatchObject({
      httpStatus: 403,
    });

    await waitFor(() =>
      expect(queryClient.getQueryState(queryKey)?.isInvalidated).toBe(true),
    );
  });

  it('keeps only the recognized cutoff code from a rejected comment response', async () => {
    const { queryClient, fetchMock } = harness;
    fetchMock.mockResolvedValueOnce(
      jsonResponse(
        {
          errorCode: POSITION_CLOSED_CUTOFF_ERROR_CODE,
          message: 'A private server error detail',
        },
        400,
      ),
    );

    const result = await createSwapComment(queryClient, body).catch(
      (error: unknown) => error,
    );

    expect(result).toMatchObject({
      httpStatus: 400,
      errorCode: POSITION_CLOSED_CUTOFF_ERROR_CODE,
    });
    expect(String(result)).not.toContain('A private server error detail');
  });

  it('ignores a late response after the viewer retires', async () => {
    const { queryClient, fetchMock } = harness;
    const pending = createDeferredPromise<Response>();
    fetchMock.mockReturnValueOnce(pending.promise);
    const submission = createSwapComment(queryClient, body);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

    resetSocialSession();
    pending.resolve(jsonResponse(createSwapCommentResponse(), 201));

    await expect(submission).rejects.toMatchObject({ kind: 'cancellation' });
    expect(queryClient.getMutationCache().getAll()).toHaveLength(0);
    expect(
      queryClient.getQueryData(pendingPostsOptions().queryKey),
    ).toBeUndefined();
  });
});
