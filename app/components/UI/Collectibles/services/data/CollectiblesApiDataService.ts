import {
  BaseDataService,
  type DataServiceActions,
  type DataServiceEvents,
} from '@metamask/base-data-service';
import type { Messenger } from '@metamask/messenger';
import type { CollectiblesApiClient } from '../clients/CollectiblesApi.types';

const NAME = 'CollectiblesApiDataService';
export type CollectiblesApiDataServiceActions = DataServiceActions<typeof NAME>;
export type CollectiblesApiDataServiceEvents = DataServiceEvents<typeof NAME>;
export type CollectiblesApiDataServiceMessenger = Messenger<
  typeof NAME,
  CollectiblesApiDataServiceActions,
  CollectiblesApiDataServiceEvents
>;

/** Engine-owned service for Collectibles API reads. */
export class CollectiblesApiDataService extends BaseDataService<
  typeof NAME,
  CollectiblesApiDataServiceMessenger
> {
  protected readonly client: CollectiblesApiClient;

  constructor(
    messenger: CollectiblesApiDataServiceMessenger,
    client: CollectiblesApiClient,
  ) {
    super({ name: NAME, messenger });
    this.client = client;
  }
}
