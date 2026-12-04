import {
  CollectiblesController,
  getDefaultCollectiblesControllerState,
  type CollectiblesControllerMessenger,
} from '../../../../components/UI/Collectibles/controllers/CollectiblesController';
import { createCollectiblesApiClient } from '../../../../components/UI/Collectibles/services/clients/createCollectiblesApiClient';
import { selectPackPartnerInternalAccount } from '../../../../components/UI/Collectibles/providers/pack-partner/selectors/account';
import type { MessengerClientInitFunction } from '../../types';

/** Initializes the Collectibles controller in Engine. */
export const collectiblesControllerInit: MessengerClientInitFunction<
  CollectiblesController,
  CollectiblesControllerMessenger
> = (request) => ({
  controller: new CollectiblesController({
    messenger: request.controllerMessenger,
    packPartner: {
      api: createCollectiblesApiClient(
        process.env.MM_COLLECTIBLES_API_URL,
        async () =>
          request.controllerMessenger.call(
            'AuthenticationController:getBearerToken',
          ),
      ),
      getActiveAddress: () =>
        selectPackPartnerInternalAccount(request.getState())?.address,
    },
    state:
      request.persistedState.CollectiblesController ??
      getDefaultCollectiblesControllerState(),
  }),
});
