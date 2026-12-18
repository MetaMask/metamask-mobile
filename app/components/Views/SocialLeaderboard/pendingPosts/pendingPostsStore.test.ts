import { QueryClient } from '@tanstack/react-query';
import {
  getSocialScope,
  pendingPostsOptions,
  type Position,
} from '#app/core/Social';
import { resetSocialSession, cachePolicy } from '#app/core/Social/testUtils';
import type { SocialV1FeedPost } from '../../../UI/SocialFeed/types';
import { mockOpenPerpsFeedItem } from '../../../UI/SocialFeed/mocks/socialV1Feed.mock';
import {
  addPendingPost as add,
  confirmPendingPosts as confirm,
  dismissSettledPendingPosts as dismiss,
  getPendingPostsSnapshot as read,
  PENDING_POST_CONFIRM_WINDOW_MS,
} from './pendingPostsStore';

const NOW = 1_700_000_000_000;
const OWNER = 'viewer-profile';

const buildPost = (
  commentId: string,
  overrides: Partial<SocialV1FeedPost> = {},
): SocialV1FeedPost & { commentId: string } => ({
  id: `pending-${commentId}`,
  commentId,
  authorHandle: 'Giga Whale',
  timestampMs: NOW,
  reactions: [],
  item: mockOpenPerpsFeedItem({ id: `item-${commentId}` }),
  position: { positionId: `position-${commentId}` } as Position,
  ...overrides,
});

describe('pendingPostsStore', () => {
  let client: QueryClient;
  const getPendingPostsSnapshot = () => read(client);
  const addPendingPost = (input: Parameters<typeof add>[1]) =>
    add(client, input);
  const confirmPendingPosts = (posts: SocialV1FeedPost[]) =>
    confirm(client, posts);
  const dismissSettledPendingPosts = (
    surface: Parameters<typeof dismiss>[1],
    now: number,
    ids?: Set<string>,
  ) => dismiss(client, surface, now, ids);
  beforeEach(() => {
    client = new QueryClient({
      defaultOptions: { queries: { gcTime: 86_400_000 } },
    });
  });
  afterEach(() => client.clear());

  describe('addPendingPost', () => {
    it('adds the post, marked pending, newest first', () => {
      addPendingPost({
        ownerProfileId: OWNER,
        post: buildPost('a'),
        nowMs: NOW,
      });
      addPendingPost({
        ownerProfileId: OWNER,
        post: buildPost('b'),
        nowMs: NOW + 1,
      });

      const entries = getPendingPostsSnapshot();
      expect(entries.map((entry) => entry.commentId)).toEqual(['b', 'a']);
      expect(entries[0]).toMatchObject({
        ownerProfileId: OWNER,
        positionId: 'position-b',
        createdAtMs: NOW + 1,
        confirmedPost: null,
        dismissedOn: { trending: false, following: false, posts: false },
      });
      expect(entries[0].post.isPending).toBe(true);
    });

    it('replaces an entry for the same comment', () => {
      addPendingPost({ ownerProfileId: OWNER, post: buildPost('a') });
      addPendingPost({
        ownerProfileId: OWNER,
        post: buildPost('a', { authorHandle: 'Renamed' }),
      });

      expect(getPendingPostsSnapshot()).toHaveLength(1);
      expect(getPendingPostsSnapshot()[0].post.authorHandle).toBe('Renamed');
    });

    it('caps active cards and installs the pending retention policy before a feed mounts', () => {
      const { queryKey } = pendingPostsOptions();
      for (let i = 0; i < 25; i++) {
        addPendingPost({ ownerProfileId: OWNER, post: buildPost(String(i)) });
      }

      const entries = getPendingPostsSnapshot();

      expect(entries).toHaveLength(20);
      expect(entries[0].commentId).toBe('24');
      expect(client.getQueryData(queryKey)).toHaveLength(20);
      expect(client.getQueryCache().find({ queryKey })?.gcTime).toBe(
        cachePolicy.pendingPosts.gcTime,
      );
    });

    it('isolates generations and rejects late pins from a retired viewer', () => {
      const previous = getSocialScope();
      addPendingPost({ ownerProfileId: OWNER, post: buildPost('a') });

      resetSocialSession();
      add(client, { ownerProfileId: OWNER, post: buildPost('late') }, previous);

      expect(getPendingPostsSnapshot()).toEqual([]);
      expect(
        client.getQueryData(pendingPostsOptions(previous).queryKey),
      ).toHaveLength(1);
    });
  });

  describe('confirmPendingPosts', () => {
    it('records the server copy of a returned comment', () => {
      addPendingPost({ ownerProfileId: OWNER, post: buildPost('a') });
      const serverPost = buildPost('a', { id: 'server-row', isPending: false });

      confirmPendingPosts([serverPost]);

      expect(getPendingPostsSnapshot()[0].confirmedPost).toEqual(serverPost);
    });

    it('leaves the snapshot alone when nothing new is returned', () => {
      addPendingPost({ ownerProfileId: OWNER, post: buildPost('a') });
      const { queryKey } = pendingPostsOptions();
      const before = client.getQueryData(queryKey);

      confirmPendingPosts([buildPost('other')]);

      expect(client.getQueryData(queryKey)).toBe(before);
    });
  });

  describe('dismissSettledPendingPosts', () => {
    it('releases confirmed entries from the refreshed surface only', () => {
      addPendingPost({
        ownerProfileId: OWNER,
        post: buildPost('a'),
        nowMs: NOW,
      });
      confirmPendingPosts([buildPost('a', { id: 'server-row' })]);

      dismissSettledPendingPosts('trending', NOW + 1);

      expect(getPendingPostsSnapshot()[0].dismissedOn).toEqual({
        trending: true,
        following: false,
        posts: false,
      });
    });

    it('releases only what the surface serves when given its comment ids', () => {
      addPendingPost({
        ownerProfileId: OWNER,
        post: buildPost('a'),
        nowMs: NOW,
      });
      addPendingPost({
        ownerProfileId: OWNER,
        post: buildPost('b'),
        nowMs: NOW,
      });
      confirmPendingPosts([buildPost('a'), buildPost('b')]);

      dismissSettledPendingPosts('trending', NOW + 1, new Set(['a']));

      const byId = Object.fromEntries(
        getPendingPostsSnapshot().map((entry) => [
          entry.commentId,
          entry.dismissedOn.trending,
        ]),
      );
      expect(byId).toEqual({ a: true, b: false });
    });

    it('keeps an unconfirmed entry inside the confirmation window', () => {
      addPendingPost({
        ownerProfileId: OWNER,
        post: buildPost('a'),
        nowMs: NOW,
      });

      dismissSettledPendingPosts('posts', NOW + 30_000);

      expect(getPendingPostsSnapshot()[0].dismissedOn.posts).toBe(false);
    });

    it('releases an unconfirmed entry past the confirmation window', () => {
      addPendingPost({
        ownerProfileId: OWNER,
        post: buildPost('a'),
        nowMs: NOW,
      });

      dismissSettledPendingPosts('posts', NOW + PENDING_POST_CONFIRM_WINDOW_MS);

      expect(getPendingPostsSnapshot()[0].dismissedOn.posts).toBe(true);
    });
  });
});
