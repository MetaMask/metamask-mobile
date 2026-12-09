import {
  Messenger,
  type MessengerActions,
  type MessengerEvents,
} from '@metamask/messenger';
import type { LighterNotificationApiServiceMessenger } from '@metamask/perps-controller';
import type { RootMessenger } from '../types';

/**
 * Get the messenger for the LighterNotificationApiService.
 *
 * @param rootMessenger - The root messenger.
 * @returns The LighterNotificationApiServiceMessenger.
 */
export function getLighterNotificationApiServiceMessenger(
  rootMessenger: RootMessenger<
    MessengerActions<LighterNotificationApiServiceMessenger>,
    MessengerEvents<LighterNotificationApiServiceMessenger>
  >,
): LighterNotificationApiServiceMessenger {
  return new Messenger({
    namespace: 'LighterNotificationApiService',
    parent: rootMessenger,
  });
}
