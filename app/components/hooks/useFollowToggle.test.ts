import { createElement, type ReactNode } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { createDeferredPromise } from '@metamask/utils';
import {
  act,
  cleanup,
  renderHook,
  waitFor,
} from '@testing-library/react-native';
import { followingOptions } from '#app/core/Social';
import ReactQueryService from '#app/core/ReactQueryService';
import {
  resetSocialSession,
  clearSocialTestSession,
  createFollowResponse,
  createFollowingResponse,
  createProfileSummary,
  createUnfollowResponse,
  jsonResponse,
  setupSocialTestSession,
} from '#app/core/Social/testUtils';
import { playImpact, ImpactMoment } from '#app/util/haptics';
import { getPopularTraderDismissals } from '../Views/SocialLeaderboard/SocialV1View/feed/hooks/popularTraderSessionDismiss';
import { useFollowToggle, useFollowToggleMany } from './useFollowToggle';

const mockClient = ReactQueryService.queryClient;
const mockTrack = jest.fn();
const wrapper = ({ children }: { children: ReactNode }) =>
  createElement(QueryClientProvider, { client: mockClient }, children);

jest.mock('#app/core/Engine', () => ({
  __esModule: true,
  default: { context: {} },
}));
jest.mock('#app/core/Engine/Engine', () =>
  jest.requireMock('#app/core/Engine'),
);
jest.mock('#app/hooks/useNetworkTier', () => ({ useNetworkTier: () => null }));
jest.mock('react-redux', () => ({ useSelector: () => true }));
jest.mock(
  '../Views/SocialLeaderboard/analytics/useSocialLeaderboardAnalytics',
  () => ({
    useSocialLeaderboardAnalytics: () => ({ track: mockTrack }),
  }),
);
jest.mock('#app/util/haptics', () => ({
  ...jest.requireActual('#app/util/haptics'),
  playImpact: jest.fn(),
}));

const trader = createProfileSummary();
const id = trader.profileId;
const empty = createFollowingResponse({ following: [] });
const analytics = {
  source: 'trader_profile',
  traderAddress: 'address',
  traderUsername: trader.name,
} as const;

