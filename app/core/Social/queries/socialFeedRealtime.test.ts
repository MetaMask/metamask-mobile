import type { AuthorComment, FeedItem as CoreFeedItem } from '../client/types';
import type { SocialFeedEvent } from '../realtime/normalizeFeedEvent';
import { createTraderFeedItem } from '../testUtils';
import { FEED_PAGE_LIMIT } from './feedConstants';
import {
  SOCIAL_FEED_REALTIME_BUFFER_SIZE,
  foldRealtimeRows,
  mergeRealtimeFeedItem,
  rememberEvictedRevision,
  rememberWindowEvictedRevisions,
  SOCIAL_FEED_EVICTED_LEDGER_SIZE,
  SOCIAL_FEED_WINDOW_EVICTED_SIZE,
  shouldDeferPendingNewRow,
} from './socialFeedRealtime';
const createItem = (overrides: Partial<CoreFeedItem> = {}) => {
  const item = createTraderFeedItem({ tokenSymbol: 'PEPE' });
  delete item.authorComment;
  delete item.commentCount;
  return { ...item, ...overrides };
};
const buildRow = (overrides: Partial<CoreFeedItem>) => ({
  core: createItem(overrides),
});
const buildEvent = (
  overrides: Partial<Omit<SocialFeedEvent, 'data'>> & {
    data?: Partial<CoreFeedItem>;
  } = {},
): SocialFeedEvent => {
  const { data, ...rest } = overrides;
  const feedItemId = rest.feedItemId ?? data?.positionId ?? 'pos-spot-1';
  return {
    version: 1,
    kind: 'feed-item',
    eventId: 'event-1',
    revision: 1,
    occurredAt: '2026-01-01T00:00:01.000Z',
    ...rest,
    feedItemId,
    data: createItem({ positionId: feedItemId, ...data }),
  };
};

const buildSocketRow = (
  event: SocialFeedEvent,
  server?: ReturnType<typeof buildRow>,
) => ({
  core: mergeRealtimeFeedItem(server?.core, event),
  feedItemId: event.feedItemId,
  revision: event.revision,
  serverEngagement: server?.core.authorComment?.engagement,
});
const buildCall = (
  uid: string,
  engagement: AuthorComment['engagement'] = {
    reactions: [],
    userReaction: null,
  },
): AuthorComment => ({
  uid,
  text: 'this is alpha',
  timestamp: 1_700_000_000,
  engagement,
});

