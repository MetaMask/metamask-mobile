import { buildSocialIntegrationHarness } from '../../../../../../tests/integration/harnesses/social';
import NetInfo from '@react-native-community/netinfo';
import type NetInfoMock from '#app/__mocks__/@react-native-community/netinfo';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import {
  followingOptions,
  getSocialScope,
  refreshNotificationPreferencesCache,
  resetSocialSession,
} from '#app/core/Social';
import {
  createFollowersResponse,
  createFollowingResponse,
  createProfileSummary,
  jsonResponse,
} from '#app/core/Social/testUtils';
import { useFollowedTraders } from '../../NotificationPreferences/hooks/useFollowedTraders';
import { useFollowers } from './useFollowers';
import { useTraderFollowing } from './useTraderFollowing';

describe('follow connections through Mobile React Query', () => {
  let harness: Awaited<ReturnType<typeof buildSocialIntegrationHarness>>;
  const network = NetInfo as unknown as typeof NetInfoMock;

  beforeEach(async () => {
    network.__setMockNetInfo({ type: 'unknown', isInternetReachable: null });
    harness = await buildSocialIntegrationHarness('viewer');
  });

  afterEach(() => {
    network.__resetMockNetInfo();
    harness.destroy();
  });

  it.each(['offline', 'signed out'])(
    'keeps a cold list unknown without a request when %s',
    async (state) => {
      const { wrapper, fetchMock } = harness;
      if (state === 'offline') {
        network.__setMockNetInfo({ type: 'none', isInternetReachable: false });
      } else {
        resetSocialSession();
      }

      const { result } = renderHook(() => useFollowedTraders(), { wrapper });
      await act(async () => result.current.refresh());

      expect(result.current).toMatchObject({
        count: undefined,
        isComplete: false,
        isLoading: false,
        error: null,
      });
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it('preserves cached rows without a new request offline', async () => {
    const { wrapper, fetchMock, queryClient } = harness;
    network.__setMockNetInfo({ type: 'none', isInternetReachable: false });
    queryClient.setQueryData(
      followingOptions().queryKey,
      createFollowingResponse(),
      { updatedAt: 1 },
    );

    const { result } = renderHook(() => useFollowedTraders(), { wrapper });
    await act(async () => result.current.refresh());

    expect(result.current.traders).toHaveLength(1);
    expect(result.current.isLoading).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('isolates inbound, mutual and outbound rows and preserves server totals', async () => {
    const { wrapper, fetchMock, queryClient } = harness;
    const trader = createProfileSummary({ verified: true, imageUrl: null });
    const own = createFollowingResponse({
      following: [trader],
      count: 105,
      cursor: 'next',
    });
    fetchMock.mockImplementation(async (input) => {
      const { pathname, search } = new URL(
        typeof input === 'string' || input instanceof URL ? input : input.url,
      );
      if (pathname.endsWith('/me/following')) return jsonResponse(own);
      if (pathname.endsWith('/me/followers'))
        return jsonResponse(createFollowersResponse({ count: 6 }));
      if (pathname.endsWith('/profile%2Fid/following'))
        return jsonResponse(createFollowingResponse({ count: 3 }));
      if (pathname.endsWith('/profile%2Fid/followers'))
        return jsonResponse(
          createFollowersResponse({
            count: search === '?mutuals=true' ? 1 : 42,
          }),
        );
      return jsonResponse({}, 404);
    });

    const { result } = renderHook(
      () => ({
        picker: useFollowedTraders(),
        incoming: useFollowers({ mutuals: true }),
        followers: useFollowers({ addressOrId: 'profile/id' }),
        mutuals: useFollowers({ addressOrId: 'profile/id', mutuals: true }),
        outgoing: useTraderFollowing({ addressOrId: 'profile/id' }),
      }),
      { wrapper },
    );
    await expect(queryClient.query(followingOptions())).resolves.toEqual(own);

    await waitFor(() =>
      expect(result.current).toMatchObject({
        picker: {
          count: 105,
          isComplete: false,
          traders: [
            {
              id: trader.profileId,
              username: trader.name,
              verified: true,
              avatarUri: undefined,
            },
          ],
        },
        incoming: { count: 6 },
        followers: { count: 42 },
        mutuals: { count: 1 },
        outgoing: { count: 3 },
      }),
    );
    expect(fetchMock).toHaveBeenCalledTimes(5);
    for (const [, init] of fetchMock.mock.calls) {
      expect(init?.headers).toMatchObject({
        Authorization: 'Bearer test-bearer',
      });
    }
  });

  it('keeps the viewer’s empty mutuals separate from their inbound connections', async () => {
    const { wrapper, fetchMock } = harness;
    fetchMock
      .mockResolvedValueOnce(jsonResponse(createFollowersResponse()))
      .mockResolvedValueOnce(
        jsonResponse(createFollowersResponse({ followers: [] })),
      );

    const { result } = renderHook(
      () => ({
        incoming: useFollowers(),
        mutuals: useFollowers({ addressOrId: 'viewer', mutuals: true }),
      }),
      { wrapper },
    );

    await waitFor(() =>
      expect(result.current).toMatchObject({
        incoming: { count: 1 },
        mutuals: { count: 0, followers: [], error: null },
      }),
    );
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringMatching(/\/traders\/viewer\/followers\?mutuals=true$/u),
      expect.anything(),
    );
  });

  it.each([403, 429])(
    'refreshes cached picker rows after HTTP %s',
    async (status) => {
      const { wrapper, fetchMock, queryClient } = harness;
      queryClient.setQueryData(
        followingOptions().queryKey,
        createFollowingResponse(),
      );
      fetchMock.mockResolvedValueOnce(jsonResponse({}, status));
      const { result } = renderHook(() => useFollowedTraders(), { wrapper });

      await act(async () => result.current.refresh());

      await waitFor(() => expect(result.current.error).not.toBeNull());
      expect(result.current.traders).toHaveLength(status === 403 ? 0 : 1);
      expect(result.current.isComplete).toBe(status === 429);
    },
  );

  it('does not read disabled lists or a missing trader on manual refresh', async () => {
    const { wrapper, fetchMock } = harness;
    const { result } = renderHook(
      () => [
        useFollowedTraders({ enabled: false }),
        useFollowers({ enabled: false }),
        useTraderFollowing({ addressOrId: '' }),
      ],
      { wrapper },
    );

    await act(async () => {
      await Promise.all(result.current.map(async (list) => list.refresh()));
    });

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('offers retry for a positive count without any usable rows', async () => {
    const { wrapper, fetchMock } = harness;
    fetchMock.mockResolvedValueOnce(
      jsonResponse(createFollowingResponse({ following: [], count: 2 })),
    );

    const { result } = renderHook(() => useFollowedTraders(), { wrapper });

    await waitFor(() =>
      expect(result.current).toMatchObject({
        traders: [],
        count: 2,
        isComplete: false,
        error: 'Connections unavailable',
      }),
    );
  });

  it('distinguishes cold failure from a confirmed empty list on retry', async () => {
    const { wrapper, fetchMock } = harness;
    fetchMock
      .mockResolvedValueOnce(jsonResponse({}, 429))
      .mockResolvedValueOnce(
        jsonResponse(createFollowingResponse({ following: [] })),
      );
    const { result } = renderHook(() => useFollowedTraders(), { wrapper });
    expect(result.current.isLoading).toBe(true);
    await waitFor(() => expect(result.current.error).not.toBeNull());
    expect(result.current.isComplete).toBe(false);
    expect(result.current.count).toBeUndefined();

    await act(async () => result.current.refresh());

    await waitFor(() =>
      expect(result.current).toMatchObject({
        traders: [],
        count: 0,
        isComplete: true,
        error: null,
      }),
    );
  });

  it('refreshes preferences once with a bodyless POST and ignores retired viewers', async () => {
    const { fetchMock } = harness;
    const scope = getSocialScope();
    fetchMock.mockResolvedValueOnce(jsonResponse(undefined, 204));

    await refreshNotificationPreferencesCache(scope);
    resetSocialSession();
    await refreshNotificationPreferencesCache(scope);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringMatching(/\/notifications\/preferences\/cache-refresh$/u),
      expect.objectContaining({ method: 'POST' }),
    );
    expect(fetchMock.mock.calls[0][1]?.body).toBeUndefined();
  });
});
