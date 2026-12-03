import type {
  ApiCard,
  WalletCards,
} from '../../../app/components/UI/Collectibles/services/clients/CollectiblesApiCard.schema';
import { MockCollectiblesApiClient } from '../../../app/components/UI/Collectibles/services/clients/MockCollectiblesApiClient';
import { MockCollectiblesSocialApiClient } from '../../../app/components/UI/Collectibles/services/clients/MockCollectiblesSocialApiClient';
import Engine from '../../../app/core/Engine';
import type { Json } from '@metamask/utils';
import {
  type RecentOpeningsRequest,
  type CollectiblesApiClient,
  type CataloguePack,
  type PackCatalogueRequest,
  type PackCatalogue,
} from '../../../app/components/UI/Collectibles/services/clients/CollectiblesApi.types';
import type { CollectiblesSocialApiClient } from '../../../app/components/UI/Collectibles/services/clients/CollectiblesSocialApi.types';
import type {
  CollectiblesBuyback,
  CollectiblesCard,
  CollectiblesPack,
  CollectiblesPackTypeCardsPage,
  CollectiblesOpening,
} from '../../../app/components/UI/Collectibles/types/collectibles';
import {
  CollectiblesApiDataService,
  type CollectiblesApiDataServiceActions,
  type CollectiblesApiDataServiceEvents,
} from '../../../app/components/UI/Collectibles/services/data-services/CollectiblesApiDataService';
import {
  CollectiblesSocialApiDataService,
  type CollectiblesSocialApiDataServiceActions,
  type CollectiblesSocialApiDataServiceEvents,
} from '../../../app/components/UI/Collectibles/services/data-services/CollectiblesSocialApiDataService';
import { Messenger } from '@metamask/messenger';

const COLLECTIBLES_API = 'CollectiblesApiDataService';

/** Catalogue endpoint responses injected at the Collectibles API boundary. */
export const readPackCatalogue = jest.fn<
  Promise<PackCatalogue>,
  [PackCatalogueRequest]
>();

type CatalogueFixturePack = CollectiblesPack &
  Partial<Omit<CataloguePack, keyof CollectiblesPack>>;

export function createPackCatalogue(
  packs: CatalogueFixturePack[],
  category?: string,
): PackCatalogue {
  const items = packs.map((pack) => {
    const categoryName =
      pack.category === 'Pokemon' ? 'Pokémon' : (pack.category ?? 'Others');
    return {
      ...pack,
      packType: pack.packType ?? `pack_partner:${pack.external_id}`,
      category: categoryName,
      categoryId:
        pack.categoryId ??
        categoryName
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/gu, '')
          .toLowerCase()
          .replace(/ /gu, '-'),
    };
  });
  const categories = [
    ...new Map(
      items.map((pack) => [
        pack.categoryId,
        { id: pack.categoryId, name: pack.category },
      ]),
    ).values(),
  ].map((entry, index) => ({ ...entry, sortOrder: index + 1 }));
  return {
    from: '2026-11-01T00:00:00.000Z',
    to: '2026-11-08T00:00:00.000Z',
    items: items.filter((pack) => !category || pack.categoryId === category),
    categories,
  };
}

/** Supply a list already ordered by the backend for view tests. */
export function servePackCatalogue(packs: CatalogueFixturePack[]): void {
  readPackCatalogue.mockImplementation(async ({ category }) =>
    createPackCatalogue(packs, category),
  );
}

/** Clients supplied to the real data services at the Engine boundary. */
interface CollectiblesFixtureClients {
  collectiblesApi: CollectiblesApiClient;
  socialApi: CollectiblesSocialApiClient;
}

let fixtureClients: CollectiblesFixtureClients = {
  collectiblesApi: new MockCollectiblesApiClient(),
  socialApi: new MockCollectiblesSocialApiClient(),
};

/**
 * Supplies endpoint responses without inventing read methods on the Controller.
 *
 * @param clients - Clients injected into the real data services.
 */
export const setCollectiblesFixtureClients = (
  clients: CollectiblesFixtureClients,
): void => {
  fixtureClients = clients;
};

