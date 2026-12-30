import { SnapId } from '@metamask/snaps-sdk';
import { Json } from '@metamask/type-utils';
import ObjectMultiplex from '@metamask/object-multiplex';
// eslint-disable-next-line import-x/no-nodejs-modules
import { Duplex } from 'stream';
import SnapBridge from './SnapBridge';
import getRpcMethodMiddleware from '../RPCMethods/RPCMethodMiddleware';
import { setupMultiplex } from '../../util/streams';
import Engine from '../Engine/Engine';
import { createMultichainApiMethodMiddleware } from '../RPCMethods/utils';
import { sessionCapabilities } from '../RPCMethods/getSessionCapabilities';

jest.mock('../RPCMethods/getSessionCapabilities', () => ({
  buildGetCapabilitiesHooks: jest.fn(() => ({})),
  sessionCapabilities: { getCapabilities: jest.fn() },
}));

// The CAIP-25 caveat the mock PermissionController and mock messenger
// delegation both serve to the multichain handlers.
const MOCK_CAIP25_CAVEAT = {
  type: 'authorizedScopes',
  value: {
    requiredScopes: {},
    optionalScopes: {
      'eip155:1': {
        accounts: ['eip155:1:0x1234567890123456789012345678901234567890'],
      },
    },
    sessionProperties: {},
    isMultichainOrigin: true,
  },
};

// Wrap the real createMultichainApiMethodMiddleware so we can inspect the
// getCapabilities hook SnapBridge wires up, while keeping actual behaviour.
jest.mock('../RPCMethods/utils', () => {
  const actual = jest.requireActual('../RPCMethods/utils');
  return {
    ...actual,
    createMultichainApiMethodMiddleware: jest.fn(
      actual.createMultichainApiMethodMiddleware,
    ),
  };
});

jest.mock('../Engine/Engine', () => {
  const controllerMessengerCall = jest.fn().mockImplementation((action) => {
    if (action === 'PermissionController:hasUnrestrictedMethod') {
      return true;
    } else if (action === 'NetworkController:getState') {
      return {
        selectedNetworkClientId: 'mainnet',
        networkConfigurationsByChainId: {
          '0x1': {
            chainId: '0x1',
            name: 'Ethereum Mainnet',
            nativeCurrency: 'ETH',
            defaultRpcEndpointIndex: 0,
            rpcEndpoints: [
              {
                networkClientId: 'mainnet',
                type: 'infura',
                url: 'https://mainnet.infura.io/v3/{infuraProjectId}',
              },
            ],
            blockExplorerUrls: ['https://etherscan.io'],
          },
        },
      };
    } else if (action === 'AccountsController:listAccounts') {
      return [
        {
          address: '0x1234567890123456789012345678901234567890',
          id: '21066553-d8c8-4cdc-af33-efc921cd3ca9',
          metadata: {
            name: 'Test Account 1',
            lastSelected: 1,
            keyring: {
              type: 'HD Key Tree',
            },
          },
        },
      ];
    } else if (action === 'PermissionController:getCaveat') {
      return MOCK_CAIP25_CAVEAT;
    } else if (action === 'NetworkController:findNetworkClientIdByChainId') {
      return 'mainnet';
    } else if (action === 'KeyringController:getState') {
      return {
        isUnlocked: true,
        keyrings: [],
      };
    }
    return undefined;
  });
  return {
    ...jest.requireActual('../Engine/Engine'),
    controllerMessenger: {
      call: controllerMessengerCall,
      revoke: jest.fn(),
      // Mirror Messenger#delegate so child messengers created by the bridge
      // route their delegated actions back to the mocked `call` above.
      delegate: jest.fn().mockImplementation(({ messenger, actions }) => {
        actions.forEach((action: string) => {
          messenger._internalRegisterDelegatedActionHandler(
            action,
            (...args: unknown[]) => controllerMessengerCall(action, ...args),
          );
        });
      }),
    },
    context: {
      AccountsController: {
        listAccounts: jest.fn().mockReturnValue([
          {
            address: '0x1234567890123456789012345678901234567890',
            id: '21066553-d8c8-4cdc-af33-efc921cd3ca9',
            metadata: {
              name: 'Test Account 1',
              lastSelected: 1,
              keyring: {
                type: 'HD Key Tree',
              },
            },
          },
        ]),
        listMultichainAccounts: jest.fn().mockReturnValue([
          {
            address: '0x1234567890123456789012345678901234567890',
            id: '21066553-d8c8-4cdc-af33-efc921cd3ca9',
            metadata: {
              name: 'Test Account 1',
              lastSelected: 1,
              keyring: {
                type: 'HD Key Tree',
              },
            },
          },
        ]),
      },
      SelectedNetworkController: {
        getProviderAndBlockTracker: jest.fn().mockReturnValue({
          blockTracker: {},
          provider: {
            request: jest.fn().mockResolvedValue('0x1'),
          },
        }),
      },
      KeyringController: {
        isUnlocked: jest.fn().mockReturnValue(true),
      },
      NetworkController: {
        findNetworkClientIdByChainId: jest.fn().mockReturnValue('mainnet'),
        getNetworkClientById: jest.fn().mockReturnValue({
          blockTracker: {},
          provider: {
            request: jest.fn().mockResolvedValue('0x1'),
          },
        }),
      },
      PermissionController: {
        getPermissions: jest.fn().mockReturnValue({
          'endowment:ethereum-provider': {},
          'endowment:multichain-provider': {},
        }),
        hasPermission: jest.fn().mockReturnValue(true),
        getCaveat: jest.fn().mockReturnValue(MOCK_CAIP25_CAVEAT),
        updateCaveat: jest.fn(),
        executeRestrictedMethod: jest.fn(),
        revokePermission: jest.fn(),
      },
    },
  };
});

