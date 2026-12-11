/* eslint-disable @typescript-eslint/ban-ts-comment */
import { Linking } from 'react-native';
import Engine from '../../../core/Engine';
import Logger from '../../../util/Logger';
import BackgroundBridge from '../../BackgroundBridge/BackgroundBridge';
import SDKConnect from '../SDKConnect';
import handleBatchRpcResponse from '../handlers/handleBatchRpcResponse';
import handleCustomRpcCalls from '../handlers/handleCustomRpcCalls';
import DevLogger from '../utils/DevLogger';
import DeeplinkProtocolService from './DeeplinkProtocolService';
import AppConstants from '../../AppConstants';
import { DappClient } from '../dapp-sdk-types';
import { createMockInternalAccount } from '../../../util/test/accountsControllerTestUtils';
import { toChecksumHexAddress } from '@metamask/controller-utils';
import { getPermittedAccounts } from '../../Permissions';

jest.mock('../SDKConnect');
jest.mock('react-native');
jest.mock('../../BackgroundBridge/BackgroundBridge');
jest.mock('../utils/DevLogger');
jest.mock('../../../util/Logger');
jest.mock('../handlers/handleCustomRpcCalls');
jest.mock('../handlers/handleBatchRpcResponse');
jest.mock('../../Permissions', () => ({
  ...jest.requireActual('../../Permissions'),
  getPermittedAccounts: jest.fn().mockReturnValue([]),
}));

const MOCK_ADDRESS = '0xc4955c0d639d99699bfd7ec54d9fafee40e4d272';
const mockInternalAccount = createMockInternalAccount(
  MOCK_ADDRESS,
  'Account 1',
);

