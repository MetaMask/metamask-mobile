import {
  renderHook,
  type RenderHookResult,
} from '@testing-library/react-native';
import type { ProfileSearchResult } from '@metamask/profile-controller';
import type { UseProfileSearchResult } from '../hooks/useProfileSearch';
import type { NetworkTier } from '../../../../util/deviceCapability/types';
import {
  TRADER_SEARCH_DEBOUNCE_MS,
  TRADER_SEARCH_SLOW_NETWORK_DEBOUNCE_MS,
} from './constants';
import { useTraderSearch, type UseTraderSearchResult } from './useTraderSearch';

const mockLoadMore = jest.fn();
const mockRetry = jest.fn();
const mockUseProfileSearch = jest.fn<
  UseProfileSearchResult,
  [string, { debounceMs?: number; enabled?: boolean }]
>();
jest.mock('../hooks/useProfileSearch', () => ({
  useProfileSearch: (
    query: string,
    options: { debounceMs?: number; enabled?: boolean },
  ): UseProfileSearchResult => mockUseProfileSearch(query, options),
}));

const mockUseNetworkTier = jest.fn();
jest.mock('../../../../hooks/useNetworkTier', () => ({
  useNetworkTier: (): NetworkTier | null => mockUseNetworkTier(),
}));

let mockBlockedProfileIds = new Set<string>();
jest.mock('../../../UI/SocialFeed/hooks/useSocialBlockLists', () => ({
  useSocialBlockLists: (): {
    blockedProfileIds: Set<string>;
    blockedCommentIds: Set<string>;
  } => ({
    blockedProfileIds: mockBlockedProfileIds,
    blockedCommentIds: new Set<string>(),
  }),
}));

const mockIsFollowing = jest.fn();
const mockToggleFollow = jest.fn();
jest.mock('../../../hooks/useFollowToggle', () => ({
  useFollowToggleMany: (): {
    isFollowing: jest.Mock;
    isFollowReady: () => boolean;
    toggleFollow: jest.Mock;
  } => ({
    isFollowing: mockIsFollowing,
    isFollowReady: () => true,
    toggleFollow: mockToggleFollow,
  }),
}));

const profile = (username: string): ProfileSearchResult => ({
  // eslint-disable-next-line @typescript-eslint/naming-convention -- wire format
  profile_id: `id-${username}`,
  username,
  // eslint-disable-next-line @typescript-eslint/naming-convention -- wire format
  display_name: `Display ${username}`,
  // eslint-disable-next-line @typescript-eslint/naming-convention -- wire format
  avatar_url: `https://example.com/${username}.png`,
  verified: false,
});

const profileSearch = (
  overrides: Partial<UseProfileSearchResult> = {},
): UseProfileSearchResult => ({
  results: [],
  isLoading: false,
  isLoadingMore: false,
  hasMore: false,
  error: null,
  normalizedQuery: 'alp',
  loadMore: mockLoadMore,
  retry: mockRetry,
  ...overrides,
});

