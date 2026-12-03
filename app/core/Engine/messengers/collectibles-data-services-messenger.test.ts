import type { DataServiceGranularCacheUpdatedPayload } from '@metamask/base-data-service';
import {
  Messenger,
  MOCK_ANY_NAMESPACE,
  type MockAnyNamespace,
} from '@metamask/messenger';
import type {
  CollectiblesApiDataServiceActions,
  CollectiblesApiDataServiceEvents,
} from '../../../components/UI/Collectibles/services/data-services/CollectiblesApiDataService';
import type {
  CollectiblesSocialApiDataServiceActions,
  CollectiblesSocialApiDataServiceEvents,
} from '../../../components/UI/Collectibles/services/data-services/CollectiblesSocialApiDataService';
import {
  getCollectiblesApiDataServiceMessenger,
  getCollectiblesSocialApiDataServiceMessenger,
} from './collectibles-data-services-messenger';

/** Granular cache event of one PackPartner read, by query hash. */
const CACHE_UPDATED_EVENT: `CollectiblesApiDataService:cacheUpdated:${string}` =
  'CollectiblesApiDataService:cacheUpdated:hash';

describe('getCollectiblesApiDataServiceMessenger', () => {
  it('exposes Pack Partner cache invalidation to the root messenger', async () => {
    const rootMessenger = new Messenger<
      MockAnyNamespace,
      CollectiblesApiDataServiceActions,
      CollectiblesApiDataServiceEvents
    >({ namespace: MOCK_ANY_NAMESPACE });
    const serviceMessenger =
      getCollectiblesApiDataServiceMessenger(rootMessenger);
    const invalidate = jest.fn().mockResolvedValue(undefined);
    serviceMessenger.registerActionHandler(
      'CollectiblesApiDataService:invalidateQueries',
      invalidate,
    );

    await rootMessenger.call(
      'CollectiblesApiDataService:invalidateQueries',
      {},
    );

    expect(invalidate).toHaveBeenCalledWith({});
  });

  it('publishes cache updates to root subscribers', () => {
    const rootMessenger = new Messenger<
      MockAnyNamespace,
      CollectiblesApiDataServiceActions,
      CollectiblesApiDataServiceEvents
    >({ namespace: MOCK_ANY_NAMESPACE });
    const serviceMessenger =
      getCollectiblesApiDataServiceMessenger(rootMessenger);
    const listener = jest.fn<void, [DataServiceGranularCacheUpdatedPayload]>();
    rootMessenger.subscribe(CACHE_UPDATED_EVENT, listener);

    serviceMessenger.publish(CACHE_UPDATED_EVENT, {
      objectType: 'query',
      type: 'removed',
      state: null,
    });

    expect(listener).toHaveBeenCalledWith({
      objectType: 'query',
      type: 'removed',
      state: null,
    });
  });
});

describe('getCollectiblesSocialApiDataServiceMessenger', () => {
  it('exposes Social cache invalidation to the root messenger', async () => {
    const rootMessenger = new Messenger<
      MockAnyNamespace,
      CollectiblesSocialApiDataServiceActions,
      CollectiblesSocialApiDataServiceEvents
    >({ namespace: MOCK_ANY_NAMESPACE });
    const serviceMessenger =
      getCollectiblesSocialApiDataServiceMessenger(rootMessenger);
    const invalidate = jest.fn().mockResolvedValue(undefined);
    serviceMessenger.registerActionHandler(
      'CollectiblesSocialApiDataService:invalidateQueries',
      invalidate,
    );

    await rootMessenger.call(
      'CollectiblesSocialApiDataService:invalidateQueries',
      {},
    );

    expect(invalidate).toHaveBeenCalledWith({});
  });
});
