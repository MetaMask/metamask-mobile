import { QueryObserver, type QueryClient } from '@tanstack/react-query';
import type { FeedItem } from '../types';
import type { SocialFeedEvent } from '../realtime/normalizeFeedEvent';
import { scopeKey } from '../session/lifecycle';
import { type SocialScope } from '../session/viewer';
import { cachePolicy } from './cachePolicy';
import type { FeedWindow } from './feed';
import { feedWindowContains } from './feedPagination';
import {
  foldRealtimeRows,
  rememberEvictedRevision,
  rememberWindowEvictedRevisions,
  SOCIAL_FEED_REALTIME_BUFFER_SIZE,
  type PendingRealtimeEvent,
  type RevisionRow,
} from './socialFeedRealtime';

interface Snapshot<Row> {
  readonly socketRows: readonly Row[];
  readonly revisedRows: ReadonlyMap<string, Row>;
  readonly pending: ReadonlyMap<string, PendingRealtimeEvent>;
}

interface State<Row> {
  socketRows: Row[];
  revisedRows: Map<string, Row>;
  pending: Map<string, PendingRealtimeEvent>;
  evicted: Map<string, number>;
  reconciledAt?: number;
}

const initialState = <Row>(): State<Row> => ({
  socketRows: [],
  revisedRows: new Map(),
  pending: new Map(),
  evicted: new Map(),
});

interface ServerRow {
  core: FeedItem;
}
type LiveRow = RevisionRow & { sortTimestamp: number };
type Project<Server, Row> = (
  server: Server | undefined,
  event: SocialFeedEvent,
  previous: Row | undefined,
  isNew: boolean,
) => Row | null;

/** The HTTP window only rules out absent posts inside its returned boundaries. */
function reconcileWindow<Row extends LiveRow>(
  state: State<Row>,
  server: ReadonlyMap<string, ServerRow>,
  previous: ReadonlyMap<string, number>,
  newest?: FeedWindow,
): boolean {
  const dropped: { feedItemId: string; revision: number }[] = [];
  previous.forEach((revision, feedItemId) => {
    if (!server.has(feedItemId)) {
      dropped.push({
        feedItemId,
        revision: state.revisedRows.get(feedItemId)?.revision ?? revision,
      });
      state.pending.delete(feedItemId);
    }
  });
  rememberWindowEvictedRevisions(state.evicted, dropped);
  const priorSize = state.evicted.size;
  server.forEach((_row, id) => state.evicted.delete(id));

  // Paging or editing engagement must not replay an earlier HTTP response
  // against socket events received since that response.
  const fresh = newest && newest.reconciledAt !== state.reconciledAt;
  if (fresh) {
    state.reconciledAt = newest.reconciledAt;
    const covered = feedWindowContains(newest);
    const excluded = (id: string, timestamp: number, revision: number) => {
      if (server.has(id) || !covered(timestamp)) return false;
      rememberEvictedRevision(state.evicted, id, revision);
      return true;
    };
    state.socketRows = state.socketRows.filter(
      (row) => !excluded(row.feedItemId, row.sortTimestamp, row.revision ?? 0),
    );
    state.pending.forEach(({ event }, id) => {
      if (excluded(id, Date.parse(event.occurredAt), event.revision)) {
        state.pending.delete(id);
      }
    });
  }
  const folded = foldRealtimeRows(state.socketRows, state.revisedRows, server);
  state.socketRows = folded.socketRows;
  state.revisedRows = folded.revisedRows;
  return (
    folded.changed ||
    !!fresh ||
    dropped.length > 0 ||
    priorSize !== state.evicted.size
  );
}

type Change = 'ignored' | 'updated' | 'overflow';

function hold<Row>(
  { pending, evicted }: State<Row>,
  event: SocialFeedEvent,
): Change {
  const previous = pending.get(event.feedItemId);
  if (previous && previous.event.revision >= event.revision) return 'ignored';
  pending.set(event.feedItemId, { event, isNew: true });
  const held = [...pending.values()].filter((entry) => entry.isNew);
  const overflow = held.length - SOCIAL_FEED_REALTIME_BUFFER_SIZE;
  if (overflow <= 0) return 'updated';
  for (const { event: dropped } of held.slice(0, overflow)) {
    rememberEvictedRevision(evicted, dropped.feedItemId, dropped.revision);
    pending.delete(dropped.feedItemId);
  }
  return 'overflow';
}

