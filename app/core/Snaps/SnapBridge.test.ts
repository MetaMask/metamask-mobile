import { SnapId } from '@metamask/snaps-sdk';
import { Json } from '@metamask/utils';
import ObjectMultiplex from '@metamask/object-multiplex';
// eslint-disable-next-line import-x/no-nodejs-modules
import { Duplex } from 'stream';
import SnapBridge from './SnapBridge';
import getRpcMethodMiddleware from '../RPCMethods/RPCMethodMiddleware';
import { setupMultiplex } from '../../util/streams';
import Engine from '../Engine/Engine';
import { createMultichainApiMethodMiddleware } from '../RPCMethods/utils';
import { sessionCapabilities } from '../RPCMethods/getSessionCapabilities';
import { analytics } from '../../util/analytics/analytics';

jest.mock('../../util/analytics/analytics', () => ({
  analytics: {
    trackEvent: jest.fn(),
  },
}));

const mockTrackEvent = jest.mocked(analytics.trackEvent);

jest.mock('../RPCMethods/getSessionCapabilities', () => ({
  buildGetCapabilitiesHooks: jest.fn(() => ({})),
  sessionCapabilities: { getCapabilities: jest.fn() },
}));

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

jest.mock('../Engine/Engine', () => ({
  ...jest.requireActual('../Engine/Engine'),
  controllerMessenger: {
    call: jest.fn().mockImplementation((action) => {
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
      }
    }),
    delegate: jest.fn().mockImplementation((options) => {
      options.messenger.call = jest.fn().mockImplementation((action) => {
        if (action === 'KeyringController:getState') {
          return {
            isUnlocked: true,
            keyrings: [],
          };
        }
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
      getCaveat: jest.fn().mockReturnValue({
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
      }),
      updateCaveat: jest.fn(),
      executeRestrictedMethod: jest.fn(),
      revokePermission: jest.fn(),
    },
  },
}));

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
    const options =
      mockedCreateMultichainApiMethodMiddleware.mock.calls.at(-1)?.[0];

    expect(options?.getCapabilities).toBe(sessionCapabilities.getCapabilities);
  });

  it('reports a failed transaction request once and rethrows the original error', async () => {
    const snapId = 'npm:@metamask/example-snap' as SnapId;
    const mockedCreateMultichainApiMethodMiddleware = jest.mocked(
      createMultichainApiMethodMiddleware,
    );
    createBridge(snapId);

    const options =
      mockedCreateMultichainApiMethodMiddleware.mock.calls.at(-1)?.[0];
    const rejection = { code: 4001, message: 'User rejected the request.' };
    const messengerCall = jest.mocked(Engine.controllerMessenger.call);
    messengerCall.mockRejectedValueOnce(rejection);

    await expect(
      options?.handleNonEvmRequestForOrigin({
        connectedAddresses: [],
        scope: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
        request: {
          id: 1,
          jsonrpc: '2.0',
          method: 'signTransaction',
          params: [],
        },
      }),
    ).rejects.toBe(rejection);

    expect(mockTrackEvent).toHaveBeenCalledTimes(1);
    const event = mockTrackEvent.mock.calls[0][0];
    expect(event.name).toBe('Dapp Transaction Failed');
    expect(event.properties).toMatchObject({
      failure_phase: 'confirmation',
      error_code: 'user_rejected',
      origin: snapId,
      chain_id_caip: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
      method: 'signTransaction',
      client: 'mobile',
    });
    // The routed request keeps the snap id as its origin.
    expect(messengerCall).toHaveBeenCalledWith(
      'MultichainRoutingService:handleRequest',
      expect.objectContaining({ origin: snapId }),
    );
  });
});
