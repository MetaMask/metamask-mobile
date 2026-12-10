import { createCollectiblesApiClient } from '../clients/createCollectiblesApiClient';
import {
  CollectiblesApiDataService,
  type CollectiblesApiDataServiceMessenger,
} from './CollectiblesApiDataService';
import {
  CollectiblesSocialApiDataService,
  type CollectiblesSocialApiDataServiceMessenger,
} from './CollectiblesSocialApiDataService';
import type { MessengerClientInitFunction } from '../../../../../core/Engine/types';
import { CollectiblesSocialApiClient } from '../clients/CollectiblesSocialApiClient';

export const collectiblesApiDataServiceInit: MessengerClientInitFunction<
  CollectiblesApiDataService,
  CollectiblesApiDataServiceMessenger
> = (request) => ({
  controller: new CollectiblesApiDataService({
    messenger: request.controllerMessenger,
    client: createCollectiblesApiClient(
      process.env.MM_COLLECTIBLES_API_URL,
      async () =>
        request.controllerMessenger.call(
          'AuthenticationController:getBearerToken',
        ),
    ),
    storage: request.getMessengerClient('StorageService'),
  }),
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
