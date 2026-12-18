import { bytesToBase64, stringToBytes } from '@metamask/utils';
import type { FeedItem, FeedResponse } from '../client/types';
import { createAuthorComment, createPosition } from './positions';
import { createFeedActor } from './profiles';

/** Trader feed and newly posted cards do not have projection IDs. */
export const createTraderFeedItem = (
  overrides: Partial<FeedItem> = {},
): FeedItem => {
  const position = createPosition();
  return {
    ...position,
    actor: createFeedActor(),
    timestamp: position.lastTradeAt,
    authorComment: createAuthorComment(),
    commentCount: 1,
    replyCount: 0,
    firstTradeAt: position.lastTradeAt,
    holdTimeMs: null,
    entryPriceUsd: 2,
    ...overrides,
  };
};

/** Shared feed rows identify the owner through actor.profileId. */
export const createFeedItem = (overrides: Partial<FeedItem> = {}): FeedItem => {
  const item = createTraderFeedItem();
  delete item.profileId;
  const feedItemId =
    overrides.feedItemId ?? '60000000-0000-4000-8000-000000000001';
  const revision = overrides.revision ?? 1;
  return {
    ...item,
    feedItemId,
    revision,
    eventId: `social.v1.feed.all.${feedItemId}.${revision}`,
    occurredAt: '2025-01-02T12:01:00.000Z',
    ...overrides,
  };
};

const cursorFor = (item?: FeedItem): string | null => {
  if (!item) {
    return null;
  }
  const { occurredAt, feedItemId, lastTradeAt } = item;
  const key =
    feedItemId && occurredAt
      ? { occurredAt, feedItemId }
      : { timestamp: lastTradeAt };
  return bytesToBase64(stringToBytes(JSON.stringify(key)));
};

export const createFeedResponse = ({
  items = [createFeedItem()],
  pagination,
}: Partial<FeedResponse> = {}): FeedResponse => ({
  items,
  pagination: pagination ?? {
    newerCursor: cursorFor(items[0]),
    olderCursor: cursorFor(items[items.length - 1]),
  },
});
