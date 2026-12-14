import {
  Messenger,
  type MessengerActions,
  type MessengerEvents,
} from '@metamask/messenger';
import type { RootMessenger } from '../types';
import type { CollectiblesApiDataServiceMessenger } from '../../../components/UI/Collectibles/services/data-services/CollectiblesApiDataService';
import type { CollectiblesSocialApiDataServiceMessenger } from '../../../components/UI/Collectibles/services/data-services/CollectiblesSocialApiDataService';

export const getCollectiblesApiDataServiceMessenger = (
  root: RootMessenger<
    MessengerActions<CollectiblesApiDataServiceMessenger>,
    MessengerEvents<CollectiblesApiDataServiceMessenger>
  >,
): CollectiblesApiDataServiceMessenger => {
  const messenger: CollectiblesApiDataServiceMessenger = new Messenger({
    namespace: 'CollectiblesApiDataService',
    parent: root,
  });
  root.delegate({
    messenger,
    actions: ['AuthenticationController:getBearerToken'],
  });
  return messenger;
};

export const getCollectiblesSocialApiDataServiceMessenger = (
  root: RootMessenger<
    MessengerActions<CollectiblesSocialApiDataServiceMessenger>,
    MessengerEvents<CollectiblesSocialApiDataServiceMessenger>
  >,
): CollectiblesSocialApiDataServiceMessenger =>
  new Messenger({
    namespace: 'CollectiblesSocialApiDataService',
    parent: root,
  });
