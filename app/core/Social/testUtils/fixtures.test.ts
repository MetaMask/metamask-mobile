import { INSIDER_POSITION_FLAG } from '../client/types';
import {
  createClosedPositionsResponse,
  createCopyTradeIntentResponse,
  createFeedItem,
  createFeedResponse,
  createPendingSwapCommentResponse,
  createPerpPosition,
  createPosition,
  createPositionsResponse,
  createSwapCommentResponse,
  createTraderFeedItem,
  createTraderProfileResponse,
} from './index';

describe('Social offline fixtures', () => {
  it('links the same trader and comment across a projected card, post and copy intent', () => {
    const { profile } = createTraderProfileResponse();
    const position = createPosition();

    const item = createFeedItem();
    const post = createSwapCommentResponse();
    const intent = createCopyTradeIntentResponse();

    expect(position.profileId).toBe(profile.profileId);
    expect(item).not.toHaveProperty('profileId');
    expect(item.actor.profileId).toBe(profile.profileId);
    expect(post.author.id).toBe(profile.profileId);
    expect(post.positionUid).toBe(position.positionId);
    expect(post.feedItem).not.toHaveProperty('feedItemId');
    expect(post.feedItem?.authorComment?.uid).toBe(post.uid);
    expect(item.authorComment?.uid).toBe(post.uid);
    expect(intent.origin.id).toBe(post.uid);
    expect(intent.sourceAccount?.profileId).toBe(profile.profileId);
  });

  it('does not attach an unfilled order to an indexed trade', () => {
    const commentText = 'Waiting for a fill.';

    const post = createPendingSwapCommentResponse({ commentText });

    expect(post).toMatchObject({
      commentText,
      transactionHash: '',
      positionUid: null,
      feedItem: null,
    });
  });

  it('includes a new comment on the response card before indexing it on the fill', () => {
    const commentText = 'A new caption.';

    const { feedItem } = createSwapCommentResponse({ commentText });

    expect(feedItem?.authorComment?.text).toBe(commentText);
    expect(feedItem?.trades[0].comments).toEqual([]);
    expect(feedItem?.trades[0].comment).toBeNull();
  });

  it('keeps perp equity separate from leveraged notional', () => {
    const spot = createPosition();

    const perp = createPerpPosition();

    expect(perp.marginUsd).toEqual(spot.costBasis);
    expect(perp.currentValueUSD).toBe(35);
    expect(perp.positionValueUSD).toBe(75);
  });

  it('keeps v2 live pricing out of v1 closed position lists', () => {
    const open = createPositionsResponse();

    const closed = createClosedPositionsResponse();

    expect(open.computedAt).toEqual(expect.any(String));
    expect(open.positions[0].currentValueUSD).toBeGreaterThan(0);
    expect(closed).not.toHaveProperty('computedAt');
    expect(closed.positions[0]).not.toHaveProperty('currentValueUSD');
    expect(closed.positions[0].trades.map(({ action }) => action)).toEqual([
      'opened',
      'closed',
    ]);
  });

  it('keeps nested fixture mutations local to a single invocation', () => {
    const first = createFeedItem();

    first.flags?.push(INSIDER_POSITION_FLAG);
    first.trades[0].comments?.splice(0);

    const second = createFeedItem();
    expect(second.flags).toEqual([]);
    expect(second.trades[0].comments).toEqual([second.authorComment]);
  });

  it('derives the revision ID and both page boundaries from the supplied rows', () => {
    const newest = createFeedItem({ revision: 3 });
    const oldest = createFeedItem({
      feedItemId: '60000000-0000-4000-8000-000000000002',
      occurredAt: '2025-01-02T12:00:00.000Z',
      authorComment: null,
    });

    const { pagination } = createFeedResponse({ items: [newest, oldest] });

    expect(newest.eventId).toBe(`social.v1.feed.all.${newest.feedItemId}.3`);
    expect(pagination.newerCursor).not.toBe(pagination.olderCursor);
    expect(pagination.newerCursor).toBe(
      createFeedResponse({ items: [newest] }).pagination.newerCursor,
    );
    expect(pagination.olderCursor).toBe(
      createFeedResponse({ items: [oldest] }).pagination.olderCursor,
    );
  });

  it('uses distinct cursor formats for trader and projected feeds', () => {
    const trader = createTraderFeedItem();

    const page = createFeedResponse({ items: [trader] });

    expect(page.pagination.newerCursor).toEqual(expect.any(String));
    expect(page.pagination.newerCursor).not.toBe(
      createFeedResponse().pagination.newerCursor,
    );
  });

  it('returns null cursors for an empty page', () => {
    const items: [] = [];

    const page = createFeedResponse({ items });

    expect(page.pagination).toEqual({ olderCursor: null, newerCursor: null });
  });
});
