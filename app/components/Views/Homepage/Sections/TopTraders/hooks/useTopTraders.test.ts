import { createElement, type ReactNode } from 'react';
import {
  act,
  cleanup,
  renderHook,
  waitFor,
} from '@testing-library/react-native';
import { QueryClientProvider } from '@tanstack/react-query';
import ReactQueryService from '#app/core/ReactQueryService';
import { leaderboardOptions } from '#app/core/Social';
import {
  resetSocialSession,
  cachePolicy,
  clearSocialTestSession,
  createLeaderboardEntry,
  createLeaderboardResponse,
  jsonResponse,
  setupSocialTestSession,
} from '#app/core/Social/testUtils';
import { measureSocialDataFetch } from '#app/components/UI/SocialLeaderboard/socialPerformance';
import { useTopTraders } from './useTopTraders';

// Isolate the ranking projection and first-request trace. Membership writes
// are exercised with the real queries in TopTradersSection.view.test.tsx.
const { queryClient: mockClient } = ReactQueryService;
const mockIsFollowing = jest.fn();
const mockIsFollowReady = jest.fn();
const mockToggle = jest.fn();
let mockBlocked = new Set<string>();
let mockNetwork: string | null = null;

jest.mock('#app/core/Engine', () => ({
  __esModule: true,
  default: { context: {} },
}));
jest.mock('#app/core/Engine/Engine', () =>
  jest.requireMock('#app/core/Engine'),
);
jest.mock('#app/hooks/useNetworkTier', () => ({
  useNetworkTier: () => mockNetwork,
}));
jest.mock('#app/components/hooks/useFollowToggle', () => ({
  useFollowToggleMany: () => ({
    isFollowing: mockIsFollowing,
    isFollowReady: mockIsFollowReady,
    toggleFollow: mockToggle,
  }),
}));
jest.mock('#app/components/UI/SocialFeed/hooks/useSocialBlockLists', () => ({
  useSocialBlockLists: () => ({ blockedProfileIds: mockBlocked }),
}));
jest.mock('#app/components/UI/SocialLeaderboard/socialPerformance', () => ({
  measureSocialDataFetch: jest.fn(
    async ({ request }: { request: () => Promise<unknown> }) => request(),
  ),
}));

const wrapper = ({ children }: { children: ReactNode }) =>
  createElement(QueryClientProvider, { client: mockClient }, children);
const first = createLeaderboardEntry({
  profileId: 'alpha',
  pnl7d: 300,
  roiPercent7d: 43,
  winRate7d: 0.92,
  socialHandles: { twitter: ' @alpha ' },
  verified: true,
});
const second = createLeaderboardEntry({
  profileId: 'beta',
  rank: 2,
  addresses: [],
  imageUrl: null,
  verified: null,
  socialHandles: { twitter: ' ' },
});
const page = createLeaderboardResponse({ traders: [first, second] });
const performance = { tab: 'leaderboard' } as const;

