import {
  Messenger,
  type MessengerActions,
  type MessengerEvents,
  MOCK_ANY_NAMESPACE,
  type MockAnyNamespace,
} from '@metamask/messenger';
import type { MoneyAccountLifecycleControllerMessenger } from '@metamask/money-account-lifecycle-controller';
import type { MoneyAccountPlusPayerMigratorMessenger } from '@metamask/subscription-controller';
import {
  getMoneyAccountLifecycleControllerInitMessenger,
  getMoneyAccountLifecycleControllerMessenger,
} from './money-account-lifecycle-controller-messenger';

type RootMessenger = Messenger<
  MockAnyNamespace,
  | MessengerActions<MoneyAccountLifecycleControllerMessenger>
  | MessengerActions<MoneyAccountPlusPayerMigratorMessenger>,
  | MessengerEvents<MoneyAccountLifecycleControllerMessenger>
  | MessengerEvents<MoneyAccountPlusPayerMigratorMessenger>
>;

function getRootMessenger(): RootMessenger {
  return new Messenger({
    namespace: MOCK_ANY_NAMESPACE,
  });
}

describe('getMoneyAccountLifecycleControllerMessenger', () => {
  it('returns a restricted messenger', () => {
    const rootMessenger = getRootMessenger();

    const messenger =
      getMoneyAccountLifecycleControllerMessenger(rootMessenger);

    expect(messenger).toBeInstanceOf(Messenger);
  });
});

describe('getMoneyAccountLifecycleControllerInitMessenger', () => {
  it('returns a restricted init messenger for the payer migrator', () => {
    const rootMessenger = getRootMessenger();

    const messenger =
      getMoneyAccountLifecycleControllerInitMessenger(rootMessenger);

    expect(messenger).toBeInstanceOf(Messenger);
  });
});