/**
 * Collectibles API answers to the `CollectiblesApiDataService` reads, one mock
 * per read, called with the read's parameters after the environment. An
 * answer configured on a mock always wins; a mock without an answer serves
 * the data passed to `serveOwnedCards` / `serveBuybackOffers` /
 * `serveRecentOpenings`, else nothing: no pack, an empty pool, no owned card,
 * no offer and no opening. Reset before each test.
 */
export const collectiblesReads = {
  getPackTypeCards: jest.fn<
    Promise<CollectiblesPackTypeCardsPage>,
    [packCode: string, cursor?: string | null]
  >(),
  getOwnedCards: jest.fn<Promise<CollectiblesCard[]>, [address: string]>(),
  getBalance: jest.fn<Promise<string | null>, [address: string]>(),
  getCard: jest.fn<Promise<CollectiblesCard>, [cardId: string]>(),
  getBuybackOffer: jest.fn<Promise<CollectiblesBuyback>, [cardId: string]>(),
  getRecentOpenings: jest.fn<
    Promise<CollectiblesOpening[]>,
    [filters: RecentOpeningsRequest]
  >(),
};

const servedOwnedCards = new Map<string, CollectiblesCard[]>();
const servedOffers = new Map<string, CollectiblesBuyback>();
const servedOpenings = new Map<string, CollectiblesOpening[]>();

/**
 * Sets the cards Collectibles API reports for a wallet, newest first, as
 * `getOwnedCards` returns them. Replaces the previous list of that wallet.
 *
 * @param address - Solana address of the wallet.
 * @param cards - Owned cards.
 */
export const serveOwnedCards = (
  address: string,
  cards: CollectiblesCard[],
): void => {
  servedOwnedCards.set(address, cards);
};

/**
 * Sets PackPartner's current buyback offers, by card ID, as
 * `getBuybackOffer` returns them. A card ID without an offer is unavailable.
 *
 * @param offers - Offers by card ID.
 */
export const serveBuybackOffers = (
  offers: Record<string, CollectiblesBuyback>,
): void => {
  Object.entries(offers).forEach(([cardId, offer]) =>
    servedOffers.set(cardId, offer),
  );
};

/**
 * Sets the REST snapshot of a pack's latest public openings, newest first, as
 * `getRecentOpenings` returns it. An empty code is the every-pack feed.
 *
 * @param packCode - Pack machine code, empty for every pack.
 * @param openings - Openings of the snapshot.
 */
export const serveRecentOpenings = (
  packCode: string,
  openings: CollectiblesOpening[],
): void => {
  servedOpenings.set(packCode, openings);
};

beforeEach(() => {
  readPackCatalogue.mockReset().mockResolvedValue(createPackCatalogue([]));
  jest
    .spyOn(MockCollectiblesApiClient.prototype, 'getPackTypes')
    .mockImplementation(async (request) => await readPackCatalogue(request));
  Object.values(collectiblesReads).forEach((read) => read.mockReset());
  servedOwnedCards.clear();
  servedOffers.clear();
  servedOpenings.clear();
  fixtureClients = {
    collectiblesApi: new MockCollectiblesApiClient(),
    socialApi: new MockCollectiblesSocialApiClient(),
  };
});

/**
 * The answer a test configured on a read mock, else its default.
 *
 * @param answer - Return value of the read mock, undefined without an answer.
 * @param fallback - Default answer.
 * @returns The answer.
 */
const answerWith = async (
  answer: Promise<unknown> | undefined,
  fallback: () => unknown,
): Promise<unknown> => answer ?? fallback();

/**
 * Answers one Collectibles read, the environment already dropped.
 *
 * @param method - `CollectiblesApiDataService` read name.
 * @param params - Read parameters after the environment.
 * @returns The read result.
 */
