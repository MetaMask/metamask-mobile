import { MoneyAccountLifecycleController } from '@metamask/money-account-lifecycle-controller';
import { createMoneyAccountPlusPayerMigrator } from '@metamask/subscription-controller';
import { MOCK_ANY_NAMESPACE, MockAnyNamespace } from '@metamask/messenger';
import { ExtendedMessenger } from '../../ExtendedMessenger';
import { buildMessengerClientInitRequestMock } from '../utils/test-utils';
import {
  getMoneyAccountLifecycleControllerInitMessenger,
  getMoneyAccountLifecycleControllerMessenger,
} from '../messengers/money-account-lifecycle-controller-messenger';
import { moneyAccountLifecycleControllerInit } from './money-account-lifecycle-controller-init';
import { isMoneyAccountEnabled } from '../../../lib/Money/feature-flags';

jest.mock('@metamask/money-account-lifecycle-controller');
jest.mock('@metamask/subscription-controller', () => ({
  createMoneyAccountPlusPayerMigrator: jest.fn(() => ({
    id: 'money-account-plus-payer',
  })),
}));

function getInitRequestMock() {
  const baseMessenger = new ExtendedMessenger<MockAnyNamespace, never, never>({
    namespace: MOCK_ANY_NAMESPACE,
  });

  return {
    ...buildMessengerClientInitRequestMock(baseMessenger),
    controllerMessenger:
      getMoneyAccountLifecycleControllerMessenger(baseMessenger),
    initMessenger:
      getMoneyAccountLifecycleControllerInitMessenger(baseMessenger),
  };
}

describe('moneyAccountLifecycleControllerInit', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('constructs the controller gated on the Money Account flag', () => {
    const initRequest = getInitRequestMock();

    const { controller } = moneyAccountLifecycleControllerInit(initRequest);

    expect(controller).toBeInstanceOf(MoneyAccountLifecycleController);
    expect(MoneyAccountLifecycleController).toHaveBeenCalledWith({
      messenger: initRequest.controllerMessenger,
      state: initRequest.persistedState.MoneyAccountLifecycleController,
      hooks: { isEnabled: isMoneyAccountEnabled },
    });
  });

  it('registers the Money Account Plus payer migrator before initializing', () => {
    const initRequest = getInitRequestMock();

    const { controller } = moneyAccountLifecycleControllerInit(initRequest);

    expect(createMoneyAccountPlusPayerMigrator).toHaveBeenCalledWith({
      messenger: initRequest.initMessenger,
    });
    const migrator = jest.mocked(createMoneyAccountPlusPayerMigrator).mock
      .results[0].value;
    expect(controller.registerBindingMigrator).toHaveBeenCalledWith(migrator);
    const registerOrder = jest.mocked(controller.registerBindingMigrator).mock
      .invocationCallOrder[0];
    const initOrder = jest.mocked(controller.init).mock.invocationCallOrder[0];
    expect(registerOrder).toBeLessThan(initOrder);
  });

  it('initializes the controller', () => {
    const { controller } =
      moneyAccountLifecycleControllerInit(getInitRequestMock());

    expect(controller.init).toHaveBeenCalledTimes(1);
  });
});
