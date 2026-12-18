import { buildSocialIntegrationHarness } from '../../../../../tests/integration/harnesses/social';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { createDeferredPromise } from '@metamask/utils';
import {
  blockListOptions,
  moderationStatusOptions,
  submitSocialAppeal,
} from '#app/core/Social';
import {
  resetSocialSession,
  createBlockedContentResponse,
  createBlockedProfilesResponse,
  createModerationStatusResponse,
  jsonResponse,
} from '#app/core/Social/testUtils';
import { useTraderBlock } from '#app/components/Views/SocialLeaderboard/TraderProfileView/hooks/useTraderBlock';
import { useSocialBlockLists } from './useSocialBlockLists';
import { useSocialModerationStatus } from './useSocialModerationStatus';
import { useSubmitSocialAppeal } from './useSubmitSocialAppeal';

describe('Social moderation hooks', () => {
  let harness: Awaited<ReturnType<typeof buildSocialIntegrationHarness>>;
  const viewer = 'viewer';
  const profiles = createBlockedProfilesResponse();
  const content = createBlockedContentResponse();
  const profileId = profiles.items[0].profile.profileId;

  beforeEach(async () => {
    harness = await buildSocialIntegrationHarness(viewer);
  });

  afterEach(() => harness.destroy());

  it('skips reads and writes without a ready session', async () => {
    const { wrapper, fetchMock } = harness;
    resetSocialSession();

    const { result } = renderHook(
      () => ({
        lists: useSocialBlockLists(),
        status: useSocialModerationStatus(),
        trader: useTraderBlock(profileId),
      }),
      { wrapper },
    );

    await expect(result.current.trader.block()).resolves.toBe(false);
    expect(result.current.status.isBanned).toBe(false);
    expect(result.current.lists.blockedProfileIds.size).toBe(0);
    expect(result.current.lists.blockedCommentIds.size).toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('shares profile membership across stacked readers and preserves known blocks after failed refresh', async () => {
    const { wrapper, fetchMock, queryClient } = harness;
    fetchMock
      .mockResolvedValueOnce(jsonResponse(profiles))
      .mockResolvedValueOnce(jsonResponse(content))
      .mockResolvedValueOnce(jsonResponse({}, 400));
    const { result } = renderHook(
      () => ({
        lists: useSocialBlockLists(),
        trader: useTraderBlock(profileId),
      }),
      { wrapper },
    );
    expect(result.current.lists.isLoading).toBe(true);
    await waitFor(() => expect(result.current.lists.isLoading).toBe(false));

    await act(async () =>
      queryClient.invalidateQueries({
        queryKey: blockListOptions('profiles').queryKey,
      }),
    );

    expect(result.current.trader.isBlocked).toBe(true);
    expect(result.current.lists.hasLoadedProfileBlocks).toBe(true);
    expect(result.current.lists.blockedProfileIds.has(profileId)).toBe(true);
    expect(
      result.current.lists.blockedCommentIds.has(content.items[0].id),
    ).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('keeps comment suppression when the initial profile list fails', async () => {
    const { wrapper, fetchMock } = harness;
    fetchMock
      .mockResolvedValueOnce(jsonResponse({}, 400))
      .mockResolvedValueOnce(jsonResponse(content));

    const { result } = renderHook(useSocialBlockLists, { wrapper });

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.hasLoadedProfileBlocks).toBe(false);
    expect(result.current.blockedProfileIds.size).toBe(0);
    expect(result.current.blockedCommentIds.has(content.items[0].id)).toBe(
      true,
    );
  });

  it('skips requests without a trader and refuses self-block and impersonation reports', async () => {
    const { wrapper, fetchMock } = harness;
    const { result } = renderHook(() => useTraderBlock(undefined), { wrapper });

    await expect(result.current.block()).resolves.toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
    fetchMock.mockResolvedValueOnce(jsonResponse(profiles));
    const own = renderHook(() => useTraderBlock(viewer), { wrapper });
    const other = renderHook(() => useTraderBlock(profileId), { wrapper });

    await expect(own.result.current.block()).resolves.toBe(false);
    await expect(other.result.current.block('impersonation')).resolves.toBe(
      false,
    );
    await waitFor(() => expect(other.result.current.isBlocked).toBe(true));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('blocks optimistically with the report reason and unblocks on a separate screen', async () => {
    const { wrapper, fetchMock } = harness;
    const empty = createBlockedProfilesResponse({ items: [] });
    const reply = createDeferredPromise<Response>();
    fetchMock
      .mockResolvedValueOnce(jsonResponse(empty))
      .mockReturnValueOnce(reply.promise)
      .mockResolvedValueOnce(jsonResponse(profiles))
      .mockResolvedValueOnce(jsonResponse(undefined, 204))
      .mockResolvedValueOnce(jsonResponse(empty));
    const first = renderHook(() => useTraderBlock(profileId), { wrapper });
    const second = renderHook(() => useTraderBlock(profileId), { wrapper });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(first.result.current.isBlocked).toBe(false);

    let pending: Promise<boolean>;
    act(() => {
      pending = first.result.current.block('privacy');
    });
    await waitFor(() => expect(second.result.current.isBlocked).toBe(true));
    await act(async () => {
      reply.resolve(jsonResponse(undefined, 204));
      await expect(pending).resolves.toBe(true);
    });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    await act(async () => {
      await expect(second.result.current.unblock()).resolves.toBe(true);
    });

    await waitFor(() => expect(first.result.current.isBlocked).toBe(false));
    expect(fetchMock.mock.calls[1][1]?.body).toEqual(
      JSON.stringify({ profileId, reason: 'privacy' }),
    );
    expect(fetchMock.mock.calls[3][1]?.method).toBe('DELETE');
  });

  it('restores a failed unblock and refreshes ban status on a 403', async () => {
    const { wrapper, fetchMock } = harness;
    const denied = createDeferredPromise<Response>();
    let banned = false;
    fetchMock.mockImplementation(async (url, init) => {
      if (init?.method === 'DELETE') return denied.promise;
      if (typeof url === 'string' && url.endsWith('/moderation/status')) {
        return jsonResponse(
          createModerationStatusResponse({
            banned,
            reason: banned ? ' Spam ' : null,
          }),
        );
      }
      return jsonResponse(profiles);
    });
    const trader = renderHook(() => useTraderBlock(profileId), { wrapper });
    const { result } = renderHook(useSocialModerationStatus, { wrapper });
    await waitFor(() => expect(trader.result.current.isBlocked).toBe(true));

    let pending: Promise<boolean>;
    act(() => {
      pending = trader.result.current.unblock();
    });
    await waitFor(() => expect(trader.result.current.isBlocked).toBe(false));
    await act(async () => {
      banned = true;
      denied.resolve(jsonResponse({}, 403));
      await expect(pending).resolves.toBe(false);
    });

    await waitFor(() =>
      expect(result.current).toEqual({ isBanned: true, reason: 'Spam' }),
    );
    expect(trader.result.current.isBlocked).toBe(true);
  });

  it('refreshes a cold status request that began before an appeal was denied', async () => {
    const { wrapper, fetchMock, queryClient } = harness;
    const stale = createDeferredPromise<Response>();
    fetchMock
      .mockReturnValueOnce(stale.promise)
      .mockResolvedValueOnce(jsonResponse({}, 403))
      .mockResolvedValueOnce(
        jsonResponse(createModerationStatusResponse({ banned: true })),
      );
    const { result } = renderHook(useSocialModerationStatus, { wrapper });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

    await act(async () => {
      await expect(
        submitSocialAppeal(queryClient, {
          email: 'test@example.invalid',
          description: 'Please review',
        }),
      ).rejects.toMatchObject({ httpStatus: 403 });
    });
    await act(async () => {
      stale.resolve(jsonResponse(createModerationStatusResponse()));
    });

    await waitFor(() => expect(result.current.isBanned).toBe(true));
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it.each([null, '   '])(
    'reports a ban without a displayable reason (%#)',
    async (reason) => {
      const { wrapper, fetchMock } = harness;
      fetchMock.mockResolvedValueOnce(
        jsonResponse(createModerationStatusResponse({ banned: true, reason })),
      );

      const { result } = renderHook(useSocialModerationStatus, { wrapper });

      await waitFor(() =>
        expect(result.current).toEqual({ isBanned: true, reason: null }),
      );
    },
  );

  it('does not infer a ban from a failed status request', async () => {
    const { wrapper, fetchMock, queryClient } = harness;
    fetchMock.mockResolvedValueOnce(jsonResponse({}, 400));

    const { result } = renderHook(useSocialModerationStatus, { wrapper });

    await waitFor(() =>
      expect(
        queryClient.getQueryState(moderationStatusOptions().queryKey)?.status,
      ).toBe('error'),
    );
    expect(result.current).toEqual({ isBanned: false, reason: null });
  });

  it.each(['unmount', 'retire'])(
    'ignores late confirmation on %s and aborts the ticket only on viewer retirement',
    async (action) => {
      const { wrapper, fetchMock } = harness;
      const response = createDeferredPromise<Response>();
      fetchMock.mockReturnValueOnce(response.promise);
      const onSent = jest.fn();
      const onFailed = jest.fn();
      const { result, unmount } = renderHook(
        () => useSubmitSocialAppeal({ onSent, onFailed }),
        { wrapper },
      );
      expect(result.current.isSubmitting).toBe(false);

      act(() =>
        result.current.submitAppeal({
          decision: 'post-removed',
          email: 'test@example.invalid',
          message: 'a'.repeat(6000),
          handle: 'trader',
          reason: 'Spam',
        }),
      );
      await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
      expect(result.current.isSubmitting).toBe(true);
      await act(async () => {
        if (action === 'unmount') {
          unmount();
        } else {
          resetSocialSession();
        }
        response.resolve(jsonResponse({ ticketId: '1' }, 201));
      });

      const request = fetchMock.mock.calls[0][1];
      const { description } = JSON.parse(
        typeof request?.body === 'string' ? request.body : '{}',
      );
      expect(description).toHaveLength(5000);
      expect(description).toMatch(/Reason: Spam$/u);
      expect(request?.signal?.aborted).toBe(action === 'retire');
      expect(onSent).not.toHaveBeenCalled();
      expect(onFailed).not.toHaveBeenCalled();
    },
  );
});
