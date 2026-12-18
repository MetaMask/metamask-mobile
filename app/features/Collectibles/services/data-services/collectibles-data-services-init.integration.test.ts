import { buildCollectiblesStorageHarness } from '#app/features/Collectibles/testUtils/collectiblesStorage';
import {
  Messenger,
  MOCK_ANY_NAMESPACE,
  type ActionConstraint,
  type EventConstraint,
  type MockAnyNamespace,
  type MessengerActions,
} from '@metamask/messenger';
import {
  InMemoryStorageAdapter,
  StorageService,
  type StorageServiceActions,
  type StorageServiceEvents,
} from '@metamask/storage-service';
import { COLLECTIBLES_API_SCOPE } from '#app/features/Collectibles/services/clients/collectiblesApiScope';
import walletCards from '#app/features/Collectibles/services/clients/fixtures/walletCards.json';
import {
  CollectiblesApiDataService,
  type CollectiblesApiDataServiceMessenger,
  type CollectiblesApiDataServiceEvents,
} from '#app/features/Collectibles/services/data-services/CollectiblesApiDataService';
import { getCollectiblesApiDataServiceMessenger } from '#app/core/Engine/messengers/collectibles-data-services-messenger';
import type { RootExtendedMessenger } from '#app/core/Engine/types';
import { buildMessengerClientInitRequestMock } from '#app/core/Engine/utils/test-utils';
import { collectiblesApiDataServiceInit } from '#app/features/Collectibles/services/data-services/collectibles-data-services-init';

const buildRequest = <
  Actions extends ActionConstraint,
  Events extends EventConstraint,
>(
  rootMessenger: Messenger<MockAnyNamespace, Actions, Events>,
): ReturnType<typeof buildMessengerClientInitRequestMock> =>
  buildMessengerClientInitRequestMock(
    rootMessenger as unknown as RootExtendedMessenger,
  );

describe('collectiblesApiDataServiceInit owned collection', () => {
  const destroyables: { destroy: () => void }[] = [];

  afterEach(() => {
    destroyables.splice(0).forEach((service) => service.destroy());
    jest.clearAllMocks();
  });

  it('registers the wallet collection read on the Engine messenger', async () => {
    const rootMessenger = new Messenger<
      MockAnyNamespace,
      | MessengerActions<CollectiblesApiDataServiceMessenger>
      | StorageServiceActions,
      CollectiblesApiDataServiceEvents | StorageServiceEvents
    >({ namespace: MOCK_ANY_NAMESPACE });
    const storage = new StorageService({
      storage: new InMemoryStorageAdapter(),
      messenger: new Messenger({
        namespace: 'StorageService',
        parent: rootMessenger,
      }),
    });
    const request = {
      ...buildRequest(rootMessenger),
      getMessengerClient: jest.fn().mockReturnValue(storage),
      controllerMessenger:
        getCollectiblesApiDataServiceMessenger(rootMessenger),
    };

    const { controller } = collectiblesApiDataServiceInit(request);
    destroyables.push(controller);

    expect(controller).toBeInstanceOf(CollectiblesApiDataService);
    await expect(
      rootMessenger.call(
        'CollectiblesApiDataService:getWalletCards',
        COLLECTIBLES_API_SCOPE,
        { address: 'wallet' },
      ),
    ).resolves.toEqual(walletCards);
  });
});

describe('collectiblesApiDataServiceInit', () => {
  it('authenticates HTTP reads through the delegated messenger action', async () => {
    // Substitute build-time URL configuration; keep the HTTP client and token callback real.
    const apiClientFactory = jest.requireActual<
      typeof import('#app/features/Collectibles/services/clients/createCollectiblesApiClient')
    >(
      '#app/features/Collectibles/services/clients/createCollectiblesApiClient',
    );
    const createClient = apiClientFactory.createCollectiblesApiClient;
    const clientFactory = jest
      .spyOn(apiClientFactory, 'createCollectiblesApiClient')
      .mockImplementation((_url, getToken) =>
        createClient('https://collectibles.example', getToken),
      );
    const storage = buildCollectiblesStorageHarness().storageService;
    const rootMessenger = new Messenger<
      MockAnyNamespace,
      MessengerActions<CollectiblesApiDataServiceMessenger>,
      CollectiblesApiDataServiceEvents
    >({ namespace: MOCK_ANY_NAMESPACE });
    const getToken = jest.fn().mockResolvedValue('test-token');
    rootMessenger.registerActionHandler(
      'AuthenticationController:getBearerToken',
      getToken,
    );
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({ items: [], nextCursor: null }),
    } as Response);
    let controller: CollectiblesApiDataService | undefined;
    try {
      ({ controller } = collectiblesApiDataServiceInit({
        ...buildRequest(rootMessenger),
        getMessengerClient: jest.fn().mockReturnValue(storage),
        controllerMessenger:
          getCollectiblesApiDataServiceMessenger(rootMessenger),
      }));
      expect(getToken).not.toHaveBeenCalled();

      await rootMessenger.call(
        'CollectiblesApiDataService:getPackTypeStats',
        COLLECTIBLES_API_SCOPE,
        { packType: 'pack_partner:pokemon_25' },
      );

      expect(getToken).toHaveBeenCalledTimes(1);
      expect(fetchMock).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          headers: expect.objectContaining({
            Authorization: 'Bearer test-token',
          }),
        }),
      );
    } finally {
      controller?.destroy();
      fetchMock.mockRestore();
      clientFactory.mockRestore();
    }
  });

  it('creates the Collectibles API data service, with its injected API client', async () => {
    const storage = buildCollectiblesStorageHarness().storageService;
    const rootMessenger = new Messenger<
      MockAnyNamespace,
      MessengerActions<CollectiblesApiDataServiceMessenger>,
      CollectiblesApiDataServiceEvents
    >({ namespace: MOCK_ANY_NAMESPACE });
    const request = {
      ...buildRequest(rootMessenger),
      getMessengerClient: jest.fn().mockReturnValue(storage),
      controllerMessenger:
        getCollectiblesApiDataServiceMessenger(rootMessenger),
    };
    const { controller } = collectiblesApiDataServiceInit(request);

    const read = rootMessenger.call(
      'CollectiblesApiDataService:getPackTypeStats',
      COLLECTIBLES_API_SCOPE,
      { packType: 'pack_partner:pokemon_25' },
    );

    expect(controller).toBeInstanceOf(CollectiblesApiDataService);
    await expect(read).resolves.toBeDefined();
    controller.destroy();
  });
});