describe('follow toggle across stacked screens', () => {
  let fetchMock: jest.SpiedFunction<typeof fetch>;

  beforeEach(async () => {
    await setupSocialTestSession();
    fetchMock = jest
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async () => jsonResponse(empty));
  });

  afterEach(() => {
    cleanup();
    clearSocialTestSession();
    for (const mutation of mockClient.getMutationCache().getAll()) {
      mutation.destroy();
    }
    mockClient.clear();
    jest.restoreAllMocks();
    jest.clearAllMocks();
  });

  it('keeps a cold negative unknown until the complete list arrives', async () => {
    const response = createDeferredPromise<Response>();
    fetchMock.mockReturnValueOnce(response.promise);
    const { result } = renderHook(() => useFollowToggle(id), { wrapper });
    expect(result.current.isFollowing).toBe(false);
    expect(result.current.isFollowReady).toBe(false);
    await expect(result.current.toggleFollow()).rejects.toThrow();

    response.resolve(jsonResponse(empty));

    await waitFor(() => expect(result.current.isFollowReady).toBe(true));
    expect(result.current.isFollowing).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([{ count: 101 }, { cursor: 'opaque' }])(
    'recognizes only positive evidence on a partial page %p',
    async (page) => {
      mockClient.setQueryData(
        followingOptions().queryKey,
        createFollowingResponse(page),
      );

      const { result } = renderHook(useFollowToggleMany, { wrapper });

      expect(result.current.isFollowing(id)).toBe(true);
      expect(result.current.isFollowReady(id)).toBe(true);
      expect(result.current.isFollowReady('other')).toBe(false);
      expect(result.current.isFollowReady('other', true)).toBe(true);
      expect(result.current.isFollowing('other', true)).toBe(true);
      await expect(result.current.toggleFollow('other')).rejects.toThrow();
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it('shares optimistic intent and submits one request for a same-turn double tap', async () => {
    mockClient.setQueryData(followingOptions().queryKey, empty);
    const response = createDeferredPromise<Response>();
    fetchMock
      .mockReturnValueOnce(response.promise)
      .mockResolvedValueOnce(jsonResponse(createFollowingResponse()));
    const first = renderHook(() => useFollowToggle(id), { wrapper });
    const second = renderHook(useFollowToggleMany, { wrapper });

    const write = first.result.current.toggleFollow(analytics);
    await expect(second.result.current.toggleFollow(id)).rejects.toThrow();
    await waitFor(() =>
      expect(second.result.current.isFollowing(id)).toBe(true),
    );
    expect(getPopularTraderDismissals().has(id)).toBe(true);
    expect(mockTrack).not.toHaveBeenCalled();
    response.resolve(jsonResponse(createFollowResponse()));
    await act(async () => write);

    expect(
      fetchMock.mock.calls.filter(([, init]) => init?.method === 'PUT'),
    ).toHaveLength(1);
    expect(playImpact).toHaveBeenCalledWith(ImpactMoment.FollowToggle);
    expect(mockTrack).toHaveBeenCalledTimes(2);
    expect(first.result.current.isFollowing).toBe(true);
  });

  it('rolls back a failed follow and restores a dismissed suggestion', async () => {
    mockClient.setQueryData(followingOptions().queryKey, empty);
    fetchMock.mockResolvedValueOnce(jsonResponse({}, 409));
    const { result } = renderHook(() => useFollowToggle(id), { wrapper });

    await act(async () => {
      await expect(
        result.current.toggleFollow(analytics),
      ).rejects.toMatchObject({ httpStatus: 409 });
    });

    await waitFor(() => expect(result.current.isFollowing).toBe(false));
    expect(getPopularTraderDismissals().has(id)).toBe(false);
    expect(mockTrack).not.toHaveBeenCalled();
  });

  it('unfollows a known viewer row without needing a complete page', async () => {
    mockClient.setQueryData(
      followingOptions().queryKey,
      createFollowingResponse({ count: 101 }),
    );
    fetchMock.mockResolvedValueOnce(jsonResponse(createUnfollowResponse()));
    const { result } = renderHook(useFollowToggleMany, { wrapper });

    await act(async () => result.current.toggleFollow(id, analytics, true));

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining(`follows?targets=${id}`),
      expect.objectContaining({ method: 'DELETE' }),
    );
    await waitFor(() => expect(result.current.isFollowing(id)).toBe(false));
  });

  it('does not replay a stale row action after the viewer unfollows elsewhere', async () => {
    mockClient.setQueryData(
      followingOptions().queryKey,
      createFollowingResponse(),
    );
    const { result } = renderHook(useFollowToggleMany, { wrapper });
    const resume = result.current.toggleFollow;

    act(() => {
      mockClient.setQueryData(followingOptions().queryKey, empty);
    });

    await expect(resume(id, analytics, true)).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('does not confirm an old intent after the same viewer signs back in', async () => {
    mockClient.setQueryData(followingOptions().queryKey, empty);
    const response = createDeferredPromise<Response>();
    fetchMock.mockReturnValueOnce(response.promise);
    const { result } = renderHook(() => useFollowToggle(id), { wrapper });
    const write = result.current.toggleFollow(analytics);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

    act(resetSocialSession);
    const settlement = Promise.allSettled([write]);
    expect(result.current.isFollowReady).toBe(false);
    await act(async () => setupSocialTestSession());
    response.resolve(jsonResponse(createFollowResponse()));

    await expect(settlement).resolves.toMatchObject([{ status: 'rejected' }]);
    await waitFor(() => expect(result.current.isFollowReady).toBe(true));
    expect(result.current.isFollowing).toBe(false);
    expect(mockTrack).not.toHaveBeenCalled();
    expect(getPopularTraderDismissals().has(id)).toBe(false);
  });
});