describe('useTraderSearch', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockBlockedProfileIds = new Set();
    mockIsFollowing.mockReturnValue(false);
    mockUseNetworkTier.mockReturnValue('WIFI');
    mockLoadMore.mockResolvedValue(undefined);
    mockUseProfileSearch.mockReturnValue(profileSearch());
  });

  describe('search options', () => {
    it('passes the typed text through to the profile search', () => {
      renderHook(() => useTraderSearch('@Alp'));

      expect(mockUseProfileSearch).toHaveBeenCalledWith('@Alp', {
        debounceMs: TRADER_SEARCH_DEBOUNCE_MS,
        enabled: true,
      });
    });

    it('waits longer after the last keystroke on a slow connection', () => {
      mockUseNetworkTier.mockReturnValue('SLOW_CELLULAR');

      renderHook(() => useTraderSearch('alp'));

      expect(mockUseProfileSearch).toHaveBeenCalledWith('alp', {
        debounceMs: TRADER_SEARCH_SLOW_NETWORK_DEBOUNCE_MS,
        enabled: true,
      });
    });

    it('does not search while the device is offline', () => {
      mockUseNetworkTier.mockReturnValue('NONE');

      renderHook(() => useTraderSearch('alp'));

      expect(mockUseProfileSearch).toHaveBeenCalledWith('alp', {
        debounceMs: TRADER_SEARCH_DEBOUNCE_MS,
        enabled: false,
      });
    });
  });

  describe('status', () => {
    it.each(['', 'a', '@a', ' @ '])(
      'is idle for the text "%s", which is too short to search',
      (text) => {
        mockUseProfileSearch.mockReturnValue(
          profileSearch({ results: [profile('alpha')], normalizedQuery: null }),
        );

        const { result } = renderHook(() => useTraderSearch(text));

        expect(result.current.status).toBe('idle');
        expect(result.current.items).toEqual([]);
      },
    );

    it('is loading while the first results of a query are on their way', () => {
      mockUseProfileSearch.mockReturnValue(profileSearch({ isLoading: true }));

      const { result } = renderHook(() => useTraderSearch('alp'));

      expect(result.current.status).toBe('loading');
    });

    it('has results once the search returns matches', () => {
      mockUseProfileSearch.mockReturnValue(
        profileSearch({ results: [profile('alpha')] }),
      );

      const { result } = renderHook(() => useTraderSearch('alp'));

      expect(result.current.status).toBe('results');
    });

    it('is empty when the search finishes without matches', () => {
      const { result } = renderHook(() => useTraderSearch('alp'));

      expect(result.current.status).toBe('empty');
    });

    it('is an error when the search fails', () => {
      mockUseProfileSearch.mockReturnValue(
        profileSearch({ error: new Error('boom') }),
      );

      const { result } = renderHook(() => useTraderSearch('alp'));

      expect(result.current.status).toBe('error');
    });

    it('is an error while offline', () => {
      mockUseNetworkTier.mockReturnValue('NONE');
      mockUseProfileSearch.mockReturnValue(profileSearch());

      const { result } = renderHook(() => useTraderSearch('alp'));

      expect(result.current.status).toBe('error');
      expect(result.current.isOffline).toBe(true);
    });

    it('is not offline when the network is available', () => {
      mockUseNetworkTier.mockReturnValue('WIFI');
      mockUseProfileSearch.mockReturnValue(
        profileSearch({ error: new Error('boom') }),
      );

      const { result } = renderHook(() => useTraderSearch('alp'));

      expect(result.current.status).toBe('error');
      expect(result.current.isOffline).toBe(false);
    });

    it('keeps the results when a later page fails to load', () => {
      mockUseProfileSearch.mockReturnValue(
        profileSearch({
          results: [profile('alpha')],
          error: new Error('page 2 failed'),
        }),
      );

      const { result } = renderHook(() => useTraderSearch('alp'));

      expect(result.current.status).toBe('results');
      expect(result.current.items).toHaveLength(1);
    });
  });

  describe('previous results', () => {
    const renderSearch = (
      initialQuery: string,
    ): RenderHookResult<UseTraderSearchResult, { query: string }> =>
      renderHook(({ query }) => useTraderSearch(query), {
        initialProps: { query: initialQuery },
      });

    // The profile search empties its results as soon as the query changes,
    // until the first page of the new query arrives.
    const loadingNextQuery = (): UseProfileSearchResult =>
      profileSearch({ results: [], isLoading: true, normalizedQuery: 'alph' });

    beforeEach(() => {
      mockUseProfileSearch.mockReturnValue(
        profileSearch({ results: [profile('alpha')] }),
      );
    });

    it('keeps the previous results while the next query loads', () => {
      const { result, rerender } = renderSearch('alp');

      mockUseProfileSearch.mockReturnValue(loadingNextQuery());
      rerender({ query: 'alph' });

      expect(result.current.status).toBe('results');
      expect(result.current.items.map((item) => item.username)).toEqual([
        'alpha',
      ]);
      expect(result.current.isRefreshing).toBe(true);
    });

    it('is refreshing while the next query is debouncing and the previous results are still in place', () => {
      mockUseProfileSearch.mockReturnValue(
        profileSearch({
          results: [profile('alpha')],
          isLoading: true,
          normalizedQuery: 'alp',
        }),
      );

      const { result } = renderSearch('alph');

      expect(result.current.status).toBe('results');
      expect(result.current.items.map((item) => item.username)).toEqual([
        'alpha',
      ]);
      expect(result.current.isRefreshing).toBe(true);
    });

    it('is not refreshing while the results belong to the query', () => {
      const { result } = renderSearch('alp');

      expect(result.current.isRefreshing).toBe(false);
    });

    it('replaces the previous results with the new ones', () => {
      const { result, rerender } = renderSearch('alp');
      mockUseProfileSearch.mockReturnValue(loadingNextQuery());
      rerender({ query: 'alph' });

      mockUseProfileSearch.mockReturnValue(
        profileSearch({
          results: [profile('alphonse')],
          normalizedQuery: 'alph',
        }),
      );
      rerender({ query: 'alph' });

      expect(result.current.items.map((item) => item.username)).toEqual([
        'alphonse',
      ]);
      expect(result.current.isRefreshing).toBe(false);
    });

    it('is loading, not refreshing, when there was nothing to keep', () => {
      mockUseProfileSearch.mockReturnValue(profileSearch({ isLoading: true }));

      const { result } = renderSearch('alp');

      expect(result.current.status).toBe('loading');
      expect(result.current.isRefreshing).toBe(false);
    });

    it('shows the empty state when the next query finds nothing', () => {
      const { result, rerender } = renderSearch('alp');
      mockUseProfileSearch.mockReturnValue(loadingNextQuery());
      rerender({ query: 'alph' });

      mockUseProfileSearch.mockReturnValue(
        profileSearch({ normalizedQuery: 'alph' }),
      );
      rerender({ query: 'alph' });

      expect(result.current.status).toBe('empty');
      expect(result.current.items).toEqual([]);
      expect(result.current.isRefreshing).toBe(false);
    });

    it('shows the error when the next query fails, not the previous results', () => {
      const { result, rerender } = renderSearch('alp');
      mockUseProfileSearch.mockReturnValue(loadingNextQuery());
      rerender({ query: 'alph' });

      mockUseProfileSearch.mockReturnValue(
        profileSearch({
          error: new Error('boom'),
          normalizedQuery: 'alph',
        }),
      );
      rerender({ query: 'alph' });

      expect(result.current.status).toBe('error');
      expect(result.current.items).toEqual([]);
    });

    it('drops the previous results once the field is too short to search', () => {
      const { result, rerender } = renderSearch('alp');

      mockUseProfileSearch.mockReturnValue(
        profileSearch({ normalizedQuery: null }),
      );
      rerender({ query: 'a' });
      expect(result.current.status).toBe('idle');

      // Typing a new query must not bring the old results back.
      mockUseProfileSearch.mockReturnValue(loadingNextQuery());
      rerender({ query: 'bet' });

      expect(result.current.status).toBe('loading');
      expect(result.current.items).toEqual([]);
      expect(result.current.isRefreshing).toBe(false);
    });

    it('hides blocked profiles from the previous results too', () => {
      mockBlockedProfileIds = new Set(['id-alpha']);
      mockUseProfileSearch.mockReturnValue(
        profileSearch({ results: [profile('alpha'), profile('beta')] }),
      );
      const { result, rerender } = renderSearch('alp');

      mockUseProfileSearch.mockReturnValue(loadingNextQuery());
      rerender({ query: 'alph' });

      expect(result.current.items.map((item) => item.username)).toEqual([
        'beta',
      ]);
    });
  });

  describe('items', () => {
    it('maps each profile to the fields the row shows', () => {
      mockUseProfileSearch.mockReturnValue(
        profileSearch({ results: [profile('alpha')] }),
      );

      const { result } = renderHook(() => useTraderSearch('alp'));

      expect(result.current.items).toEqual([
        {
          profileId: 'id-alpha',
          username: 'alpha',
          displayName: 'Display alpha',
          avatarUrl: 'https://example.com/alpha.png',
          isFollowing: false,
          isFollowReady: true,
        },
      ]);
    });

    it('marks the profiles the viewer already follows', () => {
      mockIsFollowing.mockImplementation((id: string) => id === 'id-beta');
      mockUseProfileSearch.mockReturnValue(
        profileSearch({ results: [profile('alpha'), profile('beta')] }),
      );

      const { result } = renderHook(() => useTraderSearch('alp'));

      expect(result.current.items.map((item) => item.isFollowing)).toEqual([
        false,
        true,
      ]);
    });

    it('hides blocked profiles', () => {
      mockBlockedProfileIds = new Set(['id-alpha']);
      mockUseProfileSearch.mockReturnValue(
        profileSearch({ results: [profile('alpha'), profile('beta')] }),
      );

      const { result } = renderHook(() => useTraderSearch('alp'));

      expect(result.current.items.map((item) => item.username)).toEqual([
        'beta',
      ]);
    });

    it('is empty when every match is blocked', () => {
      mockBlockedProfileIds = new Set(['id-alpha']);
      mockUseProfileSearch.mockReturnValue(
        profileSearch({ results: [profile('alpha')] }),
      );

      const { result } = renderHook(() => useTraderSearch('alp'));

      expect(result.current.status).toBe('empty');
    });
  });

  describe('pagination', () => {
    it('reports when the next page is loading', () => {
      mockUseProfileSearch.mockReturnValue(
        profileSearch({ results: [profile('alpha')], isLoadingMore: true }),
      );

      const { result } = renderHook(() => useTraderSearch('alp'));

      expect(result.current.isFetchingNextPage).toBe(true);
    });

    it('asks the profile search for the next page', () => {
      const { result } = renderHook(() => useTraderSearch('alp'));

      result.current.loadMore();

      expect(mockLoadMore).toHaveBeenCalledTimes(1);
    });
  });

  describe('actions', () => {
    it('retries through the profile search', () => {
      const { result } = renderHook(() => useTraderSearch('alp'));

      result.current.retry();

      expect(mockRetry).toHaveBeenCalledTimes(1);
    });

    it('exposes the follow toggle', () => {
      const { result } = renderHook(() => useTraderSearch('alp'));

      expect(result.current.toggleFollow).toBe(mockToggleFollow);
    });
  });
});