jest.mock('../SnapKeyring/utils/snaps', () => ({
  isSnapPreinstalled: (snapId: SnapId) => snapId.includes('preinstalled'),
}));

function createBridge(snapId = 'npm:@metamask/example-snap' as SnapId) {
  const streamA = new Duplex({
    objectMode: true,
    write(chunk, _encoding, callback) {
      // eslint-disable-next-line @typescript-eslint/no-use-before-define
      streamB.push(chunk);
      callback();
    },
    read() {
      // no-op
    },
  });

  const streamB = new Duplex({
    objectMode: true,
    write(chunk, _encoding, callback) {
      streamA.push(chunk);
      callback();
    },
    read() {
      // no-op
    },
  });

  const mux = setupMultiplex(streamA) as ObjectMultiplex;

  const eip1193Stream = mux.createStream('metamask-provider');
  const multichainStream = mux.createStream('metamask-multichain-provider');

  const bridge = new SnapBridge({
    snapId,
    connectionStream: streamB,
    getRPCMethodMiddleware: ({ hostname, getProviderState }) =>
      getRpcMethodMiddleware({
        hostname,
        getProviderState,
        navigation: null,
        title: { current: 'Snap' },
        icon: { current: undefined },
        tabId: false,
        isWalletConnect: false,
        isMMSDK: false,
        url: { current: '' },
        analytics: {},
      }),
  });

  bridge.setupProviderConnection();

  const request = (json: Json) =>
    new Promise((resolve) => {
      eip1193Stream.once('data', (chunk) => resolve(chunk));
      eip1193Stream.write(json);
    });

  const requestMultichain = (json: Json) =>
    new Promise((resolve) => {
      multichainStream.once('data', (chunk) => resolve(chunk));
      multichainStream.write(json);
    });

  return {
    bridge,
    eip1193Stream,
    multichainStream,
    request,
    requestMultichain,
  };
}

describe('SnapBridge', () => {
  it('responds to a basic JSON-RPC request', async () => {
    const { request } = createBridge();

    const response = await request({
      jsonrpc: '2.0',
      id: 1,
      method: 'eth_blockNumber',
      params: [],
    });

    expect(response).toStrictEqual({ jsonrpc: '2.0', id: 1, result: '0x1' });
  });

  it('responds to a Snap-specific JSON-RPC request', async () => {
    const { request } = createBridge();

    const response = await request({
      jsonrpc: '2.0',
      id: 1,
      method: 'snap_getClientStatus',
      params: [],
    });

    expect(response).toStrictEqual({
      jsonrpc: '2.0',
      id: 1,
      result: expect.objectContaining({
        locked: false,
      }),
    });
  });

  it('responds to a multichain JSON-RPC request', async () => {
    const { requestMultichain } = createBridge();

    const response = await requestMultichain({
      jsonrpc: '2.0',
      id: 1,
      method: 'wallet_invokeMethod',
      params: {
        scope: 'eip155:1',
        request: {
          method: 'eth_blockNumber',
        },
      },
    });

    expect(response).toStrictEqual({ jsonrpc: '2.0', id: 1, result: '0x1' });
  });

  it('automatically grants permissions to preinstalled Snaps', async () => {
    const snapId = 'npm:@metamask/preinstalled-example-snap' as SnapId;
    const { request } = createBridge(snapId);

    await request({
      jsonrpc: '2.0',
      id: 1,
      method: 'eth_blockNumber',
      params: [],
    });

    expect(Engine.controllerMessenger.call).toHaveBeenCalledWith(
      'PermissionController:grantPermissions',
      {
        approvedPermissions: {
          'endowment:caip25': expect.any(Object),
        },
        subject: { origin: snapId },
      },
    );
  });

  it('wires the session capabilities cache into the multichain getCapabilities hook', () => {
    const mockedCreateMultichainApiMethodMiddleware = jest.mocked(
      createMultichainApiMethodMiddleware,
    );
    createBridge();

    expect(mockedCreateMultichainApiMethodMiddleware).toHaveBeenCalled();
    const [messenger, hooks] =
      mockedCreateMultichainApiMethodMiddleware.mock.calls.at(-1) ?? [];

    expect(hooks?.getCapabilities).toBe(sessionCapabilities.getCapabilities);
    expect(messenger?.getRegisteredActionTypes()).toStrictEqual(
      expect.arrayContaining([
        'MultichainRoutingService:handleRequest',
        'PermissionController:requestPermissions',
        'AnalyticsController:trackEvent',
        'AccountTreeController:getAccountContextByAddress',
      ]),
    );
  });

  it('revokes the delegated multichain messenger on teardown', () => {
    const mockedCreateMultichainApiMethodMiddleware = jest.mocked(
      createMultichainApiMethodMiddleware,
    );
    const { bridge } = createBridge();
    const [messenger] =
      mockedCreateMultichainApiMethodMiddleware.mock.calls.at(-1) ?? [];

    bridge.teardown();

    expect(Engine.controllerMessenger.revoke).toHaveBeenCalledTimes(1);
    expect(Engine.controllerMessenger.revoke).toHaveBeenCalledWith({
      messenger,
      actions: expect.any(Array),
    });
  });

  it('is safe when torn down twice', () => {
    const { bridge } = createBridge();
    const revokeMock = Engine.controllerMessenger
      .revoke as unknown as jest.Mock;
    revokeMock.mockClear();

    bridge.teardown();
    bridge.teardown();

    expect(revokeMock).toHaveBeenCalledTimes(1);
  });
});
