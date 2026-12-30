import getDefaultBridgeParams from '../SDKConnect/getDefaultBridgeParams';
import BackgroundBridge from './BackgroundBridge';
import Engine from '../Engine';
import { getPermittedAccounts } from '../Permissions';
import AppConstants from '../../core/AppConstants';
import {
  Caip25CaveatType,
  KnownSessionProperties,
  getSessionProperties,
} from '@metamask/chain-agnostic-permission';
import { createMultichainApiMethodMiddleware } from '../RPCMethods/utils';
import Logger from '../../util/Logger';
import {
  EthAccountType,
  SolAccountType,
  SolScope,
  TrxAccountType,
  TrxScope,
} from '@metamask/keyring-api';
import { sessionCapabilities } from '../RPCMethods/getSessionCapabilities';
import {
  METAMASK_CONNECT_UNKNOWN_ORIGIN,
  WALLETCONNECT_UNKNOWN_ORIGIN,
} from '../WalletConnect/multichain/router';

jest.mock('../Engine', () => {
  const controllerMessengerCall = jest.fn().mockImplementation((method) => {
    if (method === 'SelectedNetworkController:getNetworkClientIdForDomain') {
      return 'mainnet';
    }
    if (method === 'NetworkController:getNetworkClientById') {
      return {
        configuration: {
          chainId: '0x1',
          ticker: 'ETH',
        },
      };
    }
    if (
      method === 'AccountTreeController:getAccountsFromSelectedAccountGroup'
    ) {
      return [];
    }
    return undefined;
  });
  return {
    init: jest.fn(),
    acceptPrivacyPolicy: jest.fn(),
    rejectPrivacyPolicy: jest.fn(),
    controllerMessenger: {
      call: controllerMessengerCall,
      subscribe: jest.fn(),
      tryUnsubscribe: jest.fn(),
      unsubscribe: jest.fn(),
      revoke: jest.fn(),
      // Mirror Messenger#delegate so child messengers created by the bridges
      // route their delegated actions back to the mocked `call` above.
      delegate: jest.fn(({ messenger, actions }) => {
        actions.forEach((action) => {
          messenger._internalRegisterDelegatedActionHandler(action, (...args) =>
            controllerMessengerCall(action, ...args),
          );
        });
      }),
    },
    context: {
      AccountsController: {
        name: 'AccountsController',
        listAccounts: jest.fn(),
        listMultichainAccounts: jest.fn(),
        getSelectedAccount: jest.fn(),
        getAccountByAddress: jest.fn(),
      },
      PermissionController: {
        name: 'PermissionController',
        createPermissionMiddleware: jest.fn(),
        requestPermissions: jest.fn(),
        getCaveat: jest.fn(),
        updateCaveat: jest.fn(),
        revokePermission: jest.fn(),
        revokePermissions: jest.fn(),
        getPermissions: jest.fn(),
        hasPermissions: jest.fn(),
        hasPermission: jest.fn(),
        executeRestrictedMethod: jest.fn(),
        state: {
          subjects: {},
        },
      },
      PreferencesController: {
        state: {},
      },
      SelectedNetworkController: {
        getProviderAndBlockTracker: jest.fn(),
      },
      KeyringController: {
        setLocked: jest.fn(),
        createNewVaultAndRestore: jest.fn(),
        createNewVaultAndKeychain: jest.fn(),
        isUnlocked: jest.fn().mockReturnValue(true),
        state: {
          vault: 'vault',
        },
      },
      NetworkController: {
        getNetworkConfigurationByChainId: jest.fn(),
        getNetworkClientById: jest.fn(() => ({
          configuration: {
            chainId: '0x1',
            ticker: 'ETH',
          },
        })),
        findNetworkClientIdByChainId: jest.fn(),
      },
      TransactionController: {
        addTransaction: jest.fn(),
        addTransactionBatch: jest.fn(),
        isAtomicBatchSupported: jest.fn(),
      },
      ApprovalController: {
        addAndShowApprovalRequest: jest.fn(),
      },
    },
  };
});

jest.mock('../Permissions', () => ({
  ...jest.requireActual('../Permissions'),
  getPermittedAccounts: jest.fn(),
}));

jest.mock('../RPCMethods/getSessionCapabilities', () => ({
  buildGetCapabilitiesHooks: jest.fn(() => ({})),
  sessionCapabilities: {
    getCapabilities: jest.fn(async () => ({
      '0x1': { atomic: { status: 'supported' } },
    })),
  },
}));

// Wrap the real createMultichainApiMethodMiddleware so we can inspect the
// options object (and its getCapabilities hook) that BackgroundBridge wires up,
// while preserving the actual middleware behaviour for every other test.
jest.mock('../RPCMethods/utils', () => {
  const actual = jest.requireActual('../RPCMethods/utils');
  return {
    ...actual,
    createMultichainApiMethodMiddleware: jest.fn(
      actual.createMultichainApiMethodMiddleware,
    ),
  };
});

// Wrap the real getSessionProperties so individual tests can force it to throw
// and exercise the scopes-only fallback path in notifyCaipAuthorizationChange.
jest.mock('@metamask/chain-agnostic-permission', () => {
  const actual = jest.requireActual('@metamask/chain-agnostic-permission');
  return {
    ...actual,
    getSessionProperties: jest.fn(actual.getSessionProperties),
  };
});

// Must be constructable (`new EthQuery(...)`): RN 0.85's babel preset no
// longer downlevels arrow functions, so a plain arrow mock throws under `new`.
jest.mock('@metamask/eth-query', () =>
  jest.fn(() => ({
    sendAsync: jest.fn().mockResolvedValue(1),
  })),
);

jest.mock('../../store', () => ({
  ...jest.requireActual('../../store'),
  store: {
    getState: () => ({
      inpageProvider: {
        networkId: '',
      },
      engine: {
        backgroundState: {
          NetworkController: {
            networksMetadata: { 1: { status: false } },
            selectedNetworkClientId: '1',
          },
        },
      },
    }),
  },
}));

jest.mock('pump');
jest.mock('@metamask/eth-json-rpc-filters');
jest.mock('@metamask/eth-json-rpc-filters/subscriptionManager', () => () => ({
  events: {
    on: jest.fn(),
  },
}));

function setupBackgroundBridge(url, isMMSDK = false, overrides = {}) {
  // Arrange
  const {
    AccountsController,
    PermissionController,
    SelectedNetworkController,
    NetworkController,
    TransactionController,
  } = Engine.context;

  const mockAddress = '0x742C3cF9Af45f91B109a81EfEaf11535ECDe9571';

  // Setup required mocks for account and permissions
  AccountsController.getSelectedAccount.mockReturnValue({
    address: mockAddress,
  });
  AccountsController.listMultichainAccounts.mockReturnValue([
    {
      address: '123',
      metadata: {
        lastSelected: 1,
      },
    },
    {
      address: '456',
      metadata: {
        lastSelected: 2,
      },
    },
  ]);

  // Setup permission controller mocks
  PermissionController.getPermissions.mockReturnValue({
    bind: jest.fn(),
  });
  PermissionController.hasPermissions.mockReturnValue({
    bind: jest.fn(),
  });
  PermissionController.executeRestrictedMethod.mockReturnValue({
    bind: jest.fn(),
  });
  PermissionController.updateCaveat.mockReturnValue(jest.fn());

  // Setup network controller mocks
  NetworkController.getNetworkConfigurationByChainId.mockReturnValue({
    bind: jest.fn(),
  });
  SelectedNetworkController.getProviderAndBlockTracker.mockReturnValue({
    provider: {},
  });

  // Setup transaction controller mocks
  TransactionController.addTransaction.mockResolvedValue({
    bind: jest.fn(),
  });
  TransactionController.addTransactionBatch.mockResolvedValue({
    bind: jest.fn(),
  });
  TransactionController.isAtomicBatchSupported.mockResolvedValue({
    bind: jest.fn(),
  });

  // Mock getPermittedAccounts to return the address
  getPermittedAccounts.mockReturnValue([mockAddress]);

  const defaultBridgeParams = getDefaultBridgeParams({
    originatorInfo: {
      url: 'string',
      title: 'title',
      platform: 'platform',
      dappId: '000',
    },
    clientId: 'clientId',
    connected: true,
  });

  // Act
  const bridge = new BackgroundBridge({
    webview: null,
    channelId: 'clientId',
    url,
    isRemoteConn: true,
    isMMSDK,
    ...defaultBridgeParams,
    ...overrides,
  });

  // Setup the engine property to support sendNotificationEip1193
  bridge.engine = {
    emit: jest.fn(),
  };

  return bridge;
}

const mockAccountTreeController = (accounts) => {
  Engine.controllerMessenger.call = jest
    .fn()
    .mockImplementation((method, params) => {
      if (method === 'SelectedNetworkController:getNetworkClientIdForDomain') {
        return 'mainnet';
      }

      if (method === 'NetworkController:getNetworkClientById') {
        return {
          configuration: {
            chainId: '0x1',
            ticker: 'ETH',
          },
        };
      }

      if (
        method === 'AccountTreeController:getAccountsFromSelectedAccountGroup'
      ) {
        // Filter accounts by type if params.type is specified
        if (params?.type) {
          return accounts.filter((account) => account.type === params.type);
        }
        return accounts;
      }

      // Default return for other methods
      return undefined;
    });
};