const readCollectibles = async (
  method: string,
  params: unknown[],
): Promise<unknown> => {
  switch (method) {
    case 'getPackTypeCards': {
      const [packCode, cursor] = params as [string, string | null | undefined];
      return answerWith(
        collectiblesReads.getPackTypeCards(packCode, cursor),
        () => ({ items: [], nextCursor: null }),
      );
    }
    case 'getOwnedCards': {
      const [address] = params as [string];
      return answerWith(
        collectiblesReads.getOwnedCards(address),
        () => servedOwnedCards.get(address) ?? [],
      );
    }
    case 'getBalance':
      return answerWith(
        collectiblesReads.getBalance(String(params[0])),
        () => '0',
      );
    case 'getCard':
      return answerWith(collectiblesReads.getCard(String(params[0])), () => {
        throw new Error('Public metadata not found');
      });
    case 'getBuybackOffer': {
      const [cardId] = params as [string];
      return answerWith(
        collectiblesReads.getBuybackOffer(cardId),
        () => servedOffers.get(cardId) ?? { status: 'unavailable' },
      );
    }
    case 'getRecentOpenings': {
      const [filters] = params as [RecentOpeningsRequest];
      return answerWith(
        collectiblesReads.getRecentOpenings(filters),
        () => servedOpenings.get(filters.packType ?? '') ?? [],
      );
    }
    default:
      return Promise.reject(
        new Error(`Missing Collectibles fixture: ${method}`),
      );
  }
};

const invoke = (target: unknown, method: string, args: unknown[]): unknown => {
  const handler = (target as Record<string, unknown> | undefined)?.[method];
  if (typeof handler !== 'function')
    throw new Error(`Missing Collectibles fixture: ${method}`);
  return (handler as (...parameters: unknown[]) => unknown).apply(target, args);
};

/** Test-only adapter for domain fixtures, used through the production query descriptors. */
export async function callCollectiblesFixture(
  action: string,
  ...args: unknown[]
): Promise<Json> {
  const [service, method] = action.split(':');
  if (method === 'invalidateQueries') return null;
  if (service === COLLECTIBLES_API && method in collectiblesReads) {
    return (await readCollectibles(method, args.slice(1))) as Json;
  }
  const context =
    service === 'CollectiblesApiDataService'
      ? fixtureClients.collectiblesApi
      : fixtureClients.socialApi;
  const request = {
    ...(args[1] as object),
    ...(args[2] ? { cursor: args[2] } : {}),
  };
  const result = await invoke(context, method, [request]);
  return result as Json;
}

let advanceFixtureClock: (() => void) | undefined;

/**
 * Refreshes Collectibles reads the way the purchase and sale workflow does
 * after a terminal outcome: through `CollectiblesApiDataService:invalidateQueries`.
 * Mounted screens receive the new answers of `collectiblesReads`.
 *
 * @param queryKey - Key or key prefix of the reads, from `collectiblesQueryPolicies`.
 */
export const refreshCollectiblesReads = async (
  queryKey: readonly [string, ...string[]],
): Promise<void> => {
  // TanStack hydrates only a strictly newer server update. A fixture change can
  // arrive in the same millisecond as the returning screen's cached read.
  advanceFixtureClock?.();
  await (
    Engine.controllerMessenger.call as unknown as (
      action: string,
      filters: { queryKey: readonly [string, ...string[]] },
    ) => Promise<void>
  )(`${COLLECTIBLES_API}:invalidateQueries`, { queryKey });
};

/** Install only the mocked Engine boundary. Data-service query and mutation policies stay real. */
let disposeServices: (() => void) | undefined;
afterEach(() => disposeServices?.());

