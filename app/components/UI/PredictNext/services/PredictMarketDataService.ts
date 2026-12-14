import {
  BaseDataService,
  type DataServiceCacheUpdatedEvent,
  type DataServiceGranularCacheUpdatedEvent,
  type DataServiceInvalidateQueriesAction,
  type QueryKey,
} from '@metamask/base-data-service';
import {
  handleWhen,
  type CreateServicePolicyOptions,
} from '@metamask/controller-utils';
import type { Messenger } from '@metamask/messenger';
import type { Json } from '@metamask/utils';
import {
  QueryCache,
  type InvalidateOptions,
  type InvalidateQueryFilters,
} from '@tanstack/query-core';
import { TraceName, TraceOperation } from '../../../../util/trace';
import type { VenueMarketDataAdapter } from '../adapters/types';
import { PredictError, PredictErrorCode } from '../errors';
import {
  marketDataQueries,
  type FeedParams,
  type GetEventResult,
  type GetFeedResult,
  type GetMarketHistoryResult,
  type GetVenueCatalogResult,
  type GetVenueStatusResult,
  type SearchEventsResult,
} from '../queries/marketDataQueries';
import type {
  FetchSearchParams,
  PredictEntityId,
  PredictEvent,
  PredictFeedId,
  PredictMarketHistoryRange,
  PredictReadOptions,
  PredictVenueId,
} from '../types';
import { isRetryablePredictError } from './servicePolicy';
import { withPredictNextTrace } from './withPredictNextTrace';

export const PREDICT_MARKET_DATA_SERVICE_NAME =
  'PredictMarketDataService' as const;

/** Bound on Feed/Search Event snapshots retained for card-scoped live watches. */
const MAX_LIST_EVENT_SNAPSHOTS = 200;

interface ListEventSnapshot {
  event: PredictEvent;
  fetchedAt: number;
}

export interface PredictGetEventOptions extends PredictReadOptions {
  /**
   * Reuse a fresh Event snapshot already returned by a Feed or Search read on
   * this service instead of fetching the full detail Event. Safe only for
   * card-level callers (live-data `card` watches): a Game detail read may
   * compose sibling Markets that Feed responses omit.
   */
  allowListSnapshot?: boolean;
}

export interface PredictMarketDataServiceGetVenueStatusAction {
  type: 'PredictMarketDataService:getVenueStatus';
  handler: (
    venueId: PredictVenueId,
    options?: PredictReadOptions,
  ) => Promise<GetVenueStatusResult>;
}

export interface PredictMarketDataServiceGetVenueCatalogAction {
  type: 'PredictMarketDataService:getVenueCatalog';
  handler: (
    venueId: PredictVenueId,
    options?: PredictReadOptions,
  ) => Promise<GetVenueCatalogResult>;
}

export interface PredictMarketDataServiceGetFeedAction {
  type: 'PredictMarketDataService:getFeed';
  handler: (
    venueId: PredictVenueId,
    feedId: PredictFeedId,
    params: FeedParams,
    cursor?: string,
    options?: PredictReadOptions,
  ) => Promise<GetFeedResult>;
}

export interface PredictMarketDataServiceGetEventAction {
  type: 'PredictMarketDataService:getEvent';
  handler: (
    venueId: PredictVenueId,
    eventId: PredictEntityId,
    options?: PredictGetEventOptions,
  ) => Promise<GetEventResult>;
}

export interface PredictMarketDataServiceGetMarketHistoryAction {
  type: 'PredictMarketDataService:getMarketHistory';
  handler: (
    venueId: PredictVenueId,
    marketId: PredictEntityId,
    range: PredictMarketHistoryRange,
    options?: PredictReadOptions,
  ) => Promise<GetMarketHistoryResult>;
}

export interface PredictMarketDataServiceSearchEventsAction {
  type: 'PredictMarketDataService:searchEvents';
  handler: (
    venueId: PredictVenueId,
    params: FetchSearchParams,
    options?: PredictReadOptions,
  ) => Promise<SearchEventsResult>;
}

