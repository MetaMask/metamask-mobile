import {
  BaseDataService,
  createServicePolicy,
  handleWhen,
  type DataServiceActions,
  type DataServiceEvents,
  type QueryKey,
  type ServicePolicy,
} from '@metamask/base-data-service';
import type { Messenger } from '@metamask/messenger';
import type { Json } from '@metamask/utils';
import { is, literal, number, type as struct } from '@metamask/superstruct';
import type { StorageService } from '@metamask/storage-service';
import {
  hashKey,
  partialMatchKey,
  onlineManager,
  QueryCache,
  type InvalidateOptions,
  type InvalidateQueryFilters,
} from '@tanstack/query-core';
import Logger from '../../../../../util/Logger';
import {
  COLLECTIBLES_API_SCOPE,
  type CollectiblesApiScope,
} from '../clients/collectiblesApiScope';
import {
  type CollectiblesApiClient,
  type PackCatalogue,
  type PackCatalogueRequest,
  type CollectiblesListFilters,
  type PageRequest,
  type Page,
} from '../clients/CollectiblesApi.types';
import { collectiblesQueryKeys } from './collectiblesQueryKeys';
import {
  walletCardSnapshotStruct,
  type ApiCard,
  type WalletCards,
  type WalletCardBalance,
} from '../clients/CollectiblesApiCard.schema';
import {
  createPackPartnerError,
  toPackPartnerError,
} from '../../providers/pack-partner/services/errors';
type BuybackOffer = NonNullable<ApiCard['buyback']>;
import { createLimiter } from '../../utils/async';
import {
  getNextPackTypeCardsCursor,
  collectiblesQueryPolicies,
} from './collectiblesQueryPolicies';

// Keep existing complete snapshots readable after the service consolidation.
const LEGACY_STORAGE_NAMESPACE = 'PackPartnerDataService';

// Persist only complete ownership responses, not catalogue entries, offers or
// operations. Validate stored versions only when restoring a local snapshot.
const CollectionSnapshotStruct = struct({
  version: literal(2),
  updatedAt: number(),
  collection: walletCardSnapshotStruct,
});
const ownedCardsStorageKey = (
  apiScope: CollectiblesApiScope,
  address: string,
): string => `ownedCards:${apiScope}:${address}`;

/**
 * How long a read's circuit stays open after repeated retryable failures. Short,
 * so a brief API outage never blocks a screen for long.
 */
const CIRCUIT_BREAK_DURATION = 30_000;

/** Bound on the remembered read keys that invalidation refreshes. */
const MAX_READ_KEYS = 128;

/**
 * Whether a read key matches invalidation filters, with the key matching
 * TanStack uses: keyless filters match everything, exact filters compare
 * hashes, otherwise the key must extend the filter key.
 *
 * @param queryKey - Key of a read.
 * @param filters - Invalidation filters.
 * @returns True when the read must be refreshed.
 */
const matchesReadFilters = (
  queryKey: QueryKey,
  filters?: InvalidateQueryFilters<QueryKey>,
): boolean => {
  const filterKey = filters?.queryKey;
  if (!filterKey) {
    return true;
  }
  if (filters.exact) {
    return hashKey(queryKey) === hashKey(filterKey);
  }
  return partialMatchKey(queryKey, filterKey);
};

/**
 * Whether a read error is safe to retry: network failures, timeouts, rate
 * limits and 5xx responses, normalized as `PackPartnerError`.
 *
 * @param error - Error thrown by the HTTP client.
 * @returns True for retryable errors.
 */
const isRetryableRead = (error: unknown): boolean =>
  !(error instanceof Error && error.name === 'AbortError') &&
  toPackPartnerError(error).retryable;

const NAME = 'CollectiblesApiDataService';
type Client = CollectiblesApiClient;
type Result<Key extends Exclude<keyof Client, 'signingEnabled'>> = Awaited<
  ReturnType<Client[Key]>
>;
type Request<Key extends Exclude<keyof Client, 'signingEnabled'>> = Parameters<
  Client[Key]
