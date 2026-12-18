import React from 'react';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import {
  QueryClient,
  QueryClientProvider,
  type InfiniteData,
} from '@tanstack/react-query';
import {
  type FeedItem as CoreFeedItem,
  type FeedResponse,
  type SocialFeedSource,
  socialFeedOptions,
  toSocialFeedRequest,
} from '#app/core/Social';
import { useSelector } from 'react-redux';
import { mockSpotFeedItem } from '../mocks/coreFeed.mock';
import { useSocialFeed } from './useSocialFeed';
import { useSocialFeedRealtime } from './useSocialFeedRealtime';

import {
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

const mockUseSelector = jest.mocked(useSelector);
const mockUseSocialFeedRealtime = jest.mocked(useSocialFeedRealtime);

const MAX_PAGES = 10;
const ITEMS_PER_PAGE = 2;
const liveSource: SocialFeedSource = { scope: 'all' };

interface FeedOptions {
  olderThan?: string;
  newerThan?: string;
}

/** Page `n` holds older posts than page `n - 1`. */
const pageItems = (page: number): CoreFeedItem[] =>
  Array.from({ length: ITEMS_PER_PAGE }, (_, index) => {
    const timestamp = 1_700_000_000 - (page * ITEMS_PER_PAGE + index) * 60;
    return mockSpotFeedItem({
      positionId: `p${page}-${index}`,
      timestamp,
      lastTradeAt: timestamp,
      trades: [
        {
          ...mockSpotFeedItem().trades[0],
          timestamp,
        },
      ],
    });
  });

const feedPage = (page: number): FeedResponse => ({
  items: pageItems(page),
  pagination: {
    olderCursor: `older-${page + 1}`,
    newerCursor: `newer-${page}`,
  },
});

/** A cursor feed: `olderThan: older-n` is page n, `newerThan: newer-n` page n - 1. */
const serveFeed = async (
  _action: string,
  options: FeedOptions,
): Promise<FeedResponse> => {
  if (options.newerThan) {
    const page = Number(options.newerThan.replace('newer-', '')) - 1;
    return page < 0
      ? { items: [], pagination: { olderCursor: null, newerCursor: null } }
      : feedPage(page);
  }
  if (options.olderThan) {
    return feedPage(Number(options.olderThan.replace('older-', '')));
  }
  return feedPage(0);
};

const createWrapper = () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  clients.add(client);
  const wrapper = ({ children }: { children: React.ReactNode }) =>
    React.createElement(QueryClientProvider, { client }, children);
  return { client, wrapper };
};

const positionIds = (
  posts: { position?: { positionId: string } }[],
): (string | undefined)[] => posts.map((post) => post.position?.positionId);

const cachedPages = (client: QueryClient): number => {
  const [query] = client.getQueryCache().getAll();
  return (
    (query?.state.data as InfiniteData<FeedResponse> | undefined)?.pages
      .length ?? 0
  );
};

