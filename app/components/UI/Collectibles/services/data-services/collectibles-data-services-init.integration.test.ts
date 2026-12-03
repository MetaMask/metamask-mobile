import { buildCollectiblesStorageHarness } from '../../testUtils/collectiblesStorage';
import {
  Messenger,
  MOCK_ANY_NAMESPACE,
  type ActionConstraint,
  type EventConstraint,
  type MockAnyNamespace,
} from '@metamask/messenger';
import {
  InMemoryStorageAdapter,
  StorageService,
  type StorageServiceActions,
  type StorageServiceEvents,
} from '@metamask/storage-service';
import { COLLECTIBLES_API_SCOPE } from '../clients/collectiblesApiScope';
import {
  CollectiblesApiDataService,
  type CollectiblesApiDataServiceActions,
  type CollectiblesApiDataServiceEvents,
} from './CollectiblesApiDataService';
import {
  CollectiblesSocialApiDataService,
  type CollectiblesSocialApiDataServiceActions,
  type CollectiblesSocialApiDataServiceEvents,
} from './CollectiblesSocialApiDataService';
import {
  getCollectiblesApiDataServiceMessenger,
  getCollectiblesSocialApiDataServiceMessenger,
} from '../../../../../core/Engine/messengers/collectibles-data-services-messenger';
import type { RootExtendedMessenger } from '../../../../../core/Engine/types';
import { buildMessengerClientInitRequestMock } from '../../../../../core/Engine/utils/test-utils';
import {
  collectiblesApiDataServiceInit,
  collectiblesSocialApiDataServiceInit,
} from './collectibles-data-services-init';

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
      CollectiblesApiDataServiceActions | StorageServiceActions,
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
        'wallet',
      ),
    ).resolves.toMatchObject({
      items: [],
      totalInsuredValue: '0',
      nextCursor: null,
    });
  });
});

describe('collectiblesApiDataServiceInit', () => {
  it('creates the Collectibles API data service, with its injected API client', async () => {
    const storage = buildCollectiblesStorageHarness().storageService;
    const rootMessenger = new Messenger<
      MockAnyNamespace,
      CollectiblesApiDataServiceActions,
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
      `${COLLECTIBLES_API_SCOPE}:public`,
      { packType: 'pack_partner:pokemon_25' },
    );

    expect(controller).toBeInstanceOf(CollectiblesApiDataService);
    await expect(read).resolves.toBeDefined();
    controller.destroy();
  });
});

describe('collectiblesSocialApiDataServiceInit', () => {
  it('creates the Social data service, with its injected API client', async () => {
    const rootMessenger = new Messenger<
      MockAnyNamespace,
      CollectiblesSocialApiDataServiceActions,
      CollectiblesSocialApiDataServiceEvents
    >({ namespace: MOCK_ANY_NAMESPACE });
    const request = {
      ...buildRequest(rootMessenger),
      controllerMessenger:
        getCollectiblesSocialApiDataServiceMessenger(rootMessenger),
    };
    const { controller } = collectiblesSocialApiDataServiceInit(request);

    const read = rootMessenger.call(
      'CollectiblesSocialApiDataService:getProfile',
      `${COLLECTIBLES_API_SCOPE}:public`,
      { profileId: 'collector' },
    );

    expect(controller).toBeInstanceOf(CollectiblesSocialApiDataService);
    await expect(read).resolves.toBeDefined();
    controller.destroy();
  });
});