>[0];
type Method =
  | 'getPackCategories'
  | 'getCardStats'
  | 'getPack'
  | 'getWalletStats'
  | 'getWalletLeaderboard'
  | 'getPackTypeStats'
  | 'getPacks'
  | 'getWalletPacks'
  | 'getWalletsPokedex'
  | 'getWalletsStats'
  | 'getPackTypes'
  | 'getPackTypeCards'
  | 'getWalletCards'
  | 'getWalletCardsBalance'
  | 'getCard'
  | 'getBuybackOffer';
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

export interface CollectiblesApiDataServiceOptions {
  messenger: CollectiblesApiDataServiceMessenger;
  client: CollectiblesApiClient;
  storage: Pick<StorageService, 'getItem' | 'setItem' | 'clear'>;
  now?: () => number;
}
/**
 * Owns all Collectibles API reads, TanStack caching and complete offline holdings.
 * Commands call the same HTTP client directly from PackPartnerProvider: signing,
 * submission and recovery must never inherit these read retry/cache policies.
 * The openings hook owns only polling and its bounded presentation queue.
 */
export class CollectiblesApiDataService extends BaseDataService<
  typeof NAME,
  CollectiblesApiDataServiceMessenger
> {
  readonly #client: CollectiblesApiClient;
  readonly #storage: CollectiblesApiDataServiceOptions['storage'];
  readonly #now: () => number;
  readonly #queryCache: QueryCache;
  readonly #inventoryPolicy: ServicePolicy;
  readonly #ownedCardsPolicy: ServicePolicy;
  readonly #buybackPolicy: ServicePolicy;
  /** The API returns offers per card; bound concurrent reads until it supports batching. */
  readonly #offerSlots = createLimiter(4);
  /**
   * Keys of the reads served recently, most recent last. Invalidation refreshes
   * from this list, not from the cache, so a read a screen still shows is
   * refreshed even after its background entry was collected.
   */
  readonly #readKeys = new Map<string, QueryKey>();
  #cacheGeneration = 0;
  // Serialize disk writes and reset so an earlier write cannot resurrect a wallet.
  #storageWrites: Promise<void> = Promise.resolve();

  constructor({
    messenger,
    client,
    storage,
    now = Date.now,
  }: CollectiblesApiDataServiceOptions) {
    const queryCache = new QueryCache();
    super({
      name: NAME,
      messenger,
      queryClientConfig: {
        queryCache,
        // The background client is never mounted, so a fetch paused while
        // offline would never resume. Offline requests fail fast instead and
        // the read policies retry them; the UI gates reads on connectivity.
        defaultOptions: {
          queries: { gcTime: 5 * 60_000, networkMode: 'always' },
        },
      },
      // Inert pass-through policy. Retries and circuit breaking live in the
      // per-read policies below, so one failing endpoint cannot open the
      // circuit for the others.
      policyOptions: {
        maxRetries: 0,
        maxConsecutiveFailures: Number.MAX_SAFE_INTEGER,
        retryFilterPolicy: handleWhen(isRetryableRead),
        isServiceFailure: isRetryableRead,
      },
    });
    this.#client = client;
    this.#storage = storage;
    this.#now = now;
    this.#queryCache = queryCache;
    this.#inventoryPolicy = this.#createReadPolicy();
    this.#ownedCardsPolicy = this.#createReadPolicy();
    this.#buybackPolicy = this.#createReadPolicy();
    messenger.registerActionHandler(
      'CollectiblesApiDataService:getPackCategories',
      this.getPackCategories.bind(this),
    );
    messenger.registerActionHandler(
      'CollectiblesApiDataService:getCardStats',
      this.getCardStats.bind(this),
    );
    messenger.registerActionHandler(
      'CollectiblesApiDataService:getPack',
      this.getPack.bind(this),
    );
    messenger.registerActionHandler(
      'CollectiblesApiDataService:getWalletStats',
      this.getWalletStats.bind(this),
    );
    messenger.registerActionHandler(
      'CollectiblesApiDataService:getWalletLeaderboard',
      this.getWalletLeaderboard.bind(this),
    );

    messenger.registerActionHandler(
      'CollectiblesApiDataService:getWalletCardsBalance',
      this.getWalletCardsBalance.bind(this),
    );
    messenger.registerActionHandler(
      'CollectiblesApiDataService:getCard',
      this.getCard.bind(this),
    );
    messenger.registerActionHandler(
      `${NAME}:getPackTypeCards`,
      this.getPackTypeCards.bind(this),
    );
    messenger.registerActionHandler(
      `${NAME}:getWalletCards`,
      this.getWalletCards.bind(this),
    );
    messenger.registerActionHandler(
      `${NAME}:getBuybackOffer`,
      this.getBuybackOffer.bind(this),
    );
    messenger.registerActionHandler(
      'CollectiblesApiDataService:getPackTypes',
      this.getPackTypes.bind(this),
    );
    messenger.registerActionHandler(
      'CollectiblesApiDataService:getPackTypeStats',
      this.getPackTypeStats.bind(this),
    );
    messenger.registerActionHandler(
      'CollectiblesApiDataService:getPacks',
      this.getPacks.bind(this),
    );
    messenger.registerActionHandler(
      'CollectiblesApiDataService:getWalletPacks',
      this.getWalletPacks.bind(this),
    );
    messenger.registerActionHandler(
      'CollectiblesApiDataService:getWalletsPokedex',
      this.getWalletsPokedex.bind(this),
    );
    messenger.registerActionHandler(
      'CollectiblesApiDataService:getWalletsStats',
      this.getWalletsStats.bind(this),
    );
  }

  async getPackCategories(
    scope: string,
    request: undefined = undefined,
  ): Promise<Result<'getPackCategories'>> {
    const queryKey = collectiblesQueryKeys.api(
      'getPackCategories',
      scope,
      request,
    );
    this.#rememberRead(queryKey);
    return this.fetchQuery({
      queryKey,
      staleTime: 10_000,
      queryFn: async () =>
        this.#client.getPackCategories() as Promise<
          Json & Result<'getPackCategories'>
        >,
    });
  }

  async getCardStats(
    scope: string,
    request: Request<'getCardStats'>,
  ): Promise<Result<'getCardStats'>> {
    const queryKey = collectiblesQueryKeys.api('getCardStats', scope, request);
    this.#rememberRead(queryKey);
    return this.fetchQuery({
      queryKey,
      staleTime: 10_000,
      queryFn: async () =>
        this.#client.getCardStats(request) as Promise<
          Json & Result<'getCardStats'>
        >,
    });
  }

  async getPack(
    scope: string,
    request: Request<'getPack'>,
  ): Promise<Result<'getPack'>> {
    const queryKey = collectiblesQueryKeys.api('getPack', scope, request);
    this.#rememberRead(queryKey);
    return this.fetchQuery({
      queryKey,
      staleTime: 10_000,
      queryFn: async () =>
        this.#client.getPack(request) as Promise<Json & Result<'getPack'>>,
    });
  }

  async getWalletStats(
    scope: string,
    request: Request<'getWalletStats'>,
  ): Promise<Result<'getWalletStats'>> {
    const queryKey = collectiblesQueryKeys.api(
      'getWalletStats',
      scope,
      request,
    );
    this.#rememberRead(queryKey);
    return this.fetchQuery({
      queryKey,
      staleTime: 10_000,
      queryFn: async () =>
        this.#client.getWalletStats(request) as Promise<
          Json & Result<'getWalletStats'>
        >,
    });
  }

  async getWalletLeaderboard(
    scope: string,
    request: Request<'getWalletLeaderboard'>,
  ): Promise<Result<'getWalletLeaderboard'>> {
    const queryKey = collectiblesQueryKeys.api(
      'getWalletLeaderboard',
      scope,
      request,
    );
    this.#rememberRead(queryKey);
    return this.fetchQuery({
      queryKey,
      staleTime: 10_000,
      queryFn: async () =>
        this.#client.getWalletLeaderboard(request) as Promise<
          Json & Result<'getWalletLeaderboard'>
        >,
    });
  }

  async getPackTypeStats(
    scope: string,
    request: Request<'getPackTypeStats'>,
  ): Promise<Result<'getPackTypeStats'>> {
    this.#rememberRead(
      collectiblesQueryKeys.api('getPackTypeStats', scope, request),
    );
    return await this.fetchQuery({
      queryKey: collectiblesQueryKeys.api('getPackTypeStats', scope, request),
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
    this.#rememberRead(collectiblesQueryKeys.api('getPacks', scope, request));
    return await this.fetchQuery({
      queryKey: collectiblesQueryKeys.api('getPacks', scope, request),
      staleTime: 0,
      queryFn: async () =>
        this.#client.getPacks(request) as Promise<Json & Result<'getPacks'>>,
    });
  }

  async getWalletPacks(
    scope: string,
    request: Request<'getWalletPacks'>,
    cursor?: string,
  ): Promise<Result<'getWalletPacks'>> {
    this.#rememberRead(
      collectiblesQueryKeys.api('getWalletPacks', scope, request),
    );
    return await this.fetchInfiniteQuery(
      {
        queryKey: collectiblesQueryKeys.api('getWalletPacks', scope, request),
        staleTime: 10000,
        gcTime: 5 * 60_000,
        maxPages: 10,
        initialPageParam: request.cursor ?? null,
        queryFn: async ({ pageParam }) =>
          this.#client.getWalletPacks({
            ...request,
            cursor: pageParam ?? undefined,
          }) as Promise<Json & Result<'getWalletPacks'>>,
        getNextPageParam: (page) => page.nextCursor,
      },
      cursor ?? request.cursor ?? null,
    );
  }

  async getWalletsPokedex(
    scope: string,
    request: Request<'getWalletsPokedex'>,
  ): Promise<Result<'getWalletsPokedex'>> {
    this.#rememberRead(
      collectiblesQueryKeys.api('getWalletsPokedex', scope, request),
    );
    return await this.fetchQuery({
      queryKey: collectiblesQueryKeys.api('getWalletsPokedex', scope, request),
      staleTime: 10000,
      queryFn: async () =>
        this.#client.getWalletsPokedex(request) as Promise<
          Json & Result<'getWalletsPokedex'>
        >,
    });
  }

  async getWalletsStats(
    scope: string,
    request: Request<'getWalletsStats'>,
  ): Promise<Result<'getWalletsStats'>> {
    this.#rememberRead(
      collectiblesQueryKeys.api('getWalletsStats', scope, request),
    );
    return await this.fetchQuery({
      queryKey: collectiblesQueryKeys.api('getWalletsStats', scope, request),
      staleTime: 10000,
      queryFn: async () =>
        this.#client.getWalletsStats(request) as Promise<
          Json & Result<'getWalletsStats'>
        >,
    });
  }

  async getPackTypes(
    scope: string,
    request: PackCatalogueRequest,
  ): Promise<PackCatalogue> {
    this.#rememberRead(
      collectiblesQueryKeys.api('getPackTypes', scope, request),
    );
    return await this.fetchQuery({
      queryKey: collectiblesQueryKeys.api('getPackTypes', scope, request),
      staleTime: 0,
      gcTime: 0,
      queryFn: async () =>
        (await this.#client.getPackTypes(request)) as Json & PackCatalogue,
    });
  }

  #createReadPolicy(): ServicePolicy {
    return createServicePolicy({
      maxRetries: 2,
      circuitBreakDuration: CIRCUIT_BREAK_DURATION,
      retryFilterPolicy: handleWhen(isRetryableRead),
      isServiceFailure: isRetryableRead,
    });
  }

  /**
   * One page of a pack's live pool. Public data, never holdings.
   *
   * @param apiScope - Collectibles API instance used for this read.
   * @param packType - API pack type ID.
   * @param cursor - Cursor of the page, undefined for the first page.
   * @returns The page.
   */
  async getPackTypeCards(
    apiScope: CollectiblesApiScope,
    packType: string,
    pagination: PageRequest = {},
    cursor?: string,
  ): Promise<Page<ApiCard>> {
    this.#assertApiScope(apiScope);
    const descriptor = collectiblesQueryPolicies.getPackTypeCards(
      apiScope,
      packType,
      pagination,
    );
    this.#rememberRead(descriptor.queryKey);
    return await this.fetchInfiniteQuery(
      {
        queryKey: descriptor.queryKey,
        staleTime: descriptor.staleTime,
        initialPageParam: pagination.cursor ?? null,
        queryFn: async ({ pageParam }) =>
          await this.#inventoryPolicy.execute(
            async () =>
              await this.#client.getPackTypeCards(
                packType,
                pageParam ?? undefined,
                pagination.limit,
              ),
          ),
        getNextPageParam: getNextPackTypeCardsCursor,
      },
      cursor ?? pagination.cursor ?? null,
    );
  }

  /**
   * The complete collection returned by Collectibles API. Persist it unchanged
   * for offline display; current buyback offers remain independent reads.
   *
   * @param apiScope - Collectibles API instance used for this read.
   * @param address - Solana address of the wallet.
   * @returns The owned cards.
   */
  async getWalletCards(
    apiScope: CollectiblesApiScope,
    address: string,
    filters?: CollectiblesListFilters,
  ): Promise<WalletCards> {
    this.#assertApiScope(apiScope);
    if (filters?.text || filters?.category) {
      const queryKey = [
        'CollectiblesApiDataService:getWalletCards',
        apiScope,
        address,
        { ...filters },
      ] as const;
      this.#rememberRead(queryKey);
      return this.fetchQuery({
        queryKey,
        staleTime: 30_000,
        queryFn: async ({ signal }) =>
          this.#client.getWalletCards(address, signal, filters),
      });
    }
    const generation = this.#cacheGeneration;
    const descriptor = collectiblesQueryPolicies.getWalletCards(
      apiScope,
      address,
    );
    const storageKey = ownedCardsStorageKey(apiScope, address);
    this.#rememberRead(descriptor.queryKey);
    let query = this.#queryCache.find({
      queryKey: descriptor.queryKey,
      exact: true,
    });

    if (query?.state.data === undefined) {
      await this.#restoreOwnedCardsSnapshot(
        descriptor.queryKey,
        storageKey,
        generation,
      );
      query = this.#queryCache.find({
        queryKey: descriptor.queryKey,
        exact: true,
      });
    }
    if (generation !== this.#cacheGeneration) {
      throw createPackPartnerError({ code: 'NETWORK_ERROR' });
    }
    if (!onlineManager.isOnline()) {
      if (query?.state.data !== undefined) {
        await super.invalidateQueries({
          queryKey: descriptor.queryKey,
          exact: true,
          refetchType: 'none',
        });
        return query.state.data as WalletCards;
      }
      throw createPackPartnerError({ code: 'NETWORK_ERROR' });
    }
    return this.fetchQuery({
      queryKey: descriptor.queryKey,
      staleTime: descriptor.staleTime,
      // The disk snapshot survives normal query garbage collection.
      queryFn: async ({ signal }) => {
        const collection = await this.#ownedCardsPolicy.execute(async () =>
          this.#client.getWalletCards(address, signal),
        );
        signal.throwIfAborted?.();
        if (generation !== this.#cacheGeneration)
          throw createPackPartnerError({ code: 'NETWORK_ERROR' });
        const snapshot = {
          version: 2,
          updatedAt: this.#now(),
          collection,
        };
        this.#storageWrites = this.#storageWrites
          .then(async () => {
            if (generation === this.#cacheGeneration) {
              await this.#storage.setItem(this.name, storageKey, snapshot);
            }
          })
          .catch(() => {
            Logger.error(
              new Error('Owned collection snapshot write failed'),
              'Collectibles: collection persistence',
            );
          });
        return collection;
      },
    });
  }

  async #readSnapshot(storageKey: string) {
    const stored = await this.#storage.getItem(this.name, storageKey);
    if (stored.result !== undefined && stored.result !== null) return stored;
    return this.#storage.getItem(LEGACY_STORAGE_NAMESPACE, storageKey);
  }

  /** Restore a cold collection before the online refresh, including after an offline restart. */
  async #restoreOwnedCardsSnapshot(
    queryKey: QueryKey,
    storageKey: string,
    generation: number,
  ): Promise<void> {
    try {
      await this.#storageWrites;
      const { result } = await this.#readSnapshot(storageKey);
      const current = is(result, CollectionSnapshotStruct);
      if (
        generation !== this.#cacheGeneration ||
        !current ||
        !Number.isFinite(result.updatedAt) ||
        result.updatedAt <= 0
      ) {
        return;
      }

      const filters = { queryKey, exact: true };
      const existing = this.#queryCache.find(filters);
      if (existing?.state.data !== undefined) return;

      const cards = result.collection;
      if (existing) {
        // A concurrent online refresh may already be in flight.
        existing.setData(cards, { updatedAt: result.updatedAt, manual: true });
      } else {
        await this.fetchQuery<Json & WalletCards>({
          queryKey,
          initialData: cards,
          initialDataUpdatedAt: result.updatedAt,
          staleTime: Infinity,
          queryFn: () => {
            throw new Error('Snapshot restoration must not fetch');
          },
        });
      }
      // Always revalidate restored data, including after a device clock change.
      await super.invalidateQueries({ ...filters, refetchType: 'none' });
    } catch {
      // A missing/unreadable snapshot must never prevent an online read.
    }
  }

  async getCard(
    apiScope: CollectiblesApiScope,
    cardId: string,
    includeOffer?: boolean,
  ): Promise<ApiCard> {
    this.#assertApiScope(apiScope);
    const queryKey = [
      'CollectiblesApiDataService:getCard',
      apiScope,
      cardId,
      includeOffer ?? false,
    ] as const;
    this.#rememberRead(queryKey);
    return this.fetchQuery({
      queryKey,
      staleTime: 30_000,
      queryFn: async () => this.#client.getCard(cardId, includeOffer),
    });
  }

  /** Online portfolio reads need only the total. Offline reads reuse the last complete wallet snapshot. */
  async getWalletCardsBalance(
    apiScope: CollectiblesApiScope,
    address: string,
  ): Promise<WalletCardBalance> {
    this.#assertApiScope(apiScope);
    const queryKey = [
      'CollectiblesApiDataService:getWalletCardsBalance',
      apiScope,
      address,
    ] as const;
    this.#rememberRead(queryKey);
    return this.fetchQuery({
      queryKey,
      staleTime: 30_000,
      queryFn: async () => {
        if (onlineManager.isOnline())
          return this.#client.getWalletCardsBalance(address);
        await this.#storageWrites;
        const snapshot = await this.#readSnapshot(
          ownedCardsStorageKey(apiScope, address),
        );
        if (is(snapshot.result, CollectionSnapshotStruct))
          return {
            totalInsuredValue: snapshot.result.collection.totalInsuredValue,
            asOf: snapshot.result.collection.asOf,
          };
        throw createPackPartnerError({ code: 'NETWORK_ERROR' });
      },
    });
  }

  /**
   * PackPartner's current buyback offer for a card. It does not prove
   * ownership, and is not the amount a sale signs: the sale re-checks the
   * offer and the refund of the buyback transaction itself.
   *
   * @param apiScope - Collectibles API instance used for this read.
   * @param cardId - Public card identifier returned by the API.
   * @returns The offer.
   */
  async getBuybackOffer(
    apiScope: CollectiblesApiScope,
    cardId: string,
  ): Promise<BuybackOffer> {
    this.#assertApiScope(apiScope);
    const descriptor = collectiblesQueryPolicies.getBuybackOffer(
      apiScope,
      cardId,
    );
    this.#rememberRead(descriptor.queryKey);
    return await this.fetchQuery({
      queryKey: descriptor.queryKey,
      staleTime: descriptor.staleTime,
      queryFn: async () =>
        await this.#offerSlots(async () => {
          const card = await this.#buybackPolicy.execute(async () =>
            this.#client.getCard(cardId, true),
          );
          return card.buyback ?? { status: 'unknown' };
        }),
    });
  }

  /**
   * Refreshes the reads named by `filters` and republishes them. The base
   * implementation only marks entries stale: this cache is never observed, so
   * its refetch-on-invalidate is inert and the `cacheUpdated` events the UI
   * query client hydrates from would keep the old data.
   *
   * Every recently served read whose key matches is re-read through the
   * action its key names (the react-data-query contract: `[action,
   * ...arguments]`), which republishes it with a newer `dataUpdatedAt`, even
   * when its background entry was already collected. A read in flight began
   * before the change: the refresh would join it, so it is read once more
   * after it settles.
   *
   * @param filters - Optional filter for selecting specific reads.
   * @param options - Additional optional options for query invalidations.
   */
  async invalidateQueries(
    filters?: InvalidateQueryFilters<QueryKey>,
    options?: InvalidateOptions,
  ): Promise<void> {
    // Explicit TanStack filters describe the background cache itself. In
    // particular, a caller can invalidate without starting a network request.
    if (
      filters?.refetchType ||
      filters?.type ||
      filters?.predicate ||
      filters?.fetchStatus ||
      filters?.stale !== undefined
    ) {
      return super.invalidateQueries(filters, options);
    }
    const generation = this.#cacheGeneration;
    const keys = [...this.#readKeys.values()].filter((queryKey) =>
      matchesReadFilters(queryKey, filters),
    );
    // A completed opening or sale targets one wallet. Its screen can still
    // be mounted after both this history and the background cache evicted it.
    const target = filters?.queryKey;
    if (
      keys.length === 0 &&
      target?.length === 3 &&
      target[0] === `${NAME}:getWalletCards` &&
      target[1] === COLLECTIBLES_API_SCOPE &&
      typeof target[2] === 'string' &&
      target[2]
    ) {
      keys.push(target);
    }
    const inFlight = new Set(
      keys
        .filter(
          (queryKey) =>
            this.#queryCache.find({ queryKey, exact: true })?.state
              .fetchStatus === 'fetching',
        )
        .map((queryKey) => hashKey(queryKey)),
    );
    await super.invalidateQueries({ ...filters, refetchType: 'none' }, options);
    // A wallet reset must discard this refresh as well as the cached entries.
    if (generation !== this.#cacheGeneration) {
      return;
    }
    // A failed refresh keeps the prior data and must not fail the caller: the
    // read stays stale only until its next fetch.
    await Promise.all(
      keys.map(async (queryKey) => {
        try {
          await this.#reread(queryKey);
          if (
            generation === this.#cacheGeneration &&
            inFlight.has(hashKey(queryKey))
          ) {
            await super.invalidateQueries({
              queryKey,
              exact: true,
              refetchType: 'none',
            });
            if (generation === this.#cacheGeneration) {
              await this.#reread(queryKey);
            }
          }
        } catch (error) {
          Logger.error(
            toPackPartnerError(error),
            'Collectibles: failed to refresh a PackPartner read on invalidation',
          );
        }
      }),
    );
  }

  /**
   * Drops every cached read when the wallet resets. Entries are removed, not
   * invalidated: a stale entry would republish the previous wallet's data.
   *
   * @returns Completion of pending snapshot writes and namespace deletion.
   */
  async clearCache(): Promise<void> {
    this.#cacheGeneration += 1;
    this.#queryCache.clear();
    this.#readKeys.clear();
    const reset = this.#storageWrites.then(async () => {
      await this.#storage.clear(this.name);
      await this.#storage.clear(LEGACY_STORAGE_NAMESPACE);
    });
    this.#storageWrites = reset.catch(() => undefined);
    await reset;
  }

  /**
   * Remembers a served read for invalidation, as the most recent one, and
   * forgets the least recently served read past the bound.
   *
   * @param queryKey - Key of the read.
   */
  #rememberRead(queryKey: QueryKey): void {
    const hash = hashKey(queryKey);
    this.#readKeys.delete(hash);
    this.#readKeys.set(hash, queryKey);
    if (this.#readKeys.size > MAX_READ_KEYS) {
      const oldest = this.#readKeys.keys().next();
      if (!oldest.done) {
        this.#readKeys.delete(oldest.value);
      }
    }
  }

  /**
   * Reads a cached entry again through the action its key names.
   *
   * @param queryKey - Key of the entry: the action, then its arguments.
   * @returns The read, or nothing for a key of no known read.
   */
  #reread(queryKey: QueryKey): Promise<unknown> | undefined {
    const [action, apiScope, argument] = queryKey as readonly [
      string,
      CollectiblesApiScope,
      string | undefined,
    ];
    // The descriptor owns the argument type; QueryKey intentionally erases it to Json.
    const request: unknown = queryKey[2];
    switch (action) {
      case `${NAME}:getPackCategories`:
        return this.getPackCategories(
          apiScope,
          request as Request<'getPackCategories'>,
        );
      case `${NAME}:getCardStats`:
        return this.getCardStats(apiScope, request as Request<'getCardStats'>);
      case `${NAME}:getPack`:
        return this.getPack(apiScope, request as Request<'getPack'>);
      case `${NAME}:getWalletStats`:
        return this.getWalletStats(
          apiScope,
          request as Request<'getWalletStats'>,
        );
      case `${NAME}:getWalletLeaderboard`:
        return this.getWalletLeaderboard(
          apiScope,
          request as Request<'getWalletLeaderboard'>,
        );

      case 'CollectiblesApiDataService:getWalletCardsBalance':
        return this.getWalletCardsBalance(apiScope, argument ?? '');
      case `${NAME}:getPackTypeCards`:
        return this.getPackTypeCards(
          apiScope,
          argument ?? '',
          queryKey[3] as PageRequest | undefined,
        );
      case `${NAME}:getWalletCards`:
        return this.getWalletCards(
          apiScope,
          argument ?? '',
          queryKey[3] as CollectiblesListFilters | undefined,
        );
      case `${NAME}:getBuybackOffer`:
        return this.getBuybackOffer(apiScope, argument ?? '');
      case `${NAME}:getCard`:
        return this.getCard(
          apiScope,
          argument ?? '',
          queryKey[3] as boolean | undefined,
        );
      case `${NAME}:getPackTypeStats`:
        return this.getPackTypeStats(
          apiScope,
          request as Request<'getPackTypeStats'>,
        );
      case `${NAME}:getPacks`:
        return this.getPacks(apiScope, request as Request<'getPacks'>);
      case `${NAME}:getWalletPacks`:
        return this.getWalletPacks(
          apiScope,
          request as Request<'getWalletPacks'>,
        );
      case `${NAME}:getWalletsPokedex`:
        return this.getWalletsPokedex(
          apiScope,
          request as Request<'getWalletsPokedex'>,
        );
      case `${NAME}:getWalletsStats`:
        return this.getWalletsStats(
          apiScope,
          request as Request<'getWalletsStats'>,
        );
      case `${NAME}:getPackTypes`:
        return this.getPackTypes(apiScope, request as Request<'getPackTypes'>);
      default:
        return undefined;
    }
  }

  #assertApiScope(apiScope: CollectiblesApiScope): void {
    if (apiScope !== COLLECTIBLES_API_SCOPE) {
      throw new Error('Collectibles API scope mismatch.');
    }
  }
}