function apply<Server extends ServerRow, Row extends LiveRow>(
  state: State<Row>,
  server: Server | undefined,
  { event, isNew }: PendingRealtimeEvent,
  project: Project<Server, Row>,
): Change {
  const { feedItemId, revision } = event;
  const previous = server
    ? state.revisedRows.get(feedItemId)
    : state.socketRows.find((row) => row.feedItemId === feedItemId);
  if (server) {
    state.evicted.delete(feedItemId);
    if (
      Math.max(previous?.revision ?? -1, server.core.revision ?? -1) >= revision
    ) {
      return 'ignored';
    }
  } else if (previous) {
    if (previous.revision !== undefined && previous.revision >= revision) {
      return 'ignored';
    }
  } else if (state.evicted.has(feedItemId)) {
    rememberEvictedRevision(state.evicted, feedItemId, revision);
    return 'updated';
  }

  const next = project(server, event, previous, isNew);
  if (!next) return 'ignored';
  if (server) {
    // A fold takes HTTP engagement again only when this reference changes.
    // Paging or patching another item must not overwrite live socket counts.
    state.revisedRows = new Map(state.revisedRows).set(feedItemId, {
      ...next,
      serverEngagement: server.core.authorComment?.engagement,
    });
  } else if (previous) {
    state.socketRows = state.socketRows.map((row) =>
      row === previous ? next : row,
    );
  } else {
    state.socketRows = [next, ...state.socketRows];
    if (state.socketRows.length > SOCIAL_FEED_REALTIME_BUFFER_SIZE) {
      const dropped = state.socketRows.pop();
      if (dropped?.revision !== undefined) {
        rememberEvictedRevision(
          state.evicted,
          dropped.feedItemId,
          dropped.revision,
        );
      }
      return 'overflow';
    }
  }
  return 'updated';
}

/**
 * A synchronous, viewer-scoped overlay: each event sees earlier writes in
 * the same socket batch, without advancing the HTTP query's freshness.
 * The observer owns only its previous window IDs; React Query retains all
 * live and held rows, revisions and evictions across subscriptions.
 */
export function observeRealtimeFeed<
  Server extends ServerRow,
  Row extends LiveRow,
>(client: QueryClient, scope: SocialScope, stream: string | null) {
  const empty = initialState<Row>();
  const observer = stream
    ? new QueryObserver<State<Row>>(client, {
        queryKey: [...scopeKey(scope), 'feedRealtime', stream],
        ...cachePolicy.feed,
        enabled: false,
        structuralSharing: false,
        initialData: initialState<Row>,
      })
    : undefined;
  let previous = new Map<string, number>();
  const current = () => observer?.getCurrentQuery().state.data ?? empty;
  const draft = (): State<Row> => {
    const state = current();
    return {
      ...state,
      pending: new Map(state.pending),
      evicted: new Map(state.evicted),
    };
  };
  const publish = (state: State<Row>) =>
    observer?.getCurrentQuery().setData(state, { manual: true });

  return {
    subscribe: (notify: () => void) =>
      observer?.subscribe(notify) ?? (() => undefined),
    getSnapshot: (): Snapshot<Row> => current(),
    reconcile(
      server: ReadonlyMap<string, Server>,
      newest?: FeedWindow,
      unavailable?: boolean,
    ) {
      if (!observer) return;
      if (unavailable) {
        publish(initialState<Row>());
        return;
      }
      const state = draft();
      const changed = reconcileWindow(state, server, previous, newest);
      previous = new Map(
        Array.from(server, ([id, row]) => [id, row.core.revision ?? 0]),
      );
      if (changed) publish(state);
    },
    /** Returns true when a bounded buffer overflow requires HTTP catch-up. */
    receive(
      event: SocialFeedEvent,
      server: ReadonlyMap<string, Server>,
      options: {
        accept: (isNew: boolean) => boolean;
        deferNew: boolean;
        project: Project<Server, Row>;
      },
    ): boolean {
      const state = draft();
      const { feedItemId } = event;
      const loaded = server.get(feedItemId);
      const isNew =
        !loaded &&
        !state.socketRows.some((row) => row.feedItemId === feedItemId);
      if (isNew && state.evicted.has(feedItemId)) {
        rememberEvictedRevision(state.evicted, feedItemId, event.revision);
        publish(state);
        return false;
      }
      if (!options.accept(isNew)) return false;
      // A held post stays new even if its server copy arrives before release.
      const defer =
        options.deferNew && (isNew || state.pending.get(feedItemId)?.isNew);
      const change = defer
        ? hold(state, event)
        : apply(state, loaded, { event, isNew }, options.project);
      if (change !== 'ignored') publish(state);
      return change === 'overflow';
    },
    /** Commit a selected batch atomically, consuming stale revisions too. */
    releasePending(
      batch: readonly PendingRealtimeEvent[],
      server: ReadonlyMap<string, Server>,
      project: Project<Server, Row>,
    ): boolean {
      const state = draft();
      let overflow = false;
      for (const held of batch) {
        const { feedItemId } = held.event;
        const change = apply(state, server.get(feedItemId), held, project);
        if (change === 'overflow') overflow = true;
        state.pending.delete(feedItemId);
      }
      publish(state);
      return overflow;
    },
  };
}
