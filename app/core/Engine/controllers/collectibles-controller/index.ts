import {
  CollectiblesController,
  getDefaultCollectiblesControllerState,
  type CollectiblesControllerMessenger,
} from '../../../../components/UI/Collectibles/controllers/CollectiblesController';
import { createPackPartnerApi } from '../../../../components/UI/Collectibles/services/clients/PackPartnerApiClient';
import { getPackPartnerBlockhash } from '../../../../components/UI/Collectibles/providers/pack-partner/services/solanaTransaction';
import { persistCollectiblesNow } from '../../../../store/persistConfig/collectiblesPersistence';
import type { MessengerClientInitFunction } from '../../types';

/** Initializes the Collectibles controller in Engine. */
export const collectiblesControllerInit: MessengerClientInitFunction<
  CollectiblesController,
  CollectiblesControllerMessenger
> = ({ controllerMessenger, persistedState }) => ({
  controller: new CollectiblesController({
    messenger: controllerMessenger,
    persist: persistCollectiblesNow,
    packPartner: {
      api: createPackPartnerApi(),
      getBlockhashForMemo: getPackPartnerBlockhash,
    },
    state:
      persistedState.CollectiblesController ??
      getDefaultCollectiblesControllerState(),
  }),
});
