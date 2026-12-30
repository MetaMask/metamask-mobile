import {
  Messenger,
  type MessengerActions,
  type MessengerEvents,
  MOCK_ANY_NAMESPACE,
  type MockAnyNamespace,
} from '@metamask/messenger';
import {
  getMultichainApiMethodMiddlewareMessenger,
  MultichainApiMethodMiddlewareMessenger,
} from './multichain-api-method-middleware-messenger';

type RootMessenger = Messenger<
  MockAnyNamespace,
  MessengerActions<MultichainApiMethodMiddlewareMessenger>,
  MessengerEvents<MultichainApiMethodMiddlewareMessenger>
>;

function getRootMessenger(): RootMessenger {
  return new Messenger({
    namespace: MOCK_ANY_NAMESPACE,
  });
}

describe('getMultichainApiMethodMiddlewareMessenger', () => {
  it('returns a messenger', () => {
    const rootMessenger: RootMessenger = getRootMessenger();
    const messenger = getMultichainApiMethodMiddlewareMessenger(rootMessenger);

    expect(messenger).toBeInstanceOf(Messenger);
  });

  it('delegates the actions the multichain API method handlers resolve through', () => {
    const rootMessenger: RootMessenger = getRootMessenger();
    const messenger = getMultichainApiMethodMiddlewareMessenger(rootMessenger);

    expect(messenger.getRegisteredActionTypes()).toStrictEqual(
      expect.arrayContaining([
        'AccountsController:listAccounts',
        'AnalyticsController:trackEvent',
        'AccountTreeController:getAccountContextByAddress',
        'AccountTreeController:getAccountGroupObject',
        'MultichainRoutingService:getSupportedAccounts',
        'MultichainRoutingService:getSupportedMethods',
        'MultichainRoutingService:handleRequest',
        'MultichainRoutingService:isSupportedScope',
        'NetworkController:findNetworkClientIdByChainId',
        'NetworkController:getNetworkConfigurationByChainId',
        'NetworkController:getState',
        'PermissionController:getCaveat',
        'PermissionController:requestPermissions',
        'PermissionController:revokePermission',
        'PermissionController:updateCaveat',
      ]),
    );
  });

  it('calls a delegated action through the root messenger', () => {
    const rootMessenger = getRootMessenger();
    const listAccounts = jest.fn().mockReturnValue([]);
    rootMessenger.registerActionHandler(
      'AccountsController:listAccounts',
      listAccounts,
    );

    const messenger = getMultichainApiMethodMiddlewareMessenger(rootMessenger);

    expect(messenger.call('AccountsController:listAccounts')).toStrictEqual([]);
    expect(listAccounts).toHaveBeenCalledTimes(1);
  });
});