export type PredictMarketDataServiceActions =
  | PredictMarketDataServiceGetVenueStatusAction
  | PredictMarketDataServiceGetVenueCatalogAction
  | PredictMarketDataServiceGetFeedAction
  | PredictMarketDataServiceGetEventAction
  | PredictMarketDataServiceGetMarketHistoryAction
  | PredictMarketDataServiceSearchEventsAction
  | DataServiceInvalidateQueriesAction<typeof PREDICT_MARKET_DATA_SERVICE_NAME>;

export type PredictMarketDataServiceEvents =
  | DataServiceCacheUpdatedEvent<typeof PREDICT_MARKET_DATA_SERVICE_NAME>
  | DataServiceGranularCacheUpdatedEvent<
      typeof PREDICT_MARKET_DATA_SERVICE_NAME
    >;

export type PredictMarketDataServiceMessenger = Messenger<
  typeof PREDICT_MARKET_DATA_SERVICE_NAME,
  PredictMarketDataServiceActions,
  PredictMarketDataServiceEvents
>;

export interface PredictMarketDataServiceOptions {
  messenger: PredictMarketDataServiceMessenger;
  marketData: VenueMarketDataAdapter;
  venueId: PredictVenueId;
  policyOptions?: Pick<
    CreateServicePolicyOptions,
    'backoff' | 'circuitBreakDuration' | 'maxConsecutiveFailures'
  >;
}

/** Owns cached, retryable public market-data reads for one Venue. */
export class PredictMarketDataService extends BaseDataService<
  typeof PREDICT_MARKET_DATA_SERVICE_NAME,
  PredictMarketDataServiceMessenger
