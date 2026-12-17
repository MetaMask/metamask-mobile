import {
  LaunchpadTokenDetailsServiceMessenger,
  LAUNCHPAD_TDP_SERVICE_ALLOWED_ACTIONS,
  LAUNCHPAD_TDP_SERVICE_ALLOWED_EVENTS,
} from '@metamask/core-backend';
import { RootMessenger } from '../../types';
import {
  Messenger,
  MessengerActions,
  MessengerEvents,
} from '@metamask/messenger';

/**
 * Get a messenger for the launchpad token details service. This is scoped to
 * the actions and events that the launchpad token details service is allowed
 * to handle.
 *
 * @param rootMessenger - The root messenger.
 * @returns The LaunchpadTokenDetailsServiceMessenger.
 */
export function getLaunchpadTokenDetailsServiceMessenger(
  rootMessenger: RootMessenger<
    MessengerActions<LaunchpadTokenDetailsServiceMessenger>,
    MessengerEvents<LaunchpadTokenDetailsServiceMessenger>
  >,
): LaunchpadTokenDetailsServiceMessenger {
  const messenger: LaunchpadTokenDetailsServiceMessenger = new Messenger({
    namespace: 'LaunchpadTokenDetailsService',
    parent: rootMessenger,
  });
  rootMessenger.delegate({
    actions: [...LAUNCHPAD_TDP_SERVICE_ALLOWED_ACTIONS],
    events: [...LAUNCHPAD_TDP_SERVICE_ALLOWED_EVENTS],
    messenger,
  });
  return messenger;
}
