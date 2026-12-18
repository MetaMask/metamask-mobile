import type { AuthenticationController } from '@metamask/profile-sync-controller';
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
import { HttpError } from '@metamask/controller-utils';
import type { Json } from '@metamask/type-utils';
import { is, literal, number, type as struct } from '@metamask/superstruct';
import type { StorageService } from '@metamask/storage-service';
import {
  hashKey,
  partialMatchKey,
  onlineManager,
  QueryCache,
  type QueryFunctionContext,
  type InvalidateOptions,
  type InvalidateQueryFilters,
} from '@tanstack/query-core';
import Logger from '#app/util/Logger';
import {
  COLLECTIBLES_API_SCOPE,
  type CollectiblesApiScope,
} from '#app/features/Collectibles/services/clients/collectiblesApiScope';
import {
  type CollectiblesApiClient,
  type PackCatalogue,
  type PackCatalogueRequest,
  type Page,
} from '#app/features/Collectibles/services/clients/CollectiblesApi.types';
import {
  buybackOfferQuery,
  cardQuery,
  cardStatsQuery,
  openedPacksQuery,
  packCategoriesQuery,
  packQuery,
  packTypeCardsQuery,
  packTypeEpicIntervalsQuery,
  packTypeQuery,
  packTypeStatsQuery,
  packTypesQuery,
  walletCardsBalanceQuery,
  walletCardsQuery,
  walletLeaderboardQuery,
  walletPacksQuery,
  walletsPokedexQuery,
  walletsStatsQuery,
  walletStatsQuery,
  type CardRequest,
  type PackTypeCardsRequest,
  type WalletCardsRequest,
} from '#app/features/Collectibles/services/data-services/collectiblesQueryKeys';
import {
  walletCardSnapshotStruct,
  type ApiCard,
  type WalletCards,
  type WalletCardBalance,
} from '#app/features/Collectibles/services/clients/CollectiblesApiCard.schema';
import {
  createPackPartnerError,
  PackPartnerReadCancelledError,
  toPackPartnerError,
} from '#app/features/Collectibles/providers/pack-partner/services/errors';
type BuybackOffer = NonNullable<ApiCard['buyback']>;
import { createLimiter } from '#app/features/Collectibles/utils/async';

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
 * limits and server errors. User cancellation is terminal.
 *
 * @param error - Error thrown by the HTTP client.
 * @returns True for retryable errors.
 */
const isRetryableRead = (error: unknown): boolean => {
  if (error instanceof HttpError) {
    const { httpStatus } = error;
    return httpStatus === 408 || httpStatus === 429 || httpStatus >= 500;
  }
  return (
    !(error instanceof Error && error.name === 'AbortError') &&
    toPackPartnerError(error).retryable
  );
};

