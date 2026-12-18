import type { Position, FeedItem } from '#app/core/Social';

/**
 * The id of one card on the all and trending feeds, where a position can
 * surface several times (its trade and each comment on it). Absent on the
 * other scopes, which have one card per position.
 */
export const readFeedItemId = (
  position: Position & Pick<FeedItem, 'feedItemId'>,
): string | undefined => position.feedItemId;

/** Identifies one card of any feed: its feed item, else its position. */
export const getFeedItemId = (position: Position): string =>
  readFeedItemId(position) ?? position.positionId;
