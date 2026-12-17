import {
  type AuthorComment,
  type SocialFeedEvent,
  type PendingRealtimeEvent,
  mergeRealtimeFeedItem,
  isNewerThanServer,
  shouldDeferPendingNewRow,
} from '#app/core/Social';
import type { SocialV1FeedPost, TraderFeedRow } from '../types';
import { getFeedItemId } from '../utils/feedItemId';
import { mapFeedItem } from '../utils/mapFeedItem';
import { toSocialFeedPosts } from '../utils/toSocialFeedPosts';
export interface SocialFeedRow extends TraderFeedRow {
  stableId: string;
  sortTimestamp: number;
  realtimeEventId?: string;
  feedItemId: string;
  revision?: number;
  /**
   * The HTTP engagement this row last reconciled with. A fold takes the
   * server's engagement again only once this reference changes, so loading
   * another page or patching another post keeps the live socket counts.
   */
  serverEngagement?: AuthorComment['engagement'];
}

/** The id realtime revisions of this row carry. */
export const getRowFeedItemId = (row: TraderFeedRow): string =>
  getFeedItemId(row.core);

/**
 * Where the server placed the row: its `occurredAt` on the all and trending
 * feeds, where a comment is placed at the time it was written, and its latest
 * trade elsewhere.
 */
export const getRowSortTimestamp = (row: TraderFeedRow): number => {
  const occurredAt = Date.parse(row.core.occurredAt ?? '');
  return Number.isNaN(occurredAt) ? row.item.timestamp : occurredAt;
};

export const toSocialFeedRow = (row: TraderFeedRow): SocialFeedRow => ({
  ...row,
  stableId: row.item.id,
  sortTimestamp: getRowSortTimestamp(row),
  feedItemId: getRowFeedItemId(row),
  revision: row.core.revision,
});

export const getVisiblePendingNewCount = (
  pendingNewCount: number,
  holding: boolean,
  nearTop: boolean,
  pendingRevealRequested = false,
): number => {
  if (pendingRevealRequested) {
    return 0;
  }

  return holding || !nearTop ? pendingNewCount : 0;
};

export const applyRealtimeEventToRow = (
  row: TraderFeedRow | undefined,
  event: SocialFeedEvent,
  previous: SocialFeedRow | undefined,
  animate: boolean,
): SocialFeedRow | null => {
  const mergedCore = mergeRealtimeFeedItem(row?.core, event);
  const mappedItem = mapFeedItem(mergedCore);
  if (!mappedItem) {
    return null;
  }

  const stableId = previous?.stableId ?? row?.item.id ?? event.feedItemId;

  return {
    item: {
      ...mappedItem,
      id: stableId,
    },
    core: mergedCore,
    stableId,
    sortTimestamp:
      previous?.sortTimestamp ??
      getRowSortTimestamp(row ?? { item: mappedItem, core: mergedCore }),
    realtimeEventId: previous
      ? previous.realtimeEventId
      : animate
        ? event.eventId
        : undefined,
    feedItemId: event.feedItemId,
    revision: event.revision,
    serverEngagement: row?.core.authorComment?.engagement,
  };
};

/** The post an event would render as, for `filterPost`. `null` if unmappable. */
export const toRealtimeEventPost = (
  event: SocialFeedEvent,
  now: number,
): SocialV1FeedPost | null => {
  const row = applyRealtimeEventToRow(undefined, event, undefined, false);
  return row ? (toSocialFeedPosts([row], now)[0] ?? null) : null;
};

/**
 * Server rows, with their realtime revisions applied, plus socket-only rows,
 * newest first. Server rows of new posts still behind the pill stay hidden.
 */