describe('DeeplinkProtocolService', () => {
  let service: DeeplinkProtocolService;

  beforeEach(() => {
    jest.clearAllMocks();
    (SDKConnect.getInstance as jest.Mock).mockReturnValue({
      loadDappConnections: jest.fn().mockResolvedValue({
        connection1: {
          id: 'connection1',
          originatorInfo: { url: 'test.com', title: 'Test' },
          validUntil: Date.now(),
          scheme: 'scheme1',
        },
      }),
      addDappConnection: jest.fn().mockResolvedValue(null),
    });

    // TODO: Replace "any" with type
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (Engine.context as any) = {
      PermissionController: {
        requestPermissions: jest.fn().mockResolvedValue(null),
        getPermissions: jest
          .fn()
          .mockReturnValue({ eth_accounts: { caveats: [{ value: [] }] } }),
      },
      KeyringController: { unlock: jest.fn() },
      NetworkController: {
        getNetworkClientById: () => ({
          configuration: {
            chainId: '0x1',
          },
        }),
      },
      AccountsController: {
        getSelectedAccount: jest.fn().mockReturnValue(mockInternalAccount),
      },
    };

    (Linking.openURL as jest.Mock).mockResolvedValue(null);
    service = new DeeplinkProtocolService();
    service.loadPersistedConnections();
  });

  afterEach(async () => {
    await service.ready;
  });

  describe('init', () => {
    it('loads persisted connections and marks the service initialized', async () => {
      await service.ready;

      expect(SDKConnect.getInstance().loadDappConnections).toHaveBeenCalled();
      expect(service.isInitialized).toBe(true);
    });

    it('keeps the service uninitialized when loading connections fails', async () => {
      jest
        .mocked(SDKConnect.getInstance().loadDappConnections)
        .mockRejectedValue(new Error('Failed to load connections'));
      const failingService = new DeeplinkProtocolService();
      failingService.loadPersistedConnections();

      await failingService.ready;

      expect(failingService.isInitialized).toBe(false);
      expect(Logger.log).toHaveBeenCalledWith(
        expect.any(Error),
        'DeeplinkProtocolService:: error initializing',
      );
    });

    it('restores the remaining connections when one persisted connection is rejected', async () => {
      (SDKConnect.getInstance as jest.Mock).mockReturnValue({
        loadDappConnections: jest.fn().mockResolvedValue({
          rejected: {
            id: 'rejected',
            originatorInfo: { url: 'METAMASK MOBILE', title: 'Test' },
            validUntil: Date.now(),
            scheme: 'scheme1',
          },
          accepted: {
            id: 'accepted',
            originatorInfo: { url: 'test.com', title: 'Test' },
            validUntil: Date.now(),
            scheme: 'scheme2',
          },
        }),
        addDappConnection: jest.fn().mockResolvedValue(null),
      });
      const restoringService = new DeeplinkProtocolService();
      restoringService.loadPersistedConnections();

      await restoringService.ready;

      expect(restoringService.isInitialized).toBe(true);
      expect(restoringService.bridgeByClientId.rejected).toBeUndefined();
      expect(restoringService.connections.rejected).toBeUndefined();
      expect(restoringService.bridgeByClientId.accepted).toBeDefined();
      expect(restoringService.connections.accepted).toBeDefined();
    });

    it('stores loaded connections', async () => {
      await service.ready;

      expect(service.connections.connection1).toEqual(
        expect.objectContaining({
          clientId: 'connection1',
          scheme: 'scheme1',
        }),
      );
    });
  });

  describe('setupBridge', () => {
    it('should set up a bridge for the client', () => {
      const clientInfo = {
        clientId: 'client1',
        originatorInfo: {
          url: 'test.com',
          title: 'Test',
          platform: 'test',
          dappId: 'dappId',
        },
        connected: false,
        validUntil: Date.now(),
        scheme: 'test',
      };
      service.setupBridge(clientInfo);
      expect(service.bridgeByClientId[clientInfo.clientId]).toBeInstanceOf(
        BackgroundBridge,
      );
    });

    it('should return early if bridge already exists', () => {
      const clientInfo = {
        clientId: 'client1',
        originatorInfo: {
          url: 'test.com',
          title: 'Test',
          platform: 'test',
          dappId: 'dappId',
        },
        connected: false,
        validUntil: Date.now(),
        scheme: 'test',
      };
      service.bridgeByClientId.client1 = {} as BackgroundBridge;
      // TODO: Replace "any" with type
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const setupBridgeSpy = jest.spyOn(service as any, 'setupBridge');
      service.setupBridge(clientInfo);
      expect(setupBridgeSpy).toHaveReturned();
    });

    it('should throw error when originatorInfo.url is "metamask"', () => {
      const clientInfo: DappClient = {
        clientId: 'client1',
        originatorInfo: {
          url: 'metamask',
          title: 'Test',
          platform: 'test',
          dappId: 'dappId',
        },
        connected: false,
        validUntil: Date.now(),
        scheme: 'test',
      };

      expect(() => service.setupBridge(clientInfo)).toThrow(
        'Connections from metamask origin are not allowed',
      );
      expect(service.bridgeByClientId[clientInfo.clientId]).toBeUndefined();
    });

    it.each(['MetaMask Mobile', 'Metamask Mobile', 'METAMASK MOBILE'])(
      'should throw error when originatorInfo.url matches an internal origin "%s"',
      (selfReportedUrl) => {
        const clientInfo: DappClient = {
          clientId: 'client1',
          originatorInfo: {
            url: selfReportedUrl,
            title: 'Test',
            platform: 'test',
            dappId: 'dappId',
          },
          connected: false,
          validUntil: Date.now(),
          scheme: 'test',
        };

        expect(() => service.setupBridge(clientInfo)).toThrow(
          'Connections from metamask origin are not allowed',
        );
        expect(service.bridgeByClientId[clientInfo.clientId]).toBeUndefined();
      },
    );

    it('should throw error when originatorInfo.title is "metamask"', () => {
      const clientInfo: DappClient = {
        clientId: 'client1',
        originatorInfo: {
          url: 'https://example.com',
          title: 'metamask',
          platform: 'test',
          dappId: 'dappId',
        },
        connected: false,
        validUntil: Date.now(),
        scheme: 'test',
      };

      expect(() => service.setupBridge(clientInfo)).toThrow(
        'Connections from metamask origin are not allowed',
      );
      expect(service.bridgeByClientId[clientInfo.clientId]).toBeUndefined();
    });

    it('should allow connection when originatorInfo contains "metamask" as substring', () => {
      const clientInfo: DappClient = {
        clientId: 'client1',
        originatorInfo: {
          url: 'https://my-metamask-dapp.com',
          title: 'My MetaMask App',
          platform: 'test',
          dappId: 'dappId',
        },
        connected: false,
        validUntil: Date.now(),
        scheme: 'test',
      };

      expect(() => service.setupBridge(clientInfo)).not.toThrow();
      expect(service.bridgeByClientId[clientInfo.clientId]).toBeInstanceOf(
        BackgroundBridge,
      );
    });

    it('should allow connection when originatorInfo has valid url and title', () => {
      const clientInfo: DappClient = {
        clientId: 'client1',
        originatorInfo: {
          url: 'https://example.com',
          title: 'Example Dapp',
          platform: 'test',
          dappId: 'dappId',
        },
        connected: false,
        validUntil: Date.now(),
        scheme: 'test',
      };

      expect(() => service.setupBridge(clientInfo)).not.toThrow();
      expect(service.bridgeByClientId[clientInfo.clientId]).toBeInstanceOf(
        BackgroundBridge,
      );
    });
  });
  describe('sendMessage', () => {
    it('should handle sending messages correctly', async () => {
      service.rpcQueueManager.getId = jest.fn().mockReturnValue('rpcMethod');
      service.batchRPCManager.getById = jest.fn().mockReturnValue(null);
      service.rpcQueueManager.isEmpty = jest.fn().mockReturnValue(true);
      service.rpcQueueManager.remove = jest.fn(); // Mock the remove method

      await service.sendMessage({ data: { id: '1' } }, true);
      expect(service.rpcQueueManager.remove).toHaveBeenCalledWith('1');
    });

    it('should handle batch RPC responses', async () => {
      const mockChainRPCs = [{ id: '1' }];
      const mockMessage = {
        data: { id: '1', accounts: [], chainId: '0x1', error: null },
      };
      service.batchRPCManager.getById = jest
        .fn()
        .mockReturnValue(mockChainRPCs);
      (handleBatchRpcResponse as jest.Mock).mockResolvedValue(true);

      service.currentClientId = 'client1';
      service.bridgeByClientId.client1 = new BackgroundBridge({
        webview: null,
        channelId: 'client1',
        isMMSDK: true,
        url: 'test-url',
        isRemoteConn: true,
        sendMessage: jest.fn(),
        // TODO: Replace "any" with type
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
      } as any);

      await service.sendMessage(mockMessage, true);
      expect(handleBatchRpcResponse).toHaveBeenCalledWith(
        expect.objectContaining({
          chainRpcs: mockChainRPCs,
          msg: mockMessage,
          backgroundBridge: expect.any(BackgroundBridge),
          batchRPCManager: expect.anything(),
          sendMessage: expect.any(Function),
        }),
      );
    });

    it('should handle error in message data', async () => {
      const mockMessage = {
        data: {
          id: '1',
          accounts: [],
          chainId: '0x1',
          error: new Error('Test error'),
        },
      };
      const openDeeplinkSpy = jest.spyOn(service, 'openDeeplink');

      service.currentClientId = 'client1';
      service.bridgeByClientId.client1 = new BackgroundBridge({
        webview: null,
        channelId: 'client1',
        isMMSDK: true,
        url: 'test-url',
        isRemoteConn: true,
        sendMessage: jest.fn(),
        // TODO: Replace "any" with type
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
      } as any);

      await service.sendMessage(mockMessage, true);
      expect(openDeeplinkSpy).toHaveBeenCalledWith({
        message: mockMessage,
        clientId: 'client1',
      });
    });

    it('should skip goBack if no rpc method and forceRedirect is not true', async () => {
      const mockMessage = { data: { id: '1' } };
      const devLoggerSpy = jest.spyOn(DevLogger, 'log');

      service.rpcQueueManager.getId = jest.fn().mockReturnValue(undefined);
      service.rpcQueueManager.isEmpty = jest.fn().mockReturnValue(true);

      await service.sendMessage(mockMessage);
      expect(devLoggerSpy).toHaveBeenCalledWith(
        expect.stringContaining(
          'no rpc method --- rpcMethod=undefined forceRedirect=undefined --- skip goBack()',
        ),
      );
    });

    it('should handle non-final batch RPC response and error in message data', async () => {
      const mockChainRPCs = [{ id: '1' }];
      const mockMessage = {
        data: {
          id: '1',
          accounts: [],
          chainId: '0x1',
          error: new Error('Test error'),
        },
      };
      const devLoggerSpy = jest.spyOn(DevLogger, 'log');
      const openDeeplinkSpy = jest.spyOn(service, 'openDeeplink');
      service.batchRPCManager.getById = jest
        .fn()
        .mockReturnValue(mockChainRPCs);
      (handleBatchRpcResponse as jest.Mock).mockResolvedValue(false);

      service.currentClientId = 'client1';
      service.bridgeByClientId.client1 = new BackgroundBridge({
        webview: null,
        channelId: 'client1',
        isMMSDK: true,
        url: 'test-url',
        isRemoteConn: true,
        sendMessage: jest.fn(),
        // TODO: Replace "any" with type
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
      } as any);

      service.rpcQueueManager.remove = jest.fn();

      await service.sendMessage(mockMessage, true);
      expect(devLoggerSpy).toHaveBeenCalledWith(
        expect.stringContaining('NOT last rpc --- skip goBack()'),
        mockChainRPCs,
      );
      expect(service.rpcQueueManager.remove).toHaveBeenCalledWith('1');
      expect(openDeeplinkSpy).toHaveBeenCalledWith({
        message: mockMessage,
        clientId: 'client1',
      });
    });

    it('should update connection state and skip bridge setup if session exists', async () => {
      const connectionParams = {
        dappPublicKey: 'key',
        url: 'url',
        scheme: 'scheme',
        channelId: 'channel1',
        originatorInfo: Buffer.from(
          JSON.stringify({
            originatorInfo: {
              url: 'test.com',
              title: 'Test',
              platform: 'test',
              dappId: 'dappId',
            },
          }),
        ).toString('base64'),
      };
      service.connections.channel1 = {
        clientId: 'channel1',
        originatorInfo: {
          url: 'test.com',
          title: 'Test',
          platform: 'test',
          dappId: 'dappId',
        },
        connected: false,
        validUntil: Date.now(),
        scheme: 'scheme',
      };

      await service.handleConnection(connectionParams);

      expect(service.connections.channel1.connected).toBe(true);
    });
  });

  describe('openDeeplink', () => {
    it('should open a deeplink with the provided message', async () => {
      const spy = jest.spyOn(Linking, 'openURL');
      await service.openDeeplink({
        message: { test: 'test' },
        clientId: 'client1',
      });
      expect(spy).toHaveBeenCalled();
    });
  });

  describe('checkPermission', () => {
    it('should request permissions', async () => {
      const spy = jest.spyOn(
        Engine.context.PermissionController,
        'requestPermissions',
      );
      await service.checkPermission({
        channelId: 'channel1',
        originatorInfo: {
          url: 'test.com',
          title: 'Test',
          platform: 'test',
          dappId: 'dappId',
        },
      });
      expect(spy).toHaveBeenCalled();
    });
  });

  describe('handleConnection', () => {
    it('should handle a new connection', async () => {
      const connectionParams = {
        dappPublicKey: 'key',
        url: 'url',
        scheme: 'scheme',
        channelId: 'channel1',
        originatorInfo: Buffer.from(
          JSON.stringify({
            originatorInfo: { url: 'test.com', title: 'Test' },
          }),
        ).toString('base64'),
      };
      await service.handleConnection(connectionParams);
      expect(service.connections.connection1).toBeDefined();
    });
  });

  describe('handleConnectionEventAsync', () => {
    let clientInfo: DappClient;

    let params: {
      dappPublicKey: string;
      url: string;
      scheme: string;
      channelId: string;
      originatorInfo?: string;
      request?: string;
    };

    beforeEach(() => {
      clientInfo = {
        clientId: 'client1',
        originatorInfo: {
          url: 'test.com',
          title: 'Test',
          platform: 'test',
          dappId: 'dappId',
        },
        connected: false,
        validUntil: Date.now(),
        scheme: 'scheme1',
      };
      params = {
        dappPublicKey: 'key',
        url: 'url',
        scheme: 'scheme1',
        channelId: 'client1',
        originatorInfo: Buffer.from(
          JSON.stringify({
            originatorInfo: {
              url: 'test.com',
              title: 'Test',
              platform: 'test',
              dappId: 'dappId',
            },
          }),
        ).toString('base64'),
        request: JSON.stringify({ id: '1', method: 'test', params: [] }),
      };

      // Mocking methods
      service.checkPermission = jest.fn().mockResolvedValue(null);
      service.setupBridge = jest.fn();
      service.sendMessage = jest.fn().mockResolvedValue(null);
      service.processDappRpcRequest = jest.fn().mockResolvedValue(null);
      service.openDeeplink = jest.fn().mockResolvedValue(null);

      (Engine.context as unknown) = {
        PermissionController: {
          requestPermissions: jest.fn().mockResolvedValue(null),
        },
        KeyringController: {
          unlock: jest.fn().mockResolvedValue(null),
          isUnlocked: jest.fn().mockReturnValue(true),
        },
      };
    });

    it('should setup a new client bridge if the connection does not exist', async () => {
      await service.handleConnectionEventAsync({ clientInfo, params });
      expect(service.checkPermission).toHaveBeenCalledWith({
        originatorInfo: clientInfo.originatorInfo,
        channelId: clientInfo.clientId,
      });
      expect(service.setupBridge).toHaveBeenCalledWith(clientInfo);
      expect(SDKConnect.getInstance().addDappConnection).toHaveBeenCalledWith({
        id: clientInfo.clientId,
        lastAuthorized: expect.any(Number),
        origin: AppConstants.MM_SDK.IOS_SDK,
        originatorInfo: clientInfo.originatorInfo,
        otherPublicKey: service.dappPublicKeyByClientId[clientInfo.clientId],
        validUntil: expect.any(Number),
        scheme: clientInfo.scheme,
      });
    });

    it('should update existing client connection and process request if exists', async () => {
      service.connections[clientInfo.clientId] = clientInfo;
      await service.handleConnectionEventAsync({ clientInfo, params });
      expect(service.processDappRpcRequest).toHaveBeenCalledWith(params);
    });

    it('should send error message if connection event fails', async () => {
      (service.checkPermission as jest.Mock).mockRejectedValue(
        new Error('Permission error'),
      );
      await service.handleConnectionEventAsync({ clientInfo, params });
      expect(service.sendMessage).toHaveBeenCalledWith({
        data: {
          error: new Error('Permission error'),
          jsonrpc: '2.0',
        },
        name: 'metamask-provider',
      });
      expect(service.openDeeplink).toHaveBeenCalledWith({
        message: {
          data: {
            error: new Error('Permission error'),
            jsonrpc: '2.0',
          },
          name: 'metamask-provider',
        },
        clientId: '',
        scheme: clientInfo.scheme,
      });
    });
  });

  describe('processDappRpcRequest', () => {
    it('should process a dapp RPC request', async () => {
      const params = {
        dappPublicKey: 'key',
        url: 'url',
        scheme: 'scheme',
        channelId: 'channel1',
        originatorInfo: 'info',
        request: JSON.stringify({ id: '1', method: 'test', params: [] }),
      };
      // TODO: Replace "any" with type
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      service.bridgeByClientId.channel1 = { onMessage: jest.fn() } as any;
      await service.processDappRpcRequest(params);
      expect(handleCustomRpcCalls).toHaveBeenCalled();
    });

    it.each(['MetaMask Mobile', 'Metamask Mobile'])(
      'rejects a request whose url matches an internal origin "%s"',
      async (selfReportedUrl) => {
        const onMessage = jest.fn();
        service.bridgeByClientId.channel1 = {
          onMessage,
        } as unknown as BackgroundBridge;

        await expect(
          service.processDappRpcRequest({
            dappPublicKey: 'key',
            url: selfReportedUrl,
            scheme: 'scheme',
            channelId: 'channel1',
            originatorInfo: 'info',
            request: JSON.stringify({ id: '1', method: 'test', params: [] }),
          }),
        ).rejects.toThrow('Invalid origin');
        expect(onMessage).not.toHaveBeenCalled();
      },
    );
  });

  describe('handleMessage', () => {
    beforeEach(() => {
      jest.useFakeTimers();
    });

    afterEach(() => {
      jest.clearAllTimers();
      jest.useRealTimers();
      (getPermittedAccounts as jest.Mock).mockReturnValue([]);
    });

    const encodeRpc = (rpc: object) =>
      Buffer.from(JSON.stringify(rpc)).toString('base64');

    const sendTransactionMessage = encodeRpc({
      id: '1',
      method: 'eth_sendTransaction',
      params: [],
    });

    const handleMessageAndSettle = async (
      overrides: Partial<
        Parameters<DeeplinkProtocolService['handleMessage']>[0]
      >,
    ) => {
      service.handleMessage({
        dappPublicKey: 'key',
        url: 'url',
        message: sendTransactionMessage,
        channelId: 'channel1',
        scheme: 'scheme',
        account: `${toChecksumHexAddress(MOCK_ADDRESS)}@0x1`,
        ...overrides,
      });
      await jest.advanceTimersByTimeAsync(500);
    };

    beforeEach(async () => {
      await service.ready;
      (
        Engine.context as unknown as {
          KeyringController: { isUnlocked: () => boolean };
        }
      ).KeyringController.isUnlocked = () => true;
      service.connections.channel1 = {
        clientId: 'channel1',
        connected: true,
        originatorInfo: { url: 'dapp.com', title: 'Dapp' },
        validUntil: Date.now() + 1000,
        scheme: 'dappscheme',
      } as DappClient;
      jest.spyOn(service, 'openDeeplink').mockResolvedValue(undefined);
    });

    const switchChainMessage = encodeRpc({
      id: '1',
      method: 'wallet_switchEthereumChain',
      params: [{ chainId: '0x89' }],
    });

    it.each([
      ['has no chain separator', '0xabc', sendTransactionMessage],
      ['is empty', '', sendTransactionMessage],
      ['has no address', '@0x1', sendTransactionMessage],
      [
        'has no chain on a chain switch',
        `${toChecksumHexAddress(MOCK_ADDRESS)}@`,
        switchChainMessage,
      ],
      [
        'has more than one chain separator',
        `${toChecksumHexAddress(MOCK_ADDRESS)}@0x1@0x1`,
        sendTransactionMessage,
      ],
    ])(
      'rejects to the requester when the account %s',
      async (_case, account, message) => {
        await handleMessageAndSettle({ account, message });

        expect(service.openDeeplink).toHaveBeenCalledWith({
          message: {
            data: expect.objectContaining({
              id: '1',
              error: {
                code: -32602,
                message: 'The selected account has changed. Please try again.',
              },
            }),
            name: 'metamask-provider',
          },
          clientId: 'channel1',
          scheme: 'scheme',
        });
        expect(handleCustomRpcCalls).not.toHaveBeenCalled();
      },
    );

    it('drops a malformed account with an undecodable message', async () => {
      await handleMessageAndSettle({ account: '0xabc', message: '%%%' });

      expect(service.openDeeplink).not.toHaveBeenCalled();
      expect(handleCustomRpcCalls).not.toHaveBeenCalled();
    });

    it('attaches the requester context instead of the current client context', async () => {
      const requesterAccount = toChecksumHexAddress(MOCK_ADDRESS);
      (getPermittedAccounts as jest.Mock).mockImplementation((origin) =>
        origin === 'channel1' ? [requesterAccount] : ['0xother'],
      );
      service.currentClientId = 'otherClient';

      await handleMessageAndSettle({ account: '0xstale@0x1' });

      expect(getPermittedAccounts).toHaveBeenCalledWith('channel1');
      expect(service.openDeeplink).toHaveBeenCalledWith(
        expect.objectContaining({
          message: expect.objectContaining({
            data: expect.objectContaining({
              chainId: '0x1',
              accounts: [requesterAccount],
            }),
          }),
          clientId: 'channel1',
        }),
      );
      expect(handleCustomRpcCalls).not.toHaveBeenCalled();
    });

    it('does not share wallet context with an unknown channel', async () => {
      await handleMessageAndSettle({
        account: '0xabc',
        channelId: 'unknownChannel',
      });

      const { data } = (service.openDeeplink as jest.Mock).mock.calls[0][0]
        .message;
      expect(data).not.toHaveProperty('chainId');
      expect(data).not.toHaveProperty('accounts');
      expect(handleCustomRpcCalls).not.toHaveBeenCalled();
    });

    it('rejects when the wallet chain cannot be derived', async () => {
      (
        Engine.context as unknown as {
          NetworkController: { getNetworkClientById: () => object };
        }
      ).NetworkController.getNetworkClientById = () => ({
        configuration: { chainId: '' },
      });

      await handleMessageAndSettle({
        account: `${toChecksumHexAddress(MOCK_ADDRESS)}@0x1`,
        message: switchChainMessage,
      });

      expect(service.openDeeplink).toHaveBeenCalledWith(
        expect.objectContaining({
          message: expect.objectContaining({
            data: expect.objectContaining({
              error: {
                code: -32602,
                message: 'The selected account has changed. Please try again.',
              },
            }),
          }),
          clientId: 'channel1',
        }),
      );
      expect(handleCustomRpcCalls).not.toHaveBeenCalled();
    });

    it('forwards the request when the account and chain match the wallet', async () => {
      const onMessage = jest.fn();
      service.bridgeByClientId.channel1 = {
        onMessage,
      } as unknown as BackgroundBridge;

      await handleMessageAndSettle({});

      expect(service.openDeeplink).not.toHaveBeenCalled();
      expect(handleCustomRpcCalls).toHaveBeenCalledWith(
        expect.objectContaining({
          rpc: { id: '1', method: 'eth_sendTransaction', params: [] },
        }),
      );
      expect(onMessage).toHaveBeenCalled();
    });

    it('logs when the rejection cannot be delivered', async () => {
      const deliveryError = new Error('openURL failed');
      (service.openDeeplink as jest.Mock).mockRejectedValue(deliveryError);

      await handleMessageAndSettle({ account: '0xabc' });

      expect(Logger.log).toHaveBeenCalledWith(
        deliveryError,
        expect.stringContaining('rejectStaleAccountContext'),
      );
    });

    it('logs an incoming deeplink message', () => {
      const params = {
        dappPublicKey: 'key',
        url: 'url',
        message: Buffer.from(
          JSON.stringify({ id: '1', method: 'test', params: [] }),
        ).toString('base64'),
        channelId: 'channel1',
        scheme: 'scheme',
        account: `${toChecksumHexAddress(MOCK_ADDRESS)}@1`,
      };

      service.handleMessage(params);

      expect(DevLogger.log).toHaveBeenCalled();
    });
  });

  describe('removeConnection', () => {
    it('should remove a connection', () => {
      // TODO: Replace "any" with type
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      service.connections.channel1 = {} as any;
      service.removeConnection('channel1');
      expect(service.connections.channel1).toBeUndefined();
    });
  });
});
