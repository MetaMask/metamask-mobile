import type { RootMessenger } from '../../../core/Engine/types';
import { Messenger } from '@metamask/messenger';
import { AnalyticsControllerActions } from '@metamask/analytics-controller';

type AccountTreeControllerInitMessengerActions = AnalyticsControllerActions;

export type AccountTreeControllerInitMessenger = ReturnType<
  typeof getAccountTreeControllerInitMessenger
>;

/**
 * Get the messenger for the Mobile account tree analytics callback.
 *
 * @param rootMessenger - The root messenger.
 * @returns The AccountTreeControllerInitMessenger.
 */
export function getAccountTreeControllerInitMessenger(
  rootMessenger: RootMessenger,
) {
  const messenger = new Messenger<
    'AccountTreeControllerInit',
    AccountTreeControllerInitMessengerActions,
    never,
    RootMessenger
  >({
    namespace: 'AccountTreeControllerInit',
    parent: rootMessenger,
  });
  rootMessenger.delegate({
    actions: ['AnalyticsController:trackEvent'],
    messenger,
  });
  return messenger;
}
