import {
  Messenger,
  type MessengerActions,
  type MessengerEvents,
} from '@metamask/messenger';
import type { DataLakeApiServiceMessenger } from '@metamask/perps-controller';
import type { RootMessenger } from '../types';

/**
 * Get the messenger for the DataLakeApiService.
 *
 * @param rootMessenger - The root messenger.
 * @returns The DataLakeApiServiceMessenger.
 */
export function getDataLakeApiServiceMessenger(
  rootMessenger: RootMessenger<
    MessengerActions<DataLakeApiServiceMessenger>,
    MessengerEvents<DataLakeApiServiceMessenger>
  >,
): DataLakeApiServiceMessenger {
  return new Messenger({
    namespace: 'DataLakeApiService',
    parent: rootMessenger,
  });
}
