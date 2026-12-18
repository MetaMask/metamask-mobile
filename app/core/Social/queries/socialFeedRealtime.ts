import type { AuthorComment, FeedItem } from '../client/types';
import type { SocialFeedEvent } from '../realtime/normalizeFeedEvent';
import { FEED_PAGE_LIMIT } from './feedConstants';
/**
 * Most posts the realtime layer holds at once: socket-only rows in the list,
 * held-back new posts, and remembered socket-only evictions. Also the pill's
 * "N+" cap.
 *
 * Must stay below `FEED_PAGE_LIMIT`: a catch-up refresh reloads only the
 * first page, which has to cover every socket-only post that was dropped.
 */
export const SOCIAL_FEED_REALTIME_BUFFER_SIZE = 20;

/**
 * Cap for posts dropped from the loaded server window (e.g. by `maxPages`).
 * One feed page, so a full page of newest live posts is not forgotten.
 */
export const SOCIAL_FEED_WINDOW_EVICTED_SIZE = FEED_PAGE_LIMIT;

/**
 * Cap for the shared eviction ledger. Socket-only drops and window drops share
 * one map, so every write must use this cap. A smaller cap on a later write
 * would delete the newest window-evicted posts the ledger exists to remember.
 */
export const SOCIAL_FEED_EVICTED_LEDGER_SIZE =
  SOCIAL_FEED_WINDOW_EVICTED_SIZE + SOCIAL_FEED_REALTIME_BUFFER_SIZE;

/** Held-back events applied per drain tick while the list sits at the top. */
export const SOCIAL_FEED_REVEAL_BATCH_SIZE = 2;

/** Delay between two drain ticks. */
export const SOCIAL_FEED_REVEAL_INTERVAL_MS = 16;

export interface PendingRealtimeEvent {
  event: SocialFeedEvent;
  /** True when the event announced a post the list did not have yet. */
  isNew: boolean;
}

/**
 * Records the highest revision of a post dropped from the list or the loaded
 * server window, so a later revision does not bring it back as a new row.
 * Holds at most `maxSize` posts, dropping the oldest insertion.
 *
 * @param maxSize - Ledger cap. The shared eviction ledger uses
 * {@link SOCIAL_FEED_EVICTED_LEDGER_SIZE} so a later socket write cannot
 * shrink a window eviction back down.
 */
export const rememberEvictedRevision = (
  ledger: Map<string, number>,
  feedItemId: string,
  revision: number,
  maxSize: number = SOCIAL_FEED_EVICTED_LEDGER_SIZE,
): void => {
  ledger.set(feedItemId, Math.max(ledger.get(feedItemId) ?? 0, revision));
  while (ledger.size > maxSize) {
    const oldest = ledger.keys().next().value;
    if (oldest === undefined) {
      break;
    }
    ledger.delete(oldest);
  }
};

/**
 * Records server rows dropped from the loaded window (e.g. by `maxPages`).
 * `dropped` must be newest-first (the order of `serverRowsById`); entries are
 * remembered oldest-first so FIFO truncation keeps the newest live posts.
 */
export const rememberWindowEvictedRevisions = (
  ledger: Map<string, number>,
  dropped: readonly { feedItemId: string; revision: number }[],
): void => {
  for (let index = dropped.length - 1; index >= 0; index--) {
    const entry = dropped[index];
    rememberEvictedRevision(
      ledger,
      entry.feedItemId,
      entry.revision,
      SOCIAL_FEED_EVICTED_LEDGER_SIZE,
    );
  }
};

const resolveRealtimeAuthorComment = (
  realtime: AuthorComment | null | undefined,
  known: AuthorComment | null | undefined,
): AuthorComment | null | undefined => {
  if (realtime === undefined) {
    return known;
  }
  if (realtime !== null && known != null && realtime.uid === known.uid) {
    if (realtime.engagement === known.engagement) {
      return realtime;
    }
    return {
      ...realtime,
      engagement: {
        ...realtime.engagement,
        userReaction: known.engagement?.userReaction ?? null,
      },
    };
  }
  return realtime;
};