describe('socialFeedRealtime', () => {
  it('keeps the buffer below the page size so a catch-up covers evictions', () => {
    expect(SOCIAL_FEED_REALTIME_BUFFER_SIZE).toBeLessThan(FEED_PAGE_LIMIT);
  });

  describe('mergeRealtimeFeedItem', () => {
    it('preserves HTTP fields while applying event revision metadata', () => {
      const current = createItem({ commentCount: 4 });
      const event = buildEvent({
        eventId: 'event-2',
        revision: 2,
        data: { timestamp: 1_700_000_200 },
      });

      const merged = mergeRealtimeFeedItem(current, event);

      expect(merged).toMatchObject({
        positionId: 'pos-spot-1',
        timestamp: 1_700_000_200,
        commentCount: 4,
        eventId: 'event-2',
        revision: 2,
        occurredAt: '2026-01-01T00:00:01.000Z',
      });
    });

    it('carries the envelope feed item id onto the merged item', () => {
      const event = buildEvent({
        feedItemId: 'item-comment',
        data: { positionId: 'pos-spot-1' },
      });

      const merged = mergeRealtimeFeedItem(undefined, event);

      expect(merged.feedItemId).toBe('item-comment');
    });

    it('normalizes a full event without an HTTP row', () => {
      const event = buildEvent({ eventId: 'event-2', revision: 2 });

      const merged = mergeRealtimeFeedItem(undefined, event);

      expect(merged).toMatchObject({
        positionId: 'pos-spot-1',
        tokenSymbol: 'PEPE',
        eventId: 'event-2',
        revision: 2,
      });
    });

    it('clears the rest authorComment when the realtime copy carries a null authorComment', () => {
      const restCall = buildCall('call-rest');
      const current = createItem({ authorComment: restCall });
      const event = buildEvent({ data: { authorComment: null } });

      const merged = mergeRealtimeFeedItem(current, event);

      expect(merged.authorComment).toBeNull();
    });

    it('keeps the rest authorComment when the realtime copy omits authorComment', () => {
      const restCall = buildCall('call-rest');
      const current = createItem({ authorComment: restCall });
      const event = buildEvent();

      const merged = mergeRealtimeFeedItem(current, event);

      expect(event.data).not.toHaveProperty('authorComment');
      expect(merged.authorComment).toEqual(restCall);
    });

    it('takes the realtime authorComment when it carries a Call', () => {
      const restCall = buildCall('call-rest');
      const realtimeCall = buildCall('call-realtime');
      const current = createItem({ authorComment: restCall });
      const event = buildEvent({ data: { authorComment: realtimeCall } });

      const merged = mergeRealtimeFeedItem(current, event);

      expect(merged.authorComment).toEqual(realtimeCall);
    });

    it('keeps known userReaction while accepting realtime engagement', () => {
      const knownEngagement = {
        reactions: [{ emotion: '👍', count: 1, profiles: [] }],
        userReaction: '👍',
      };
      const knownCall = buildCall('call-shared', knownEngagement);
      const realtimeCall = buildCall('call-shared', {
        reactions: [{ emotion: '🔥', count: 2, profiles: [] }],
        userReaction: null,
      });
      const current = createItem({ authorComment: knownCall });
      const event = buildEvent({ data: { authorComment: realtimeCall } });

      const merged = mergeRealtimeFeedItem(current, event);

      expect(merged.authorComment).toEqual({
        ...realtimeCall,
        engagement: {
          ...realtimeCall.engagement,
          userReaction: knownEngagement.userReaction,
        },
      });
    });
  });

  it('defers the server row only while a new post is held', () => {
    expect(shouldDeferPendingNewRow({ isNew: true })).toBe(true);
    expect(shouldDeferPendingNewRow({ isNew: false })).toBe(false);
    expect(shouldDeferPendingNewRow(undefined)).toBe(false);
  });

  it('keeps the evicted revision ledger bounded and monotonic', () => {
    const ledger = new Map<string, number>();

    rememberEvictedRevision(ledger, 'pos-0', 3);
    rememberEvictedRevision(ledger, 'pos-0', 2);
    const keptRevision = ledger.get('pos-0');
    for (let index = 1; index <= SOCIAL_FEED_EVICTED_LEDGER_SIZE; index++) {
      rememberEvictedRevision(ledger, `pos-${index}`, index);
    }

    expect(keptRevision).toBe(3);
    expect(ledger.has('pos-0')).toBe(false);
    expect(ledger.get(`pos-${SOCIAL_FEED_EVICTED_LEDGER_SIZE}`)).toBe(
      SOCIAL_FEED_EVICTED_LEDGER_SIZE,
    );
    expect(ledger.size).toBe(SOCIAL_FEED_EVICTED_LEDGER_SIZE);
  });

  it('keeps window-evicted posts when a later socket write hits the shared ledger', () => {
    const ledger = new Map<string, number>();
    const dropped = Array.from(
      { length: SOCIAL_FEED_WINDOW_EVICTED_SIZE },
      (_, index) => ({
        feedItemId: `window-${index}`,
        revision: index + 1,
      }),
    );
    rememberWindowEvictedRevisions(ledger, dropped);

    // The socket path uses the default cap. It must not shrink the window
    // entries the previous write just recorded.
    rememberEvictedRevision(ledger, 'window-0', 99);

    expect(ledger.size).toBe(SOCIAL_FEED_WINDOW_EVICTED_SIZE);
    expect(ledger.get('window-0')).toBe(99);
    expect(ledger.get(`window-${SOCIAL_FEED_WINDOW_EVICTED_SIZE - 1}`)).toBe(
      SOCIAL_FEED_WINDOW_EVICTED_SIZE,
    );
  });

  it('keeps the newest window-evicted posts when a full page is dropped', () => {
    const ledger = new Map<string, number>();
    const dropped = Array.from(
      { length: SOCIAL_FEED_WINDOW_EVICTED_SIZE + 5 },
      (_, index) => ({
        feedItemId: `pos-${index}`,
        revision: index + 1,
      }),
    );

    rememberWindowEvictedRevisions(ledger, dropped);

    // Newest-first input is remembered oldest-first. The shared ledger holds
    // a window plus the socket buffer, so one page of 35 fits in full.
    expect(ledger.size).toBe(dropped.length);
    expect(ledger.get('pos-0')).toBe(1);
    expect(ledger.get(`pos-${dropped.length - 1}`)).toBe(dropped.length);
  });

  describe('foldRealtimeRows', () => {
    it('moves socket rows the server now returns out of the socket list', () => {
      const socketRow = buildSocketRow(
        buildEvent({ data: { positionId: 'pos-a', revision: 1 } }),
      );
      const serverRow = buildRow({ positionId: 'pos-a', revision: 1 });

      const folded = foldRealtimeRows(
        [socketRow],
        new Map(),
        new Map([['pos-a', serverRow]]),
      );

      expect(folded.changed).toBe(true);
      expect(folded.socketRows).toEqual([]);
      expect(folded.revisedRows.size).toBe(0);
    });

    it('keeps a socket copy newer than the server copy as a revision', () => {
      const socketRow = buildSocketRow(
        buildEvent({ feedItemId: 'pos-a', revision: 3 }),
      );
      const serverRow = buildRow({ positionId: 'pos-a', revision: 2 });

      const folded = foldRealtimeRows(
        [socketRow],
        new Map(),
        new Map([['pos-a', serverRow]]),
      );

      expect(folded.socketRows).toEqual([]);
      expect(folded.revisedRows.get('pos-a')).toEqual(socketRow);
    });

    it('clears the rest authorComment when a promoted socket copy carries a null authorComment', () => {
      const restCall = buildCall('call-rest');
      const socketRow = buildSocketRow(
        buildEvent({
          feedItemId: 'pos-a',
          revision: 3,
          data: { authorComment: null },
        }),
      );
      const serverRow = buildRow({
        positionId: 'pos-a',
        revision: 2,
        authorComment: restCall,
      });

      const folded = foldRealtimeRows(
        [socketRow],
        new Map(),
        new Map([['pos-a', serverRow]]),
      );

      expect(folded.revisedRows.get('pos-a')?.core.authorComment).toBeNull();
    });

    it('keeps the rest authorComment when a promoted socket copy omits authorComment', () => {
      const restCall = buildCall('call-rest');
      const socketRow = buildSocketRow(
        buildEvent({ feedItemId: 'pos-a', revision: 3 }),
      );
      const serverRow = buildRow({
        positionId: 'pos-a',
        revision: 2,
        authorComment: restCall,
      });

      const folded = foldRealtimeRows(
        [socketRow],
        new Map(),
        new Map([['pos-a', serverRow]]),
      );

      expect(folded.revisedRows.get('pos-a')?.core.authorComment).toEqual(
        restCall,
      );
    });

    it('uses refreshed server engagement for a promoted socket copy', () => {
      const serverCall = buildCall('call-shared', {
        reactions: [{ emotion: '👍', count: 1, profiles: [] }],
        userReaction: '👍',
      });
      const socketCall = buildCall('call-shared', {
        reactions: [{ emotion: '🔥', count: 2, profiles: [] }],
        userReaction: null,
      });
      const socketRow = buildSocketRow(
        buildEvent({
          feedItemId: 'pos-a',
          revision: 3,
          data: { authorComment: socketCall },
        }),
      );
      const serverRow = buildRow({
        positionId: 'pos-a',
        revision: 2,
        authorComment: serverCall,
      });

      const folded = foldRealtimeRows(
        [socketRow],
        new Map(),
        new Map([['pos-a', serverRow]]),
      );

      expect(
        folded.revisedRows.get('pos-a')?.core.authorComment?.engagement,
      ).toEqual(serverCall.engagement);
    });

    it('refreshes engagement on a newer revised row from the server copy', () => {
      const staleCall = buildCall('call-shared', {
        reactions: [{ emotion: '🔥', count: 2, profiles: [] }],
        userReaction: null,
      });
      const liveCall = buildCall('call-shared', {
        reactions: [{ emotion: '👍', count: 1, profiles: [] }],
        userReaction: '👍',
      });
      const revisedRow = buildSocketRow(
        buildEvent({
          feedItemId: 'pos-a',
          revision: 3,
          data: { authorComment: staleCall },
        }),
      );
      const serverRow = buildRow({
        positionId: 'pos-a',
        revision: 2,
        authorComment: liveCall,
      });

      const folded = foldRealtimeRows(
        [],
        new Map([['pos-a', revisedRow]]),
        new Map([['pos-a', serverRow]]),
      );

      expect(
        folded.revisedRows.get('pos-a')?.core.authorComment?.engagement,
      ).toEqual(liveCall.engagement);
      expect(folded.changed).toBe(true);
    });

    it('keeps live socket counts while the server engagement is unchanged', () => {
      const serverRow = buildRow({
        positionId: 'pos-a',
        revision: 2,
        authorComment: buildCall('call-shared', {
          reactions: [{ emotion: '👍', count: 1, profiles: [] }],
          userReaction: '👍',
        }),
      });
      const revisedRow = buildSocketRow(
        buildEvent({
          feedItemId: 'pos-a',
          revision: 3,
          data: {
            authorComment: buildCall('call-shared', {
              reactions: [{ emotion: '👍', count: 4, profiles: [] }],
              userReaction: null,
            }),
          },
        }),
        serverRow,
      );
      if (!revisedRow) {
        throw new Error('Expected the event to map');
      }

      const folded = foldRealtimeRows(
        [],
        new Map([['pos-a', revisedRow]]),
        new Map([['pos-a', serverRow]]),
      );

      expect(folded.revisedRows.get('pos-a')).toBe(revisedRow);
      expect(revisedRow.core.authorComment?.engagement).toEqual({
        reactions: [{ emotion: '👍', count: 4, profiles: [] }],
        userReaction: '👍',
      });
      expect(folded.changed).toBe(false);
    });

    it('forgets revisions the server caught up with or no longer loads', () => {
      const caughtUp = buildSocketRow(
        buildEvent({ feedItemId: 'pos-a', revision: 2 }),
      );
      const unloaded = buildSocketRow(
        buildEvent({ feedItemId: 'pos-b', revision: 2 }),
      );

      const folded = foldRealtimeRows(
        [],
        new Map([
          ['pos-a', caughtUp],
          ['pos-b', unloaded],
        ]),
        new Map([['pos-a', buildRow({ positionId: 'pos-a', revision: 2 })]]),
      );

      expect(folded.changed).toBe(true);
      expect(folded.revisedRows.size).toBe(0);
    });

    it('reports no change when nothing folds', () => {
      const socketRow = buildSocketRow(buildEvent({ feedItemId: 'pos-a' }));

      const folded = foldRealtimeRows([socketRow], new Map(), new Map());

      expect(folded.changed).toBe(false);
      expect(folded.socketRows).toEqual([socketRow]);
    });
  });
});
