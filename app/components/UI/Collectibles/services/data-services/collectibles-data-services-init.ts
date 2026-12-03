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
import { MockCollectiblesSocialApiClient } from '../clients/MockCollectiblesSocialApiClient';

export const collectiblesApiDataServiceInit: MessengerClientInitFunction<
  CollectiblesApiDataService,
  CollectiblesApiDataServiceMessenger
> = (request) => ({
  controller: new CollectiblesApiDataService({
    messenger: request.controllerMessenger,
    client: createCollectiblesApiClient(
      process.env.MM_COLLECTIBLES_API_URL,
      async () =>
        request.getMessengerClient('AuthenticationController').getBearerToken(),
    ),
    storage: request.getMessengerClient('StorageService'),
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
