import {
  Messenger,
  type MessengerActions,
  type MessengerEvents,
  MOCK_ANY_NAMESPACE,
  type MockAnyNamespace,
} from '@metamask/messenger';
import type { PerpNotificationsServiceMessenger } from '@metamask/notification-services-controller/notification-services';
import { getPerpNotificationsServiceMessenger } from './perp-notifications-service-messenger';

type RootMessenger = Messenger<
  MockAnyNamespace,
  MessengerActions<PerpNotificationsServiceMessenger>,
  MessengerEvents<PerpNotificationsServiceMessenger>
>;

function getRootMessenger(): RootMessenger {
  return new Messenger({
    namespace: MOCK_ANY_NAMESPACE,
  });
}

describe('getPerpNotificationsServiceMessenger', () => {
  it('returns a messenger', () => {
    const rootMessenger = getRootMessenger();
    const serviceMessenger =
      getPerpNotificationsServiceMessenger(rootMessenger);

    expect(serviceMessenger).toBeInstanceOf(Messenger);
  });
});