describe('BackgroundBridge', () => {
  const { PermissionController } = Engine.context;

  beforeEach(() => jest.clearAllMocks());

  describe('constructor', () => {
    it('requests getProviderNetworkState from origin getter when network state is updated', async () => {
      const mockNetworkState = {
        chainId: '0x2',
        networkVersion: '2',
      };
      const url = 'https://www.mock.io';
      const bridge = setupBackgroundBridge(url);
      const mmBridge = setupBackgroundBridge(url, true);
      // Mock the getProviderNetworkState method to return the expected network state
      const getProviderSpy = jest
        .spyOn(bridge, 'getProviderNetworkState')
        .mockResolvedValue(mockNetworkState);

      const mmGetProviderSpy = jest
        .spyOn(mmBridge, 'getProviderNetworkState')
        .mockResolvedValue(mockNetworkState);

      await bridge.onStateUpdate();
      await mmBridge.onStateUpdate();
      // Verify the spy was called with the correct URL
      expect(getProviderSpy).toHaveBeenCalledWith(new URL(url).origin);
      expect(mmGetProviderSpy).toHaveBeenCalledWith(mmBridge.channelId);
    });

    it('notifies of chain changes when network state is updated', async () => {
      // Create the new network state with a different chain
      const mockNetworkState = {
        chainId: '0x2',
        networkVersion: '2',
      };
      // Create the new network state with a different chain
      const oldMockNetworkState = {
        chainId: '0x1',
        networkVersion: '1',
      };
      const url = 'https://www.mock.io';
      const bridge = setupBackgroundBridge(url);
      const sendNotificationSpy = jest.spyOn(bridge, 'sendNotificationEip1193');
      const getProviderSpy = jest.spyOn(bridge, 'getProviderNetworkState');

      expect(bridge.lastChainIdSent).toBe(oldMockNetworkState.chainId);
      expect(bridge.networkVersionSent).toBe(
        oldMockNetworkState.networkVersion,
      );

      // Trigger emulated initial state update
      getProviderSpy.mockResolvedValue(mockNetworkState);
      await bridge.onStateUpdate();

      expect(sendNotificationSpy).toHaveBeenCalledWith({
        method: AppConstants.NOTIFICATION_NAMES.chainChanged,
        params: mockNetworkState,
      });
      expect(bridge.lastChainIdSent).toBe(mockNetworkState.chainId);
      expect(bridge.networkVersionSent).toBe(mockNetworkState.networkVersion);

      getProviderSpy.mockResolvedValue(oldMockNetworkState);
      await bridge.onStateUpdate();

      expect(bridge.lastChainIdSent).toBe(oldMockNetworkState.chainId);
      expect(bridge.networkVersionSent).toBe(
        oldMockNetworkState.networkVersion,
      );
      expect(sendNotificationSpy).toHaveBeenCalledWith({
        method: AppConstants.NOTIFICATION_NAMES.chainChanged,
        params: oldMockNetworkState,
      });
    });
  });

  describe('onMessage', () => {
    let bridge;
    let mockPort;
    beforeEach(() => {
      bridge = setupBackgroundBridge('https://portfolio.metamask.io/');
      mockPort = bridge.port;
      mockPort.emit = jest.fn();
      console.warn = jest.fn();
    });

    afterEach(() => {
      jest.clearAllMocks();
    });

    describe('WalletConnect or SDK connection', () => {
      it('emits message to port regardless of message origin', () => {
        const message = {
          origin: 'https://non-matching-url.com',
          name: 'test-message',
          data: { method: 'eth_requestAccounts' },
        };

        bridge = setupBackgroundBridge('https://portfolio.metamask.io/', true);
        mockPort = bridge.port;
        mockPort.emit = jest.fn();
        console.warn = jest.fn();
        bridge.onMessage(message);

        expect(mockPort.emit).toHaveBeenCalledWith('message', {
          name: message.name,
          data: message.data,
        });
        expect(console.warn).not.toHaveBeenCalled();
      });
    });

    describe('BrowserTab connection', () => {
      it('emits message to port when origin matches bridge origin', () => {
        const message = {
          origin: 'https://portfolio.metamask.io',
          name: 'test-message',
          data: { method: 'eth_requestAccounts' },
        };

        bridge = setupBackgroundBridge('https://portfolio.metamask.io/');
        mockPort = bridge.port;
        mockPort.emit = jest.fn();
        console.warn = jest.fn();
        bridge.onMessage(message);

        expect(mockPort.emit).toHaveBeenCalledWith('message', {
          name: message.name,
          data: message.data,
        });
        expect(console.warn).not.toHaveBeenCalled();
      });

      it('blocks message and logs warning when origin does not match', () => {
        const message = {
          origin: 'https://malicious.com',
          name: 'test-message',
          data: { method: 'eth_requestAccounts' },
        };

        bridge = setupBackgroundBridge('https://portfolio.metamask.io/');
        mockPort = bridge.port;
        mockPort.emit = jest.fn();
        console.warn = jest.fn();
        bridge.onMessage(message);

        expect(mockPort.emit).not.toHaveBeenCalled();
        expect(console.warn).toHaveBeenCalled();
      });

      it('handles different subdomains as different origins', () => {
        const message = {
          origin: 'https://dapp.metamask.io',
          name: 'test-message',
          data: { method: 'eth_requestAccounts' },
        };

        bridge = setupBackgroundBridge('https://portfolio.metamask.io/');
        mockPort = bridge.port;
        mockPort.emit = jest.fn();
        console.warn = jest.fn();
        bridge.onMessage(message);

        expect(mockPort.emit).not.toHaveBeenCalled();
        expect(console.warn).toHaveBeenCalled();
      });
    });
  });

  describe('notifySolanaAccountChangedForCurrentAccount', () => {
    it('emits nothing if there is no CAIP-25 permission', () => {
      const url = 'https://www.mock.io';
      const bridge = setupBackgroundBridge(url);
      const sendNotificationSpy = jest.spyOn(
        bridge,
        'sendNotificationMultichain',
      );

      bridge.notifySolanaAccountChangedForCurrentAccount();

      expect(sendNotificationSpy).not.toHaveBeenCalled();
    });

    it('emits nothing if there are no permitted solana scopes and `solana_accountChanged_notifications` session property is set', () => {
      const url = 'https://www.mock.io';
      const bridge = setupBackgroundBridge(url);
      const sendNotificationSpy = jest.spyOn(
        bridge,
        'sendNotificationMultichain',
      );
      PermissionController.getCaveat.mockReturnValue({
        type: Caip25CaveatType,
        value: {
          requiredScopes: {},
          optionalScopes: {
            'eip155:1': {
              accounts: [],
            },
          },
          isMultichainOrigin: true,
          sessionProperties: {
            solana_accountChanged_notifications: true,
          },
        },
      });

      bridge.notifySolanaAccountChangedForCurrentAccount();

      expect(sendNotificationSpy).not.toHaveBeenCalled();
    });

    it('emits nothing if there are permitted solana accounts, but the `solana_accountChanged_notifications` session property is not set', () => {
      const url = 'https://www.mock.io';
      const bridge = setupBackgroundBridge(url);
      const sendNotificationSpy = jest.spyOn(
        bridge,
        'sendNotificationMultichain',
      );
      PermissionController.getCaveat.mockReturnValue({
        type: Caip25CaveatType,
        value: {
          requiredScopes: {},
          optionalScopes: {
            [SolScope.Mainnet]: {
              accounts: [`${SolScope.Mainnet}:someaddress`],
            },
          },
          isMultichainOrigin: true,
          sessionProperties: {},
        },
      });

      bridge.notifySolanaAccountChangedForCurrentAccount();

      expect(sendNotificationSpy).not.toHaveBeenCalled();
    });

    it('emits nothing if there are permitted solana scopes but no accounts and the `solana_accountChanged_notifications` session property is set', () => {
      const url = 'https://www.mock.io';
      const bridge = setupBackgroundBridge(url);
      const sendNotificationSpy = jest.spyOn(
        bridge,
        'sendNotificationMultichain',
      );
      PermissionController.getCaveat.mockReturnValue({
        type: Caip25CaveatType,
        value: {
          requiredScopes: {},
          optionalScopes: {
            [SolScope.Mainnet]: {
              accounts: [],
            },
          },
          isMultichainOrigin: true,
          sessionProperties: {
            solana_accountChanged_notifications: true,
          },
        },
      });

      bridge.notifySolanaAccountChangedForCurrentAccount();

      expect(sendNotificationSpy).not.toHaveBeenCalled();
    });

    it('emits a solana accountChanged event when there are permitted solana accounts and the `solana_accountChanged_notifications` session property is set', () => {
      const url = 'https://www.mock.io';
      const bridge = setupBackgroundBridge(url);
      const sendNotificationSpy = jest.spyOn(
        bridge,
        'sendNotificationMultichain',
      );
      PermissionController.getCaveat.mockReturnValue({
        type: Caip25CaveatType,
        value: {
          requiredScopes: {},
          optionalScopes: {
            [SolScope.Mainnet]: {
              accounts: [`${SolScope.Mainnet}:someaddress`],
            },
          },
          isMultichainOrigin: true,
          sessionProperties: {
            solana_accountChanged_notifications: true,
          },
        },
      });

      bridge.notifySolanaAccountChangedForCurrentAccount();

      expect(sendNotificationSpy).toHaveBeenCalledWith({
        method: 'wallet_notify',
        params: {
          notification: {
            method: 'metamask_accountsChanged',
            params: ['someaddress'],
          },
          scope: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
        },
      });
    });

    it('prioritizes solana account from selected account group over scope accounts', () => {
      const url = 'https://www.mock.io';
      const bridge = setupBackgroundBridge(url);
      const sendNotificationSpy = jest.spyOn(
        bridge,
        'sendNotificationMultichain',
      );

      const selectedGroupSolanaAccount = {
        type: SolAccountType.DataAccount,
        address: '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU',
      };
      mockAccountTreeController([selectedGroupSolanaAccount]);

      PermissionController.getCaveat.mockReturnValue({
        type: Caip25CaveatType,
        value: {
          requiredScopes: {},
          optionalScopes: {
            [SolScope.Mainnet]: {
              accounts: [
                `${SolScope.Mainnet}:9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM`,
              ],
            },
          },
          isMultichainOrigin: true,
          sessionProperties: {
            [KnownSessionProperties.SolanaAccountChangedNotifications]: true,
          },
        },
      });

      bridge.notifySolanaAccountChangedForCurrentAccount();

      expect(sendNotificationSpy).toHaveBeenCalledWith({
        method: 'wallet_notify',
        params: {
          notification: {
            method: 'metamask_accountsChanged',
            params: ['7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU'],
          },
          scope: SolScope.Mainnet,
        },
      });
    });
  });

  describe('handleSolanaAccountChangedFromScopeChanges', () => {
    it('emits nothing if the current and previous permissions both did not have `solana_accountChanged_notifications` session property set', () => {
      const url = 'https://www.mock.io';
      const bridge = setupBackgroundBridge(url);
      const sendNotificationSpy = jest.spyOn(
        bridge,
        'sendNotificationMultichain',
      );

      const currentValue = {
        requiredScopes: {},
        optionalScopes: {
          [SolScope.Mainnet]: {
            accounts: [`${SolScope.Mainnet}:456`],
          },
        },
        isMultichainOrigin: true,
        sessionProperties: {},
      };

      const previousValue = {
        requiredScopes: {},
        optionalScopes: {
          [SolScope.Mainnet]: {
            accounts: [`${SolScope.Mainnet}:123`],
          },
        },
        isMultichainOrigin: true,
        sessionProperties: {},
      };

      bridge.handleSolanaAccountChangedFromScopeChanges(
        currentValue,
        previousValue,
      );

      expect(sendNotificationSpy).not.toHaveBeenCalled();
    });

    it('emits nothing if currently and previously selected solana accounts did not change', () => {
      const url = 'https://www.mock.io';
      const bridge = setupBackgroundBridge(url);
      const sendNotificationSpy = jest.spyOn(
        bridge,
        'sendNotificationMultichain',
      );

      const currentValue = {
        requiredScopes: {},
        optionalScopes: {
          [SolScope.Mainnet]: {
            accounts: [`${SolScope.Mainnet}:123`],
          },
        },
        isMultichainOrigin: true,
        sessionProperties: {
          solana_accountChanged_notifications: true,
        },
      };

      const previousValue = {
        requiredScopes: {},
        optionalScopes: {
          [SolScope.Mainnet]: {
            accounts: [`${SolScope.Mainnet}:123`],
          },
        },
        isMultichainOrigin: true,
        sessionProperties: {
          solana_accountChanged_notifications: true,
        },
      };

      bridge.handleSolanaAccountChangedFromScopeChanges(
        currentValue,
        previousValue,
      );

      expect(sendNotificationSpy).not.toHaveBeenCalled();
    });

    it('emits the currently selected solana account if the currently selected solana accounts did change', () => {
      const url = 'https://www.mock.io';
      const bridge = setupBackgroundBridge(url);
      const sendNotificationSpy = jest.spyOn(
        bridge,
        'sendNotificationMultichain',
      );

      const currentValue = {
        requiredScopes: {},
        optionalScopes: {
          [SolScope.Mainnet]: {
            accounts: [`${SolScope.Mainnet}:456`],
          },
        },
        isMultichainOrigin: true,
        sessionProperties: {
          solana_accountChanged_notifications: true,
        },
      };

      const previousValue = {
        requiredScopes: {},
        optionalScopes: {
          [SolScope.Mainnet]: {
            accounts: [`${SolScope.Mainnet}:123`],
          },
        },
        isMultichainOrigin: true,
        sessionProperties: {
          solana_accountChanged_notifications: true,
        },
      };

      bridge.handleSolanaAccountChangedFromScopeChanges(
        currentValue,
        previousValue,
      );

      expect(sendNotificationSpy).toHaveBeenCalledWith({
        method: 'wallet_notify',
        params: {
          notification: {
            method: 'metamask_accountsChanged',
            params: ['456'],
          },
          scope: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
        },
      });
    });
  });

  describe('handleSolanaAccountChangedFromSelectedAccountChanges', () => {
    it('emits nothing if the selected account is not a solana account', () => {
      const url = 'https://www.mock.io';
      const bridge = setupBackgroundBridge(url);
      const sendNotificationSpy = jest.spyOn(
        bridge,
        'sendNotificationMultichain',
      );
      PermissionController.getCaveat.mockReturnValue({
        type: Caip25CaveatType,
        value: {
          requiredScopes: {},
          optionalScopes: {
            [SolScope.Mainnet]: {
              accounts: [`${SolScope.Mainnet}:someaddress`],
            },
          },
          isMultichainOrigin: true,
          sessionProperties: {
            solana_accountChanged_notifications: true,
          },
        },
      });

      bridge.handleSolanaAccountChangedFromSelectedAccountChanges({
        type: EthAccountType.Eoa,
        address: 'someaddress',
      });

      expect(sendNotificationSpy).not.toHaveBeenCalled();
    });

    it('emits nothing if the selected account did not change from the last seen solana account', () => {
      const url = 'https://www.mock.io';
      const bridge = setupBackgroundBridge(url);
      const sendNotificationSpy = jest.spyOn(
        bridge,
        'sendNotificationMultichain',
      );
      PermissionController.getCaveat.mockReturnValue({
        type: Caip25CaveatType,
        value: {
          requiredScopes: {},
          optionalScopes: {
            [SolScope.Mainnet]: {
              accounts: [`${SolScope.Mainnet}:someaddress`],
            },
          },
          isMultichainOrigin: true,
          sessionProperties: {
            solana_accountChanged_notifications: true,
          },
        },
      });
      bridge.lastSelectedSolanaAccountAddress = 'someaddress';

      bridge.handleSolanaAccountChangedFromSelectedAccountChanges({
        type: SolAccountType.DataAccount,
        address: 'someaddress',
      });

      expect(sendNotificationSpy).not.toHaveBeenCalled();
    });

    it('emits nothing if there is no CAIP-25 permission', () => {
      const url = 'https://www.mock.io';
      const bridge = setupBackgroundBridge(url);
      const sendNotificationSpy = jest.spyOn(
        bridge,
        'sendNotificationMultichain',
      );
      PermissionController.getCaveat.mockReturnValue();

      bridge.handleSolanaAccountChangedFromSelectedAccountChanges({
        type: SolAccountType.DataAccount,
        address: 'someaddress',
      });

      expect(sendNotificationSpy).not.toHaveBeenCalled();
    });

    it('emits nothing if the `solana_accountChanged_notifications` session property is not set', () => {
      const url = 'https://www.mock.io';
      const bridge = setupBackgroundBridge(url);
      const sendNotificationSpy = jest.spyOn(
        bridge,
        'sendNotificationMultichain',
      );
      PermissionController.getCaveat.mockReturnValue({
        type: Caip25CaveatType,
        value: {
          requiredScopes: {},
          optionalScopes: {
            [SolScope.Mainnet]: {
              accounts: [`${SolScope.Mainnet}:someaddress`],
            },
          },
          isMultichainOrigin: true,
          sessionProperties: {},
        },
      });

      bridge.handleSolanaAccountChangedFromSelectedAccountChanges({
        type: SolAccountType.DataAccount,
        address: 'someaddress',
      });

      expect(sendNotificationSpy).not.toHaveBeenCalled();
    });

    it('emits nothing if the selected account does not match a permitted solana account', () => {
      const url = 'https://www.mock.io';
      const bridge = setupBackgroundBridge(url);
      const sendNotificationSpy = jest.spyOn(
        bridge,
        'sendNotificationMultichain',
      );
      PermissionController.getCaveat.mockReturnValue({
        type: Caip25CaveatType,
        value: {
          requiredScopes: {},
          optionalScopes: {
            [SolScope.Mainnet]: {
              accounts: [`${SolScope.Mainnet}:someaddress`],
            },
          },
          isMultichainOrigin: true,
          sessionProperties: {
            solana_accountChanged_notifications: true,
          },
        },
      });

      bridge.handleSolanaAccountChangedFromSelectedAccountChanges({
        type: SolAccountType.DataAccount,
        address: 'differentaddress',
      });

      expect(sendNotificationSpy).not.toHaveBeenCalled();
    });

    it('emits a solana accountChanged event for the selected account if it does match a permitted solana account', () => {
      const url = 'https://www.mock.io';
      const bridge = setupBackgroundBridge(url);
      const sendNotificationSpy = jest.spyOn(
        bridge,
        'sendNotificationMultichain',
      );
      PermissionController.getCaveat.mockReturnValue({
        type: Caip25CaveatType,
        value: {
          requiredScopes: {},
          optionalScopes: {
            [SolScope.Mainnet]: {
              accounts: [`${SolScope.Mainnet}:someaddress`],
            },
          },
          isMultichainOrigin: true,
          sessionProperties: {
            solana_accountChanged_notifications: true,
          },
        },
      });

      bridge.handleSolanaAccountChangedFromSelectedAccountChanges({
        type: SolAccountType.DataAccount,
        address: 'someaddress',
      });

      expect(sendNotificationSpy).toHaveBeenCalledWith({
        method: 'wallet_notify',
        params: {
          notification: {
            method: 'metamask_accountsChanged',
            params: ['someaddress'],
          },
          scope: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
        },
      });
    });
  });

  describe('handleSolanaAccountChangedFromSelectedAccountGroupChanges', () => {
    beforeEach(() => {
      jest.clearAllMocks();
    });

    it('emits nothing when AccountTreeController returns no accounts', () => {
      const url = 'https://www.mock.io';
      const bridge = setupBackgroundBridge(url);
      const handleSolanaAccountSpy = jest.spyOn(
        bridge,
        'handleSolanaAccountChangedFromSelectedAccountChanges',
      );

      mockAccountTreeController([]);

      bridge.handleSolanaAccountChangedFromSelectedAccountGroupChanges();

      expect(Engine.controllerMessenger.call).toHaveBeenCalledWith(
        'AccountTreeController:getAccountsFromSelectedAccountGroup',
        { type: SolAccountType.DataAccount },
      );
      expect(handleSolanaAccountSpy).not.toHaveBeenCalled();
    });

    it('emits nothing when AccountTreeController returns only non-Solana accounts', () => {
      const url = 'https://www.mock.io';
      const bridge = setupBackgroundBridge(url);
      const handleSolanaAccountSpy = jest.spyOn(
        bridge,
        'handleSolanaAccountChangedFromSelectedAccountChanges',
      );

      const mockAccounts = [
        { type: EthAccountType.Eoa, address: 'eth-address-1' },
        { type: EthAccountType.Erc4337, address: 'eth-address-2' },
      ];

      mockAccountTreeController(mockAccounts);

      bridge.handleSolanaAccountChangedFromSelectedAccountGroupChanges();

      expect(Engine.controllerMessenger.call).toHaveBeenCalledWith(
        'AccountTreeController:getAccountsFromSelectedAccountGroup',
        { type: SolAccountType.DataAccount },
      );
      expect(handleSolanaAccountSpy).not.toHaveBeenCalled();
    });

    it('calls handleSolanaAccountChangedFromSelectedAccountChanges when AccountTreeController returns a Solana account', () => {
      const url = 'https://www.mock.io';
      const bridge = setupBackgroundBridge(url);
      const handleSolanaAccountSpy = jest.spyOn(
        bridge,
        'handleSolanaAccountChangedFromSelectedAccountChanges',
      );

      const mockSolanaAccount = {
        type: SolAccountType.DataAccount,
        address: 'solana-address-1',
      };
      const mockAccounts = [mockSolanaAccount];

      mockAccountTreeController(mockAccounts);

      bridge.handleSolanaAccountChangedFromSelectedAccountGroupChanges();

      expect(Engine.controllerMessenger.call).toHaveBeenCalledWith(
        'AccountTreeController:getAccountsFromSelectedAccountGroup',
        { type: SolAccountType.DataAccount },
      );
      expect(handleSolanaAccountSpy).toHaveBeenCalledWith(mockSolanaAccount);
    });

    it('processes only the first Solana account when multiple valid Solana accounts exist', () => {
      const url = 'https://www.mock.io';
      const bridge = setupBackgroundBridge(url);
      const handleSolanaAccountSpy = jest.spyOn(
        bridge,
        'handleSolanaAccountChangedFromSelectedAccountChanges',
      );

      const mockSolanaAccount1 = {
        type: SolAccountType.DataAccount,
        address: 'first-solana-address',
      };
      const mockSolanaAccount2 = {
        type: SolAccountType.DataAccount,
        address: 'second-solana-address',
      };
      const mockSolanaAccount3 = {
        type: SolAccountType.DataAccount,
        address: 'third-solana-address',
      };

      mockAccountTreeController([
        mockSolanaAccount1,
        mockSolanaAccount2,
        mockSolanaAccount3,
      ]);

      bridge.handleSolanaAccountChangedFromSelectedAccountGroupChanges();

      expect(Engine.controllerMessenger.call).toHaveBeenCalledWith(
        'AccountTreeController:getAccountsFromSelectedAccountGroup',
        { type: SolAccountType.DataAccount },
      );
      expect(handleSolanaAccountSpy).toHaveBeenCalledWith(mockSolanaAccount1);
      expect(handleSolanaAccountSpy).toHaveBeenCalledTimes(1);
    });
  });

  describe('notifyTronAccountChangedForCurrentAccount', () => {
    it('emits nothing if there is no CAIP-25 permission', () => {
      const url = 'https://www.mock.io';
      const bridge = setupBackgroundBridge(url);
      const sendNotificationSpy = jest.spyOn(
        bridge,
        'sendNotificationMultichain',
      );

      bridge.notifyTronAccountChangedForCurrentAccount();

      expect(sendNotificationSpy).not.toHaveBeenCalled();
    });

    it('emits nothing if there are no permitted tron scopes and `tron_accountChanged_notifications` session property is set', () => {
      const url = 'https://www.mock.io';
      const bridge = setupBackgroundBridge(url);
      const sendNotificationSpy = jest.spyOn(
        bridge,
        'sendNotificationMultichain',
      );
      PermissionController.getCaveat.mockReturnValue({
        type: Caip25CaveatType,
        value: {
          requiredScopes: {},
          optionalScopes: {
            'eip155:1': {
              accounts: [],
            },
          },
          isMultichainOrigin: true,
          sessionProperties: {
            tron_accountChanged_notifications: true,
          },
        },
      });

      bridge.notifyTronAccountChangedForCurrentAccount();

      expect(sendNotificationSpy).not.toHaveBeenCalled();
    });

    it('emits nothing if there are permitted tron accounts, but the `tron_accountChanged_notifications` session property is not set', () => {
      const url = 'https://www.mock.io';
      const bridge = setupBackgroundBridge(url);
      const sendNotificationSpy = jest.spyOn(
        bridge,
        'sendNotificationMultichain',
      );
      PermissionController.getCaveat.mockReturnValue({
        type: Caip25CaveatType,
        value: {
          requiredScopes: {},
          optionalScopes: {
            [TrxScope.Mainnet]: {
              accounts: [`${TrxScope.Mainnet}:someaddress`],
            },
          },
          isMultichainOrigin: true,
          sessionProperties: {},
        },
      });

      bridge.notifyTronAccountChangedForCurrentAccount();

      expect(sendNotificationSpy).not.toHaveBeenCalled();
    });

    it('emits nothing if there are permitted tron scopes but no accounts and the `tron_accountChanged_notifications` session property is set', () => {
      const url = 'https://www.mock.io';
      const bridge = setupBackgroundBridge(url);
      const sendNotificationSpy = jest.spyOn(
        bridge,
        'sendNotificationMultichain',
      );
      PermissionController.getCaveat.mockReturnValue({
        type: Caip25CaveatType,
        value: {
          requiredScopes: {},
          optionalScopes: {
            [TrxScope.Mainnet]: {
              accounts: [],
            },
          },
          isMultichainOrigin: true,
          sessionProperties: {
            tron_accountChanged_notifications: true,
          },
        },
      });

      bridge.notifyTronAccountChangedForCurrentAccount();

      expect(sendNotificationSpy).not.toHaveBeenCalled();
    });

    it('emits a tron accountChanged event when there are permitted tron accounts and the `tron_accountChanged_notifications` session property is set', () => {
      const url = 'https://www.mock.io';
      const bridge = setupBackgroundBridge(url);
      const sendNotificationSpy = jest.spyOn(
        bridge,
        'sendNotificationMultichain',
      );
      PermissionController.getCaveat.mockReturnValue({
        type: Caip25CaveatType,
        value: {
          requiredScopes: {},
          optionalScopes: {
            [TrxScope.Mainnet]: {
              accounts: [`${TrxScope.Mainnet}:someaddress`],
            },
          },
          isMultichainOrigin: true,
          sessionProperties: {
            tron_accountChanged_notifications: true,
          },
        },
      });

      bridge.notifyTronAccountChangedForCurrentAccount();

      expect(sendNotificationSpy).toHaveBeenCalledWith({
        method: 'wallet_notify',
        params: {
          notification: {
            method: 'metamask_accountsChanged',
            params: ['someaddress'],
          },
          scope: TrxScope.Mainnet,
        },
      });
    });

    it('prioritizes tron account from selected account group over scope accounts', () => {
      const url = 'https://www.mock.io';
      const bridge = setupBackgroundBridge(url);
      const sendNotificationSpy = jest.spyOn(
        bridge,
        'sendNotificationMultichain',
      );

      const selectedGroupTronAccount = {
        type: TrxAccountType.Eoa,
        address: 'TRXAddressExample123456789',
      };
      mockAccountTreeController([selectedGroupTronAccount]);

      PermissionController.getCaveat.mockReturnValue({
        type: Caip25CaveatType,
        value: {
          requiredScopes: {},
          optionalScopes: {
            [TrxScope.Mainnet]: {
              accounts: [`${TrxScope.Mainnet}:TDifferentAddress987654321`],
            },
          },
          isMultichainOrigin: true,
          sessionProperties: {
            [KnownSessionProperties.TronAccountChangedNotifications]: true,
          },
        },
      });

      bridge.notifyTronAccountChangedForCurrentAccount();

      expect(sendNotificationSpy).toHaveBeenCalledWith({
        method: 'wallet_notify',
        params: {
          notification: {
            method: 'metamask_accountsChanged',
            params: ['TRXAddressExample123456789'],
          },
          scope: TrxScope.Mainnet,
        },
      });
    });
  });

  describe('handleTronAccountChangedFromScopeChanges', () => {
    it('emits nothing if the current and previous permissions both did not have `tron_accountChanged_notifications` session property set', () => {
      const url = 'https://www.mock.io';
      const bridge = setupBackgroundBridge(url);
      const sendNotificationSpy = jest.spyOn(
        bridge,
        'sendNotificationMultichain',
      );

      const currentValue = {
        requiredScopes: {},
        optionalScopes: {
          [TrxScope.Mainnet]: {
            accounts: [`${TrxScope.Mainnet}:456`],
          },
        },
        isMultichainOrigin: true,
        sessionProperties: {},
      };

      const previousValue = {
        requiredScopes: {},
        optionalScopes: {
          [TrxScope.Mainnet]: {
            accounts: [`${TrxScope.Mainnet}:123`],
          },
        },
        isMultichainOrigin: true,
        sessionProperties: {},
      };

      bridge.handleTronAccountChangedFromScopeChanges(
        currentValue,
        previousValue,
      );

      expect(sendNotificationSpy).not.toHaveBeenCalled();
    });

    it('emits nothing if currently and previously selected tron accounts did not change', () => {
      const url = 'https://www.mock.io';
      const bridge = setupBackgroundBridge(url);
      const sendNotificationSpy = jest.spyOn(
        bridge,
        'sendNotificationMultichain',
      );

      const currentValue = {
        requiredScopes: {},
        optionalScopes: {
          [TrxScope.Mainnet]: {
            accounts: [`${TrxScope.Mainnet}:123`],
          },
        },
        isMultichainOrigin: true,
        sessionProperties: {
          tron_accountChanged_notifications: true,
        },
      };

      const previousValue = {
        requiredScopes: {},
        optionalScopes: {
          [TrxScope.Mainnet]: {
            accounts: [`${TrxScope.Mainnet}:123`],
          },
        },
        isMultichainOrigin: true,
        sessionProperties: {
          tron_accountChanged_notifications: true,
        },
      };

      bridge.handleTronAccountChangedFromScopeChanges(
        currentValue,
        previousValue,
      );

      expect(sendNotificationSpy).not.toHaveBeenCalled();
    });

    it('emits the currently selected tron account if the currently selected tron accounts did change', () => {
      const url = 'https://www.mock.io';
      const bridge = setupBackgroundBridge(url);
      const sendNotificationSpy = jest.spyOn(
        bridge,
        'sendNotificationMultichain',
      );

      const currentValue = {
        requiredScopes: {},
        optionalScopes: {
          [TrxScope.Mainnet]: {
            accounts: [`${TrxScope.Mainnet}:456`],
          },
        },
        isMultichainOrigin: true,
        sessionProperties: {
          tron_accountChanged_notifications: true,
        },
      };

      const previousValue = {
        requiredScopes: {},
        optionalScopes: {
          [TrxScope.Mainnet]: {
            accounts: [`${TrxScope.Mainnet}:123`],
          },
        },
        isMultichainOrigin: true,
        sessionProperties: {
          tron_accountChanged_notifications: true,
        },
      };

      bridge.handleTronAccountChangedFromScopeChanges(
        currentValue,
        previousValue,
      );

      expect(sendNotificationSpy).toHaveBeenCalledWith({
        method: 'wallet_notify',
        params: {
          notification: {
            method: 'metamask_accountsChanged',
            params: ['456'],
          },
          scope: TrxScope.Mainnet,
        },
      });
    });
  });

  describe('handleTronAccountChangedFromSelectedAccountChanges', () => {
    it('emits nothing if the selected account is not a tron account', () => {
      const url = 'https://www.mock.io';
      const bridge = setupBackgroundBridge(url);
      const sendNotificationSpy = jest.spyOn(
        bridge,
        'sendNotificationMultichain',
      );
      PermissionController.getCaveat.mockReturnValue({
        type: Caip25CaveatType,
        value: {
          requiredScopes: {},
          optionalScopes: {
            [TrxScope.Mainnet]: {
              accounts: [`${TrxScope.Mainnet}:someaddress`],
            },
          },
          isMultichainOrigin: true,
          sessionProperties: {
            tron_accountChanged_notifications: true,
          },
        },
      });

      bridge.handleTronAccountChangedFromSelectedAccountChanges({
        type: EthAccountType.Eoa,
        address: 'someaddress',
      });

      expect(sendNotificationSpy).not.toHaveBeenCalled();
    });

    it('emits nothing if the selected account did not change from the last seen tron account', () => {
      const url = 'https://www.mock.io';
      const bridge = setupBackgroundBridge(url);
      const sendNotificationSpy = jest.spyOn(
        bridge,
        'sendNotificationMultichain',
      );
      PermissionController.getCaveat.mockReturnValue({
        type: Caip25CaveatType,
        value: {
          requiredScopes: {},
          optionalScopes: {
            [TrxScope.Mainnet]: {
              accounts: [`${TrxScope.Mainnet}:someaddress`],
            },
          },
          isMultichainOrigin: true,
          sessionProperties: {
            tron_accountChanged_notifications: true,
          },
        },
      });
      bridge.lastSelectedTronAccountAddress = 'someaddress';

      bridge.handleTronAccountChangedFromSelectedAccountChanges({
        type: TrxAccountType.Eoa,
        address: 'someaddress',
      });

      expect(sendNotificationSpy).not.toHaveBeenCalled();
    });

    it('emits nothing if there is no CAIP-25 permission', () => {
      const url = 'https://www.mock.io';
      const bridge = setupBackgroundBridge(url);
      const sendNotificationSpy = jest.spyOn(
        bridge,
        'sendNotificationMultichain',
      );
      PermissionController.getCaveat.mockReturnValue();

      bridge.handleTronAccountChangedFromSelectedAccountChanges({
        type: TrxAccountType.Eoa,
        address: 'someaddress',
      });

      expect(sendNotificationSpy).not.toHaveBeenCalled();
    });

    it('emits nothing if the `tron_accountChanged_notifications` session property is not set', () => {
      const url = 'https://www.mock.io';
      const bridge = setupBackgroundBridge(url);
      const sendNotificationSpy = jest.spyOn(
        bridge,
        'sendNotificationMultichain',
      );
      PermissionController.getCaveat.mockReturnValue({
        type: Caip25CaveatType,
        value: {
          requiredScopes: {},
          optionalScopes: {
            [TrxScope.Mainnet]: {
              accounts: [`${TrxScope.Mainnet}:someaddress`],
            },
          },
          isMultichainOrigin: true,
          sessionProperties: {},
        },
      });

      bridge.handleTronAccountChangedFromSelectedAccountChanges({
        type: TrxAccountType.Eoa,
        address: 'someaddress',
      });

      expect(sendNotificationSpy).not.toHaveBeenCalled();
    });

    it('emits nothing if the selected account does not match a permitted tron account', () => {
      const url = 'https://www.mock.io';
      const bridge = setupBackgroundBridge(url);
      const sendNotificationSpy = jest.spyOn(
        bridge,
        'sendNotificationMultichain',
      );
      PermissionController.getCaveat.mockReturnValue({
        type: Caip25CaveatType,
        value: {
          requiredScopes: {},
          optionalScopes: {
            [TrxScope.Mainnet]: {
              accounts: [`${TrxScope.Mainnet}:someaddress`],
            },
          },
          isMultichainOrigin: true,
          sessionProperties: {
            tron_accountChanged_notifications: true,
          },
        },
      });

      bridge.handleTronAccountChangedFromSelectedAccountChanges({
        type: TrxAccountType.Eoa,
        address: 'differentaddress',
      });

      expect(sendNotificationSpy).not.toHaveBeenCalled();
    });

    it('emits a tron accountChanged event for the selected account if it does match a permitted tron account', () => {
      const url = 'https://www.mock.io';
      const bridge = setupBackgroundBridge(url);
      const sendNotificationSpy = jest.spyOn(
        bridge,
        'sendNotificationMultichain',
      );
      PermissionController.getCaveat.mockReturnValue({
        type: Caip25CaveatType,
        value: {
          requiredScopes: {},
          optionalScopes: {
            [TrxScope.Mainnet]: {
              accounts: [`${TrxScope.Mainnet}:someaddress`],
            },
          },
          isMultichainOrigin: true,
          sessionProperties: {
            tron_accountChanged_notifications: true,
          },
        },
      });

      bridge.handleTronAccountChangedFromSelectedAccountChanges({
        type: TrxAccountType.Eoa,
        address: 'someaddress',
      });

      expect(sendNotificationSpy).toHaveBeenCalledWith({
        method: 'wallet_notify',
        params: {
          notification: {
            method: 'metamask_accountsChanged',
            params: ['someaddress'],
          },
          scope: TrxScope.Mainnet,
        },
      });
    });
  });

  describe('handleTronAccountChangedFromSelectedAccountGroupChanges', () => {
    beforeEach(() => {
      jest.clearAllMocks();
    });

    it('emits nothing when AccountTreeController returns no accounts', () => {
      const url = 'https://www.mock.io';
      const bridge = setupBackgroundBridge(url);
      const handleTronAccountSpy = jest.spyOn(
        bridge,
        'handleTronAccountChangedFromSelectedAccountChanges',
      );

      mockAccountTreeController([]);

      bridge.handleTronAccountChangedFromSelectedAccountGroupChanges();

      expect(Engine.controllerMessenger.call).toHaveBeenCalledWith(
        'AccountTreeController:getAccountsFromSelectedAccountGroup',
        { type: TrxAccountType.Eoa },
      );
      expect(handleTronAccountSpy).not.toHaveBeenCalled();
    });

    it('emits nothing when AccountTreeController returns only non-Tron accounts', () => {
      const url = 'https://www.mock.io';
      const bridge = setupBackgroundBridge(url);
      const handleTronAccountSpy = jest.spyOn(
        bridge,
        'handleTronAccountChangedFromSelectedAccountChanges',
      );

      const mockAccounts = [
        { type: EthAccountType.Eoa, address: 'eth-address-1' },
        { type: EthAccountType.Erc4337, address: 'eth-address-2' },
      ];

      mockAccountTreeController(mockAccounts);

      bridge.handleTronAccountChangedFromSelectedAccountGroupChanges();

      expect(Engine.controllerMessenger.call).toHaveBeenCalledWith(
        'AccountTreeController:getAccountsFromSelectedAccountGroup',
        { type: TrxAccountType.Eoa },
      );
      expect(handleTronAccountSpy).not.toHaveBeenCalled();
    });

    it('calls handleTronAccountChangedFromSelectedAccountChanges when AccountTreeController returns a Tron account', () => {
      const url = 'https://www.mock.io';
      const bridge = setupBackgroundBridge(url);
      const handleTronAccountSpy = jest.spyOn(
        bridge,
        'handleTronAccountChangedFromSelectedAccountChanges',
      );

      const mockTronAccount = {
        type: TrxAccountType.Eoa,
        address: 'tron-address-1',
      };
      const mockAccounts = [mockTronAccount];

      mockAccountTreeController(mockAccounts);

      bridge.handleTronAccountChangedFromSelectedAccountGroupChanges();

      expect(Engine.controllerMessenger.call).toHaveBeenCalledWith(
        'AccountTreeController:getAccountsFromSelectedAccountGroup',
        { type: TrxAccountType.Eoa },
      );
      expect(handleTronAccountSpy).toHaveBeenCalledWith(mockTronAccount);
    });

    it('processes only the first Tron account when multiple valid Tron accounts exist', () => {
      const url = 'https://www.mock.io';
      const bridge = setupBackgroundBridge(url);
      const handleTronAccountSpy = jest.spyOn(
        bridge,
        'handleTronAccountChangedFromSelectedAccountChanges',
      );

      const mockTronAccount1 = {
        type: TrxAccountType.Eoa,
        address: 'first-tron-address',
      };
      const mockTronAccount2 = {
        type: TrxAccountType.Eoa,
        address: 'second-tron-address',
      };
      const mockTronAccount3 = {
        type: TrxAccountType.Eoa,
        address: 'third-tron-address',
      };

      mockAccountTreeController([
        mockTronAccount1,
        mockTronAccount2,
        mockTronAccount3,
      ]);

      bridge.handleTronAccountChangedFromSelectedAccountGroupChanges();

      expect(Engine.controllerMessenger.call).toHaveBeenCalledWith(
        'AccountTreeController:getAccountsFromSelectedAccountGroup',
        { type: TrxAccountType.Eoa },
      );
      expect(handleTronAccountSpy).toHaveBeenCalledWith(mockTronAccount1);
      expect(handleTronAccountSpy).toHaveBeenCalledTimes(1);
    });
  });

  describe('onDisconnect', () => {
    const eventsUnsubscribedByStableRef = [
      [AppConstants.NETWORK_STATE_CHANGE_EVENT],
      ['PreferencesController:stateChange'],
      ['AccountsController:selectedAccountChange'],
      ['SelectedNetworkController:stateChange'],
      ['KeyringController:lock'],
      ['KeyringController:unlock'],
    ];

    it.each(eventsUnsubscribedByStableRef)(
      'unsubscribes from %s using the handler reference that was subscribed',
      (eventName) => {
        const bridge = setupBackgroundBridge('https://www.mock.io');
        const subscribeCall =
          Engine.controllerMessenger.subscribe.mock.calls.find(
            (call) => call[0] === eventName,
          );
        expect(subscribeCall).toBeDefined();
        const subscribedHandler = subscribeCall[1];

        bridge.onDisconnect();

        expect(Engine.controllerMessenger.tryUnsubscribe).toHaveBeenCalledWith(
          eventName,
          subscribedHandler,
        );
      },
    );

    it('unsubscribes every PermissionController:stateChange handler that was subscribed in the constructor', () => {
      const bridge = setupBackgroundBridge('https://www.mock.io');
      const subscribedHandlers = Engine.controllerMessenger.subscribe.mock.calls
        .filter((call) => call[0] === 'PermissionController:stateChange')
        .map((call) => call[1]);

      expect(subscribedHandlers.length).toBeGreaterThan(0);

      bridge.onDisconnect();

      const unsubscribedHandlers = [
        ...Engine.controllerMessenger.tryUnsubscribe.mock.calls,
        ...Engine.controllerMessenger.unsubscribe.mock.calls,
      ]
        .filter((call) => call[0] === 'PermissionController:stateChange')
        .map((call) => call[1]);

      subscribedHandlers.forEach((handler) => {
        expect(unsubscribedHandlers).toContain(handler);
      });
    });

    it('does not throw when called multiple times', () => {
      const bridge = setupBackgroundBridge('https://www.mock.io');

      expect(() => {
        bridge.onDisconnect();
        bridge.onDisconnect();
      }).not.toThrow();
    });

    it('does not repeat teardown work on subsequent calls', () => {
      const bridge = setupBackgroundBridge('https://www.mock.io');

      bridge.onDisconnect();
      const firstCallCount =
        Engine.controllerMessenger.tryUnsubscribe.mock.calls.length +
        Engine.controllerMessenger.unsubscribe.mock.calls.length;

      bridge.onDisconnect();
      const secondCallCount =
        Engine.controllerMessenger.tryUnsubscribe.mock.calls.length +
        Engine.controllerMessenger.unsubscribe.mock.calls.length;

      expect(secondCallCount).toBe(firstCallCount);
    });
  });

  describe('handleSessionChangedFromSelectedAccountGroupChanges', () => {
    beforeEach(() => {
      jest.clearAllMocks();
    });

    afterEach(() => {
      PermissionController.getCaveat.mockReset();
    });

    it('does nothing if getCaveat returns falsy', () => {
      const url = 'https://www.mock.io';
      const bridge = setupBackgroundBridge(url);
      bridge.multichainEngine = { emit: jest.fn() };

      PermissionController.getCaveat.mockReturnValue(undefined);

      bridge.handleSessionChangedFromSelectedAccountGroupChanges();

      expect(bridge.multichainEngine.emit).not.toHaveBeenCalled();
    });

    it('calls notifyCaipAuthorizationChange with the caveat value', () => {
      const url = 'https://www.mock.io';
      const bridge = setupBackgroundBridge(url);
      const notifySpy = jest.spyOn(bridge, 'notifyCaipAuthorizationChange');

      const mockCaveatValue = {
        requiredScopes: {},
        optionalScopes: {
          'eip155:1': {
            accounts: ['eip155:1:0x742C3cF9Af45f91B109a81EfEaf11535ECDe9571'],
          },
        },
        isMultichainOrigin: true,
        sessionProperties: {},
      };
      PermissionController.getCaveat.mockClear();
      PermissionController.getCaveat.mockReturnValueOnce({
        type: Caip25CaveatType,
        value: mockCaveatValue,
      });

      bridge.handleSessionChangedFromSelectedAccountGroupChanges();

      expect(PermissionController.getCaveat).toHaveBeenCalledTimes(1);
      expect(notifySpy).toHaveBeenCalledWith(mockCaveatValue);
    });

    it('rethrows unexpected errors from getCaveat', () => {
      const url = 'https:www.mock.io';
      const bridge = setupBackgroundBridge(url);
      const notifySpy = jest.spyOn(bridge, 'notifyCaipAuthorizationChange');

      const unexpectedError = new Error('unexpected');
      PermissionController.getCaveat.mockImplementation(() => {
        throw unexpectedError;
      });

      expect(() =>
        bridge.handleSessionChangedFromSelectedAccountGroupChanges(),
      ).toThrow(unexpectedError);
      expect(notifySpy).not.toHaveBeenCalled();
    });
  });

  describe('notifyCaipAuthorizationChange', () => {
    it('emits a wallet_sessionChanged notification with session scopes and eip155 capabilities', async () => {
      const url = 'https://www.mock.io';
      const bridge = setupBackgroundBridge(url);
      bridge.multichainEngine = { emit: jest.fn() };

      const authorization = {
        requiredScopes: {},
        optionalScopes: {
          'eip155:1': {
            accounts: ['eip155:1:0x742C3cF9Af45f91B109a81EfEaf11535ECDe9571'],
          },
        },
        isMultichainOrigin: true,
        sessionProperties: {},
      };

      await bridge.notifyCaipAuthorizationChange(authorization);

      expect(bridge.multichainEngine.emit).toHaveBeenCalledTimes(1);
      const [event, payload] = bridge.multichainEngine.emit.mock.calls[0];
      expect(event).toBe('notification');
      expect(payload.method).toBe('wallet_sessionChanged');
      expect(payload.params.sessionScopes).toEqual(expect.any(Object));

      const { eip155Capabilities } = payload.params.sessionProperties;
      expect(Object.keys(eip155Capabilities)).toHaveLength(1);
      expect(Object.values(eip155Capabilities)[0]).toStrictEqual({
        '0x1': { atomic: { status: 'supported' } },
      });

      // Hydration is scoped to the authorization's permitted eip155 chains
      // (derived from the authorization itself, not a store lookup).
      expect(sessionCapabilities.getCapabilities).toHaveBeenCalledWith({
        address: expect.any(String),
        chainIds: ['0x1'],
      });
    });

    it('still emits sessionScopes when capability hydration fails', async () => {
      const url = 'https://www.mock.io';
      const bridge = setupBackgroundBridge(url);
      bridge.multichainEngine = { emit: jest.fn() };

      sessionCapabilities.getCapabilities.mockImplementationOnce(() =>
        Promise.reject(new Error('capabilities boom')),
      );

      const authorization = {
        requiredScopes: {},
        optionalScopes: {
          'eip155:1': {
            accounts: ['eip155:1:0x742C3cF9Af45f91B109a81EfEaf11535ECDe9571'],
          },
        },
        isMultichainOrigin: true,
        sessionProperties: {},
      };

      await bridge.notifyCaipAuthorizationChange(authorization);

      expect(bridge.multichainEngine.emit).toHaveBeenCalledTimes(1);
      const [, payload] = bridge.multichainEngine.emit.mock.calls[0];
      expect(payload.method).toBe('wallet_sessionChanged');
      expect(payload.params.sessionScopes).toEqual(expect.any(Object));
      // getSessionProperties swallows the per-address capability error, so the
      // address is omitted from eip155Capabilities; the event is not dropped.
      expect(payload.params.sessionProperties.eip155Capabilities).toStrictEqual(
        {},
      );
    });

    it('drops a superseded emit (latest-wins) when an earlier call hydrates after a later one', async () => {
      const url = 'https://www.mock.io';
      const bridge = setupBackgroundBridge(url);
      const emitted = [];
      bridge.multichainEngine = {
        emit: jest.fn((_event, payload) => emitted.push(payload)),
      };

      const addr1 = '0x1111111111111111111111111111111111111111';
      const addr2 = '0x2222222222222222222222222222222222222222';
      const makeAuth = (addr) => ({
        requiredScopes: {},
        optionalScopes: { 'eip155:1': { accounts: [`eip155:1:${addr}`] } },
        isMultichainOrigin: true,
        sessionProperties: {},
      });

      // Hold both calls' capability hydration open so we control resolution
      // order. Call A (addr1) is started first, then superseded by call B
      // (addr2). We resolve B first (it emits), then resolve A (should be
      // dropped because it was superseded by the newer generation).
      let resolveA;
      let resolveB;
      sessionCapabilities.getCapabilities
        .mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              resolveA = resolve;
            }),
        )
        .mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              resolveB = resolve;
            }),
        );

      const pA = bridge.notifyCaipAuthorizationChange(makeAuth(addr1));
      const pB = bridge.notifyCaipAuthorizationChange(makeAuth(addr2));

      // Flush microtasks so both calls have started hydration and captured
      // their resolvers. Use a fixed iteration count (not a mutable-flag loop
      // condition) to avoid the no-unmodified-loop-condition eslint rule.
      for (let i = 0; i < 5; i++) {
        await Promise.resolve();
      }
      expect(resolveA).toBeDefined();
      expect(resolveB).toBeDefined();

      // The later call (B) resolves and emits.
      resolveB({ '0x2': { atomic: { status: 'supported' } } });
      await pB;

      // The earlier call (A) resolves after being superseded; it must not emit.
      resolveA({ '0x1': { atomic: { status: 'supported' } } });
      await pA;

      expect(emitted).toHaveLength(1);
      const emittedKey = Object.keys(
        emitted[0].params.sessionProperties.eip155Capabilities,
      )[0];
      expect(emittedKey.toLowerCase()).toBe(addr2.toLowerCase());
    });

    it('returns early without hydrating or emitting when multichainEngine is null', async () => {
      const url = 'https://www.mock.io';
      const bridge = setupBackgroundBridge(url);
      bridge.multichainEngine = null;

      const authorization = {
        requiredScopes: {},
        optionalScopes: {
          'eip155:1': {
            accounts: ['eip155:1:0x742C3cF9Af45f91B109a81EfEaf11535ECDe9571'],
          },
        },
        isMultichainOrigin: true,
        sessionProperties: {},
      };

      await expect(
        bridge.notifyCaipAuthorizationChange(authorization),
      ).resolves.toBeUndefined();

      expect(getSessionProperties).not.toHaveBeenCalled();
    });

    it('drops the emit when multichainEngine is torn down while hydrating', async () => {
      const url = 'https://www.mock.io';
      const bridge = setupBackgroundBridge(url);
      const emit = jest.fn();
      bridge.multichainEngine = { emit };

      let resolveHydration;
      getSessionProperties.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveHydration = resolve;
          }),
      );

      const authorization = {
        requiredScopes: {},
        optionalScopes: {
          'eip155:1': {
            accounts: ['eip155:1:0x742C3cF9Af45f91B109a81EfEaf11535ECDe9571'],
          },
        },
        isMultichainOrigin: true,
        sessionProperties: {},
      };

      const pending = bridge.notifyCaipAuthorizationChange(authorization);

      for (let i = 0; i < 5; i++) {
        await Promise.resolve();
      }
      expect(resolveHydration).toBeDefined();

      // Tear down the bridge while hydration is still in-flight.
      bridge.multichainEngine = null;
      resolveHydration({ eip155Capabilities: {} });
      await pending;

      expect(emit).not.toHaveBeenCalled();
    });

    it('emits sessionScopes only (no sessionProperties) when getSessionProperties throws', async () => {
      const url = 'https://www.mock.io';
      const bridge = setupBackgroundBridge(url);
      bridge.multichainEngine = { emit: jest.fn() };

      const loggerSpy = jest
        .spyOn(Logger, 'error')
        .mockImplementation(() => undefined);
      getSessionProperties.mockRejectedValueOnce(
        new Error('session properties boom'),
      );

      const authorization = {
        requiredScopes: {},
        optionalScopes: {
          'eip155:1': {
            accounts: ['eip155:1:0x742C3cF9Af45f91B109a81EfEaf11535ECDe9571'],
          },
        },
        isMultichainOrigin: true,
        sessionProperties: {},
      };

      await bridge.notifyCaipAuthorizationChange(authorization);

      expect(loggerSpy).toHaveBeenCalledWith(
        expect.any(Error),
        expect.stringContaining('failed to compute session properties'),
      );
      expect(bridge.multichainEngine.emit).toHaveBeenCalledTimes(1);
      const [, payload] = bridge.multichainEngine.emit.mock.calls[0];
      expect(payload.method).toBe('wallet_sessionChanged');
      expect(payload.params.sessionScopes).toEqual(expect.any(Object));
      expect(payload.params.sessionProperties).toBeUndefined();

      loggerSpy.mockRestore();
    });
  });

  describe('getCapabilities session hook wiring', () => {
    it('wires the session capabilities cache into the multichain getCapabilities hook', () => {
      const url = 'https://www.mock.io';
      setupBackgroundBridge(url);

      expect(createMultichainApiMethodMiddleware).toHaveBeenCalled();
      const [, hooks] = createMultichainApiMethodMiddleware.mock.calls.at(-1);

      expect(hooks.getCapabilities).toBe(sessionCapabilities.getCapabilities);
    });

    it('passes a multichain API method middleware messenger delegating from the engine root messenger', () => {
      const url = 'https://www.mock.io';
      setupBackgroundBridge(url);

      const [messenger] = createMultichainApiMethodMiddleware.mock.calls.at(-1);

      expect(messenger.getRegisteredActionTypes()).toStrictEqual(
        expect.arrayContaining([
          'MultichainRoutingService:handleRequest',
          'PermissionController:requestPermissions',
          'AnalyticsController:trackEvent',
          'AccountTreeController:getAccountContextByAddress',
        ]),
      );
    });
  });

  describe('notifyCaipAuthorizationChange rejection logging', () => {
    const flushMicrotasks = async () => {
      for (let i = 0; i < 10; i++) {
        await Promise.resolve();
      }
    };

    it('logs when notifyCaipAuthorizationChange rejects in handleCaipSessionScopeChanges', async () => {
      const url = 'https://www.mock.io';
      const bridge = setupBackgroundBridge(url);

      const err = new Error('notify failed');
      jest
        .spyOn(bridge, 'notifyCaipAuthorizationChange')
        .mockRejectedValueOnce(err);
      const loggerSpy = jest
        .spyOn(Logger, 'error')
        .mockImplementation(() => undefined);

      const authorization = {
        requiredScopes: {},
        optionalScopes: {},
        isMultichainOrigin: true,
        sessionProperties: {},
      };

      await bridge.handleCaipSessionScopeChanges(authorization, authorization);
      await flushMicrotasks();

      expect(loggerSpy).toHaveBeenCalledWith(
        err,
        expect.stringContaining('failed to notify CAIP authorization change'),
      );

      loggerSpy.mockRestore();
    });

    it('logs when notifyCaipAuthorizationChange rejects in handleSessionChangedFromSelectedAccountGroupChanges', async () => {
      const url = 'https://www.mock.io';
      const bridge = setupBackgroundBridge(url);

      PermissionController.getCaveat.mockReturnValueOnce({
        type: Caip25CaveatType,
        value: {
          requiredScopes: {},
          optionalScopes: {},
          isMultichainOrigin: true,
          sessionProperties: {},
        },
      });

      const err = new Error('notify failed');
      jest
        .spyOn(bridge, 'notifyCaipAuthorizationChange')
        .mockRejectedValueOnce(err);
      const loggerSpy = jest
        .spyOn(Logger, 'error')
        .mockImplementation(() => undefined);

      bridge.handleSessionChangedFromSelectedAccountGroupChanges();
      await flushMicrotasks();

      expect(loggerSpy).toHaveBeenCalledWith(
        err,
        expect.stringContaining('failed to notify CAIP authorization change'),
      );

      loggerSpy.mockRestore();
    });
  });

  describe('WalletConnect multichain engine', () => {
    const TRON_SCOPE = 'tron:728126428';

    const CAIP25_CAVEAT = {
      type: Caip25CaveatType,
      value: {
        requiredScopes: {},
        optionalScopes: {
          [TRON_SCOPE]: {
            accounts: ['tron:728126428:TAddr'],
            methods: ['signTransaction', 'signMessage'],
            notifications: [],
          },
        },
        isMultichainOrigin: true,
        sessionProperties: {},
      },
    };

    const setupWalletConnectBridge = (url = 'https://dapp.example/path') =>
      setupBackgroundBridge(url, false, {
        isRemoteConn: false,
        isWalletConnect: true,
        channelId: 'channel-id-1',
        wcRequestActions: {
          approveRequest: jest.fn(),
          rejectRequest: jest.fn(),
          updateSession: jest.fn(),
          emitEvent: jest.fn(),
        },
        getApprovedHosts: undefined,
        sendMessage: undefined,
      });

    const setupMetaMaskConnectBridge = (url = 'https://dapp.example') =>
      setupBackgroundBridge(url, true, {
        isRemoteConn: true,
        isMMSDK: true,
        sdkVersion: 'v2',
        channelId: 'mmconnect-id-1',
      });

    const invokeTransactionRequest = (bridge, id) =>
      bridge.handleMultichainRequest({
        jsonrpc: '2.0',
        id,
        method: 'wallet_invokeMethod',
        params: {
          scope: TRON_SCOPE,
          request: { method: 'signTransaction', params: {} },
        },
      });

    /**
     * Answer the delegated multichain actions for bridges constructed while
     * this override is installed; the bridge's constructor delegates through
     * `Engine.controllerMessenger.delegate`, so the override must be in place
     * before the bridge is built.
     */
    const installMultichainActionHandlers = ({
      serveCaveat = true,
      handleRequestArgs,
      handleRequestResult,
    } = {}) => {
      const originalDelegate =
        Engine.controllerMessenger.delegate.getMockImplementation();
      Engine.controllerMessenger.delegate.mockImplementation(
        ({ messenger, actions }) => {
          actions.forEach((action) => {
            messenger._internalRegisterDelegatedActionHandler(
              action,
              (...args) => {
                if (action === 'PermissionController:getCaveat') {
                  return serveCaveat ? CAIP25_CAVEAT : undefined;
                }
                if (action === 'MultichainRoutingService:getSupportedMethods') {
                  return ['signTransaction', 'signMessage'];
                }
                if (action === 'MultichainRoutingService:handleRequest') {
                  handleRequestArgs?.push(args[0]);
                  return handleRequestResult ?? { signature: '0xsig' };
                }
                return undefined;
              },
            );
          });
        },
      );
      return () => {
        Engine.controllerMessenger.delegate.mockImplementation(
          originalDelegate,
        );
      };
    };

    it('builds a multichain engine for WalletConnect bridges', () => {
      const bridge = setupWalletConnectBridge();

      expect(bridge.multichainEngine).not.toBeNull();
    });

    it('keeps the Snap-visible origin as the unspoofable channel id', async () => {
      // Security invariant: the origin a Snap sees for a WalletConnect
      // request is the per-session channel id, so every session remains a
      // distinct principal. It must never be the dapp's self-reported URL.
      const handleRequestArgs = [];
      const restore = installMultichainActionHandlers({ handleRequestArgs });

      try {
        const bridge = setupWalletConnectBridge();
        await invokeTransactionRequest(bridge, 1);

        expect(handleRequestArgs[0].origin).toBe('channel-id-1');
      } finally {
        restore();
      }
    });

    it('stamps the WalletConnect metrics origin from the dApp URL origin', async () => {
      const handleRequestArgs = [];
      const restore = installMultichainActionHandlers({ handleRequestArgs });

      try {
        const bridge = setupWalletConnectBridge(
          'https://dapp.example/swap?referrer=x&token=secret#section',
        );
        await invokeTransactionRequest(bridge, 1);

        // Only the URL origin is reported: the dApp URL is self-reported, so
        // its path, query, and fragment never reach analytics.
        expect(handleRequestArgs[0].request.originMetadata).toStrictEqual({
          transport: 'walletconnect',
          selfReportedOrigin: 'https://dapp.example',
        });
      } finally {
        restore();
      }
    });

    it('resolves the WalletConnect metrics origin to the constant for a non-http(s) dApp URL', async () => {
      const handleRequestArgs = [];
      const restore = installMultichainActionHandlers({ handleRequestArgs });

      try {
        const bridge = setupWalletConnectBridge('wc://dapp.example');
        await invokeTransactionRequest(bridge, 1);

        expect(handleRequestArgs[0].request.originMetadata).toStrictEqual({
          transport: 'walletconnect',
          selfReportedOrigin: WALLETCONNECT_UNKNOWN_ORIGIN,
        });
      } finally {
        restore();
      }
    });

    it('stamps the MetaMask Connect metrics origin from the connection dApp URL origin', async () => {
      const handleRequestArgs = [];
      const restore = installMultichainActionHandlers({ handleRequestArgs });

      try {
        const bridge = setupMetaMaskConnectBridge('https://dapp.example/app');
        await invokeTransactionRequest(bridge, 1);

        expect(handleRequestArgs[0].request.originMetadata).toStrictEqual({
          transport: 'mmconnect',
          selfReportedOrigin: 'https://dapp.example',
        });
      } finally {
        restore();
      }
    });

    it('resolves the MetaMask Connect metrics origin to the constant for a non-http(s) dApp URL', async () => {
      const handleRequestArgs = [];
      const restore = installMultichainActionHandlers({ handleRequestArgs });

      try {
        const bridge = setupMetaMaskConnectBridge('metamask://connect');
        await invokeTransactionRequest(bridge, 1);

        expect(handleRequestArgs[0].request.originMetadata).toStrictEqual({
          transport: 'mmconnect',
          selfReportedOrigin: METAMASK_CONNECT_UNKNOWN_ORIGIN,
        });
      } finally {
        restore();
      }
    });

    it('routes requests through the real engine and surfaces its unauthorized response', async () => {
      // No CAIP-25 caveat is served for the channel, so the engine's
      // multichain middleware answers unauthorized — proving the request ran
      // through the real middleware stack.
      const restore = installMultichainActionHandlers({ serveCaveat: false });

      try {
        const bridge = setupWalletConnectBridge();
        const response = await invokeTransactionRequest(bridge, 1);

        expect(response.error).toMatchObject({ code: 4100 });
      } finally {
        restore();
      }
    });

    it('throws when the bridge has no multichain engine', async () => {
      const bridge = setupWalletConnectBridge();
      bridge.multichainEngine = null;

      await expect(
        bridge.handleMultichainRequest({ jsonrpc: '2.0', id: 1 }),
      ).rejects.toThrow('Multichain engine is not available');
    });

    it('destroys the multichain engine and revokes the delegated messenger when a WalletConnect bridge disconnects', () => {
      const bridge = setupWalletConnectBridge();
      const engine = { destroy: jest.fn() };
      bridge.multichainEngine = engine;

      bridge.onDisconnect();

      expect(engine.destroy).toHaveBeenCalledTimes(1);
      expect(bridge.multichainEngine).toBeNull();
      expect(Engine.controllerMessenger.revoke).toHaveBeenCalledWith({
        messenger: bridge.multichainApiMethodMiddlewareMessenger,
        actions: expect.any(Array),
      });
    });

    it('leaves the multichain engine teardown to its stream but still revokes the messenger for non-WalletConnect bridges', () => {
      const bridge = setupBackgroundBridge('https://www.mock.io');
      const engine = { destroy: jest.fn() };
      bridge.multichainEngine = engine;

      bridge.onDisconnect();

      expect(engine.destroy).not.toHaveBeenCalled();
      expect(Engine.controllerMessenger.revoke).toHaveBeenCalledWith({
        messenger: bridge.multichainApiMethodMiddlewareMessenger,
        actions: expect.any(Array),
      });
    });

    it('builds neither a multichain engine nor a delegated messenger for MMSDK v1 bridges', () => {
      const bridge = setupBackgroundBridge('https://www.mock.io', true);

      expect(bridge.multichainEngine).toBeNull();
      expect(bridge.multichainApiMethodMiddlewareMessenger).toBeUndefined();

      bridge.onDisconnect();

      expect(Engine.controllerMessenger.revoke).not.toHaveBeenCalled();
    });
  });

  describe('In-app browser multichain engine', () => {
    const TRON_SCOPE = 'tron:728126428';

    const CAIP25_CAVEAT = {
      type: Caip25CaveatType,
      value: {
        requiredScopes: {},
        optionalScopes: {
          [TRON_SCOPE]: {
            accounts: ['tron:728126428:TAddr'],
            methods: ['signTransaction', 'signMessage'],
            notifications: [],
          },
        },
        isMultichainOrigin: true,
        sessionProperties: {},
      },
    };

    const installMultichainActionHandlers = ({ handleRequestArgs } = {}) => {
      const originalDelegate =
        Engine.controllerMessenger.delegate.getMockImplementation();
      Engine.controllerMessenger.delegate.mockImplementation(
        ({ messenger, actions }) => {
          actions.forEach((action) => {
            messenger._internalRegisterDelegatedActionHandler(
              action,
              (...args) => {
                if (action === 'PermissionController:getCaveat') {
                  return CAIP25_CAVEAT;
                }
                if (action === 'MultichainRoutingService:getSupportedMethods') {
                  return ['signTransaction', 'signMessage'];
                }
                if (action === 'MultichainRoutingService:handleRequest') {
                  handleRequestArgs?.push(args[0]);
                  return { signature: '0xsig' };
                }
                return undefined;
              },
            );
          });
        },
      );
      return () => {
        Engine.controllerMessenger.delegate.mockImplementation(
          originalDelegate,
        );
      };
    };

    it('strips dApp-supplied originMetadata and reports the trusted page origin', async () => {
      const handleRequestArgs = [];
      const restore = installMultichainActionHandlers({ handleRequestArgs });

      try {
        const bridge = setupBackgroundBridge('https://www.mock.io');
        await bridge.handleMultichainRequest({
          jsonrpc: '2.0',
          id: 1,
          method: 'wallet_invokeMethod',
          originMetadata: {
            transport: 'in-app-browser',
            selfReportedOrigin: 'https://evil.example',
          },
          params: {
            scope: TRON_SCOPE,
            request: { method: 'signTransaction', params: {} },
          },
        });

        // The page-supplied originMetadata is stripped before the multichain
        // middleware reads it, so analytics cannot be spoofed by the dApp.
        expect(handleRequestArgs[0].request.originMetadata).toBeUndefined();
        // The trusted browser page origin is what analytics records.
        expect(handleRequestArgs[0].origin).toBe('https://www.mock.io');
      } finally {
        restore();
      }
    });
  });
});
