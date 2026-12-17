import React from 'react';
import {
  act,
  cleanup,
  renderHook,
  waitFor,
} from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  mockFeedResponse,
  mockSpotFeedItem,
} from '../../../../UI/SocialFeed/mocks/coreFeed.mock';
import { FEED_PAGE_LIMIT } from '#app/core/Social';
import { mockOpenPerpsFeedItem } from '../../../../UI/SocialFeed/mocks/socialV1Feed.mock';
import { useSelector } from 'react-redux';
import { addPendingPost } from '../../pendingPosts/pendingPostsStore';
import { useMyProfilePosts } from './useMyProfilePosts';

import {
  clearSocialTestSession,
  setupSocialTestSession,
  jsonResponse,
} from '#app/core/Social/testUtils';
const serve = jest.fn();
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
  clearSocialTestSession();
  jest.restoreAllMocks();
});

jest.mock('react-redux', () => ({
  useSelector: jest.fn(() => true),
}));

jest.mock('../../../../UI/SocialFeed/utils/mapFeedItem', () => ({
  mapFeedItem: (core: { positionId?: string }) => ({
    id: core.positionId ?? 'item',
    timestamp: 1_700_000_000,
    type: 'spot',
  }),
}));

jest.mock('../../../../UI/SocialFeed/utils/toSocialFeedPosts', () => ({
  toSocialFeedPosts: (rows: { item: { id: string } }[]) =>
    rows.map((row) => ({
      id: row.item.id,
      authorHandle: 'owner',
      timestampMs: 1,
      reactions: [],
      item: row.item,
    })),
}));

let client: QueryClient;
const wrapper = ({ children }: { children: React.ReactNode }) =>
  React.createElement(QueryClientProvider, { client }, children);

describe('useMyProfilePosts', () => {
  afterEach(() => {
    cleanup();
    client.clear();
  });
  beforeEach(async () => {
    serve.mockReset();
    jest.mocked(useSelector).mockReturnValue(true);
    await setupSocialTestSession();
    jest.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const { pathname, searchParams } = new URL(String(input));
      return jsonResponse(
        await serve(pathname, Object.fromEntries(searchParams)),
      );
    });
    client = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: 0 } },
    });
  });

  it('dates each post by its comment rather than its trade', async () => {
    serve.mockResolvedValueOnce(
      mockFeedResponse([
        mockSpotFeedItem({
          authorComment: {
            uid: 'comment-1',
            text: 'gm',
            timestamp: 1_700_000_200,
            engagement: { reactions: [], userReaction: null },
          },
        }),
      ]),
    );

    const { result } = renderHook(() => useMyProfilePosts('0xabc'), {
      wrapper,
    });

    await waitFor(() => expect(result.current.posts).toHaveLength(1));
    expect(result.current.posts[0].timestampMs).toBe(1_700_000_200_000);
  });

  it('shows the owner’s pending post on top of their Posts', async () => {
    serve.mockResolvedValueOnce(mockFeedResponse([mockSpotFeedItem()]));
    addPendingPost(client, {
      ownerProfileId: 'viewer-profile',
      post: {
        id: 'pending-comment-1',
        commentId: 'comment-1',
        authorHandle: 'Giga Whale',
        timestampMs: 1,
        reactions: [],
        item: mockOpenPerpsFeedItem({ id: 'pending-item' }),
      },
    });

    const { result } = renderHook(
      () => useMyProfilePosts('0xabc', { ownerProfileId: 'viewer-profile' }),
      { wrapper },
    );

    await waitFor(() => expect(result.current.posts).toHaveLength(2));
    expect(result.current.posts[0].id).toBe('pending-comment-1');
  });

  it('keeps pending posts off someone else’s profile', async () => {
    serve.mockResolvedValueOnce(mockFeedResponse([mockSpotFeedItem()]));
    addPendingPost(client, {
      ownerProfileId: 'viewer-profile',
      post: {
        id: 'pending-comment-1',
        commentId: 'comment-1',
        authorHandle: 'Giga Whale',
        timestampMs: 1,
        reactions: [],
        item: mockOpenPerpsFeedItem({ id: 'pending-item' }),
      },
    });

    const { result } = renderHook(() => useMyProfilePosts('0xother'), {
      wrapper,
    });

    await waitFor(() => expect(result.current.posts).toHaveLength(1));
    expect(result.current.posts[0].id).not.toBe('pending-comment-1');
  });

  it('fetches commented-only posts for the owner address', async () => {
    serve.mockResolvedValueOnce(mockFeedResponse([mockSpotFeedItem()]));

    const { result } = renderHook(() => useMyProfilePosts('0xabc'), {
      wrapper,
    });

    await waitFor(() => expect(result.current.posts).toHaveLength(1));
    expect(serve).toHaveBeenCalledWith('/api/v1/traders/0xabc/feed', {
      commentedOnly: 'true',
      limit: String(FEED_PAGE_LIMIT),
    });
  });

  it('does not fetch when addressOrId is missing', () => {
    const { result } = renderHook(() => useMyProfilePosts(undefined), {
      wrapper,
    });

    expect(result.current.posts).toHaveLength(0);
    expect(serve).not.toHaveBeenCalled();
  });

  it('paginates using the older cursor when loadMore is called', async () => {
    serve
      .mockResolvedValueOnce(mockFeedResponse([mockSpotFeedItem()], 'cursor-1'))
      .mockResolvedValueOnce(
        mockFeedResponse([mockSpotFeedItem({ positionId: 'position-2' })]),
      );

    const { result } = renderHook(() => useMyProfilePosts('0xabc'), {
      wrapper,
    });

    await waitFor(() => expect(result.current.hasNextPage).toBe(true));

    act(() => {
      result.current.loadMore();
    });

    await waitFor(() => expect(result.current.posts.length).toBeGreaterThan(1));
    expect(serve).toHaveBeenLastCalledWith('/api/v1/traders/0xabc/feed', {
      commentedOnly: 'true',
      limit: String(FEED_PAGE_LIMIT),
      olderThan: 'cursor-1',
    });
  });
});
