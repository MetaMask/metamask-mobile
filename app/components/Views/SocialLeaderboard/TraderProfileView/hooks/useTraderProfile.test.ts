import { createElement, type ReactNode } from 'react';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { traderProfileOptions } from '#app/core/Social';
import {
  clearSocialTestSession,
  createTraderProfileResponse,
  jsonResponse,
  setupSocialTestSession,
} from '#app/core/Social/testUtils';
import { useTraderProfile } from './useTraderProfile';

const mockClient = new QueryClient();
const mockFollow = jest.fn();
const mockToggle = jest.fn();
jest.mock('#app/components/hooks/useFollowToggle', () => ({
  useFollowToggle: (id: string) => mockFollow(id),
}));
jest.mock('#app/core/Engine', () => ({
  __esModule: true,
  default: { context: {} },
}));
jest.mock('#app/core/ReactQueryService', () => ({
  __esModule: true,
  default: {
    get queryClient() {
      return mockClient;
    },
  },
}));

const wrapper = ({ children }: { children: ReactNode }) =>
  createElement(QueryClientProvider, { client: mockClient }, children);
const profile = createTraderProfileResponse();
const id = profile.profile.profileId;

// The follow mutation owns optimism and rollback. This hook must use its
// cache directly, including updates delivered to multiple stacked profiles.
describe('useTraderProfile', () => {
  beforeEach(async () => {
    await setupSocialTestSession();
    mockFollow.mockImplementation((target: string) => ({
      isFollowing: target === id,
      isFollowReady: target === id,
      toggleFollow: mockToggle,
    }));
    jest
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async () => jsonResponse(profile));
  });

  afterEach(() => {
    clearSocialTestSession();
    mockClient.clear();
    jest.restoreAllMocks();
    jest.clearAllMocks();
  });

  it('shares one request with an imperative profile read and resolves the follow target from an alias', async () => {
    const alias = `0x${'12'.repeat(20)}`;
    const { result } = renderHook(() => useTraderProfile(alias), { wrapper });
    expect(result.current.profile).toBeNull();
    expect(result.current.isLoading).toBe(true);
    expect(result.current.isFollowReady).toBe(false);
    expect(mockFollow).not.toHaveBeenCalledWith(alias);

    const read = await mockClient.query(traderProfileOptions(alias));

    await waitFor(() => expect(result.current.profile).toEqual(read));
    expect(result.current.profile).toEqual(profile);
    expect(result.current.error).toBeNull();
    expect(result.current.isFollowing).toBe(true);
    expect(result.current.isFollowReady).toBe(true);
    expect(result.current.toggleFollow).toBe(mockToggle);
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
  });

  it('shows exactly the updated follower count on each stacked screen and reconciles on refresh', async () => {
    const { queryKey } = traderProfileOptions(id);
    mockClient.setQueryData(queryKey, profile);
    const first = renderHook(() => useTraderProfile(id), { wrapper });
    const second = renderHook(() => useTraderProfile(id), { wrapper });

    act(() => {
      mockClient.setQueryData(queryKey, { ...profile, followerCount: 2 });
    });

    await waitFor(() => {
      expect(first.result.current.profile?.followerCount).toBe(2);
      expect(second.result.current.profile?.followerCount).toBe(2);
    });
    expect(globalThis.fetch).not.toHaveBeenCalled();
    await act(async () => {
      await second.result.current.refresh();
    });
    await waitFor(() => expect(first.result.current.profile).toEqual(profile));
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
  });

  it.each([401, 403, 404, 410, 429])(
    'reports HTTP %s and only retains a profile for temporary errors',
    async (status) => {
      mockClient.setQueryData(traderProfileOptions(id).queryKey, profile);
      jest
        .mocked(globalThis.fetch)
        .mockResolvedValueOnce(jsonResponse({}, status));
      const { result } = renderHook(() => useTraderProfile(id), { wrapper });

      await act(async () => {
        await result.current.refresh();
      });

      await waitFor(() => expect(result.current.error).not.toBeNull());
      expect(result.current.profile).toEqual(status === 429 ? profile : null);
      expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    },
  );

  it('skips empty IDs and signed-out reads, including manual refresh', async () => {
    const empty = renderHook(() => useTraderProfile(''), { wrapper });
    act(() => clearSocialTestSession());
    const signedOut = renderHook(() => useTraderProfile(id), { wrapper });

    await act(async () => {
      await empty.result.current.refresh();
      await signedOut.result.current.refresh();
    });

    expect(globalThis.fetch).not.toHaveBeenCalled();
    expect(signedOut.result.current.profile).toBeNull();
  });
});