export function installCollectiblesFixtureServices() {
  disposeServices?.();
  // Rendering a wallet surface checks pending server receipts in the background.
  const controller = Engine.context.CollectiblesController;
  if (controller && !controller.recoverOperations) {
    Object.assign(Engine.context, {
      CollectiblesController: {
        ...controller,
        recoverOperations: async () => undefined,
      },
    });
  }
  // Let the global fixed unit clock progress for cache hydration, retaining the
  // fixture time origin so previously prepared offer/operation expiries remain valid.
  const previousNow = Date.now;
  const clockOrigin = previousNow();
  const startedAt = new Date().getTime();
  let earliestUpdate = clockOrigin;
  Date.now = () =>
    Math.max(earliestUpdate, clockOrigin + new Date().getTime() - startedAt);
  advanceFixtureClock = () => {
    earliestUpdate = Date.now() + 1;
  };
  const dataMessenger = new Messenger<
    'CollectiblesFixture',
    CollectiblesApiDataServiceActions | CollectiblesSocialApiDataServiceActions,
    CollectiblesApiDataServiceEvents | CollectiblesSocialApiDataServiceEvents
  >({ namespace: 'CollectiblesFixture' });
  const api = new CollectiblesApiDataService({
    messenger: new Messenger({
      namespace: 'CollectiblesApiDataService',
      parent: dataMessenger,
    }),
    storage: {
      getItem: jest.fn().mockResolvedValue({ result: null }),
      setItem: jest.fn().mockResolvedValue(undefined),
      clear: jest.fn().mockResolvedValue(undefined),
    },
    client: Object.assign(
      Object.create(fixtureClients.collectiblesApi) as CollectiblesApiClient,
      {
        getWalletCards: async (address: string): Promise<WalletCards> => ({
          items: (await readCollectibles('getOwnedCards', [
            address,
          ])) as ApiCard[],
          nextCursor: null,
          totalInsuredValue: (await readCollectibles('getBalance', [
            address,
          ])) as string | null,
          asOf: new Date().toISOString(),
        }),
        getWalletCardsBalance: async (address: string) => ({
          totalInsuredValue: (await readCollectibles('getBalance', [
            address,
          ])) as string | null,
          asOf: new Date().toISOString(),
        }),
        getCard: async (cardId: string, includeOffer?: boolean) =>
          includeOffer
            ? {
                ...(await fixtureClients.collectiblesApi.getCard(cardId)),
                buyback: (await readCollectibles('getBuybackOffer', [
                  cardId,
                ])) as CollectiblesBuyback,
              }
            : ((await readCollectibles('getCard', [cardId])) as ApiCard),
        getPackTypeCards: async (packCode: string, cursor?: string) =>
          (await readCollectibles('getPackTypeCards', [
            packCode,
            cursor,
          ])) as CollectiblesPackTypeCardsPage,
        getPacks: async (
          request: Parameters<CollectiblesApiClient['getPacks']>[0],
        ) => {
          if (request.sort !== 'openedAt')
            return fixtureClients.collectiblesApi.getPacks(request);
          const { sort: _sort, order: _order, ...filters } = request;
          return {
            items: (await readCollectibles('getRecentOpenings', [
              filters,
            ])) as CollectiblesOpening[],
            nextCursor: null,
          };
        },
      } satisfies Partial<CollectiblesApiClient>,
    ),
  });
  const social = new CollectiblesSocialApiDataService({
    messenger: new Messenger({
      namespace: 'CollectiblesSocialApiDataService',
      parent: dataMessenger,
    }),
    client: fixtureClients.socialApi,
  });
  Object.assign(Engine.context, {
    CollectiblesApiDataService: api,
    CollectiblesSocialApiDataService: social,
  });
  const isDataServiceEvent = (event: string) =>
    event.startsWith('CollectiblesApiDataService:') ||
    event.startsWith('CollectiblesSocialApiDataService:');
  const messenger = Engine.controllerMessenger;
  jest
    .spyOn(messenger, 'call')
    .mockImplementation(((action: string, ...params: unknown[]) =>
      (
        dataMessenger.call.bind(dataMessenger) as (
          action: string,
          ...args: unknown[]
        ) => unknown
      )(action, ...params)) as typeof messenger.call);
  jest
    .spyOn(messenger, 'subscribe')
    .mockImplementation(
      (event: string, listener: (...args: unknown[]) => void) => {
        if (isDataServiceEvent(event))
          dataMessenger.subscribe(
            event as Parameters<typeof dataMessenger.subscribe>[0],
            listener,
          );
      },
    );
  jest.spyOn(messenger, 'unsubscribe').mockImplementation(((
    event: string,
    listener: (...args: unknown[]) => void,
  ) => {
    if (isDataServiceEvent(event))
      dataMessenger.unsubscribe(
        event as Parameters<typeof dataMessenger.unsubscribe>[0],
        listener,
      );
  }) as typeof messenger.unsubscribe);
  disposeServices = () => {
    api.destroy();
    social.destroy();
    Date.now = previousNow;
    advanceFixtureClock = undefined;
    disposeServices = undefined;
  };
  return disposeServices;
}