> {
  readonly #marketData: VenueMarketDataAdapter;
  readonly #venueId: PredictVenueId;
  readonly #queryCache: QueryCache;
  /** Recent Feed and Search Events keyed by Event id, in LRU order. */
  readonly #listEventSnapshots = new Map<PredictEntityId, ListEventSnapshot>();

  constructor({
    messenger,
    marketData,
    venueId,
    policyOptions,
  }: PredictMarketDataServiceOptions) {
    const queryCache = new QueryCache();
    super({
      name: PREDICT_MARKET_DATA_SERVICE_NAME,
      messenger,
      queryClientConfig: { queryCache },
      policyOptions: {
        ...policyOptions,
        maxRetries: 2,
        retryFilterPolicy: handleWhen(isRetryablePredictError),
        isServiceFailure: isRetryablePredictError,
      },
    });
    this.#queryCache = queryCache;
    this.#marketData = marketData;
    this.#venueId = venueId;

    messenger.registerActionHandler(
      'PredictMarketDataService:getVenueStatus',
      this.getVenueStatus.bind(this),
    );
    messenger.registerActionHandler(
      'PredictMarketDataService:getVenueCatalog',
      this.getVenueCatalog.bind(this),
    );
    messenger.registerActionHandler(
      'PredictMarketDataService:getFeed',
      this.getFeed.bind(this),
    );
    messenger.registerActionHandler(
      'PredictMarketDataService:getEvent',
      this.getEvent.bind(this),
    );
    messenger.registerActionHandler(
      'PredictMarketDataService:getMarketHistory',
      this.getMarketHistory.bind(this),
    );
    messenger.registerActionHandler(
      'PredictMarketDataService:searchEvents',
      this.searchEvents.bind(this),
    );
  }

  async getVenueStatus(
    venueId: PredictVenueId,
    options?: PredictReadOptions,
  ): Promise<GetVenueStatusResult> {
    this.#assertVenue(venueId);
    const descriptor = marketDataQueries.getVenueStatus(venueId);
    return withPredictNextTrace(
      {
        method: 'getVenueStatus',
        name: TraceName.PredictNextGetVenueStatus,
        op: TraceOperation.PredictDataFetch,
        tags: { venueId },
        resultData: (result) => ({ status: result.status }),
      },
      () =>
        this.fetchQuery({
          queryKey: descriptor.queryKey,
          staleTime: descriptor.staleTime,
          queryFn: ({ signal }) =>
            this.#marketData.fetchVenueStatus({
              signal: options?.signal ?? signal,
            }) as Promise<Json & GetVenueStatusResult>,
        }),
    );
  }

  /** Reads the Venue's product support. Fresh for five minutes; a failed
   * refresh leaves the last valid catalog in the cache. */
  async getVenueCatalog(
    venueId: PredictVenueId,
    options?: PredictReadOptions,
  ): Promise<GetVenueCatalogResult> {
    this.#assertVenue(venueId);
    const descriptor = marketDataQueries.getVenueCatalog(venueId);
    return this.fetchQuery({
      queryKey: descriptor.queryKey,
      staleTime: descriptor.staleTime,
      queryFn: ({ signal }) =>
        this.#marketData.fetchVenueCatalog({
          signal: options?.signal ?? signal,
        }) as Promise<Json & GetVenueCatalogResult>,
    });
  }

  async getFeed(
    venueId: PredictVenueId,
    feedId: PredictFeedId,
    params: FeedParams,
    cursor?: string,
    options?: PredictReadOptions,
  ): Promise<GetFeedResult> {
    this.#assertVenue(venueId);
    const descriptor = marketDataQueries.getFeed(venueId, feedId, params);
    return withPredictNextTrace(
      {
        method: 'getFeed',
        name: TraceName.PredictNextGetFeed,
        op: TraceOperation.PredictDataFetch,
        tags: { venueId, feedId },
        data: {
          hasCursor: Boolean(cursor),
          limit: params.limit ?? 0,
        },
        resultData: (result) => ({ eventCount: result.events.length }),
      },
      () =>
        this.fetchInfiniteQuery(
          {
            queryKey: descriptor.queryKey,
            staleTime: descriptor.staleTime,
            initialPageParam: cursor as string | null,
            queryFn: async ({ pageParam, signal }) => {
              const page = await this.#marketData.fetchFeed(
                feedId,
                { ...params, cursor: pageParam as string | undefined },
                { signal: options?.signal ?? signal },
              );
              this.#recordListEvents(page.events);
              return {
                ...page,
                nextCursor: page.nextCursor || undefined,
              } as Json & GetFeedResult;
            },
            getNextPageParam: (lastPage) => lastPage.nextCursor || null,
          },
          cursor,
        ),
    );
  }

  async getEvent(
    venueId: PredictVenueId,
    eventId: PredictEntityId,
    options?: PredictGetEventOptions,
  ): Promise<GetEventResult> {
    this.#assertVenue(venueId);
    const descriptor = marketDataQueries.getEvent(venueId, eventId);
    if (options?.allowListSnapshot && !options.signal?.aborted) {
      const cached = this.#getFreshEventForListWatch(
        descriptor.queryKey,
        eventId,
        descriptor.staleTime,
      );
      if (cached) {
        return cached;
      }
    }
    return withPredictNextTrace(
      {
        method: 'getEvent',
        name: TraceName.PredictNextGetEvent,
        op: TraceOperation.PredictDataFetch,
        tags: { venueId },
      },
      () =>
        this.fetchQuery({
          queryKey: descriptor.queryKey,
          staleTime: descriptor.staleTime,
          queryFn: ({ signal }) =>
            this.#marketData.fetchEvent(eventId, {
              signal: options?.signal ?? signal,
            }) as Promise<Json & GetEventResult>,
        }),
    );
  }

  async getMarketHistory(
    venueId: PredictVenueId,
    marketId: PredictEntityId,
    range: PredictMarketHistoryRange,
    options?: PredictReadOptions,
  ): Promise<GetMarketHistoryResult> {
    this.#assertVenue(venueId);
    const descriptor = marketDataQueries.getMarketHistory(
      venueId,
      marketId,
      range,
    );
    return withPredictNextTrace(
      {
        method: 'getMarketHistory',
        name: TraceName.PredictNextGetMarketHistory,
        op: TraceOperation.PredictDataFetch,
        tags: { venueId, range },
        resultData: (result) => ({ pointCount: result.points.length }),
      },
      () =>
        this.fetchQuery({
          queryKey: descriptor.queryKey,
          staleTime: descriptor.staleTime,
          queryFn: ({ signal }) =>
            this.#marketData.fetchMarketHistory(marketId, range, {
              signal: options?.signal ?? signal,
            }) as Promise<Json & GetMarketHistoryResult>,
        }),
    );
  }

  async searchEvents(
    venueId: PredictVenueId,
    params: FetchSearchParams,
    options?: PredictReadOptions,
  ): Promise<SearchEventsResult> {
    this.#assertVenue(venueId);
    const descriptor = marketDataQueries.searchEvents(venueId, params);
    return withPredictNextTrace(
      {
        method: 'searchEvents',
        name: TraceName.PredictNextSearchEvents,
        op: TraceOperation.PredictDataFetch,
        tags: { venueId },
        // The query text is user input; only its size is traced.
        data: { queryLength: params.q.length, limit: params.limit ?? 0 },
        resultData: (result) => ({ eventCount: result.events.length }),
      },
      () =>
        this.fetchQuery({
          queryKey: descriptor.queryKey,
          staleTime: descriptor.staleTime,
          queryFn: async ({ signal }) => {
            const results = await this.#marketData.searchEvents(params, {
              signal: options?.signal ?? signal,
            });
            this.#recordListEvents(results.events);
            return results as Json & SearchEventsResult;
          },
        }),
    );
  }

  async invalidateQueries(
    filters?: InvalidateQueryFilters<QueryKey>,
    options?: InvalidateOptions,
  ): Promise<void> {
    this.#invalidateListEventSnapshots(filters);
    await super.invalidateQueries(filters, options);
  }

  destroy(): void {
    this.#listEventSnapshots.clear();
    super.destroy();
  }

  #recordListEvents(events: readonly PredictEvent[]): void {
    const fetchedAt = Date.now();
    for (const event of events) {
      this.#listEventSnapshots.delete(event.id);
      this.#listEventSnapshots.set(event.id, { event, fetchedAt });
      if (this.#listEventSnapshots.size > MAX_LIST_EVENT_SNAPSHOTS) {
        const oldest = this.#listEventSnapshots.keys().next();
        if (!oldest.done) {
          this.#listEventSnapshots.delete(oldest.value);
        }
      }
    }
  }

  #getFreshEventForListWatch(
    queryKey: readonly unknown[],
    eventId: PredictEntityId,
    staleTime: number,
  ): PredictEvent | undefined {
    const now = Date.now();
    const detailState = this.#queryCache.find<GetEventResult>({
      queryKey,
      exact: true,
    })?.state;
    const detailData =
      detailState?.status === 'success' &&
      detailState.data !== undefined &&
      !detailState.isInvalidated &&
      now - detailState.dataUpdatedAt < staleTime
        ? { event: detailState.data, updatedAt: detailState.dataUpdatedAt }
        : undefined;

    const rawSnapshot = this.#listEventSnapshots.get(eventId);
    let listSnapshot: ListEventSnapshot | undefined;
    if (rawSnapshot) {
      if (now - rawSnapshot.fetchedAt < staleTime) {
        listSnapshot = rawSnapshot;
      } else {
        this.#listEventSnapshots.delete(eventId);
      }
    }

    if (
      detailData &&
      (!listSnapshot || detailData.updatedAt >= listSnapshot.fetchedAt)
    ) {
      return detailData.event;
    }
    return listSnapshot?.event;
  }

  #invalidateListEventSnapshots(
    filters?: InvalidateQueryFilters<QueryKey>,
  ): void {
    const queryKey = filters?.queryKey;
    if (!queryKey || queryKey.length === 0) {
      this.#listEventSnapshots.clear();
      return;
    }
    const [action, , targetEventId] = queryKey;
    if (
      action === 'PredictMarketDataService:getEvent' &&
      typeof targetEventId === 'string'
    ) {
      this.#listEventSnapshots.delete(targetEventId as PredictEntityId);
      return;
    }
    if (
      action === 'PredictMarketDataService:getEvent' ||
      action === 'PredictMarketDataService:getFeed' ||
      action === 'PredictMarketDataService:searchEvents'
    ) {
      this.#listEventSnapshots.clear();
    }
  }

  #assertVenue(venueId: PredictVenueId): void {
    if (venueId !== this.#venueId) {
      throw PredictError.from(PredictErrorCode.UNSUPPORTED_VENUE);
    }
  }
}
