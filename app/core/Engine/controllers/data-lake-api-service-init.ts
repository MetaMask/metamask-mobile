import {
  DataLakeApiService,
  type DataLakeApiServiceMessenger,
} from '@metamask/perps-controller';
import type { MessengerClientInitFunction } from '../types';

/**
 * Initialize the DataLakeApiService.
 *
 * @param request - The request object.
 * @param request.controllerMessenger - The messenger to use for the service.
 * @returns The initialized DataLakeApiService.
 */
export const dataLakeApiServiceInit: MessengerClientInitFunction<
  DataLakeApiService,
  DataLakeApiServiceMessenger
> = ({ controllerMessenger }) => {
  const controller = new DataLakeApiService({
    messenger: controllerMessenger,
    fetch: fetch.bind(globalThis),
  });

  return { controller };
};
