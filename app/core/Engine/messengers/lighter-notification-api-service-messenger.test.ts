import {
  Messenger,
  type MessengerActions,
  type MessengerEvents,
  MOCK_ANY_NAMESPACE,
  type MockAnyNamespace,
} from '@metamask/messenger';
import type { LighterNotificationApiServiceMessenger } from '@metamask/perps-controller';
import { getLighterNotificationApiServiceMessenger } from './lighter-notification-api-service-messenger';

type RootMessenger = Messenger<
  MockAnyNamespace,
  MessengerActions<LighterNotificationApiServiceMessenger>,
  MessengerEvents<LighterNotificationApiServiceMessenger>
>;

function getRootMessenger(): RootMessenger {
  return new Messenger({
    namespace: MOCK_ANY_NAMESPACE,
  });
}

describe('getLighterNotificationApiServiceMessenger', () => {
  it('returns a messenger', () => {
    const rootMessenger = getRootMessenger();
    const serviceMessenger =
      getLighterNotificationApiServiceMessenger(rootMessenger);

    expect(serviceMessenger).toBeInstanceOf(Messenger);
  });
});