const NAME = 'CollectiblesApiDataService';
const defaultReadFreshnessMs = 10_000;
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
  | 'getPackType'
  | 'getPackTypeStats'
  | 'getPackTypeEpicIntervals'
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
  | CollectiblesApiDataServiceActions
  | AuthenticationController.AuthenticationControllerGetBearerTokenAction,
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
  readonly #readPolicies = new Map<Method, ServicePolicy>();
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
          queries: {
            networkMode: 'always',
            gcTime: 5 * 60_000,
          },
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
      'CollectiblesApiDataService:getPackType',
      this.getPackType.bind(this),
    );
    messenger.registerActionHandler(
      'CollectiblesApiDataService:getPackTypeStats',
      this.getPackTypeStats.bind(this),
    );
    messenger.registerActionHandler(
      'CollectiblesApiDataService:getPackTypeEpicIntervals',
      this.getPackTypeEpicIntervals.bind(this),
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
    return this.#fetchApiRead(
      'getPackCategories',
      packCategoriesQuery().queryKey,
      async () => this.#client.getPackCategories(),
      { staleTime: defaultReadFreshnessMs },
    );
  }

  async getCardStats(
    scope: string,
    request: Request<'getCardStats'>,
  ): Promise<Result<'getCardStats'>> {
    return this.#fetchApiRead(
      'getCardStats',
      cardStatsQuery(request).queryKey,
      async () => this.#client.getCardStats(request),
      { staleTime: defaultReadFreshnessMs },
    );
  }

  async getPack(
    scope: string,
    request: Request<'getPack'>,
  ): Promise<Result<'getPack'>> {
    return this.#fetchApiRead(
      'getPack',
      packQuery(request).queryKey,
      async () => this.#client.getPack(request),
      { staleTime: defaultReadFreshnessMs },
    );
  }

  async getWalletStats(
    scope: string,
    request: Request<'getWalletStats'>,
  ): Promise<Result<'getWalletStats'>> {
    return this.#fetchApiRead(
      'getWalletStats',
      walletStatsQuery(request).queryKey,
      async () => this.#client.getWalletStats(request),
      { staleTime: defaultReadFreshnessMs },
    );
  }

  async getWalletLeaderboard(
    scope: string,
    request: Request<'getWalletLeaderboard'>,
  ): Promise<Result<'getWalletLeaderboard'>> {
    return this.#fetchApiRead(
      'getWalletLeaderboard',
      walletLeaderboardQuery(request).queryKey,
      async () => this.#client.getWalletLeaderboard(request),
      { staleTime: defaultReadFreshnessMs },
    );
  }

  async getPackType(
    scope: string,
    request: Request<'getPackType'>,
  ): Promise<Result<'getPackType'>> {
    return this.#fetchApiRead(
      'getPackType',
      packTypeQuery(request.packType).queryKey,
      async () => this.#client.getPackType(request),
      { staleTime: 5 * 60_000 },
    );
  }

  async getPackTypeStats(
    scope: string,
    request: Request<'getPackTypeStats'>,
  ): Promise<Result<'getPackTypeStats'>> {
    return this.#fetchApiRead(
      'getPackTypeStats',
      packTypeStatsQuery(request).queryKey,
      async () => this.#client.getPackTypeStats(request),
      { staleTime: 2_000 },
    );
  }

  /** Read the persisted API aggregate; share stats freshness without persisting it locally. */
  async getPackTypeEpicIntervals(
    scope: string,
    request: Request<'getPackTypeEpicIntervals'>,
  ): Promise<Result<'getPackTypeEpicIntervals'>> {
    return this.#fetchApiRead(
      'getPackTypeEpicIntervals',
      packTypeEpicIntervalsQuery(request).queryKey,
      async () => this.#client.getPackTypeEpicIntervals(request),
      { staleTime: 2_000 },
    );
  }

  async getPacks(
    scope: string,
    request: Request<'getPacks'>,
  ): Promise<Result<'getPacks'>> {
    return this.#fetchApiRead(
      'getPacks',
      openedPacksQuery(request).queryKey,
      async () => this.#client.getPacks(request),
      { staleTime: 0 },
    );
  }

  async getWalletPacks(
    scope: string,
    request: Request<'getWalletPacks'>,
    cursor?: string,
  ): Promise<Result<'getWalletPacks'>> {
    const { queryKey, initialPageParam } = walletPacksQuery(request);
    this.#rememberRead(queryKey);
    return await this.fetchInfiniteQuery(
      {
        queryKey,
        staleTime: 10000,
        gcTime: 5 * 60_000,
        maxPages: 10,
        initialPageParam,
        queryFn: async ({ pageParam, signal }) =>
          this.#read('getWalletPacks', signal, async () =>
            this.#client.getWalletPacks({
              ...request,
              cursor: pageParam ?? undefined,
            }),
          ) as Promise<Json & Result<'getWalletPacks'>>,
        getNextPageParam: (page) => page.nextCursor,
      },
      cursor ?? request.cursor ?? null,
    );
  }

  async getWalletsPokedex(
    scope: string,
    request: Request<'getWalletsPokedex'>,
  ): Promise<Result<'getWalletsPokedex'>> {
    return this.#fetchApiRead(
      'getWalletsPokedex',
      walletsPokedexQuery(request).queryKey,
      async () => this.#client.getWalletsPokedex(request),
      { staleTime: defaultReadFreshnessMs },
    );
  }

  async getWalletsStats(
    scope: string,
    request: Request<'getWalletsStats'>,
  ): Promise<Result<'getWalletsStats'>> {
    return this.#fetchApiRead(
      'getWalletsStats',
      walletsStatsQuery(request).queryKey,
      async () => this.#client.getWalletsStats(request),
      { staleTime: defaultReadFreshnessMs },
    );
  }

  async getPackTypes(
    scope: string,
    request: PackCatalogueRequest,
  ): Promise<PackCatalogue> {
    return this.#fetchApiRead(
      'getPackTypes',
      packTypesQuery(request).queryKey,
      async ({ client, signal }) => {
        const requestedAt = Date.now();
        const catalogue = await this.#client.getPackTypes(request);
        if (signal.aborted) return catalogue;
        for (const { pack } of catalogue.items) {
          const key = packTypeQuery(pack.packType).queryKey;
          const detail = client.getQueryState(key);
          // A delayed list must not overwrite a newer or invalidated detail read.
          if (
            detail &&
            (detail.fetchStatus !== 'idle' ||
              detail.isInvalidated ||
              detail.dataUpdatedAt >= requestedAt ||
              detail.errorUpdatedAt >= requestedAt)
          ) {
            continue;
          }
          client.setQueryData(key, pack, { updatedAt: requestedAt });
        }
        return catalogue;
      },
      { staleTime: 0, gcTime: 0 },
    );
  }

  async #fetchApiRead<Key extends Extract<Method, keyof Client>>(
    method: Key,
    queryKey: QueryKey,
    readEndpoint: (context: QueryFunctionContext) => Promise<Result<Key>>,
    options: { staleTime: number; gcTime?: number },
  ): Promise<Result<Key>> {
    this.#rememberRead(queryKey);
    return this.fetchQuery<Json & Result<Key>>({
      queryKey,
      ...options,
      queryFn: async (context) =>
        this.#read(method, context.signal, async () =>
          readEndpoint(context),
        ) as Promise<Json & Result<Key>>,
    });
  }

  /** Retry only the API call, isolating circuit breakers by read operation. */
  async #read<Value>(
    method: Method,
    signal: AbortSignal,
    readEndpoint: () => Promise<Value>,
  ): Promise<Value> {
    let policy = this.#readPolicies.get(method);
    if (!policy) {
      policy = createServicePolicy({
        maxRetries: 2,
        circuitBreakDuration: CIRCUIT_BREAK_DURATION,
        retryFilterPolicy: handleWhen(isRetryableRead),
        isServiceFailure: isRetryableRead,
      });
      this.#readPolicies.set(method, policy);
    }
    return policy.execute(async () => {
      if (signal.aborted) {
        throw new PackPartnerReadCancelledError();
      }
      return readEndpoint();
    }, signal);
  }

  /**
   * One page of a pack's live pool. Public data, never holdings.
   *
   * @param apiScope - Collectibles API instance used for this read.
   * @param request - API pack type ID and pagination.
   * @param cursor - Cursor of the page, undefined for the first page.
   * @returns The page.
   */
  async getPackTypeCards(
    apiScope: CollectiblesApiScope,
    request: PackTypeCardsRequest,
    cursor?: string,
  ): Promise<Page<ApiCard>> {
    this.#assertApiScope(apiScope);
    const { queryKey, initialPageParam, getNextPageParam } =
      packTypeCardsQuery(request);
    this.#rememberRead(queryKey);
    return await this.fetchInfiniteQuery(
      {
        queryKey,
        staleTime: 30_000,
        initialPageParam,
        queryFn: async ({ pageParam, signal }) =>
          this.#read('getPackTypeCards', signal, async () =>
            this.#client.getPackTypeCards(
              request.packType,
              pageParam ?? undefined,
              request.limit,
            ),
          ),
        getNextPageParam,
      },
      cursor ?? request.cursor ?? null,
    );
  }

  /**
   * The complete collection returned by Collectibles API. Persist it unchanged
   * for offline display; current buyback offers remain independent reads.
   *
   * @param apiScope - Collectibles API instance used for this read.
   * @param request - Solana address of the wallet and optional filters.
   * @returns The owned cards.
   */
  async getWalletCards(
    apiScope: CollectiblesApiScope,
    request: WalletCardsRequest,
  ): Promise<WalletCards> {
    this.#assertApiScope(apiScope);
    const { address, ...filters } = request;
    const queryKey = walletCardsQuery(request).queryKey;
    if (filters.text || filters.category) {
      this.#rememberRead(queryKey);
      return this.fetchQuery({
        queryKey,
        staleTime: 30_000,
        queryFn: async ({ signal }) =>
          this.#read('getWalletCards', signal, async () =>
            this.#client.getWalletCards(address, signal, filters),
          ),
      });
    }
    const generation = this.#cacheGeneration;
    const storageKey = ownedCardsStorageKey(apiScope, address);
    this.#rememberRead(queryKey);
    let query = this.#queryCache.find({ queryKey, exact: true });

    if (query?.state.data === undefined) {
      await this.#restoreOwnedCardsSnapshot(queryKey, storageKey, generation);
      query = this.#queryCache.find({ queryKey, exact: true });
    }
    if (generation !== this.#cacheGeneration) {
      throw createPackPartnerError({ code: 'NETWORK_ERROR' });
    }
    if (!onlineManager.isOnline()) {
      if (query?.state.data !== undefined) {
        await super.invalidateQueries({
          queryKey,
          exact: true,
          refetchType: 'none',
        });
        return query.state.data as WalletCards;
      }
      throw createPackPartnerError({ code: 'NETWORK_ERROR' });
    }
    return this.fetchQuery({
      queryKey,
      staleTime: 30_000,
      // The disk snapshot survives normal query garbage collection.
      queryFn: async ({ signal }) => {
        const collection = await this.#read(
          'getWalletCards',
          signal,
          async () => this.#client.getWalletCards(address, signal),
        );
        signal.throwIfAborted?.();
        if (generation !== this.#cacheGeneration)
          throw createPackPartnerError({ code: 'NETWORK_ERROR' });
        if (collection.nextCursor !== null) {
          throw createPackPartnerError({ code: 'INVALID_RESPONSE' });
        }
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
    for (const namespace of [this.name, LEGACY_STORAGE_NAMESPACE]) {
      const { result } = await this.#storage.getItem(namespace, storageKey);
      if (
        is(result, CollectionSnapshotStruct) &&
        Number.isFinite(result.updatedAt) &&
        result.updatedAt > 0
      ) {
        return result;
      }
    }
    return undefined;
  }

  /** Restore a cold collection before the online refresh, including after an offline restart. */
  async #restoreOwnedCardsSnapshot(
    queryKey: QueryKey,
    storageKey: string,
    generation: number,
  ): Promise<void> {
    try {
      await this.#storageWrites;
      const result = await this.#readSnapshot(storageKey);
      if (generation !== this.#cacheGeneration || !result) {
        return;
      }

      const filters = { queryKey, exact: true };
      const existing = this.#queryCache.find(filters);
      if (existing?.state.data !== undefined) return;

      const { collection } = result;
      const cards = { ...collection, categories: collection.categories ?? [] };
      if (existing) {
        // A concurrent online refresh may already be in flight.
        existing.setData(cards, { updatedAt: result.updatedAt, manual: true });
      } else {
        await this.fetchQuery<Json & WalletCards>({
          queryKey,
          initialData: cards,
          initialDataUpdatedAt: result.updatedAt,
          // Keep the restored snapshot as-is; its queryFn must never fetch.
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
    request: CardRequest,
  ): Promise<ApiCard> {
    this.#assertApiScope(apiScope);
    const queryKey = cardQuery(request).queryKey;
    this.#rememberRead(queryKey);
    return this.fetchQuery({
      queryKey,
      staleTime: 30_000,
      queryFn: async ({ signal }) =>
        this.#read('getCard', signal, async () =>
          this.#client.getCard(request.cardId, request.includeOffer),
        ),
    });
  }

  /** Online portfolio reads need only the total. Offline reads reuse the last complete wallet snapshot. */
  async getWalletCardsBalance(
    apiScope: CollectiblesApiScope,
    request: { address: string },
  ): Promise<WalletCardBalance> {
    this.#assertApiScope(apiScope);
    const { address } = request;
    const queryKey = walletCardsBalanceQuery(request.address).queryKey;
    this.#rememberRead(queryKey);
    return this.fetchQuery({
      queryKey,
      staleTime: 30_000,
      queryFn: async ({ signal }) => {
        if (onlineManager.isOnline())
          return this.#read('getWalletCardsBalance', signal, async () =>
            this.#client.getWalletCardsBalance(address),
          );
        await this.#storageWrites;
        const snapshot = await this.#readSnapshot(
          ownedCardsStorageKey(apiScope, address),
        );
        if (snapshot)
          return {
            totalInsuredValue: snapshot.collection.totalInsuredValue,
            asOf: snapshot.collection.asOf,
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
   * @param request - Public card identifier returned by the API.
   * @returns The offer.
   */
  async getBuybackOffer(
    apiScope: CollectiblesApiScope,
    request: { cardId: string },
  ): Promise<BuybackOffer> {
    this.#assertApiScope(apiScope);
    const queryKey = buybackOfferQuery(request.cardId).queryKey;
    this.#rememberRead(queryKey);
    return await this.fetchQuery({
      queryKey,
      staleTime: 30_000,
      queryFn: async ({ signal }) =>
        await this.#offerSlots(async () => {
          const card = await this.#read('getBuybackOffer', signal, async () =>
            this.#client.getCard(request.cardId, true),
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
    const walletCards = target?.[2] as Partial<WalletCardsRequest> | undefined;
    if (
      keys.length === 0 &&
      target?.length === 3 &&
      target[0] === `${NAME}:getWalletCards` &&
      target[1] === COLLECTIBLES_API_SCOPE &&
      typeof walletCards?.address === 'string' &&
      walletCards.address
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
    const [action, apiScope] = queryKey as readonly [
      string,
      CollectiblesApiScope,
    ];
    // The key builder owns the request type; QueryKey intentionally erases it to Json.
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
      case `${NAME}:getWalletCardsBalance`:
        return this.getWalletCardsBalance(
          apiScope,
          request as { address: string },
        );
      case `${NAME}:getPackTypeCards`:
        return this.getPackTypeCards(apiScope, request as PackTypeCardsRequest);
      case `${NAME}:getWalletCards`:
        return this.getWalletCards(apiScope, request as WalletCardsRequest);
      case `${NAME}:getBuybackOffer`:
        return this.getBuybackOffer(apiScope, request as { cardId: string });
      case `${NAME}:getCard`:
        return this.getCard(apiScope, request as CardRequest);
      case `${NAME}:getPackType`:
        return this.getPackType(apiScope, request as Request<'getPackType'>);
      case `${NAME}:getPackTypeStats`:
        return this.getPackTypeStats(
          apiScope,
          request as Request<'getPackTypeStats'>,
        );
      case `${NAME}:getPackTypeEpicIntervals`:
        return this.getPackTypeEpicIntervals(
          apiScope,
          request as Request<'getPackTypeEpicIntervals'>,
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
