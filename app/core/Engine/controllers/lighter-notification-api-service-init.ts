import {
  LighterNotificationApiService,
  type LighterNotificationApiServiceMessenger,
} from '@metamask/perps-controller';
import type { MessengerClientInitFunction } from '../types';

/**
 * Initialize the LighterNotificationApiService.
 *
 * @param request - The request object.
 * @param request.controllerMessenger - The messenger to use for the service.
 * @returns The initialized LighterNotificationApiService.
 */
export const lighterNotificationApiServiceInit: MessengerClientInitFunction<
  LighterNotificationApiService,
  LighterNotificationApiServiceMessenger
> = ({ controllerMessenger }) => {
  const controller = new LighterNotificationApiService({
    messenger: controllerMessenger,
    fetch: fetch.bind(globalThis),
  });

  return { controller };
};
