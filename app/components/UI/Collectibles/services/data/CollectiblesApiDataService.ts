import { collectiblesQueries } from './collectiblesQueries';
import {
  BaseDataService,
  type DataServiceActions,
  type DataServiceEvents,
} from '@metamask/base-data-service';
import type { Messenger } from '@metamask/messenger';
import { QueryCache } from '@tanstack/query-core';
import type { Json } from '@metamask/utils';
import {
  normalizePackCatalogueRequest,
  type CollectiblesApiClient,
  type PackCatalogueRequest,
} from '../clients/CollectiblesApiClient';

const NAME = 'CollectiblesApiDataService';
type Client = CollectiblesApiClient;
type Result<Key extends keyof Client> = Awaited<ReturnType<Client[Key]>>;
type Request<Key extends keyof Client> = Parameters<Client[Key]>[0];
type Method =
  | 'getCardStats'
  | 'getPackTypeStats'
  | 'getPacks'
  | 'getWalletHistory'
  | 'getPokedex'
  | 'getWalletSummary'
  | 'getPackTypes';
export type CollectiblesApiDataServiceActions =
  | {
      [Key in Method]: {
        type: `${typeof NAME}:${Key}`;
        handler: CollectiblesApiDataService[Key];
      };
    }[Method]
  | DataServiceActions<typeof NAME>;
export type CollectiblesApiDataServiceEvents = DataServiceEvents<typeof NAME>;
export type CollectiblesApiDataServiceMessenger = Messenger<
  typeof NAME,
  CollectiblesApiDataServiceActions,
  CollectiblesApiDataServiceEvents
>;

/** Background-owned API cache. The transport client is injected at initialization. */
export class CollectiblesApiDataService extends BaseDataService<
  typeof NAME,
  CollectiblesApiDataServiceMessenger
> {
  readonly #client: Client;
  readonly #cache: QueryCache;

  constructor(options: {
    messenger: CollectiblesApiDataServiceMessenger;
    client: Client;
  }) {
    const cache = new QueryCache();
    super({
      name: NAME,
      messenger: options.messenger,
      queryClientConfig: {
        queryCache: cache,
        // This background client is not mounted: reads must reach the transport
        // rather than pause waiting for a reconnect it cannot observe.
        defaultOptions: {
          queries: { gcTime: 5 * 60_000, networkMode: 'always' },
        },
      },
      // Surface failed reads to the caller; mutations are never retried here.
      policyOptions: { maxRetries: 0 },
    });
    this.#client = options.client;
    this.#cache = cache;
    options.messenger.registerActionHandler(
      'CollectiblesApiDataService:getPackTypes',
      this.getPackTypes.bind(this),
    );
    options.messenger.registerActionHandler(
      'CollectiblesApiDataService:getCardStats',
      this.getCardStats.bind(this),
    );
    options.messenger.registerActionHandler(
      'CollectiblesApiDataService:getPackTypeStats',
      this.getPackTypeStats.bind(this),
    );
    options.messenger.registerActionHandler(
      'CollectiblesApiDataService:getPacks',
      this.getPacks.bind(this),
    );
    options.messenger.registerActionHandler(
      'CollectiblesApiDataService:getWalletHistory',
      this.getWalletHistory.bind(this),
    );
    options.messenger.registerActionHandler(
      'CollectiblesApiDataService:getPokedex',
      this.getPokedex.bind(this),
    );
    options.messenger.registerActionHandler(
      'CollectiblesApiDataService:getWalletSummary',
      this.getWalletSummary.bind(this),
    );
  }

  async getCardStats(
    scope: string,
    request: Request<'getCardStats'>,
  ): Promise<Result<'getCardStats'>> {
    return await this.fetchQuery({
      queryKey: collectiblesQueries.api('getCardStats', scope, request),
      staleTime: 2000,
      queryFn: async () =>
        this.#client.getCardStats(request) as Promise<
          Json & Result<'getCardStats'>
        >,
    });
  }

  async getPackTypeStats(
    scope: string,
    request: Request<'getPackTypeStats'>,
  ): Promise<Result<'getPackTypeStats'>> {
    return await this.fetchQuery({
      queryKey: collectiblesQueries.api('getPackTypeStats', scope, request),
      staleTime: 2000,
      queryFn: async () =>
        this.#client.getPackTypeStats(request) as Promise<
          Json & Result<'getPackTypeStats'>
        >,
    });
  }

  async getPacks(
    scope: string,
    request: Request<'getPacks'>,
  ): Promise<Result<'getPacks'>> {
    return await this.fetchQuery({
      queryKey: collectiblesQueries.api('getPacks', scope, request),
      staleTime: 10_000,
      queryFn: async () =>
        this.#client.getPacks(request) as Promise<Json & Result<'getPacks'>>,
    });
  }

  async getWalletHistory(
    scope: string,
    request: Omit<Request<'getWalletHistory'>, 'cursor'>,
    cursor?: string,
  ): Promise<Result<'getWalletHistory'>> {
    return await this.fetchInfiniteQuery(
      {
        queryKey: collectiblesQueries.api('getWalletHistory', scope, request),
        staleTime: 10000,
        gcTime: 5 * 60_000,
        maxPages: 10,
        initialPageParam: null as string | null,
        queryFn: async ({ pageParam }) =>
          this.#client.getWalletHistory({
            ...request,
            cursor: pageParam ?? undefined,
          }) as Promise<Json & Result<'getWalletHistory'>>,
        getNextPageParam: (page) => page.nextCursor,
      },
      cursor ?? null,
    );
  }

  async getPokedex(
    scope: string,
    request: Request<'getPokedex'>,
  ): Promise<Result<'getPokedex'>> {
    return await this.fetchQuery({
      queryKey: collectiblesQueries.api('getPokedex', scope, request),
      staleTime: 10000,
      queryFn: async () =>
        this.#client.getPokedex(request) as Promise<
          Json & Result<'getPokedex'>
        >,
    });
  }

  async getWalletSummary(
    scope: string,
    request: Request<'getWalletSummary'>,
  ): Promise<Result<'getWalletSummary'>> {
    return await this.fetchQuery({
      queryKey: collectiblesQueries.api('getWalletSummary', scope, request),
      staleTime: 10000,
      queryFn: async () =>
        this.#client.getWalletSummary(request) as Promise<
          Json & Result<'getWalletSummary'>
        >,
    });
  }

  async getPackTypes(
    scope: string,
    request: PackCatalogueRequest,
  ): Promise<Result<'getPackTypes'>> {
    const normalized = normalizePackCatalogueRequest(request);
    return await this.fetchQuery({
      queryKey: collectiblesQueries.api('getPackTypes', scope, normalized),
      staleTime: 0,
      gcTime: 0,
      queryFn: async () =>
        this.#client.getPackTypes(normalized) as Promise<
          Json & Result<'getPackTypes'>
        >,
    });
  }

  /** Clear server data when the wallet is reset; nothing is persisted. */
  clearCache(): void {
    this.#cache.clear();
  }
}
