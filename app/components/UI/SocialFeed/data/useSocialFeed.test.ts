import React from 'react';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import {
  hashKey,
  QueryClient,
  QueryClientProvider,
} from '@tanstack/react-query';
import { useSelector } from 'react-redux';
import {
  sharedPostOptions,
  FEED_CAIP2_CHAINS,
  FEED_PAGE_LIMIT,
  socialFeedOptions,
  toSocialFeedRequest,
  type SocialFeedQuery,
  type SocialFeedSource,
} from '#app/core/Social';
import {
  mockFeedResponse,
  mockPerpFeedItem,
  mockSpotFeedItem,
} from '../mocks/coreFeed.mock';
import { useSocialFeed } from './useSocialFeed';
import {
  useSocialFeedRealtime,
  type UseSocialFeedRealtimeResult,
} from './useSocialFeedRealtime';
import { createSocialFeedEntrances } from './socialFeedEntrances';
import type { SocialV1FeedPost } from '../types';
import { mapFeedItem } from '../utils/mapFeedItem';
import { toSocialFeedPosts } from '../utils/toSocialFeedPosts';
import { measureSocialDataFetch } from '#app/components/UI/SocialLeaderboard/socialPerformance';

import {
  cachePolicy,
  clearSocialTestSession,
  setupSocialTestSession,
  jsonResponse,
} from '#app/core/Social/testUtils';
const serve = jest.fn();
const clients = new Set<QueryClient>();
jest.mock('#app/core/Engine', () => ({
  __esModule: true,
  default: { context: {}, controllerMessenger: {} },
}));
jest.mock('#app/core/ReactQueryService', () => ({
  __esModule: true,
  default: {
    queryClient: new (jest.requireActual(
      '@tanstack/react-query',
    ).QueryClient)(),
  },
}));
jest.mock('#app/hooks/useNetworkTier', () => ({ useNetworkTier: () => null }));
afterEach(() => {
  clients.forEach((client) => client.clear());
  clients.clear();
  clearSocialTestSession();
  jest.restoreAllMocks();
});

jest.mock('./useSocialFeedRealtime', () => {
  const actual = jest.requireActual('./useSocialFeedRealtime');
  return {
    ...actual,
    useSocialFeedRealtime: jest.fn(actual.useSocialFeedRealtime),
  };
});

jest.mock('react-redux', () => ({
  useSelector: jest.fn(() => true),
}));

jest.mock('#app/components/UI/SocialLeaderboard/socialPerformance', () => ({
  measureSocialDataFetch: jest.fn(
    ({ request }: { request: () => Promise<unknown> }) => request(),
  ),
}));

const mockUseSelector = jest.mocked(useSelector);
const mockUseSocialFeedRealtime = jest.mocked(useSocialFeedRealtime);
const mockMeasureSocialDataFetch = jest.mocked(measureSocialDataFetch);

const createWrapper = (staleTime = 0) => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0, staleTime } },
  });
  clients.add(client);
  const wrapper = ({ children }: { children: React.ReactNode }) =>
    React.createElement(QueryClientProvider, { client }, children);
  return { client, wrapper };
};

const perpSource: SocialFeedSource = { kind: 'perp', symbol: 'BTC' };

const olderItem = mockSpotFeedItem({
  positionId: 'older',
  timestamp: 1_700_000_000,
});
const newerItem = mockSpotFeedItem({
  positionId: 'newer',
  timestamp: 1_700_000_900,
});

