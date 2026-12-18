import {
  Messenger,
  type MessengerActions,
  type MessengerEvents,
} from '@metamask/messenger';
import type { SocialDataServiceMessenger } from '#app/core/Social/SocialDataService';
import { SOCIAL_DATA_SERVICE_NAME } from '#app/core/Social/queries/socialQuery';
import type { RootMessenger } from '../types';

/** Delegate only the bearer lookup; Social never initiates sign-in. */
export function getSocialDataServiceMessenger(
  root: RootMessenger<
    MessengerActions<SocialDataServiceMessenger>,
    MessengerEvents<SocialDataServiceMessenger>
  >,
): SocialDataServiceMessenger {
  const messenger: SocialDataServiceMessenger = new Messenger({
    namespace: SOCIAL_DATA_SERVICE_NAME,
    parent: root,
  });
  root.delegate({
    messenger,
    actions: ['AuthenticationController:getBearerToken'],
  });
  return messenger;
}
