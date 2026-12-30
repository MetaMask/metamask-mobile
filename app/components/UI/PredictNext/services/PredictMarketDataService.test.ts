import { ConstantBackoff } from '@metamask/controller-utils';
import { Messenger } from '@metamask/messenger';
import Logger from '../../../../util/Logger';
import {
  endTrace,
  trace,
  TraceName,
  TraceOperation,
  type TraceRequest,
} from '../../../../util/trace';
import type { VenueMarketDataAdapter } from '../adapters/types';
import { PREDICT_NEXT_FEATURE_NAME } from '../constants';
import { PredictError, PredictErrorCode } from '../errors';
import {
  type PredictEntityId,
  type PredictEvent,
  type PredictFeedId,
  type PredictTimestamp,
  type PredictVenueId,
} from '../types';
import { MARKET_DATA_EVENT_STALE_TIME } from '../queries/marketDataQueries';
import { KALSHI_VENUE_ID } from '../adapters/remote/KalshiRemoteAdapter';
import {
  PredictMarketDataService,
  type PredictMarketDataServiceMessenger,
} from './PredictMarketDataService';

jest.mock('../../../../util/Logger', () => ({
  __esModule: true,
  default: { error: jest.fn(), log: jest.fn() },
}));

jest.mock('../../../../util/trace', () => ({
  trace: jest.fn(),
  endTrace: jest.fn(),
  TraceName: {
    PredictNextGetVenueStatus: 'PredictNext Get Venue Status',
    PredictNextGetFeed: 'PredictNext Get Feed',
    PredictNextGetEvent: 'PredictNext Get Event',
    PredictNextGetMarketHistory: 'PredictNext Get Market History',
    PredictNextSearchEvents: 'PredictNext Search Events',
  },
  TraceOperation: {
    PredictDataFetch: 'predict.data_fetch',
  },
}));

const createService = (
  marketData: VenueMarketDataAdapter,
  getBearerToken: () => Promise<string | undefined> = async () =>
    'test-bearer-token',
) => {
  const messenger: PredictMarketDataServiceMessenger = new Messenger({
    namespace: 'PredictMarketDataService',
  });
  return new PredictMarketDataService({
    messenger,
    marketData,
    venueId: KALSHI_VENUE_ID,
    getBearerToken,
    policyOptions: { backoff: new ConstantBackoff(0) },
  });
};

const createMarketData = (): jest.Mocked<VenueMarketDataAdapter> => ({
  fetchVenueStatus: jest.fn(),
  fetchVenueCatalog: jest.fn(),
  fetchFeed: jest.fn(),
  fetchEvent: jest.fn(),
  fetchMarketHistory: jest.fn(),
  searchEvents: jest.fn(),
});

const feedId = 'sports-football-nfl-games' as PredictFeedId;
const marketId = 'market-1' as PredictEntityId;