describe('useSocialFeed', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    mockUseSelector.mockReturnValue(true);
    await setupSocialTestSession();
    jest.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const { pathname, searchParams } = new URL(String(input));
      const params = {
        ...Object.fromEntries(searchParams),
        ...(searchParams.has('chains') && {
          chains: searchParams.getAll('chains'),
        }),
        ...(searchParams.has('assetIds') && {
          assetIds: searchParams.getAll('assetIds'),
        }),
      };
      return jsonResponse(await serve(pathname, params));
    });
    mockUseSocialFeedRealtime.mockImplementation(
      jest.requireActual('./useSocialFeedRealtime').useSocialFeedRealtime,
    );
  });

  it('overwrites a cached shared post on a later HTTP 404', async () => {
    const { client } = createWrapper();
    const options = sharedPostOptions('comment-1');
    client.setQueryData(options.queryKey, mockSpotFeedItem());
    jest.mocked(fetch).mockResolvedValueOnce(jsonResponse({}, 404));

    await client.fetchQuery({ ...options, staleTime: 0 });

    expect(client.getQueryData(options.queryKey)).toBeNull();
  });

  it('stays idle for a null source', () => {
    const { result } = renderHook(() => useSocialFeed(null), {
      wrapper: createWrapper().wrapper,
    });

    expect(serve).not.toHaveBeenCalled();
    expect(result.current.posts).toEqual([]);
    expect(result.current.isLoading).toBe(false);
    expect(result.current.hasNextPage).toBe(false);
    expect(result.current.error).toBeNull();
  });

  it('stays idle for a source with no feed, such as an untracked chain', () => {
    const { result } = renderHook(
      () =>
        useSocialFeed({ kind: 'token', assetId: 'eip155:42161/erc20:0xabc' }),
      { wrapper: createWrapper().wrapper },
    );

    expect(serve).not.toHaveBeenCalled();
    expect(result.current.isLoading).toBe(false);
  });

  it('does not fetch while the wallet is locked', () => {
    mockUseSelector.mockReturnValue(false);

    renderHook(() => useSocialFeed(perpSource), {
      wrapper: createWrapper().wrapper,
    });

    expect(serve).not.toHaveBeenCalled();
  });

  it('does not fetch when disabled', () => {
    renderHook(() => useSocialFeed(perpSource, { enabled: false }), {
      wrapper: createWrapper().wrapper,
    });

    expect(serve).not.toHaveBeenCalled();
  });

  it('fetches a token source with the normalised contract and page size', async () => {
    serve.mockResolvedValue(mockFeedResponse([mockSpotFeedItem()]));

    const { result } = renderHook(
      () =>
        useSocialFeed(
          {
            kind: 'token',
            assetId:
              'eip155:1/erc20:0x910037DC20FBDF3A347979A9553F3B8100B5EFEB',
          },
          { pageSize: 3 },
        ),
      { wrapper: createWrapper().wrapper },
    );

    await waitFor(() => expect(result.current.posts).toHaveLength(1));
    expect(serve).toHaveBeenCalledWith(
      '/api/v1/tokens/ethereum/0x910037dc20fbdf3a347979a9553f3b8100b5efeb/feed',
      {
        limit: '3',
      },
    );
    expect(result.current.rows[0]?.core.positionId).toBe('pos-spot-1');
    expect(result.current.posts[0]?.item.asset.symbol).toBe('PEPE');
    expect(result.current.dataUpdatedAt).toEqual(expect.any(Number));
  });

  it('loads every trader on the chain for a native asset', async () => {
    serve.mockResolvedValue(mockFeedResponse([olderItem, newerItem]));

    const { result } = renderHook(
      () =>
        useSocialFeed(
          { kind: 'token', assetId: 'eip155:1/slip44:60' },
          { pageSize: 3 },
        ),
      { wrapper: createWrapper().wrapper },
    );

    await waitFor(() => expect(result.current.rows).toHaveLength(2));
    expect(serve).toHaveBeenCalledWith('/api/v1/feed', {
      scope: 'leaderboard',
      chains: ['eip155:1'],
      limit: '3',
    });
    expect(result.current.rows.map((row) => row.core.positionId)).toEqual([
      'newer',
      'older',
    ]);
  });

  it('defaults to the shared feed page size', async () => {
    serve.mockResolvedValue(mockFeedResponse([]));

    renderHook(
      () => useSocialFeed({ kind: 'trader', addressOrId: 'profile-1' }),
      { wrapper: createWrapper().wrapper },
    );

    await waitFor(() =>
      expect(serve).toHaveBeenCalledWith('/api/v1/traders/profile-1/feed', {
        limit: String(FEED_PAGE_LIMIT),
      }),
    );
  });

  it('does not refetch on focus or reconnect', async () => {
    serve.mockResolvedValue(mockFeedResponse([]));
    const { client, wrapper } = createWrapper();

    renderHook(() => useSocialFeed(perpSource), { wrapper });
    await waitFor(() => expect(serve).toHaveBeenCalled());

    const observer = client.getQueryCache().getAll()[0]?.observers[0];
    expect(observer?.options.refetchOnWindowFocus).toBe(false);
    expect(observer?.options.refetchOnReconnect).toBe(false);
  });

  it('shares one cache entry between sources that normalise to the same request', async () => {
    serve.mockResolvedValue(mockFeedResponse([mockSpotFeedItem()]));
    const { client, wrapper } = createWrapper();

    const { result } = renderHook(
      () => ({
        checksummed: useSocialFeed({
          kind: 'token',
          assetId: 'eip155:1/erc20:0xABC0000000000000000000000000000000000001',
        }),
        lowercase: useSocialFeed({
          kind: 'token',
          assetId: 'eip155:1/erc20:0xabc0000000000000000000000000000000000001',
        }),
      }),
      { wrapper },
    );

    await waitFor(() => expect(result.current.lowercase.posts).toHaveLength(1));
    expect(result.current.checksummed.posts).toHaveLength(1);
    expect(serve).toHaveBeenCalledTimes(1);
    expect(client.getQueryCache().getAll()).toHaveLength(1);
  });

  describe('query', () => {
    const trendingQuery: SocialFeedQuery = { scope: 'trending' };
    const assetIds = [
      'eip155:999/perp:BTC',
      'eip155:1/erc20:0x2260fac5e5542a773aa44fbcfedf7c193bc2c599',
    ] as const;

    it('sends assetIds with the chains on the global feed', async () => {
      serve.mockResolvedValue(mockFeedResponse([]));

      renderHook(() => useSocialFeed({ ...trendingQuery, assetIds }), {
        wrapper: createWrapper().wrapper,
      });

      await waitFor(() =>
        expect(serve).toHaveBeenCalledWith('/api/v1/feed', {
          scope: 'trending',
          chains: [...FEED_CAIP2_CHAINS],
          assetIds: [...assetIds],
          limit: String(FEED_PAGE_LIMIT),
        }),
      );
    });

    it('sends the trader and commented-only options', async () => {
      serve.mockResolvedValue(mockFeedResponse([]));

      renderHook(
        () =>
          useSocialFeed({
            scope: 'all',
            profileId: 'profile-1',
            commentedOnly: true,
          }),
        { wrapper: createWrapper().wrapper },
      );

      await waitFor(() =>
        expect(serve).toHaveBeenCalledWith('/api/v1/feed', {
          scope: 'all',
          chains: [...FEED_CAIP2_CHAINS],
          profileId: 'profile-1',
          commentedOnly: 'true',
          limit: String(FEED_PAGE_LIMIT),
        }),
      );
    });

    it('keys the cache on assetIds', async () => {
      serve.mockResolvedValue(mockFeedResponse([]));
      const { client, wrapper } = createWrapper();
      const filteredQuery: SocialFeedQuery = { ...trendingQuery, assetIds };

      renderHook(
        () => ({
          all: useSocialFeed(trendingQuery),
          filtered: useSocialFeed(filteredQuery),
        }),
        { wrapper },
      );

      await waitFor(() => expect(serve).toHaveBeenCalledTimes(2));
      const filteredRequest = toSocialFeedRequest(filteredQuery);
      if (!filteredRequest) {
        throw new Error('Expected a request for the global feed');
      }
      expect(
        client.getQueryCache().find({
          queryKey: socialFeedOptions(filteredRequest, FEED_PAGE_LIMIT)
            .queryKey,
          exact: true,
        }),
      ).toBeDefined();
      expect(client.getQueryCache().getAll()).toHaveLength(2);
    });

    it('omits an empty assetIds filter and shares the unfiltered entry', async () => {
      serve.mockResolvedValue(mockFeedResponse([]));
      const { client, wrapper } = createWrapper();

      renderHook(() => useSocialFeed({ ...trendingQuery, assetIds: [] }), {
        wrapper,
      });

      await waitFor(() =>
        expect(serve).toHaveBeenCalledWith('/api/v1/feed', {
          scope: 'trending',
          chains: [...FEED_CAIP2_CHAINS],
          limit: String(FEED_PAGE_LIMIT),
        }),
      );
      expect(client.getQueryCache().getAll()[0]?.queryHash).toBe(
        hashKey(
          socialFeedOptions(
            {
              action: 'fetchFeed',
              options: { scope: 'trending', chains: FEED_CAIP2_CHAINS },
            },
            FEED_PAGE_LIMIT,
          ).queryKey,
        ),
      );
    });

    it('streams the scope while filtering by asset and keeps new posts to those assets', async () => {
      mockUseSocialFeedRealtime.mockReturnValue(null);
      serve.mockResolvedValue(mockFeedResponse([]));

      renderHook(
        () => useSocialFeed({ scope: 'all', assetIds }, { realtime: true }),
        { wrapper: createWrapper().wrapper },
      );

      await waitFor(() => expect(serve).toHaveBeenCalled());
      const options = mockUseSocialFeedRealtime.mock.lastCall?.[1];
      expect(options?.realtimeScope).toBe('all');
      expect(options?.streamKey).toContain(assetIds[0]);
      expect(
        options?.matchesItem?.(mockPerpFeedItem({ tokenSymbol: 'BTC' })),
      ).toBe(true);
      expect(options?.matchesItem?.(mockSpotFeedItem())).toBe(false);
    });
  });

  it('sorts the global feed newest first', async () => {
    serve.mockResolvedValue(mockFeedResponse([olderItem, newerItem]));

    const { result } = renderHook(
      () => useSocialFeed({ scope: 'leaderboard' }),
      { wrapper: createWrapper().wrapper },
    );

    await waitFor(() => expect(result.current.rows).toHaveLength(2));
    expect(result.current.rows.map((row) => row.core.positionId)).toEqual([
      'newer',
      'older',
    ]);
  });

  it('keeps the API order on a scoped feed', async () => {
    serve.mockResolvedValue(mockFeedResponse([olderItem, newerItem]));

    const { result } = renderHook(() => useSocialFeed(perpSource), {
      wrapper: createWrapper().wrapper,
    });

    await waitFor(() => expect(result.current.rows).toHaveLength(2));
    expect(result.current.rows.map((row) => row.core.positionId)).toEqual([
      'older',
      'newer',
    ]);
  });

  it('pages with olderThan, ignores a load-more already in flight, then refreshes only the first page', async () => {
    let resolveNextPage: (
      value: ReturnType<typeof mockFeedResponse>,
    ) => void = () => undefined;
    serve.mockImplementation(
      (_action: string, options: { olderThan?: string }) => {
        if (options.olderThan) {
          return new Promise((resolve) => {
            resolveNextPage = resolve;
          });
        }
        return Promise.resolve(mockFeedResponse([newerItem], 'cursor-1'));
      },
    );

    const { result } = renderHook(() => useSocialFeed(perpSource), {
      wrapper: createWrapper().wrapper,
    });

    await waitFor(() => expect(result.current.hasNextPage).toBe(true));

    act(() => {
      result.current.loadMore();
    });
    await waitFor(() => expect(result.current.isFetchingNextPage).toBe(true));
    act(() => {
      result.current.loadMore();
    });
    expect(serve).toHaveBeenCalledTimes(2);
    expect(serve).toHaveBeenLastCalledWith(
      '/api/v1/tokens/hyperliquid/BTC/feed',
      {
        limit: String(FEED_PAGE_LIMIT),
        olderThan: 'cursor-1',
      },
    );

    await act(async () => {
      resolveNextPage(mockFeedResponse([olderItem]));
    });
    await waitFor(() => expect(result.current.posts).toHaveLength(2));

    serve.mockClear();
    serve.mockResolvedValue(mockFeedResponse([newerItem]));
    await act(async () => {
      await result.current.refresh();
    });

    expect(serve).toHaveBeenCalledTimes(1);
    expect(serve).toHaveBeenCalledWith('/api/v1/tokens/hyperliquid/BTC/feed', {
      limit: String(FEED_PAGE_LIMIT),
    });
    await waitFor(() => expect(result.current.posts).toHaveLength(1));
  });

  it('surfaces a sanitized fetch error and does not page further', async () => {
    jest.mocked(globalThis.fetch).mockResolvedValueOnce(jsonResponse({}, 429));

    const { result } = renderHook(() => useSocialFeed(perpSource), {
      wrapper: createWrapper().wrapper,
    });

    await waitFor(() => expect(result.current.error).not.toBeNull());
    expect(result.current.hasNextPage).toBe(false);
    expect(result.current.posts).toEqual([]);
    result.current.loadMore();
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
  });

  it('does nothing on refresh or load-more without a source', async () => {
    const { result } = renderHook(() => useSocialFeed(null), {
      wrapper: createWrapper().wrapper,
    });

    await result.current.refresh();
    result.current.loadMore();

    expect(serve).not.toHaveBeenCalled();
  });

  it('applies filterPost to the posts but not the rows', async () => {
    serve.mockResolvedValue(mockFeedResponse([olderItem, newerItem]));
    const filterPost = (post: SocialV1FeedPost) =>
      post.position?.positionId === 'older';

    const { result } = renderHook(
      () => useSocialFeed(perpSource, { filterPost }),
      { wrapper: createWrapper().wrapper },
    );

    await waitFor(() => expect(result.current.rows).toHaveLength(2));
    expect(
      result.current.posts.map((post) => post.position?.positionId),
    ).toEqual(['older']);
  });

  describe('realtime', () => {
    const trendingSource: SocialFeedSource = {
      scope: 'trending',
    };

    it('keeps realtime off and omits its state by default', async () => {
      serve.mockResolvedValue(mockFeedResponse([]));

      const { result } = renderHook(() => useSocialFeed(trendingSource), {
        wrapper: createWrapper().wrapper,
      });

      await waitFor(() => expect(serve).toHaveBeenCalled());
      expect(mockUseSocialFeedRealtime).toHaveBeenLastCalledWith(
        expect.anything(),
        expect.objectContaining({ realtimeScope: null }),
      );
      expect(result.current).not.toHaveProperty('realtime');
    });

    it('ignores realtime for a source without a socket channel', () => {
      renderHook(() => useSocialFeed(perpSource, { realtime: true }), {
        wrapper: createWrapper().wrapper,
      });

      expect(mockUseSocialFeedRealtime).toHaveBeenLastCalledWith(
        expect.anything(),
        expect.objectContaining({ realtimeScope: null }),
      );
    });

    it('streams the source scope with the hold options', () => {
      mockUseSocialFeedRealtime.mockReturnValue(null);
      mockUseSelector.mockReturnValue(false);
      const filterPost = jest.fn(() => true);

      renderHook(
        () =>
          useSocialFeed(trendingSource, {
            realtime: true,
            paused: true,
            nearTop: false,
            holdNewPosts: true,
            filterPost,
          }),
        { wrapper: createWrapper().wrapper },
      );

      expect(mockUseSocialFeedRealtime).toHaveBeenLastCalledWith(
        expect.objectContaining({ rows: [], dataUpdatedAt: undefined }),
        {
          realtimeScope: 'trending',
          active: false,
          paused: true,
          nearTop: false,
          holdNewPosts: true,
          filterPost,
          matchesItem: null,
          streamKey: expect.stringContaining('"scope":"trending"'),
        },
      );
    });

    it('returns the realtime posts and state while streaming', () => {
      const liveCore = mockSpotFeedItem({ positionId: 'live-post' });
      const liveItem = mapFeedItem(liveCore);
      if (!liveItem) {
        throw new Error('Expected the feed item to map');
      }
      const [livePost] = toSocialFeedPosts(
        [{ core: liveCore, item: liveItem }],
        0,
      );
      const live: UseSocialFeedRealtimeResult = {
        posts: [livePost],
        realtime: {
          pendingNewCount: 3,
          revealPending: jest.fn(),
          hasPendingUpdate: () => false,
          entrances: createSocialFeedEntrances(),
        },
      };
      mockUseSocialFeedRealtime.mockReturnValue(live);
      serve.mockResolvedValue(mockFeedResponse([]));

      const { result } = renderHook(
        () => useSocialFeed(trendingSource, { realtime: true }),
        { wrapper: createWrapper().wrapper },
      );

      expect(result.current.posts).toEqual([livePost]);
      expect(result.current.realtime).toBe(live.realtime);
    });

    it('uses the named HTTP policy while streaming', async () => {
      mockUseSocialFeedRealtime.mockReturnValue(null);
      serve.mockResolvedValue(mockFeedResponse([]));
      const { client, wrapper } = createWrapper();

      renderHook(() => useSocialFeed(trendingSource, { realtime: true }), {
        wrapper,
      });
      await waitFor(() => expect(serve).toHaveBeenCalled());

      const observer = client.getQueryCache().getAll()[0]?.observers[0];
      expect(observer?.options.staleTime).toBe(cachePolicy.feed.staleTime);
    });

    it('keeps every loaded page while streaming', async () => {
      mockUseSocialFeedRealtime.mockReturnValue(null);
      const oldestItem = mockSpotFeedItem({
        positionId: 'oldest',
        timestamp: 1_699_999_000,
      });
      serve.mockImplementation(
        (_action: string, options: { olderThan?: string }) => {
          if (options.olderThan === 'cursor-2') {
            return Promise.resolve(mockFeedResponse([oldestItem]));
          }
          if (options.olderThan === 'cursor-1') {
            return Promise.resolve(mockFeedResponse([olderItem], 'cursor-2'));
          }
          return Promise.resolve(mockFeedResponse([newerItem], 'cursor-1'));
        },
      );
      const { result } = renderHook(
        () => useSocialFeed(trendingSource, { realtime: true }),
        { wrapper: createWrapper().wrapper },
      );
      await waitFor(() => expect(result.current.hasNextPage).toBe(true));

      act(() => result.current.loadMore());
      await waitFor(() => expect(result.current.posts).toHaveLength(2));
      act(() => result.current.loadMore());

      await waitFor(() => expect(result.current.posts).toHaveLength(3));
      expect(result.current.hasNextPage).toBe(false);
    });
  });

  it('measures the first Social V1 initial-page request as cold', async () => {
    serve.mockResolvedValue(mockFeedResponse([mockSpotFeedItem()]));

    const { result } = renderHook(
      () =>
        useSocialFeed(
          { scope: 'trending' },
          { performance: { tab: 'trending' } },
        ),
      { wrapper: createWrapper().wrapper },
    );

    await waitFor(() => expect(result.current.posts).toHaveLength(1));

    expect(mockMeasureSocialDataFetch).toHaveBeenCalledTimes(1);
    expect(mockMeasureSocialDataFetch).toHaveBeenCalledWith(
      expect.objectContaining({
        tab: 'trending',
        cacheState: 'cold',
        request: expect.any(Function),
      }),
    );
  });

  it('measures a stale cached Social V1 request as warm', async () => {
    const source: SocialFeedSource = { scope: 'following' };
    const request = toSocialFeedRequest(source);
    if (!request) {
      throw new Error('following source did not resolve to a feed request');
    }
    const { client, wrapper } = createWrapper();
    client.setQueryData(
      socialFeedOptions(request, FEED_PAGE_LIMIT).queryKey,
      {
        pages: [mockFeedResponse([mockSpotFeedItem()])],
        pageParams: [undefined],
      },
      { updatedAt: Date.now() - cachePolicy.feed.staleTime - 1 },
    );
    serve.mockResolvedValue(mockFeedResponse([mockSpotFeedItem()]));

    const { result } = renderHook(
      () =>
        useSocialFeed(source, {
          performance: { tab: 'following' },
        }),
      { wrapper },
    );

    await waitFor(() => expect(serve).toHaveBeenCalledTimes(1));
    expect(result.current.error).toBeNull();
    await waitFor(() =>
      expect(mockMeasureSocialDataFetch).toHaveBeenCalledWith(
        expect.objectContaining({ cacheState: 'warm' }),
      ),
    );
  });

  it('emits no data-fetch trace when a fresh cache satisfies the tab', async () => {
    const source: SocialFeedSource = { scope: 'following' };
    const request = toSocialFeedRequest(source);
    if (!request) {
      throw new Error('following source did not resolve to a feed request');
    }
    const { client, wrapper } = createWrapper(60_000);
    client.setQueryData(socialFeedOptions(request, FEED_PAGE_LIMIT).queryKey, {
      pages: [mockFeedResponse([mockSpotFeedItem()])],
      pageParams: [undefined],
    });

    const { result } = renderHook(
      () =>
        useSocialFeed(source, {
          performance: { tab: 'following' },
        }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.posts).toHaveLength(1));

    expect(serve).not.toHaveBeenCalled();
    expect(mockMeasureSocialDataFetch).not.toHaveBeenCalled();
  });

  it('does not measure pagination or refresh after the initial request', async () => {
    serve.mockResolvedValue(mockFeedResponse([mockSpotFeedItem()], 'cursor-1'));
    const { result } = renderHook(
      () =>
        useSocialFeed(perpSource, {
          performance: { tab: 'trending' },
        }),
      { wrapper: createWrapper().wrapper },
    );
    await waitFor(() => expect(result.current.hasNextPage).toBe(true));

    act(() => {
      result.current.loadMore();
    });
    await waitFor(() => expect(serve).toHaveBeenCalledTimes(2));
    await act(async () => {
      await result.current.refresh();
    });

    expect(mockMeasureSocialDataFetch).toHaveBeenCalledTimes(1);
  });

  it('does not measure shared feed requests without Social V1 context', async () => {
    serve.mockResolvedValue(mockFeedResponse([]));

    renderHook(() => useSocialFeed(perpSource), {
      wrapper: createWrapper().wrapper,
    });
    await waitFor(() => expect(serve).toHaveBeenCalledTimes(1));

    expect(mockMeasureSocialDataFetch).not.toHaveBeenCalled();
  });
});
