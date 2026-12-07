import {
  PerpNotificationsService,
  type PerpNotificationsServiceMessenger,
} from '@metamask/notification-services-controller/notification-services';
import type { MessengerClientInitFunction } from '../types';

/**
 * Initialize the PerpNotificationsService.
 *
 * @param request - The request object.
 * @param request.controllerMessenger - The messenger to use for the service.
 * @returns The initialized PerpNotificationsService.
 */
export const perpNotificationsServiceInit: MessengerClientInitFunction<
  PerpNotificationsService,
  PerpNotificationsServiceMessenger
> = ({ controllerMessenger }) => {
  const controller = new PerpNotificationsService({
    messenger: controllerMessenger,
    fetch: fetch.bind(globalThis),
  });

  return { controller };
};
