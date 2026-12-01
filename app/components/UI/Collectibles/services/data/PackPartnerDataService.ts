import {
  BaseDataService,
  type DataServiceActions,
  type DataServiceEvents,
} from '@metamask/base-data-service';
import type { Messenger } from '@metamask/messenger';
import type { PackPartnerApi } from '../clients/PackPartnerApiClient';

const NAME = 'PackPartnerDataService';
export type PackPartnerDataServiceActions = DataServiceActions<typeof NAME>;
export type PackPartnerDataServiceEvents = DataServiceEvents<typeof NAME>;
export type PackPartnerDataServiceMessenger = Messenger<
  typeof NAME,
  PackPartnerDataServiceActions,
  PackPartnerDataServiceEvents
>;

/** Engine-owned service for Pack Partner reads. */
export class PackPartnerDataService extends BaseDataService<
  typeof NAME,
  PackPartnerDataServiceMessenger
> {
  protected readonly api: PackPartnerApi;

  constructor(messenger: PackPartnerDataServiceMessenger, api: PackPartnerApi) {
    super({ name: NAME, messenger });
    this.api = api;
  }
}