export const mergeRealtimeRows = ({
  serverRows,
  socketRows,
  revisedRows,
  pending,
}: {
  serverRows: readonly TraderFeedRow[];
  socketRows: readonly SocialFeedRow[];
  revisedRows: ReadonlyMap<string, SocialFeedRow>;
  pending: ReadonlyMap<string, PendingRealtimeEvent>;
}): SocialFeedRow[] => {
  const byId = new Map<string, SocialFeedRow>();
  const serverById = new Map<string, TraderFeedRow>();
  serverRows.forEach((row) => {
    const feedItemId = getRowFeedItemId(row);
    serverById.set(feedItemId, row);
    if (shouldDeferPendingNewRow(pending.get(feedItemId))) {
      return;
    }
    const revised = revisedRows.get(feedItemId);
    byId.set(
      feedItemId,
      revised && isNewerThanServer(revised, row)
        ? revised
        : toSocialFeedRow(row),
    );
  });
  socketRows.forEach((row) => {
    const serverRow = serverById.get(row.feedItemId);
    if (!serverRow || isNewerThanServer(row, serverRow)) {
      byId.set(row.feedItemId, row);
    }
  });
  return [...byId.values()].sort((a, b) => b.sortTimestamp - a.sortTimestamp);
};

export interface PinnedRealtimeRows {
  rows: SocialFeedRow[];
  /** The sort key each row was shown at, by feed item id. */
  placed: Map<string, number>;
}

/**
 * Keeps every row at the sort key it was first shown with, so the list only
 * grows at the top: socket delivery across replicas can arrive out of order,
 * and a refresh can return a moved post.
 *
 * A row the list did not show yet goes above the newest shown row, in its own
 * order, when it is a socket row at or above the oldest shown row, or a server
 * row newer than everything shown. Any other server row (the next page, which
 * on the global feed can hold events newer than shown rows) goes below the
 * oldest shown row, in its own order. Socket rows older than everything shown
 * keep their own key. `placed` keeps only the ids of `rows`.
 */
export const pinRealtimeRows = (
  rows: readonly SocialFeedRow[],
  placed: ReadonlyMap<string, number>,
  serverIds: Pick<ReadonlySet<string>, 'has'>,
): PinnedRealtimeRows => {
  let top = -Infinity;
  let bottom = Infinity;
  rows.forEach((row) => {
    const key = placed.get(row.feedItemId);
    if (key !== undefined) {
      top = Math.max(top, key);
      bottom = Math.min(bottom, key);
    }
  });

  const keys = new Map<string, number>();
  if (top !== -Infinity) {
    const shownTop = top;
    const unplaced = rows.filter((row) => !placed.has(row.feedItemId));
    const goesOnTop = (row: SocialFeedRow): boolean =>
      serverIds.has(row.feedItemId)
        ? row.sortTimestamp > shownTop
        : row.sortTimestamp >= bottom;

    unplaced
      .filter(goesOnTop)
      .sort((a, b) => a.sortTimestamp - b.sortTimestamp)
      .forEach((row) => {
        top = Math.max(row.sortTimestamp, top + 1);
        keys.set(row.feedItemId, top);
      });
    unplaced
      .filter((row) => serverIds.has(row.feedItemId) && !goesOnTop(row))
      .sort((a, b) => b.sortTimestamp - a.sortTimestamp)
      .forEach((row) => {
        bottom = Math.min(row.sortTimestamp, bottom - 1);
        keys.set(row.feedItemId, bottom);
      });
  }

  const nextPlaced = new Map<string, number>();
  const pinned = rows.map((row) => {
    const key =
      placed.get(row.feedItemId) ??
      keys.get(row.feedItemId) ??
      row.sortTimestamp;
    nextPlaced.set(row.feedItemId, key);
    return key === row.sortTimestamp ? row : { ...row, sortTimestamp: key };
  });

  return {
    rows: pinned.sort((a, b) => b.sortTimestamp - a.sortTimestamp),
    placed: nextPlaced,
  };
};

/** Held-back new posts that pass `filterPost`. */
export const countPendingNewPosts = (
  pending: ReadonlyMap<string, PendingRealtimeEvent>,
  filterPost: ((post: SocialV1FeedPost) => boolean) | undefined,
  now: number,
): number => {
  let count = 0;
  pending.forEach(({ event, isNew }) => {
    if (!isNew) {
      return;
    }
    if (filterPost) {
      const post = toRealtimeEventPost(event, now);
      if (!post || !filterPost(post)) {
        return;
      }
    }
    count += 1;
  });
  return count;
};
