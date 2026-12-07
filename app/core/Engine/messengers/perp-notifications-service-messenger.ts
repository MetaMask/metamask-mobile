import {
  Messenger,
  type MessengerActions,
  type MessengerEvents,
} from '@metamask/messenger';
import type { PerpNotificationsServiceMessenger } from '@metamask/notification-services-controller/notification-services';
import type { RootMessenger } from '../types';

/**
 * Get the messenger for the PerpNotificationsService.
 *
 * @param rootMessenger - The root messenger.
 * @returns The PerpNotificationsServiceMessenger.
 */
export function getPerpNotificationsServiceMessenger(
  rootMessenger: RootMessenger<
    MessengerActions<PerpNotificationsServiceMessenger>,
    MessengerEvents<PerpNotificationsServiceMessenger>
  >,
): PerpNotificationsServiceMessenger {
  return new Messenger({
    namespace: 'PerpNotificationsService',
    parent: rootMessenger,
  });
}