const resolveRefreshedAuthorComment = (
  realtime: AuthorComment | null | undefined,
  known: AuthorComment | null | undefined,
): AuthorComment | null | undefined => {
  if (realtime != null && known != null && realtime.uid === known.uid) {
    return {
      ...realtime,
      engagement: known.engagement ?? realtime.engagement,
    };
  }
  return resolveRealtimeAuthorComment(realtime, known);
};

/**
 * Full realtime events are normalized by the adapter and can hydrate a row without
 * an HTTP snapshot. The event's data overrides the HTTP row's fields, except
 * `authorComment`: an explicit null clears the Call, while an absent one keeps
 * the HTTP row's Call. When both comments have the same UID, the realtime
 * aggregate reactions are kept while the known viewer reaction is preserved.
 *
 * The normalized `data` drops the envelope's `feedItemId`, so it is copied
 * back: a socket-only card keys on it like its HTTP copy does.
 */
export const mergeRealtimeFeedItem = (
  current: FeedItem | undefined,
  event: SocialFeedEvent,
): FeedItem => {
  const merged: FeedItem & { feedItemId: string } = {
    ...current,
    ...event.data,
    authorComment: resolveRealtimeAuthorComment(
      event.data.authorComment,
      current?.authorComment,
    ),
    eventId: event.eventId,
    revision: event.revision,
    occurredAt: event.occurredAt,
    feedItemId: event.feedItemId,
  };
  return merged;
};

/** A server row stays hidden while the same post waits behind the pill. */
export const shouldDeferPendingNewRow = (
  pending: Pick<PendingRealtimeEvent, 'isNew'> | undefined,
): boolean => pending?.isNew === true;

interface RevisionRow {
  core: FeedItem;
  feedItemId: string;
  revision?: number;
  serverEngagement?: AuthorComment['engagement'];
}

/** True when a socket copy carries a newer revision than the server copy. */
export const isNewerThanServer = (
  socketRow: Pick<RevisionRow, 'revision'>,
  serverRow: { core: FeedItem },
): boolean => (socketRow.revision ?? -1) > (serverRow.core.revision ?? -1);

export interface FoldedRealtimeRows<Row extends RevisionRow> {
  socketRows: Row[];
  revisedRows: Map<string, Row>;
  changed: boolean;
}

const reconcileWithServer = <Row extends RevisionRow>(
  row: Row,
  serverRow: { core: FeedItem },
): Row => {
  const serverEngagement = serverRow.core.authorComment?.engagement;
  if (row.serverEngagement === serverEngagement) {
    return row;
  }
  return {
    ...row,
    core: {
      ...row.core,
      authorComment: resolveRefreshedAuthorComment(
        row.core.authorComment,
        serverRow.core.authorComment,
      ),
    },
    serverEngagement,
  };
};

/**
 * Moves socket-only rows the server now returns out of the socket list, and
 * forgets revisions the server caught up with or no longer loads. A socket
 * copy newer than the server copy is kept as a revision of the loaded post,
 * taking the server's engagement only when the server copy's changed.
 */
export const foldRealtimeRows = <Row extends RevisionRow>(
  socketRows: readonly Row[],
  revisedRows: ReadonlyMap<string, Row>,
  serverRowsById: ReadonlyMap<string, { core: FeedItem }>,
): FoldedRealtimeRows<Row> => {
  let changed = false;
  const nextRevised = new Map<string, Row>();
  revisedRows.forEach((row, feedItemId) => {
    const serverRow = serverRowsById.get(feedItemId);
    if (serverRow && isNewerThanServer(row, serverRow)) {
      const nextRow = reconcileWithServer(row, serverRow);
      nextRevised.set(feedItemId, nextRow);
      changed =
        changed || nextRow.core.authorComment !== row.core.authorComment;
    } else {
      changed = true;
    }
  });

  const nextSocket = socketRows.filter((row) => {
    const serverRow = serverRowsById.get(row.feedItemId);
    if (!serverRow) {
      return true;
    }
    changed = true;
    if (isNewerThanServer(row, serverRow)) {
      // A socket-only copy has no HTTP core: an absent Call keeps the server's.
      nextRevised.set(row.feedItemId, reconcileWithServer(row, serverRow));
    }
    return false;
  });

  return {
    socketRows: changed ? nextSocket : [...socketRows],
    revisedRows: nextRevised,
    changed,
  };
};