describe('PredictMarketDataService', () => {
  const services: PredictMarketDataService[] = [];

  beforeEach(() => {
    jest.useFakeTimers({ advanceTimers: true });
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
    services.splice(0).forEach((service) => service.destroy());
  });

  const buildService = (
    marketData: VenueMarketDataAdapter,
    getBearerToken?: () => Promise<string | undefined>,
  ) => {
    const service = createService(marketData, getBearerToken);
    services.push(service);
    return service;
  };

  it('rejects unsupported venues before invoking the adapter', async () => {
    const marketData = createMarketData();
    const service = buildService(marketData);

    const result = service.getVenueStatus('other' as PredictVenueId);

    await expect(result).rejects.toThrow(
      'This prediction venue is not supported.',
    );
    expect(marketData.fetchVenueStatus).not.toHaveBeenCalled();
  });

  it('serves the Venue catalog from cache for five minutes', async () => {
    const catalog = {
      venueId: KALSHI_VENUE_ID,
      environment: 'production' as const,
      actions: ['buy' as const],
      feeds: { 'nfl-games': feedId },
      categories: [],
      searchSupported: true,
      screens: [],
      restrictions: [],
    };
    const marketData = createMarketData();
    marketData.fetchVenueCatalog.mockResolvedValue(catalog);
    const service = buildService(marketData);

    const first = await service.getVenueCatalog(KALSHI_VENUE_ID);
    jest.advanceTimersByTime(299_000);
    await service.getVenueCatalog(KALSHI_VENUE_ID);

    expect(first).toEqual(catalog);
    expect(marketData.fetchVenueCatalog).toHaveBeenCalledTimes(1);

    jest.advanceTimersByTime(2_000);
    await service.getVenueCatalog(KALSHI_VENUE_ID);

    expect(marketData.fetchVenueCatalog).toHaveBeenCalledTimes(2);
  });

  it('rejects a Venue catalog read for another Venue', async () => {
    const marketData = createMarketData();
    const service = buildService(marketData);

    const result = service.getVenueCatalog('polymarket' as PredictVenueId);

    await expect(result).rejects.toThrow(
      'This prediction venue is not supported.',
    );
    expect(marketData.fetchVenueCatalog).not.toHaveBeenCalled();
  });

  it('forwards Event list cancellation to the adapter', async () => {
    const marketData = createMarketData();
    marketData.fetchFeed.mockResolvedValue({
      venueId: KALSHI_VENUE_ID,
      id: feedId,
      title: 'NFL Games',
      events: [],
    });
    const service = buildService(marketData);
    const signal = new AbortController().signal;

    await service.getFeed(KALSHI_VENUE_ID, feedId, {}, undefined, { signal });

    expect(marketData.fetchFeed).toHaveBeenCalledWith(
      feedId,
      { cursor: undefined },
      { signal },
    );
  });

  it('stops Event pagination for an empty cursor', async () => {
    const marketData = createMarketData();
    marketData.fetchFeed.mockResolvedValue({
      venueId: KALSHI_VENUE_ID,
      id: feedId,
      title: 'NFL Games',
      events: [],
      nextCursor: '',
    });
    const service = buildService(marketData);

    const result = await service.getFeed(KALSHI_VENUE_ID, feedId, {});

    expect(result.nextCursor).toBeUndefined();
  });

  it('traces searches without the query text and forwards cancellation', async () => {
    const marketData = createMarketData();
    marketData.searchEvents.mockResolvedValue({
      venueId: KALSHI_VENUE_ID,
      events: [],
    });
    const service = buildService(marketData);
    const signal = new AbortController().signal;

    await service.searchEvents(
      KALSHI_VENUE_ID,
      { q: 'chiefs', limit: 20 },
      { signal },
    );

    expect(marketData.searchEvents).toHaveBeenCalledWith(
      { q: 'chiefs', limit: 20 },
      { signal },
    );
    expect(trace).toHaveBeenCalledWith({
      name: TraceName.PredictNextSearchEvents,
      op: TraceOperation.PredictDataFetch,
      id: expect.stringMatching(/^searchEvents-\d+$/u),
      tags: {
        feature: PREDICT_NEXT_FEATURE_NAME,
        venueId: KALSHI_VENUE_ID,
      },
      data: { queryLength: 6, limit: 20 },
    });
    expect(endTrace).toHaveBeenCalledWith({
      name: TraceName.PredictNextSearchEvents,
      id: expect.stringMatching(/^searchEvents-\d+$/u),
      data: { success: true, eventCount: 0 },
    });
  });

  it('traces Market history fetches with safe metadata and point count', async () => {
    const marketData = createMarketData();
    marketData.fetchMarketHistory.mockResolvedValue({
      venueId: KALSHI_VENUE_ID,
      marketId,
      range: 'LIVE',
      observedAt: '2026-08-07T12:00:00Z' as PredictTimestamp,
      points: [
        {
          timestamp: '2026-08-07T11:00:00Z' as PredictTimestamp,
          yesPrice: '0.42',
          noPrice: '0.58',
        },
      ],
    } as never);
    const service = buildService(marketData);

    await service.getMarketHistory(KALSHI_VENUE_ID, marketId, 'LIVE');

    expect(trace).toHaveBeenCalledWith({
      name: TraceName.PredictNextGetMarketHistory,
      op: TraceOperation.PredictDataFetch,
      id: expect.stringMatching(/^getMarketHistory-\d+$/u),
      tags: {
        feature: PREDICT_NEXT_FEATURE_NAME,
        venueId: KALSHI_VENUE_ID,
        range: 'LIVE',
      },
    });
    expect(endTrace).toHaveBeenCalledWith({
      name: TraceName.PredictNextGetMarketHistory,
      id: expect.stringMatching(/^getMarketHistory-\d+$/u),
      data: { success: true, pointCount: 1 },
    });
  });

  it('ends the Market history trace when the fetch fails', async () => {
    const marketData = createMarketData();
    marketData.fetchMarketHistory.mockRejectedValue(
      PredictError.from(PredictErrorCode.INVALID_RESPONSE),
    );
    const service = buildService(marketData);

    const result = service.getMarketHistory(KALSHI_VENUE_ID, marketId, '1D');

    await expect(result).rejects.toMatchObject({
      code: PredictErrorCode.INVALID_RESPONSE,
    });
    expect(trace).toHaveBeenCalledWith({
      name: TraceName.PredictNextGetMarketHistory,
      op: TraceOperation.PredictDataFetch,
      id: expect.stringMatching(/^getMarketHistory-\d+$/u),
      tags: {
        feature: PREDICT_NEXT_FEATURE_NAME,
        venueId: KALSHI_VENUE_ID,
        range: '1D',
      },
    });
    expect(endTrace).toHaveBeenCalledWith({
      name: TraceName.PredictNextGetMarketHistory,
      id: expect.stringMatching(/^getMarketHistory-\d+$/u),
      data: {
        success: false,
        error: expect.any(String),
      },
    });
  });

  it('retries transient errors twice after the initial attempt', async () => {
    const marketData = createMarketData();
    marketData.fetchVenueStatus.mockRejectedValue(
      PredictError.from(PredictErrorCode.NETWORK_ERROR),
    );
    const service = buildService(marketData);

    const result = service.getVenueStatus(KALSHI_VENUE_ID);

    await expect(result).rejects.toMatchObject({
      code: PredictErrorCode.NETWORK_ERROR,
    });
    expect(marketData.fetchVenueStatus).toHaveBeenCalledTimes(3);
  });

  it('does not retry response contract errors', async () => {
    const marketData = createMarketData();
    marketData.fetchVenueStatus.mockRejectedValue(
      PredictError.from(PredictErrorCode.INVALID_RESPONSE),
    );
    const service = buildService(marketData);

    const result = service.getVenueStatus(KALSHI_VENUE_ID);

    await expect(result).rejects.toMatchObject({
      code: PredictErrorCode.INVALID_RESPONSE,
    });
    expect(marketData.fetchVenueStatus).toHaveBeenCalledTimes(1);
  });

  it('traces Feed fetches with Event count', async () => {
    const marketData = createMarketData();
    marketData.fetchFeed.mockResolvedValue({
      venueId: KALSHI_VENUE_ID,
      id: feedId,
      title: 'NFL Games',
      events: [{ id: 'event-1' }],
    } as never);
    const service = buildService(marketData);

    await service.getFeed(KALSHI_VENUE_ID, feedId, { limit: 20 });

    expect(trace).toHaveBeenCalledWith({
      name: TraceName.PredictNextGetFeed,
      op: TraceOperation.PredictDataFetch,
      id: expect.stringMatching(/^getFeed-\d+$/u),
      tags: {
        feature: PREDICT_NEXT_FEATURE_NAME,
        venueId: KALSHI_VENUE_ID,
        feedId,
      },
      data: { hasCursor: false, limit: 20 },
    });
    expect(endTrace).toHaveBeenCalledWith({
      name: TraceName.PredictNextGetFeed,
      id: expect.stringMatching(/^getFeed-\d+$/u),
      data: { success: true, eventCount: 1 },
    });
  });

  it('uses distinct trace ids for concurrent same-millisecond Feed fetches', async () => {
    const otherFeedId = 'sports-basketball-nba-games' as PredictFeedId;
    const marketData = createMarketData();
    marketData.fetchFeed.mockImplementation(async (requestedFeedId) => ({
      venueId: KALSHI_VENUE_ID,
      id: requestedFeedId,
      title: requestedFeedId,
      events:
        requestedFeedId === feedId
          ? ([{ id: 'event-1' }] as never)
          : ([{ id: 'event-2' }, { id: 'event-3' }] as never),
    }));
    const service = buildService(marketData);

    await Promise.all([
      service.getFeed(KALSHI_VENUE_ID, feedId, { limit: 20 }),
      service.getFeed(KALSHI_VENUE_ID, otherFeedId, { limit: 20 }),
    ]);

    const startedIds = (jest.mocked(trace).mock.calls as [TraceRequest][]).map(
      ([req]) => req.id,
    );
    expect(startedIds).toHaveLength(2);
    expect(startedIds[1]).not.toBe(startedIds[0]);
    expect(endTrace).toHaveBeenCalledWith({
      name: TraceName.PredictNextGetFeed,
      id: startedIds[0],
      data: { success: true, eventCount: 1 },
    });
    expect(endTrace).toHaveBeenCalledWith({
      name: TraceName.PredictNextGetFeed,
      id: startedIds[1],
      data: { success: true, eventCount: 2 },
    });
  });

  describe('list snapshot reuse for card watches', () => {
    const makeEvent = (id: string, title = id): PredictEvent => ({
      venueId: KALSHI_VENUE_ID,
      id: id as PredictEntityId,
      title,
      markets: [],
    });

    it('reuses fresh Feed and Search snapshots when allowListSnapshot is set without fetching or tracing', async () => {
      const marketData = createMarketData();
      const feedEvent = makeEvent('feed-event-1', 'Feed Game');
      const searchEvent = makeEvent('search-event-1', 'Search Game');
      marketData.fetchFeed.mockResolvedValue({
        venueId: KALSHI_VENUE_ID,
        id: feedId,
        title: 'NFL Games',
        events: [feedEvent],
      });
      marketData.searchEvents.mockResolvedValue({
        venueId: KALSHI_VENUE_ID,
        events: [searchEvent],
      });
      const service = buildService(marketData);

      await service.getFeed(KALSHI_VENUE_ID, feedId, { limit: 20 });
      await service.searchEvents(KALSHI_VENUE_ID, { q: 'search', limit: 20 });
      jest.mocked(trace).mockClear();

      await expect(
        service.getEvent(KALSHI_VENUE_ID, feedEvent.id, {
          allowListSnapshot: true,
        }),
      ).resolves.toEqual(feedEvent);
      await expect(
        service.getEvent(KALSHI_VENUE_ID, searchEvent.id, {
          allowListSnapshot: true,
        }),
      ).resolves.toEqual(searchEvent);

      expect(marketData.fetchEvent).not.toHaveBeenCalled();
      expect(trace).not.toHaveBeenCalled();
    });

    it('still fetches the full detail Event when allowListSnapshot is omitted', async () => {
      const marketData = createMarketData();
      const feedEvent = makeEvent('event-1', 'Feed summary');
      const detailEvent = makeEvent('event-1', 'Composed detail');
      marketData.fetchFeed.mockResolvedValue({
        venueId: KALSHI_VENUE_ID,
        id: feedId,
        title: 'NFL Games',
        events: [feedEvent],
      });
      marketData.fetchEvent.mockResolvedValue(detailEvent);
      const service = buildService(marketData);

      await service.getFeed(KALSHI_VENUE_ID, feedId, { limit: 20 });

      await expect(
        service.getEvent(KALSHI_VENUE_ID, feedEvent.id),
      ).resolves.toEqual(detailEvent);
      expect(marketData.fetchEvent).toHaveBeenCalledTimes(1);
    });

    it('falls back to fetchEvent after MARKET_DATA_EVENT_STALE_TIME elapses', async () => {
      const marketData = createMarketData();
      const feedEvent = makeEvent('event-1', 'Feed summary');
      const freshDetail = makeEvent('event-1', 'Fresh detail');
      marketData.fetchFeed.mockResolvedValue({
        venueId: KALSHI_VENUE_ID,
        id: feedId,
        title: 'NFL Games',
        events: [feedEvent],
      });
      marketData.fetchEvent.mockResolvedValue(freshDetail);
      const service = buildService(marketData);

      await service.getFeed(KALSHI_VENUE_ID, feedId, { limit: 20 });
      jest.advanceTimersByTime(MARKET_DATA_EVENT_STALE_TIME);

      await expect(
        service.getEvent(KALSHI_VENUE_ID, feedEvent.id, {
          allowListSnapshot: true,
        }),
      ).resolves.toEqual(freshDetail);
      expect(marketData.fetchEvent).toHaveBeenCalledTimes(1);
    });

    it('prefers whichever fresh cached detail Event or list snapshot is newer', async () => {
      const marketData = createMarketData();
      const initialFeedEvent = makeEvent('event-1', 'Feed v1');
      const detailEvent = makeEvent('event-1', 'Detail v2');
      const refreshedFeedEvent = makeEvent('event-1', 'Feed v3');
      marketData.fetchFeed
        .mockResolvedValueOnce({
          venueId: KALSHI_VENUE_ID,
          id: feedId,
          title: 'NFL Games',
          events: [initialFeedEvent],
        })
        .mockResolvedValueOnce({
          venueId: KALSHI_VENUE_ID,
          id: feedId,
          title: 'NFL Games',
          events: [refreshedFeedEvent],
        });
      marketData.fetchEvent.mockResolvedValue(detailEvent);
      const service = buildService(marketData);

      await service.getFeed(KALSHI_VENUE_ID, feedId, { limit: 20 });
      jest.advanceTimersByTime(5_000);
      await service.getEvent(KALSHI_VENUE_ID, initialFeedEvent.id);

      await expect(
        service.getEvent(KALSHI_VENUE_ID, initialFeedEvent.id, {
          allowListSnapshot: true,
        }),
      ).resolves.toEqual(detailEvent);

      jest.advanceTimersByTime(5_000);
      await service.getFeed(KALSHI_VENUE_ID, feedId, { limit: 10 });

      await expect(
        service.getEvent(KALSHI_VENUE_ID, initialFeedEvent.id, {
          allowListSnapshot: true,
        }),
      ).resolves.toEqual(refreshedFeedEvent);
      expect(marketData.fetchEvent).toHaveBeenCalledTimes(1);
    });

    it('clears matching list snapshots on invalidateQueries and keeps them for unrelated keys', async () => {
      const marketData = createMarketData();
      const event1 = makeEvent('event-1', 'Feed 1');
      const event2 = makeEvent('event-2', 'Feed 2');
      const detail1 = makeEvent('event-1', 'Detail 1');
      const detail2 = makeEvent('event-2', 'Detail 2');
      marketData.fetchFeed.mockResolvedValue({
        venueId: KALSHI_VENUE_ID,
        id: feedId,
        title: 'NFL Games',
        events: [event1, event2],
      });
      marketData.fetchEvent
        .mockResolvedValueOnce(detail1)
        .mockResolvedValueOnce(detail2);
      const service = buildService(marketData);

      await service.getFeed(KALSHI_VENUE_ID, feedId, { limit: 20 });

      await service.invalidateQueries({
        queryKey: ['PredictMarketDataService:getVenueCatalog', KALSHI_VENUE_ID],
      });
      await expect(
        service.getEvent(KALSHI_VENUE_ID, event1.id, {
          allowListSnapshot: true,
        }),
      ).resolves.toEqual(event1);

      await service.invalidateQueries({
        queryKey: [
          'PredictMarketDataService:getEvent',
          KALSHI_VENUE_ID,
          event1.id,
        ],
      });
      await expect(
        service.getEvent(KALSHI_VENUE_ID, event1.id, {
          allowListSnapshot: true,
        }),
      ).resolves.toEqual(detail1);
      await expect(
        service.getEvent(KALSHI_VENUE_ID, event2.id, {
          allowListSnapshot: true,
        }),
      ).resolves.toEqual(event2);

      await service.invalidateQueries({
        queryKey: ['PredictMarketDataService:getFeed'],
      });
      await expect(
        service.getEvent(KALSHI_VENUE_ID, event2.id, {
          allowListSnapshot: true,
        }),
      ).resolves.toEqual(detail2);
      expect(marketData.fetchEvent).toHaveBeenCalledTimes(2);
    });

    it('evicts the oldest list snapshots beyond the 200-Event cap', async () => {
      const marketData = createMarketData();
      const events = Array.from({ length: 205 }, (_, index) =>
        makeEvent(`event-${index}`),
      );
      const evictedDetail = makeEvent('event-0', 'Refetched event-0');
      marketData.fetchFeed.mockResolvedValue({
        venueId: KALSHI_VENUE_ID,
        id: feedId,
        title: 'NFL Games',
        events,
      });
      marketData.fetchEvent.mockResolvedValue(evictedDetail);
      const service = buildService(marketData);

      await service.getFeed(KALSHI_VENUE_ID, feedId, { limit: 205 });

      await expect(
        service.getEvent(KALSHI_VENUE_ID, 'event-204' as PredictEntityId, {
          allowListSnapshot: true,
        }),
      ).resolves.toEqual(events[204]);
      expect(marketData.fetchEvent).not.toHaveBeenCalled();

      await expect(
        service.getEvent(KALSHI_VENUE_ID, 'event-0' as PredictEntityId, {
          allowListSnapshot: true,
        }),
      ).resolves.toEqual(evictedDetail);
      expect(marketData.fetchEvent).toHaveBeenCalledTimes(1);
    });

    it('promotes recently read snapshots so an active card survives the 201st insert', async () => {
      const marketData = createMarketData();
      const firstPage = Array.from({ length: 200 }, (_, index) =>
        makeEvent(`event-${index}`),
      );
      const nextEvent = makeEvent('event-200');
      const evictedEvent1 = makeEvent('event-1', 'Refetched event-1');
      marketData.fetchFeed
        .mockResolvedValueOnce({
          venueId: KALSHI_VENUE_ID,
          id: feedId,
          title: 'NFL Games',
          events: firstPage,
        })
        .mockResolvedValueOnce({
          venueId: KALSHI_VENUE_ID,
          id: feedId,
          title: 'NFL Games',
          events: [nextEvent],
        });
      marketData.fetchEvent.mockResolvedValue(evictedEvent1);
      const service = buildService(marketData);

      await service.getFeed(KALSHI_VENUE_ID, feedId, { limit: 200 });
      // Read event-0 so LRU moves it behind event-1.
      await expect(
        service.getEvent(KALSHI_VENUE_ID, 'event-0' as PredictEntityId, {
          allowListSnapshot: true,
        }),
      ).resolves.toEqual(firstPage[0]);

      await service.getFeed(KALSHI_VENUE_ID, feedId, { limit: 1 });

      await expect(
        service.getEvent(KALSHI_VENUE_ID, 'event-0' as PredictEntityId, {
          allowListSnapshot: true,
        }),
      ).resolves.toEqual(firstPage[0]);
      expect(marketData.fetchEvent).not.toHaveBeenCalled();

      await expect(
        service.getEvent(KALSHI_VENUE_ID, 'event-1' as PredictEntityId, {
          allowListSnapshot: true,
        }),
      ).resolves.toEqual(evictedEvent1);
      expect(marketData.fetchEvent).toHaveBeenCalledTimes(1);
    });

    it('fails closed with UNAUTHENTICATED and drops snapshots when the bearer token is missing or fails', async () => {
      const marketData = createMarketData();
      const event1 = makeEvent('event-1', 'Feed 1');
      const event2 = makeEvent('event-2', 'Feed 2');
      const detail2 = makeEvent('event-2', 'Detail 2');
      marketData.fetchFeed.mockResolvedValue({
        venueId: KALSHI_VENUE_ID,
        id: feedId,
        title: 'NFL Games',
        events: [event1, event2],
      });
      marketData.fetchEvent.mockResolvedValue(detail2);
      const getBearerToken = jest
        .fn<Promise<string | undefined>, []>()
        .mockResolvedValue('test-bearer-token');
      const service = buildService(marketData, getBearerToken);

      await service.getFeed(KALSHI_VENUE_ID, feedId, { limit: 20 });

      getBearerToken.mockResolvedValueOnce(undefined);
      await expect(
        service.getEvent(KALSHI_VENUE_ID, event1.id, {
          allowListSnapshot: true,
        }),
      ).rejects.toMatchObject({ code: PredictErrorCode.UNAUTHENTICATED });
      expect(marketData.fetchEvent).not.toHaveBeenCalled();

      // Snapshots from the ended session were cleared, so a later signed-in
      // call does not reuse them without fetching.
      await expect(
        service.getEvent(KALSHI_VENUE_ID, event2.id, {
          allowListSnapshot: true,
        }),
      ).resolves.toEqual(detail2);
      expect(marketData.fetchEvent).toHaveBeenCalledTimes(1);

      // A failing token provider also fails closed on a cached detail Event.
      getBearerToken.mockRejectedValueOnce(new Error('wallet locked'));
      await expect(
        service.getEvent(KALSHI_VENUE_ID, event2.id, {
          allowListSnapshot: true,
        }),
      ).rejects.toMatchObject({ code: PredictErrorCode.UNAUTHENTICATED });
      expect(Logger.error).toHaveBeenCalledTimes(1);
    });

    it('prunes expired list snapshots on write so dead entries never evict fresh snapshots', async () => {
      const marketData = createMarketData();
      const oldEvents = Array.from({ length: 100 }, (_, index) =>
        makeEvent(`old-${index}`),
      );
      const midEvents = Array.from({ length: 100 }, (_, index) =>
        makeEvent(`mid-${index}`),
      );
      const newEvents = Array.from({ length: 100 }, (_, index) =>
        makeEvent(`new-${index}`),
      );
      marketData.fetchFeed
        .mockResolvedValueOnce({
          venueId: KALSHI_VENUE_ID,
          id: feedId,
          title: 'NFL Games',
          events: oldEvents,
        })
        .mockResolvedValueOnce({
          venueId: KALSHI_VENUE_ID,
          id: feedId,
          title: 'NFL Games',
          events: midEvents,
        })
        .mockResolvedValueOnce({
          venueId: KALSHI_VENUE_ID,
          id: feedId,
          title: 'NFL Games',
          events: newEvents,
        });
      const service = buildService(marketData);

      await service.getFeed(KALSHI_VENUE_ID, feedId, { limit: 100 });
      jest.advanceTimersByTime(MARKET_DATA_EVENT_STALE_TIME - 1_000);
      await service.getFeed(KALSHI_VENUE_ID, feedId, { limit: 99 });

      // Promote old-* behind mid-* in LRU order right before old-* expires.
      await Promise.all(
        oldEvents.map(async (item) =>
          service.getEvent(KALSHI_VENUE_ID, item.id, {
            allowListSnapshot: true,
          }),
        ),
      );

      // old-* is now expired while mid-* is fresh; writing new-* must prune
      // old-* first rather than evicting mid-*.
      jest.advanceTimersByTime(2_000);
      await service.getFeed(KALSHI_VENUE_ID, feedId, { limit: 98 });

      await expect(
        service.getEvent(KALSHI_VENUE_ID, 'mid-0' as PredictEntityId, {
          allowListSnapshot: true,
        }),
      ).resolves.toEqual(midEvents[0]);
      await expect(
        service.getEvent(KALSHI_VENUE_ID, 'new-99' as PredictEntityId, {
          allowListSnapshot: true,
        }),
      ).resolves.toEqual(newEvents[99]);
      expect(marketData.fetchEvent).not.toHaveBeenCalled();
    });

    it('coalesces concurrent same-tick snapshot session checks and re-verifies on the next turn', async () => {
      const marketData = createMarketData();
      const event1 = makeEvent('event-1');
      const event2 = makeEvent('event-2');
      marketData.fetchFeed.mockResolvedValue({
        venueId: KALSHI_VENUE_ID,
        id: feedId,
        title: 'NFL Games',
        events: [event1, event2],
      });
      const getBearerToken = jest
        .fn<Promise<string | undefined>, []>()
        .mockResolvedValue('test-bearer-token');
      const service = buildService(marketData, getBearerToken);

      await service.getFeed(KALSHI_VENUE_ID, feedId, { limit: 20 });

      await expect(
        Promise.all([
          service.getEvent(KALSHI_VENUE_ID, event1.id, {
            allowListSnapshot: true,
          }),
          service.getEvent(KALSHI_VENUE_ID, event2.id, {
            allowListSnapshot: true,
          }),
        ]),
      ).resolves.toEqual([event1, event2]);
      expect(getBearerToken).toHaveBeenCalledTimes(1);

      getBearerToken.mockResolvedValueOnce('   ');
      await expect(
        service.getEvent(KALSHI_VENUE_ID, event1.id, {
          allowListSnapshot: true,
        }),
      ).rejects.toMatchObject({ code: PredictErrorCode.UNAUTHENTICATED });
      expect(getBearerToken).toHaveBeenCalledTimes(2);
    });
  });
});
