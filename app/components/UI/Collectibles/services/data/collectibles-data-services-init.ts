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
import { createCollectiblesApiClient } from '../clients/createCollectiblesApiClient';
import { CollectiblesSocialApiClient } from '../clients/CollectiblesSocialApiClient';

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
> = (request) => ({
  controller: new CollectiblesApiDataService(
    request.controllerMessenger,
    createCollectiblesApiClient(process.env.MM_COLLECTIBLES_API_URL, async () =>
      request.getMessengerClient('AuthenticationController').getBearerToken(),
    ),
  ),
});

export const collectiblesSocialApiDataServiceInit: MessengerClientInitFunction<
  CollectiblesSocialApiDataService,
  CollectiblesSocialApiDataServiceMessenger
> = ({ controllerMessenger }) => ({
  controller: new CollectiblesSocialApiDataService(
    controllerMessenger,
    new CollectiblesSocialApiClient(),
  ),
});