describe('useSocialFeed with maxPages', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    mockUseSelector.mockReturnValue(true);
    await setupSocialTestSession();
    jest.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const { pathname, searchParams } = new URL(
        typeof input === 'string'
          ? input
          : 'url' in input
            ? input.url
            : input.href,
      );
      return jsonResponse(
        await serve(pathname, Object.fromEntries(searchParams)),
      );
    });
    serve.mockImplementation(serveFeed);
    mockUseSocialFeedRealtime.mockImplementation(
      jest.requireActual('./useSocialFeedRealtime').useSocialFeedRealtime,
    );
  });

  const renderBounded = (maxPages: number | null = MAX_PAGES) => {
    const { client, wrapper } = createWrapper();
    const hook = renderHook(
      () =>
        useSocialFeed(liveSource, {
          windowed: maxPages !== null,
          pageSize: ITEMS_PER_PAGE,
        }),
      { wrapper },
    );
    return { client, ...hook };
  };

  const loadPages = async (
    result: { current: ReturnType<typeof useSocialFeed> },
    count: number,
  ) => {
    for (let page = 1; page < count; page++) {
      await waitFor(() =>
        expect(result.current.isFetchingNextPage).toBe(false),
      );
      act(() => result.current.loadMore());
      await waitFor(() =>
        expect(positionIds(result.current.posts)).toContain(`p${page}-0`),
      );
    }
    await waitFor(() => expect(result.current.isFetchingNextPage).toBe(false));
  };

  it('shares the initial request with prefetch and only reconciles the head on warm focus', async () => {
    const { client, wrapper } = createWrapper();
    const options = socialFeedOptions(
      toSocialFeedRequest(liveSource),
      ITEMS_PER_PAGE,
    );
    const prefetch = client.infiniteQuery(options);
    const { result, rerender } = renderHook(
      ({ enabled, paused }) =>
        useSocialFeed(liveSource, {
          enabled,
          paused,
          windowed: true,
          realtime: true,
          pageSize: ITEMS_PER_PAGE,
        }),
      { wrapper, initialProps: { enabled: true, paused: false } },
    );
    await prefetch;
    await waitFor(() => expect(result.current.posts).toHaveLength(2));
    expect(serve).toHaveBeenCalledTimes(1);
    await loadPages(result, 3);
    rerender({ enabled: false, paused: false });
    serve.mockClear();
    serve.mockResolvedValueOnce({
      ...feedPage(0),
      items: [pageItems(-1)[0], pageItems(0)[0]],
    });

    rerender({ enabled: true, paused: true });
    expect(result.current.posts).toHaveLength(6);
    expect(serve).not.toHaveBeenCalled();
    rerender({ enabled: true, paused: false });
    await waitFor(() => expect(result.current.posts).toHaveLength(7));

    expect(serve).toHaveBeenCalledTimes(1);
    expect(serve.mock.calls[0][1]).not.toHaveProperty('olderThan');
    expect(positionIds(result.current.posts)).toEqual([
      'p-1-0',
      'p0-0',
      'p0-1',
      'p1-0',
      'p1-1',
      'p2-0',
      'p2-1',
    ]);
    act(() => result.current.loadMore());
    await waitFor(() =>
      expect(serve).toHaveBeenLastCalledWith(
        '/api/v1/feed',
        expect.objectContaining({ olderThan: 'older-3' }),
      ),
    );
  });

  it.each([1, 2, MAX_PAGES + 1])(
    'reconciles a deferred invalidation once at the top (page count: %i)',
    async (count) => {
      const { client, wrapper } = createWrapper();
      const { queryKey } = socialFeedOptions(
        toSocialFeedRequest(liveSource),
        ITEMS_PER_PAGE,
      );
      const { result, rerender } = renderHook(
        (nearTop: boolean) =>
          useSocialFeed(liveSource, {
            nearTop,
            realtime: true,
            windowed: true,
            pageSize: ITEMS_PER_PAGE,
          }),
        { wrapper, initialProps: false },
      );
      await waitFor(() => expect(result.current.posts).toHaveLength(2));

      await act(async () => client.invalidateQueries({ queryKey }));
      await loadPages(result, count);
      if (count > MAX_PAGES) {
        act(() => result.current.loadPrevious?.());
        await waitFor(() =>
          expect(positionIds(result.current.posts)[0]).toBe('p0-0'),
        );
        act(() => result.current.loadPrevious?.());
        await waitFor(() => expect(result.current.hasPreviousPage).toBe(false));
      }
      expect(serve).toHaveBeenCalledTimes(
        count > MAX_PAGES ? count + 2 : count,
      );
      serve.mockClear();
      serve.mockResolvedValue(feedPage(-1));
      rerender(true);

      await waitFor(() =>
        expect(positionIds(result.current.posts)[0]).toBe('p-1-0'),
      );
      expect(serve).toHaveBeenCalledTimes(1);
      expect(serve.mock.calls[0][1]).not.toHaveProperty('olderThan');
      expect(serve.mock.calls[0][1]).not.toHaveProperty('newerThan');
    },
  );

  it('retains usable rows on a failed refresh and discards them on denial', async () => {
    const { result, client } = renderBounded();
    await waitFor(() => expect(result.current.posts).toHaveLength(2));
    await loadPages(result, 2);

    jest.mocked(fetch).mockResolvedValueOnce(jsonResponse({}, 429));
    await act(async () => result.current.refresh());
    await waitFor(() => expect(result.current.error).not.toBeNull());
    expect(result.current.posts).toHaveLength(4);
    jest.mocked(fetch).mockResolvedValueOnce(jsonResponse({}, 403));
    await act(async () => result.current.refresh());

    await waitFor(() => expect(result.current.posts).toHaveLength(0));
    expect(cachedPages(client)).toBe(0);
  });

  it('keeps every page without maxPages', async () => {
    const { result, client } = renderBounded(null);
    await waitFor(() => expect(result.current.posts).toHaveLength(2));

    await loadPages(result, MAX_PAGES + 2);

    expect(cachedPages(client)).toBe(MAX_PAGES + 2);
    expect(result.current.hasPreviousPage).toBe(false);
  });

  it('stays bounded after paging through more than 100 pages', async () => {
    const { result, client } = renderBounded();
    await waitFor(() => expect(result.current.posts).toHaveLength(2));

    await loadPages(result, 105);

    expect(cachedPages(client)).toBe(MAX_PAGES);
    expect(result.current.posts).toHaveLength(MAX_PAGES * ITEMS_PER_PAGE);
    expect(positionIds(result.current.posts)).toEqual(
      Array.from({ length: MAX_PAGES }, (_, i) => [
        `p${105 - MAX_PAGES + i}-0`,
        `p${105 - MAX_PAGES + i}-1`,
      ]).flat(),
    );
    expect(result.current.hasPreviousPage).toBe(true);
  }, 60_000);

  it('fetches a dropped newer page with newerThan when going back up', async () => {
    const { result } = renderBounded();
    await waitFor(() => expect(result.current.posts).toHaveLength(2));
    await loadPages(result, MAX_PAGES + 2);

    act(() => result.current.loadPrevious?.());

    await waitFor(() =>
      expect(positionIds(result.current.posts)[0]).toBe('p1-0'),
    );
    expect(serve).toHaveBeenLastCalledWith(
      '/api/v1/feed',
      expect.objectContaining({ newerThan: 'newer-2' }),
    );
    expect(positionIds(result.current.posts)).toEqual(
      Array.from({ length: MAX_PAGES }, (_, i) => [
        `p${i + 1}-0`,
        `p${i + 1}-1`,
      ]).flat(),
    );
  });

  it('stops going back up once nothing newer is left', async () => {
    const { result } = renderBounded();
    await waitFor(() => expect(result.current.posts).toHaveLength(2));
    await loadPages(result, MAX_PAGES + 1);

    for (const expectedTop of ['p0-0', undefined]) {
      act(() => result.current.loadPrevious?.());
      await waitFor(() =>
        expect(result.current.isFetchingPreviousPage).toBe(false),
      );
      if (expectedTop) {
        await waitFor(() =>
          expect(positionIds(result.current.posts)[0]).toBe(expectedTop),
        );
      }
    }

    await waitFor(() => expect(result.current.hasPreviousPage).toBe(false));
    const calls = serve.mock.calls.length;
    act(() => result.current.loadPrevious?.());
    expect(serve).toHaveBeenCalledTimes(calls);
  });

  it('refreshes to the newest page after the first page was dropped', async () => {
    const { result, client } = renderBounded();
    await waitFor(() => expect(result.current.posts).toHaveLength(2));
    await loadPages(result, MAX_PAGES + 3);
    expect(result.current.hasPreviousPage).toBe(true);
    serve.mockClear();

    await act(async () => {
      await result.current.refresh();
    });

    expect(serve).toHaveBeenCalledTimes(1);
    const [, options] = serve.mock.calls[0];
    expect(options).not.toHaveProperty('olderThan');
    expect(options).not.toHaveProperty('newerThan');
    await waitFor(() =>
      expect(positionIds(result.current.posts)).toEqual(['p0-0', 'p0-1']),
    );
    expect(cachedPages(client)).toBe(1);
    expect(result.current.hasPreviousPage).toBe(false);
  });

  it('does not page back while a next page is loading', async () => {
    const { result } = renderBounded();
    await waitFor(() => expect(result.current.posts).toHaveLength(2));
    await loadPages(result, MAX_PAGES + 2);
    let resolveNext: (page: FeedResponse) => void = () => undefined;
    serve.mockImplementationOnce(
      async () =>
        new Promise<FeedResponse>((resolve) => {
          resolveNext = resolve;
        }),
    );

    act(() => result.current.loadMore());
    await waitFor(() => expect(result.current.isFetchingNextPage).toBe(true));
    const calls = serve.mock.calls.length;
    act(() => result.current.loadPrevious?.());

    expect(serve).toHaveBeenCalledTimes(calls);
    await act(async () => resolveNext(feedPage(5)));
  });

  it('holds new socket posts while newer pages are dropped', async () => {
    const { wrapper } = createWrapper();
    const { result } = renderHook(
      () =>
        useSocialFeed(liveSource, {
          windowed: true,
          pageSize: ITEMS_PER_PAGE,
          realtime: true,
          nearTop: true,
        }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.posts).toHaveLength(2));
    await loadPages(result, MAX_PAGES + 2);

    const [, options] = mockUseSocialFeedRealtime.mock.lastCall ?? [];
    expect(options?.nearTop).toBe(false);
  });

  it('streams normally while the newest page is loaded', async () => {
    const { wrapper } = createWrapper();
    const { result } = renderHook(
      () =>
        useSocialFeed(liveSource, {
          windowed: true,
          pageSize: ITEMS_PER_PAGE,
          realtime: true,
          nearTop: true,
        }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.posts).toHaveLength(2));

    const [, options] = mockUseSocialFeedRealtime.mock.lastCall ?? [];
    expect(options?.nearTop).toBe(true);
  });
});
