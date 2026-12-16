import type { DataServiceGranularCacheUpdatedPayload } from '@metamask/base-data-service';
import {
  Messenger,
  MOCK_ANY_NAMESPACE,
  type MockAnyNamespace,
  type MessengerActions,
} from '@metamask/messenger';
import type {
  CollectiblesApiDataServiceMessenger,
  CollectiblesApiDataServiceEvents,
} from '../../../components/UI/Collectibles/services/data-services/CollectiblesApiDataService';
import { getCollectiblesApiDataServiceMessenger } from './collectibles-data-services-messenger';

/** Granular cache event of one PackPartner read, by query hash. */
const CACHE_UPDATED_EVENT: `CollectiblesApiDataService:cacheUpdated:${string}` =
  'CollectiblesApiDataService:cacheUpdated:hash';

describe('getCollectiblesApiDataServiceMessenger', () => {
  it('delegates bearer token requests to AuthenticationController', async () => {
    const rootMessenger = new Messenger<
      MockAnyNamespace,
      MessengerActions<CollectiblesApiDataServiceMessenger>
    >({ namespace: MOCK_ANY_NAMESPACE });
    const messenger = getCollectiblesApiDataServiceMessenger(rootMessenger);
    const getToken = jest.fn().mockResolvedValue('bearer');
    rootMessenger.registerActionHandler(
      'AuthenticationController:getBearerToken',
      getToken,
    );

    const token = await messenger.call(
      'AuthenticationController:getBearerToken',
    );

    expect(token).toBe('bearer');
    expect(getToken).toHaveBeenCalledTimes(1);
  });

  it('exposes Pack Partner cache invalidation to the root messenger', async () => {
    const rootMessenger = new Messenger<
      MockAnyNamespace,
      MessengerActions<CollectiblesApiDataServiceMessenger>,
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
      MessengerActions<CollectiblesApiDataServiceMessenger>,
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
