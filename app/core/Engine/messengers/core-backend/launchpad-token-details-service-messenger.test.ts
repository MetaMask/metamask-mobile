import {
  Messenger,
  type MessengerActions,
  type MessengerEvents,
  type MockAnyNamespace,
  MOCK_ANY_NAMESPACE,
} from '@metamask/messenger';
import { LaunchpadTokenDetailsServiceMessenger } from '@metamask/core-backend';
import { ExtendedMessenger } from '../../../ExtendedMessenger';
import { getLaunchpadTokenDetailsServiceMessenger } from './launchpad-token-details-service-messenger';

type RootMessenger = ExtendedMessenger<
  MockAnyNamespace,
  MessengerActions<LaunchpadTokenDetailsServiceMessenger>,
  MessengerEvents<LaunchpadTokenDetailsServiceMessenger>
>;

const getRootMessenger = (): RootMessenger =>
  new ExtendedMessenger({
    namespace: MOCK_ANY_NAMESPACE,
  });

describe('getLaunchpadTokenDetailsServiceMessenger', () => {
  it('returns a messenger', () => {
    const rootMessenger = getRootMessenger();

    const messenger = getLaunchpadTokenDetailsServiceMessenger(rootMessenger);

    expect(messenger).toBeInstanceOf(Messenger);
  });

  it('delegates the allowed actions and events without throwing', () => {
    const rootMessenger = getRootMessenger();

    expect(() =>
      getLaunchpadTokenDetailsServiceMessenger(rootMessenger),
    ).not.toThrow();
  });
});
