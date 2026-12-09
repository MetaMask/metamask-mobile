import {
  Messenger,
  type MessengerActions,
  type MessengerEvents,
  MOCK_ANY_NAMESPACE,
  type MockAnyNamespace,
} from '@metamask/messenger';
import type { DataLakeApiServiceMessenger } from '@metamask/perps-controller';
import { getDataLakeApiServiceMessenger } from './data-lake-api-service-messenger';

type RootMessenger = Messenger<
  MockAnyNamespace,
  MessengerActions<DataLakeApiServiceMessenger>,
  MessengerEvents<DataLakeApiServiceMessenger>
>;

function getRootMessenger(): RootMessenger {
  return new Messenger({
    namespace: MOCK_ANY_NAMESPACE,
  });
}

describe('getDataLakeApiServiceMessenger', () => {
  it('returns a messenger', () => {
    const rootMessenger = getRootMessenger();
    const serviceMessenger = getDataLakeApiServiceMessenger(rootMessenger);

    expect(serviceMessenger).toBeInstanceOf(Messenger);
  });
});