describe('useTopTraders', () => {
  beforeEach(async () => {
    await setupSocialTestSession();
    mockNetwork = null;
    mockBlocked = new Set();
    mockIsFollowing.mockImplementation((id: string) => id === first.profileId);
    mockIsFollowReady.mockImplementation(
      (id: string) => id === first.profileId,
    );
    jest
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async () => jsonResponse(page));
  });

  afterEach(() => {
    cleanup();
    clearSocialTestSession();
    mockClient.clear();
    jest.useRealTimers();
    jest.restoreAllMocks();
    jest.clearAllMocks();
  });

  it('shares one cold request with imperative reads and remaps both timeframes without fetching', async () => {
    const filters = {
      limit: 50,
      chains: ['base', 'solana'],
      sort: 'winRate' as const,
    };
    const { result, rerender } = renderHook(
      (timeframe: '7d' | '30d') => useTopTraders({ ...filters, timeframe }),
      { initialProps: '7d' as '7d' | '30d', wrapper },
    );
    expect(result.current).toMatchObject({
      traders: [],
      isLoading: true,
      hasFetched: false,
      cacheState: 'cold',
    });

    await mockClient.fetchQuery(leaderboardOptions(filters));
    await waitFor(() => expect(result.current.hasFetched).toBe(true));

    expect(result.current.traders[0]).toEqual({
      id: first.profileId,
      address: first.addresses[0],
      rank: 1,
      overallRank: 1,
      username: first.name,
      avatarUri: first.imageUrl,
      percentageChange: 43,
      pnlValue: 300,
      pnl30d: first.pnl30d,
      winRatePercent: 92,
      pnlPerChain: first.pnlPerChain,
      followerCount: first.followerCount,
      isFollowing: true,
      isFollowReady: true,
      xHandle: 'alpha',
      verified: true,
    });
    expect(result.current.traders[1]).toMatchObject({
      id: second.profileId,
      address: '',
      avatarUri: undefined,
      percentageChange: 0,
      pnlValue: 0,
      winRatePercent: null,
      verified: false,
      xHandle: null,
      isFollowing: false,
      isFollowReady: false,
    });
    rerender('30d');
    expect(result.current.traders[0]).toMatchObject({
      pnlValue: first.pnl30d,
      percentageChange: first.roiPercent30d,
      winRatePercent: 75,
    });
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    expect(jest.mocked(globalThis.fetch).mock.calls[0][0]).toContain(
      '/api/v1/leaderboard?sort=winRate&chains=base&chains=solana&limit=50',
    );
    expect(measureSocialDataFetch).not.toHaveBeenCalled();
  });

  it('reuses a warm ranking offline and excludes blocked profiles without renumbering', async () => {
    mockBlocked.add(first.profileId);
    mockNetwork = 'NONE';
    mockClient.setQueryData(leaderboardOptions().queryKey, page);

    const { result } = renderHook(() => useTopTraders(), { wrapper });
    await result.current.refresh();

    expect(result.current.traders).toMatchObject([
      { id: second.profileId, rank: 2 },
    ]);
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it('samples cache state when enabled and separates chain, sort and limit changes', async () => {
    const { result, rerender } = renderHook(
      ({
        enabled,
        chains,
        sort,
        limit,
      }: {
        enabled: boolean;
        chains: string[];
        sort: 'pnl' | 'roi';
        limit: number;
      }) => useTopTraders({ enabled, chains, sort, limit }),
      {
        wrapper,
        initialProps: {
          enabled: false,
          chains: ['base'],
          sort: 'pnl' as 'pnl' | 'roi',
          limit: 5,
        },
      },
    );
    await result.current.refresh();
    expect(globalThis.fetch).not.toHaveBeenCalled();
    const params = { chains: ['base'], sort: 'pnl' as const, limit: 5 };
    await mockClient.fetchQuery(leaderboardOptions(params));
    jest.mocked(globalThis.fetch).mockClear();

    rerender({ ...params, enabled: true });

    expect(result.current.cacheState).toBe('warm');
    expect(result.current.traders).toHaveLength(2);
    for (const change of [
      { chains: ['solana'] },
      { sort: 'roi' as const },
      { limit: 50 },
    ]) {
      rerender({ ...params, ...change, enabled: true });
      expect(result.current.cacheState).toBe('cold');
      await waitFor(() => expect(result.current.hasFetched).toBe(true));
    }
    expect(globalThis.fetch).toHaveBeenCalledTimes(3);
  });

  it.each(['cold', 'warm'])(
    'traces only the first %s fetch and forces a fresh read on manual refresh',
    async (cacheState) => {
      if (cacheState === 'warm') {
        mockClient.setQueryData(leaderboardOptions().queryKey, page, {
          updatedAt: Date.now() - cachePolicy.leaderboard.staleTime,
        });
      }
      const { result } = renderHook(() => useTopTraders({ performance }), {
        wrapper,
      });
      await waitFor(() => expect(result.current.isFetching).toBe(false));

      await act(async () => result.current.refresh());

      expect(globalThis.fetch).toHaveBeenCalledTimes(2);
      expect(measureSocialDataFetch).toHaveBeenCalledTimes(1);
      expect(measureSocialDataFetch).toHaveBeenCalledWith(
        expect.objectContaining({ tab: 'leaderboard', cacheState }),
      );
    },
  );

  it.each([401, 403, 404, 410, 429])(
    'reconciles retained rows after a %i refresh failure',
    async (status) => {
      const { result } = renderHook(() => useTopTraders(), { wrapper });
      await waitFor(() => expect(result.current.traders).toHaveLength(2));
      jest
        .mocked(globalThis.fetch)
        .mockResolvedValueOnce(jsonResponse({}, status));

      await act(async () => result.current.refresh());

      await waitFor(() => expect(result.current.error).not.toBeNull());
      expect(result.current.traders).toHaveLength(status === 429 ? 2 : 0);
      expect(globalThis.fetch).toHaveBeenCalledTimes(2);
    },
  );

  it('keeps previous rows only within one viewer generation and ignores retired refresh callbacks', async () => {
    // Removing an observed query leaves its detached observer's GC timer alive.
    jest.useFakeTimers();
    mockClient.setQueryData(
      leaderboardOptions({ chains: ['base'] }).queryKey,
      page,
    );
    const { result, rerender } = renderHook(
      (chain: string) =>
        useTopTraders({ chains: [chain], keepPreviousRanking: true }),
      { wrapper, initialProps: 'base' },
    );
    const refresh = result.current.refresh;
    rerender('solana');
    expect(result.current.traders).toHaveLength(2);

    act(() => resetSocialSession());
    await refresh();

    expect(result.current.traders).toEqual([]);
    expect(result.current.isFetching).toBe(false);
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });
});
