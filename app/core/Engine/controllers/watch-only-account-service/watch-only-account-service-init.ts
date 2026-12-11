import { WatchOnlyAccountService } from '@metamask/watch-only-account-service';
import type { MessengerClientInitFunction } from '../../types';
import type { WatchOnlyAccountServiceMessenger } from '../../messengers/watch-only-account-service-messenger/watch-only-account-service-messenger';
import { isWatchOnlyAccountsBuildEnabled } from '../../../../constants/featureFlags';

/**
 * Initialize the watch-only account service. Development-only: `Engine.ts`
 * loads this module only when the build gate is on, so release bundles never
 * include the package.
 *
 * @param request - The request object.
 * @param request.controllerMessenger - The messenger to use for the service.
 * @returns The initialized service.
 */
export const watchOnlyAccountServiceInit: MessengerClientInitFunction<
  WatchOnlyAccountService,
  WatchOnlyAccountServiceMessenger
> = ({ controllerMessenger }) => {
  const controller = new WatchOnlyAccountService({
    messenger: controllerMessenger,
    isEnabled: isWatchOnlyAccountsBuildEnabled,
  });

  return { controller };
};
