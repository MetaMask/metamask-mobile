import { createElement, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { type Position } from '#app/core/Social';
import { resetSocialSession } from '#app/core/Social/testUtils';
import { act, cleanup, renderHook } from '@testing-library/react-native';
import type { SocialV1FeedPost } from '../../../UI/SocialFeed/types';
import { mockOpenPerpsFeedItem } from '../../../UI/SocialFeed/mocks/socialV1Feed.mock';
import {
  addPendingPost,
  confirmPendingPosts,
  getPendingPostsSnapshot,
  type PendingPostEntry,
} from './pendingPostsStore';
import {
  getConfirmationSchedule,
  overlayPendingPosts,
  usePendingPostsOverlay,
} from './usePendingPostsOverlay';

jest.mock('../../../../hooks/useNetworkTier', () => ({
  useNetworkTier: () => null,
}));

jest.mock('#app/core/Social', () => ({
  ...jest.requireActual('#app/core/Social'),
  useSocialRealtimeActive: () => true,
}));

const OWNER = 'viewer-profile';

const buildPost = (
  id: string,
  overrides: Partial<SocialV1FeedPost> = {},
): SocialV1FeedPost => ({
  id,
  authorHandle: 'Giga Whale',
  timestampMs: 1,
  reactions: [],
  item: mockOpenPerpsFeedItem({ id: `item-${id}` }),
  ...overrides,
});

const buildEntry = (
  overrides: Partial<PendingPostEntry> = {},
): PendingPostEntry => ({
  commentId: 'comment-1',
  positionId: 'position-1',
  ownerProfileId: OWNER,
  post: buildPost('pending-comment-1', {
    commentId: 'comment-1',
    isPending: true,
  }),
  createdAtMs: 0,
  confirmedPost: null,
  dismissedOn: { trending: false, following: false, posts: false },
  ...overrides,
});

const serverRow = (id: string, commentId: string, positionId: string) =>
  buildPost(id, {
    commentId,
    position: { positionId } as Position,
  });

describe('overlayPendingPosts', () => {
  const otherRow = serverRow('other', 'comment-9', 'position-9');

  it('passes the feed through on someone else’s surface', () => {
    const result = overlayPendingPosts('following', [buildEntry()], undefined, [
      otherRow,
    ]);

    expect(result).toEqual({ pinnedPosts: [], posts: [otherRow] });
  });

  it('ignores another profile’s entries', () => {
    const result = overlayPendingPosts(
      'posts',
      [buildEntry({ ownerProfileId: 'someone-else' })],
      OWNER,
      [otherRow],
    );

    expect(result.pinnedPosts).toEqual([]);
  });

  it('pins a pending post and hides the stale row for its position', () => {
    const staleRow = serverRow('stale', 'older-comment', 'position-1');

    const result = overlayPendingPosts('posts', [buildEntry()], OWNER, [
      staleRow,
      otherRow,
    ]);

    expect(result.pinnedPosts.map((post) => post.id)).toEqual([
      'pending-comment-1',
    ]);
    expect(result.posts).toEqual([otherRow]);
  });

  it('lets the Posts feed take over once it returns the comment', () => {
    const served = serverRow('served', 'comment-1', 'position-1');

    const result = overlayPendingPosts('posts', [buildEntry()], OWNER, [
      served,
      otherRow,
    ]);

    expect(result.pinnedPosts).toEqual([]);
    expect(result.posts).toEqual([served, otherRow]);
  });

  it('leaves Following to the API, including a comment it has already returned', () => {
    const served = serverRow('served', 'comment-1', 'position-1');

    const result = overlayPendingPosts(
      'following',
      [buildEntry({ confirmedPost: served })],
      OWNER,
      [otherRow, served],
    );

    expect(result.pinnedPosts).toEqual([]);
    expect(result.posts).toEqual([otherRow, served]);
  });

  it('pins a pending post on Trending without hiding other rows of its position', () => {
    const tradeRow = serverRow('trade', 'older-comment', 'position-1');

    const result = overlayPendingPosts('trending', [buildEntry()], OWNER, [
      tradeRow,
      otherRow,
    ]);

    expect(result.pinnedPosts).toEqual([buildEntry().post]);
    expect(result.posts).toEqual([tradeRow, otherRow]);
  });

  it('replaces the pending card on Trending with the comment Trending returned', () => {
    const served = serverRow('served', 'comment-1', 'position-1');

    const result = overlayPendingPosts('trending', [buildEntry()], OWNER, [
      otherRow,
      served,
    ]);

    expect(result.pinnedPosts).toEqual([
      { ...served, id: 'pending-comment-1' },
    ]);
    expect(result.pinnedPosts[0].isPending).toBeUndefined();
    expect(result.posts).toEqual([otherRow]);
  });

  it('keeps the card pending on Trending when only another feed confirmed it', () => {
    const confirmed = serverRow('confirmed', 'comment-1', 'position-1');

    const result = overlayPendingPosts(
      'trending',
      [buildEntry({ confirmedPost: confirmed })],
      OWNER,
      [otherRow],
    );

    expect(result.pinnedPosts).toEqual([buildEntry().post]);
    expect(result.posts).toEqual([otherRow]);
  });

  it('shows the copy another feed confirmed on the Posts tab', () => {
    const confirmed = serverRow('confirmed', 'comment-1', 'position-1');

    const result = overlayPendingPosts(
      'posts',
      [buildEntry({ confirmedPost: confirmed })],
      OWNER,
      [otherRow],
    );

    expect(result.pinnedPosts).toEqual([
      { ...confirmed, id: 'pending-comment-1' },
    ]);
  });

  it('drops an entry dismissed on that surface', () => {
    const result = overlayPendingPosts(
      'trending',
      [
        buildEntry({
          dismissedOn: { trending: true, following: false, posts: false },
        }),
      ],
      OWNER,
      [otherRow],
    );

    expect(result).toEqual({ pinnedPosts: [], posts: [otherRow] });
  });
});

describe('getConfirmationSchedule', () => {
  it('does not refetch without connectivity', () => {
    expect(getConfirmationSchedule('HIGH', 'NONE')).toEqual([]);
  });

  it('refetches rarely on a low-end device over slow cellular', () => {
    expect(getConfirmationSchedule('LOW', 'SLOW_CELLULAR')).toEqual([
      5_000, 15_000,
    ]);
  });

  it('refetches less over slow cellular', () => {
    expect(getConfirmationSchedule('HIGH', 'SLOW_CELLULAR')).toEqual([
      2_000, 6_000, 15_000,
    ]);
  });

  it.each([
    ['HIGH', 'WIFI'],
    ['LOW', 'WIFI'],
    [null, null],
    ['MID', null],
  ] as const)('uses the default cadence for %s / %s', (hardware, network) => {
    expect(getConfirmationSchedule(hardware, network)).toEqual([
      1_000, 2_000, 4_000, 8_000, 15_000,
    ]);
  });
});

describe('usePendingPostsOverlay', () => {
  let client: QueryClient;
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(QueryClientProvider, { client }, children);
  beforeEach(() => {
    client = new QueryClient();
  });
  afterEach(() => {
    cleanup();
    client.clear();
    jest.useRealTimers();
  });

  it('keeps the Trending confirmation after row eviction until refresh', async () => {
    addPendingPost(client, {
      ownerProfileId: OWNER,
      post: { ...buildPost('pending-comment-1'), commentId: 'comment-1' },
    });
    const served = serverRow('served', 'comment-1', 'position-1');
    confirmPendingPosts(client, [served], undefined, 'trending');
    const { result } = renderHook(
      () =>
        usePendingPostsOverlay({
          surface: 'trending',
          ownerProfileId: OWNER,
          serverPosts: [],
          refetch: async () => undefined,
        }),
      { wrapper },
    );

    expect(result.current.pinnedPosts).toEqual([
      { ...served, id: 'pending-comment-1' },
    ]);
    await act(async () => {
      await result.current.refresh();
    });

    expect(result.current.pinnedPosts).toEqual([]);
  });

  it('releases nothing when a surface without an owner is refreshed', async () => {
    addPendingPost(client, {
      ownerProfileId: OWNER,
      post: { ...buildPost('pending-comment-1'), commentId: 'comment-1' },
    });
    confirmPendingPosts(client, [
      { ...buildPost('server-row'), commentId: 'comment-1' },
    ]);
    const refetch = jest.fn(async () => undefined);
    const { result } = renderHook(
      () =>
        usePendingPostsOverlay({
          surface: 'posts',
          ownerProfileId: undefined,
          serverPosts: [],
          refetch,
        }),
      { wrapper },
    );

    await act(async () => {
      await result.current.refresh();
    });

    expect(refetch).toHaveBeenCalledTimes(1);
    expect(getPendingPostsSnapshot(client)[0].dismissedOn.posts).toBe(false);
  });

  it('releases the owner’s settled posts on their surface’s refresh', async () => {
    addPendingPost(client, {
      ownerProfileId: OWNER,
      post: { ...buildPost('pending-comment-1'), commentId: 'comment-1' },
    });
    confirmPendingPosts(client, [
      { ...buildPost('server-row'), commentId: 'comment-1' },
    ]);
    const { result } = renderHook(
      () =>
        usePendingPostsOverlay({
          surface: 'posts',
          ownerProfileId: OWNER,
          serverPosts: [],
          refetch: async () => undefined,
        }),
      { wrapper },
    );

    await act(async () => {
      await result.current.refresh();
    });

    expect(getPendingPostsSnapshot(client)[0].dismissedOn.posts).toBe(true);
  });

  it.each([
    { isActive: true, refetchUntilServed: true, expected: 1 },
    { isActive: false, refetchUntilServed: true, expected: 0 },
    { isActive: true, refetchUntilServed: false, expected: 0 },
  ])(
    'polls only active non-streaming feeds: %o',
    async ({ isActive, refetchUntilServed, expected }) => {
      jest.useFakeTimers();
      addPendingPost(client, {
        ownerProfileId: OWNER,
        post: { ...buildPost('pending-comment-1'), commentId: 'comment-1' },
      });
      const refetch = jest.fn(async () => undefined);
      renderHook(
        () =>
          usePendingPostsOverlay({
            surface: 'trending',
            ownerProfileId: OWNER,
            serverPosts: [],
            refetch,
            isActive,
            refetchUntilServed,
          }),
        { wrapper },
      );

      await act(async () => {
        await jest.advanceTimersByTimeAsync(1_000);
      });

      expect(refetch).toHaveBeenCalledTimes(expected);
    },
  );

  it('removes viewer pins on retirement even when the profile ID repeats', () => {
    addPendingPost(client, {
      ownerProfileId: OWNER,
      post: { ...buildPost('pending-comment-1'), commentId: 'comment-1' },
    });
    const { result } = renderHook(
      () =>
        usePendingPostsOverlay({
          surface: 'trending',
          ownerProfileId: OWNER,
          serverPosts: [],
          refetch: async () => undefined,
        }),
      { wrapper },
    );
    expect(result.current.pinnedPosts).toHaveLength(1);

    act(resetSocialSession);

    expect(result.current.pinnedPosts).toEqual([]);
  });
});
