import {
  MultichainAccountService,
  MultichainAccountServiceMessenger,
  SOL_ACCOUNT_PROVIDER_NAME,
  BTC_ACCOUNT_PROVIDER_NAME,
  TRX_ACCOUNT_PROVIDER_NAME,
  XLM_ACCOUNT_PROVIDER_NAME,
} from '@metamask/multichain-account-service';
import { buildMessengerClientInitRequestMock } from '../../utils/test-utils';
import { MessengerClientInitRequest } from '../../types';
import { multichainAccountServiceInit } from './multichain-account-service-init';
import {
  MultichainAccountServiceInitMessenger,
  getMultichainAccountServiceMessenger,
  getMultichainAccountServiceInitMessenger,
} from '../../messengers/multichain-account-service-messenger/multichain-account-service-messenger';
import {
  Messenger,
  MessengerActions,
  MessengerEvents,
  MOCK_ANY_NAMESPACE,
  MockAnyNamespace,
} from '@metamask/messenger';
import { ExtendedMessenger } from '../../../ExtendedMessenger';

jest.mock('@metamask/multichain-account-service');

type MockInitMessenger = Messenger<
  MockAnyNamespace,
  | MessengerActions<MultichainAccountServiceMessenger>
  | MessengerActions<MultichainAccountServiceInitMessenger>,
  | MessengerEvents<MultichainAccountServiceMessenger>
  | MessengerEvents<MultichainAccountServiceInitMessenger>
>;

function getBaseMessenger(): MockInitMessenger {
  return new Messenger<MockAnyNamespace>({
    namespace: MOCK_ANY_NAMESPACE,
  });
}

function getInitRequestMock({
  messenger = getBaseMessenger(),
}: {
  messenger?: MockInitMessenger;
} = {}): jest.Mocked<
  MessengerClientInitRequest<
    MultichainAccountServiceMessenger,
    MultichainAccountServiceInitMessenger
  >
> {
  const controllerMessenger = getMultichainAccountServiceMessenger(messenger);
  const initMessenger = getMultichainAccountServiceInitMessenger(messenger);

  const extendedControllerMessenger = new ExtendedMessenger<MockAnyNamespace>({
    namespace: MOCK_ANY_NAMESPACE,
  });

  const baseMock = buildMessengerClientInitRequestMock(
    extendedControllerMessenger,
  );

  return {
    ...baseMock,
    controllerMessenger,
    initMessenger,
  };
}

describe('MultichainAccountServiceInit', () => {
  beforeEach(() => {
    jest.resetAllMocks();
  });

  it('returns service instance', () => {
    expect(
      multichainAccountServiceInit(getInitRequestMock()).controller,
    ).toBeInstanceOf(MultichainAccountService);
  });

  it('uses built-in providers with the controller messenger', () => {
    const initRequestMock = getInitRequestMock();

    multichainAccountServiceInit(initRequestMock);

    const serviceMock = jest.mocked(MultichainAccountService);

    expect(serviceMock).toHaveBeenCalledTimes(1);
    const callArgs = serviceMock.mock.calls[0][0];

    expect(callArgs.messenger).toBe(initRequestMock.controllerMessenger);
    expect(callArgs.providers).toBeUndefined();
    expect(callArgs.providerConfigs).toBeDefined();
  });

  it('configures createAccounts with a timeout for bitcoin, tron, solana, and stellar', () => {
    multichainAccountServiceInit(getInitRequestMock());

    const callArgs = jest.mocked(MultichainAccountService).mock.calls[0][0];
    const { providerConfigs } = callArgs;

    expect(providerConfigs).toBeDefined();
    expect(
      providerConfigs?.[BTC_ACCOUNT_PROVIDER_NAME]?.createAccounts,
    ).toMatchObject({
      timeoutMs: 3000,
    });
    expect(
      providerConfigs?.[TRX_ACCOUNT_PROVIDER_NAME]?.createAccounts,
    ).toMatchObject({
      timeoutMs: 3000,
    });
    expect(
      providerConfigs?.[SOL_ACCOUNT_PROVIDER_NAME]?.createAccounts,
    ).toMatchObject({
      timeoutMs: 3000,
    });
    expect(
      providerConfigs?.[XLM_ACCOUNT_PROVIDER_NAME]?.createAccounts,
    ).toMatchObject({
      timeoutMs: 3000,
    });
  });

  it('does not call RemoteFeatureFlagController:getState during init', () => {
    const requestMock = getInitRequestMock();
    const callSpy = jest.spyOn(requestMock.initMessenger, 'call');

    multichainAccountServiceInit(requestMock);

    expect(callSpy).not.toHaveBeenCalledWith(
      'RemoteFeatureFlagController:getState',
    );
  });

  it('does not subscribe to RemoteFeatureFlagController:stateChange', () => {
    const requestMock = getInitRequestMock();
    const subscribeSpy = jest.spyOn(requestMock.initMessenger, 'subscribe');

    multichainAccountServiceInit(requestMock);

    expect(subscribeSpy).not.toHaveBeenCalledWith(
      'RemoteFeatureFlagController:stateChange',
      expect.any(Function),
    );
  });
});
