/**
 * REAL: Collectibles' Engine messenger factory and StorageService.
 * MOCKED: Disk I/O through the package's InMemoryStorageAdapter.
 * Reuse an adapter across harness instances to model a process restart.
 */
import {
  Messenger,
  MOCK_ANY_NAMESPACE,
  type MockAnyNamespace,
  type MessengerActions,
} from '@metamask/messenger';
import {
  InMemoryStorageAdapter,
  StorageService,
  type StorageAdapter,
  type StorageServiceActions,
  type StorageServiceEvents,
} from '@metamask/storage-service';
import { createUIQueryClient } from '@metamask/react-data-query';
import type { QueryClient } from '@tanstack/query-core';
import {
  CollectiblesApiDataService,
  type CollectiblesApiDataServiceActions,
  type CollectiblesApiDataServiceEvents,
  type CollectiblesApiDataServiceMessenger,
} from '../services/data-services/CollectiblesApiDataService';
import { createCollectiblesApiHttpClient } from '../services/clients/CollectiblesApiClient';
import { getCollectiblesApiDataServiceMessenger } from '../../../../core/Engine/messengers/collectibles-data-services-messenger';

type ReadActionType = Extract<
  CollectiblesApiDataServiceActions,
  { type: `CollectiblesApiDataService:${string}` }
>['type'];

interface CollectiblesStorageHarness {
  messenger: CollectiblesApiDataServiceMessenger;
  storage: StorageAdapter;
  storageService: StorageService;
}

interface CollectiblesPersistenceHarness extends CollectiblesStorageHarness {
  service: CollectiblesApiDataService;
  ui: QueryClient;
  fetchMock: jest.MockedFunction<typeof fetch>;
  cleanup: () => void;
}

/** Mirrors ReactQueryService's dynamic query-key to typed messenger boundary. */
export const createCollectiblesUIQueryClient = (
  messenger: CollectiblesApiDataServiceMessenger,
): QueryClient =>
  createUIQueryClient(['CollectiblesApiDataService'] as const, {
    call: async (
      method: `CollectiblesApiDataService:${string}`,
      ...params: unknown[]
    ) =>
      // @ts-expect-error Query keys supply runtime argument lists, not one action's fixed tuple.
      messenger.call(method as ReadActionType, ...params),
    subscribe: messenger.subscribe.bind(messenger),
    unsubscribe: messenger.unsubscribe.bind(messenger),
  });

export const buildCollectiblesStorageHarness = (
  storage: StorageAdapter = new InMemoryStorageAdapter(),
): CollectiblesStorageHarness => {
  const root = new Messenger<
    MockAnyNamespace,
    | MessengerActions<CollectiblesApiDataServiceMessenger>
    | StorageServiceActions,
    CollectiblesApiDataServiceEvents | StorageServiceEvents
  >({ namespace: MOCK_ANY_NAMESPACE });
  const storageService = new StorageService({
    messenger: new Messenger({ namespace: 'StorageService', parent: root }),
    storage,
  });
  return {
    messenger: getCollectiblesApiDataServiceMessenger(root),
    storage,
    storageService,
  };
};

/** Full read path; only HTTP and disk I/O are substituted. */
export const buildCollectiblesPersistenceHarness = (
  storage: StorageAdapter = new InMemoryStorageAdapter(),
): CollectiblesPersistenceHarness => {
  const harness = buildCollectiblesStorageHarness(storage);
  const fetchMock: CollectiblesPersistenceHarness['fetchMock'] = jest.fn();
  const indexed = createCollectiblesApiHttpClient(
    'https://collectibles.test',
    async () => 'token',
    fetchMock,
  );
  const service = new CollectiblesApiDataService({
    messenger: harness.messenger,
    storage: harness.storageService,
    client: indexed,
  });
  const ui = createCollectiblesUIQueryClient(harness.messenger);
  return {
    ...harness,
    service,
    ui,
    fetchMock,
    cleanup: (): void => {
      ui.clear();
      service.destroy();
    },
  };
};
