import { createPackPartnerApi } from '../clients/PackPartnerApiClient';
import {
  PackPartnerDataService,
  type PackPartnerDataServiceMessenger,
} from './PackPartnerDataService';
import {
  CollectiblesApiDataService,
  type CollectiblesApiDataServiceMessenger,
} from './CollectiblesApiDataService';
import {
  CollectiblesSocialApiDataService,
  type CollectiblesSocialApiDataServiceMessenger,
} from './CollectiblesSocialApiDataService';
import type { MessengerClientInitFunction } from '../../../../../core/Engine/types';
import { MockCollectiblesApiClient } from '../clients/MockCollectiblesApiClient';
import { MockCollectiblesSocialApiClient } from '../clients/MockCollectiblesSocialApiClient';

export const packPartnerDataServiceInit: MessengerClientInitFunction<
  PackPartnerDataService,
  PackPartnerDataServiceMessenger
> = (request) => ({
  controller: new PackPartnerDataService({
    messenger: request.controllerMessenger,
    api: createPackPartnerApi(),
    storage: request.getMessengerClient('StorageService'),
  }),
});

export const collectiblesApiDataServiceInit: MessengerClientInitFunction<
  CollectiblesApiDataService,
  CollectiblesApiDataServiceMessenger
> = ({ controllerMessenger }) => ({
  controller: new CollectiblesApiDataService({
    messenger: controllerMessenger,
    client: new MockCollectiblesApiClient(),
  }),
});

export const collectiblesSocialApiDataServiceInit: MessengerClientInitFunction<
  CollectiblesSocialApiDataService,
  CollectiblesSocialApiDataServiceMessenger
> = ({ controllerMessenger }) => ({
  controller: new CollectiblesSocialApiDataService({
    messenger: controllerMessenger,
    client: new MockCollectiblesSocialApiClient(),
  }),
});
