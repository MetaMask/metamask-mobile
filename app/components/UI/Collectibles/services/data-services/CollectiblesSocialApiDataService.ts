import {
  BaseDataService,
  type DataServiceActions,
  type DataServiceEvents,
} from '@metamask/base-data-service';
import type { Messenger } from '@metamask/messenger';
import type { CollectiblesSocialApiClient } from '../clients/CollectiblesSocialApiClient';

const NAME = 'CollectiblesSocialApiDataService';
export type CollectiblesSocialApiDataServiceActions = DataServiceActions<
  typeof NAME
>;
export type CollectiblesSocialApiDataServiceEvents = DataServiceEvents<
  typeof NAME
>;
export type CollectiblesSocialApiDataServiceMessenger = Messenger<
  typeof NAME,
  CollectiblesSocialApiDataServiceActions,
  CollectiblesSocialApiDataServiceEvents
>;

/** Engine-owned service for Social API reads. */
export class CollectiblesSocialApiDataService extends BaseDataService<
  typeof NAME,
  CollectiblesSocialApiDataServiceMessenger
> {
  protected readonly client: CollectiblesSocialApiClient;

  constructor(
    messenger: CollectiblesSocialApiDataServiceMessenger,
    client: CollectiblesSocialApiClient,
  ) {
    super({ name: NAME, messenger });
    this.client = client;
  }
}
