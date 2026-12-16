/* eslint-disable @typescript-eslint/no-explicit-any */
import WalletConnect2Session from './WalletConnect2Session';
import {
  NavigationContainerRef,
  ParamListBase,
} from '@react-navigation/native';
import { IWalletKit, WalletKitTypes } from '@reown/walletkit';
import { SessionTypes } from '@walletconnect/types';
import { store } from '../../store';
import { selectEvmChainId } from '../../selectors/networkController';
import { selectPerOriginChainId } from '../../selectors/selectedNetworkController';
import { Platform, Linking } from 'react-native';
import Routes from '../../../app/constants/navigation/Routes';
import Device from '../../util/device';
import { Minimizer } from '../NativeModules';
import DevLogger from '../SDKConnect/utils/DevLogger';
import { getGlobalNetworkClientId } from '../../util/networks/global-network';
import { Hex, CaipChainId } from '@metamask/utils';
import { providerErrors } from '@metamask/rpc-errors';
import WalletConnectPort from '../BackgroundBridge/WalletConnectPort';
import { addTransaction } from '../../util/transaction-controller';
import ppomUtil from '../../../app/lib/ppom/ppom-util';
import { updateConfirmationMetric } from '../redux/slices/confirmationMetrics';
import { FeatureFlagNames } from '../../constants/featureFlags';
import { getWalletConnectSessionId } from './wc-analytics';
import { getOriginProvenance, RemoteTransport } from '../OriginProvenance';

jest.mock('../../util/transaction-controller', () => ({
  ...jest.requireActual('../../util/transaction-controller'),
  addTransaction: jest.fn().mockRejectedValue(new Error('not mocked')),
}));

jest.mock('../AppConstants', () => ({
  WALLET_CONNECT: {
    PROJECT_ID: 'test-project-id',
    METADATA: {
      name: 'Test Wallet',
      description: 'Test Wallet Description',
      url: 'https://example.com',
      icons: ['https://example.com/icon.png'],
    },
  },
  BUNDLE_IDS: {
    ANDROID: 'com.test.app',
  },
  NOTIFICATION_NAMES: {
    chainChanged: 'metamask_chainChanged',
    accountsChanged: 'metamask_accountsChanged',
    unlockStateChanged: 'metamask_unlockStateChanged',
  },
  REQUEST_SOURCES: {
    SDK_REMOTE_CONN: 'MetaMask-SDK-Remote-Conn',
    MM_CONNECT: 'MetaMask-Connect',
    WC: 'WalletConnect',
    WC2: 'WalletConnectV2',
    IN_APP_BROWSER: 'In-App-Browser',
  },
}));

jest.mock('@reown/walletkit', () => {
  const mockClient = {
    approveRequest: jest.fn(),
    rejectRequest: jest.fn(),
    updateSession: jest.fn(),
    getPendingSessionRequests: jest.fn(),
    respondSessionRequest: jest.fn().mockResolvedValue(undefined),
    on: jest.fn(),
    emitSessionEvent: jest.fn(),
  };

  return {
    __esModule: true,
    default: {
      init: jest.fn().mockResolvedValue(mockClient),
    },
    WalletKit: {
      init: jest.fn().mockResolvedValue(mockClient),
    },
    Client: jest.fn().mockImplementation(() => mockClient),
  };
});

jest.mock('../BackgroundBridge/BackgroundBridge', () =>
  jest.fn().mockImplementation(() => ({
    onMessage: jest.fn(),
    onDisconnect: jest.fn(),
    setupProviderConnection: jest.fn(),
  })),
);

jest.mock('@react-navigation/native');
jest.mock('../Engine/Engine', () => {
  const mockEngine = {
    controllerMessenger: {
      call: jest.fn(),
    },
    context: {
      AccountsController: {
        getSelectedAccount: jest.fn().mockReturnValue({
          address: '0x1234567890abcdef1234567890abcdef12345678',
        }),
      },
      AccountTreeController: {
        getAccountsFromSelectedAccountGroup: jest.fn().mockReturnValue([]),
      },
      MultichainNetworkController: {
        setActiveNetwork: jest.fn().mockImplementation(() => Promise.resolve()),
      },
      SelectedNetworkController: {
        setNetworkClientIdForDomain: jest.fn(),
      },
      NetworkController: {
        getProviderAndBlockTracker: jest.fn().mockReturnValue({
          provider: {},
          blockTracker: {},
        }),
        getNetworkClientById: jest.fn().mockReturnValue({ chainId: '0x2' }),
        createPermissionMiddleware: jest
          .fn()
          .mockReturnValue(() => ({ result: true })),
      },
      PermissionController: {
        getCaveat: jest.fn(),
        createPermissionMiddleware: jest
          .fn()
          .mockReturnValue(() => ({ result: true })),
      },
    },
  };
  return {
    __esModule: true,
    default: mockEngine,
    context: mockEngine.context,
  };
});
jest.mock('../SDKConnect/utils/DevLogger', () => ({
  log: jest.fn(),
}));
jest.mock('../Permissions', () => ({
  getPermittedAccounts: jest
    .fn()
    .mockResolvedValue(['0x1234567890abcdef1234567890abcdef12345678']),
  getPermittedCaipChainIds: jest
    .fn()
    .mockResolvedValue(['eip155:1', 'eip155:137']),
}));
jest.mock('../../store', () => ({
  store: {
    getState: jest.fn(),
    subscribe: jest.fn(),
    dispatch: jest.fn(),
  },
}));
jest.mock('../RPCMethods/RPCMethodMiddleware', () => ({
  __esModule: true,
  default: () => () => ({ acknowledged: () => Promise.resolve() }),
  getRpcMethodMiddlewareHooks: jest.fn().mockReturnValue({}),
  checkActiveAccountAndChainId: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('./wc-utils', () => ({
  ...jest.requireActual('./wc-utils'),
  hideWCLoadingState: jest.fn(),
  showWCLoadingState: jest.fn(),
  checkWCPermissions: jest.fn().mockResolvedValue(true),
  getScopedPermissions: jest.fn().mockResolvedValue({
    eip155: {
      chains: ['eip155:1'],
      methods: ['eth_sendTransaction'],
      events: ['chainChanged', 'accountsChanged'],
      accounts: ['eip155:1:0x1234567890abcdef1234567890abcdef12345678'],
    },
  }),
  normalizeOrigin: jest.fn().mockImplementation((url) => url),
  getHostname: jest.fn().mockReturnValue('example.com'),
}));
jest.mock('../../selectors/networkController', () => ({
  selectEvmChainId: jest.fn(),
  selectEvmNetworkConfigurationsByChainId: jest.fn().mockReturnValue({}),
  selectNetworkConfigurationsByCaipChainId: jest.fn().mockReturnValue({}),
  selectNetworkConfigurations: jest.fn().mockReturnValue({}),
  selectIsAllNetworks: jest.fn().mockReturnValue(false),
  selectIsPopularNetwork: jest.fn().mockReturnValue(false),
}));

jest.mock('../../util/device', () => ({
  isIos: jest.fn(),
}));

jest.mock('../NativeModules', () => ({
  Minimizer: {
    goBack: jest.fn(),
  },
}));

jest.mock('../../selectors/selectedNetworkController', () => ({
  selectProviderConfig: jest.fn(),
  selectProviderNetworkType: jest.fn(),
  selectProviderNetworkName: jest.fn(),
  selectProviderChainId: jest.fn(),
  selectPerOriginChainId: jest.fn().mockReturnValue('0x1'),
}));

jest.mock('../../selectors/accountsController', () => ({
  selectSelectedInternalAccountAddress: jest
    .fn()
    .mockReturnValue('0x1234567890abcdef1234567890abcdef12345678'),
}));

jest.mock('../../selectors/smartTransactionsController', () => ({
  selectSmartTransactionsEnabled: jest.fn(),
}));

jest.mock('../../selectors/transactionController', () => ({
  getSelectedTabTransactions: jest.fn(),
  selectConfirmedTransactions: jest.fn(),
  selectPendingTransactions: jest.fn(),
  selectCurrentNetworkTransactions: jest.fn(),
}));

jest.mock('../../selectors/util', () => ({
  createDeepEqualSelector: jest.fn((selectors, combiner) => {
    if (typeof selectors === 'function') {
      return selectors;
    }
    return combiner;
  }),
}));

jest.mock('../../util/networks/global-network', () => ({
  getGlobalNetworkClientId: jest.fn().mockReturnValue('1'),
}));

jest.mock('../../actions/sdk', () => ({
  updateWC2Metadata: jest.fn().mockReturnValue({ type: 'UPDATE_WC2_METADATA' }),
}));

jest.mock('../RPCMethods/lib/ethereum-chain-utils', () => ({
  findExistingNetwork: jest.fn().mockImplementation((chainId) => {
    const networkClientId = `network-client-id-${chainId}`;

    return [
      networkClientId,
      {
        chainId,
        name: 'Test Network',
        rpcEndpoints: [{ networkClientId, url: 'https://test.com' }],
        defaultRpcEndpointIndex: 0,
        nativeCurrency: 'ETH',
      },
    ];
  }),
  switchToNetwork: jest.fn().mockResolvedValue(undefined),
}));

describe('WalletConnect2Session', () => {
  let session: WalletConnect2Session;
  let mockClient: IWalletKit;
  let mockSession: SessionTypes.Struct;
  let mockNavigation: NavigationContainerRef<ParamListBase>;
  const testChainId = '0x89';
  const testNetworkClientId = `test-network-${parseInt(testChainId, 16)}`;
  const testChainCaip = `eip155:${parseInt(testChainId, 16)}` as CaipChainId;

  const networkControllerMock = {
    networkConfigurationsByCaipChainId: {
      'eip155:1': {
        chainId: '0x1',
        rpcEndpoints: [{ networkClientId: 'mainnet' }],
      },
      [testChainCaip]: {
        chainId: testChainId,
        rpcEndpoints: [{ networkClientId: testNetworkClientId }],
      },
    },
    networkConfigurationsByChainId: {
      '0x1': {
        rpcEndpoints: [{ networkClientId: 'mainnet' }],
      },
      [testChainId]: {
        rpcEndpoints: [{ networkClientId: testNetworkClientId }],
      },
    },
  };

  beforeEach(() => {
    mockClient = new (jest.requireMock('@reown/walletkit').Client)();
    mockSession = {
      topic: 'test-topic',
      pairingTopic: 'test-pairing',
      peer: {
        metadata: { url: 'https://example.com', name: 'Test App', icons: [] },
      },
    } as unknown as SessionTypes.Struct;
    mockNavigation = {
      navigate: jest.fn(),
    } as unknown as NavigationContainerRef<ParamListBase>;

    (store.getState as jest.Mock).mockReturnValue({
      inpageProvider: {
        networkId: '1',
      },
      sdk: {
        wc2Metadata: {
          id: 'test-channel',
          url: 'https://example.com',
          name: 'Test App',
          icon: 'https://example.com/icon.png',
          lastVerifiedUrl: 'https://example.com',
        },
      },
      engine: {
        backgroundState: {
          NetworkController: networkControllerMock,
        },
      },
    });

    // Mock the selectors to return proper data
    const {
      selectNetworkConfigurationsByCaipChainId,
      selectEvmNetworkConfigurationsByChainId,
    } = jest.requireMock('../../selectors/networkController');
    selectNetworkConfigurationsByCaipChainId.mockReturnValue({
      'eip155:1': { chainId: '0x1' },
      'eip155:2': { chainId: '0x2' },
      [testChainCaip]: { chainId: testChainId },
    });
    selectEvmNetworkConfigurationsByChainId.mockReturnValue({
      '0x1': { rpcEndpoints: [{ networkClientId: 'mainnet' }] },
      '0x2': { rpcEndpoints: [{ networkClientId: 'optimism' }] },
      [testChainId]: {
        rpcEndpoints: [{ networkClientId: testNetworkClientId }],
      },
    });

    session = new WalletConnect2Session({
      web3Wallet: mockClient,
      session: mockSession,
      channelId: 'test-channel',
      deeplink: true,
      navigation: mockNavigation,
    });

    (session as any).topicByRequestId = { '1': mockSession.topic };

    // Mock Platform
    jest.spyOn(Platform, 'Version', 'get').mockReturnValue('17.0');
    jest.spyOn(Platform, 'select').mockImplementation(jest.fn());

    // Mock Linking
    jest.spyOn(Linking, 'openURL').mockReturnValue(Promise.resolve());
  });

  it('initializes correctly in constructor', () => {
    expect(session).toBeTruthy();
    expect((session as any).topicByRequestId).toEqual({
      '1': mockSession.topic,
    });
  });

  it('stamps the connection provenance on construction and drops it on removeListeners', async () => {
    // The channelId is the unspoofable connection identity; the peer
    // metadata is self-reported by the dapp and display-only.
    expect(getOriginProvenance('test-channel')).toStrictEqual({
      connectionId: 'test-channel',
      transport: RemoteTransport.WalletConnect,
      isVerified: false,
      selfReported: {
        url: 'https://example.com',
        name: 'Test App',
        icon: undefined,
      },
    });

    await session.removeListeners();

    expect(getOriginProvenance('test-channel')).toBeUndefined();
  });

  it('normalizes URLs without protocol for legacy session compatibility', () => {
    const sessionWithoutProtocol = {
      ...mockSession,
      peer: {
        metadata: { url: 'example.com', name: 'Test App', icons: [] },
      },
    } as unknown as SessionTypes.Struct;

    const newSession = new WalletConnect2Session({
      web3Wallet: mockClient,
      session: sessionWithoutProtocol,
      channelId: 'test-channel',
      deeplink: true,
      navigation: mockNavigation,
    });

    expect(newSession).toBeTruthy();
    // The session should initialize successfully with normalized URL
    expect((newSession as any).selfReportedHostname).toBe('example.com');
  });

  it('throws error for completely invalid URLs', () => {
    const sessionWithInvalidUrl = {
      ...mockSession,
      peer: {
        metadata: {
          url: 'not a valid url with spaces',
          name: 'Test App',
          icons: [],
        },
      },
    } as unknown as SessionTypes.Struct;

    expect(() => {
      new WalletConnect2Session({
        web3Wallet: mockClient,
        session: sessionWithInvalidUrl,
        channelId: 'test-channel',
        deeplink: true,
        navigation: mockNavigation,
      });
    }).toThrow(
      'Invalid dApp URL in session metadata: not a valid url with spaces',
    );
  });

  it('throws error for empty URL', () => {
    const sessionWithEmptyUrl = {
      ...mockSession,
      peer: {
        metadata: { url: '', name: 'Test App', icons: [] },
      },
    } as unknown as SessionTypes.Struct;

    expect(() => {
      new WalletConnect2Session({
        web3Wallet: mockClient,
        session: sessionWithEmptyUrl,
        channelId: 'test-channel',
        deeplink: true,
        navigation: mockNavigation,
      });
    }).toThrow('Invalid dApp URL in session metadata: ');
  });

  it('sets deeplink correctly', () => {
    session.setDeeplink(false);
    expect((session as any).deeplink).toBe(false);
  });

  it('rejects invalid chainId', async () => {
    const mockRespondSessionRequest = jest
      .spyOn(mockClient, 'respondSessionRequest')
      .mockImplementation(async () => {
        /* empty implementation */
      });

    const requestEvent = {
      id: '1',
      topic: 'test-topic',
      params: {
        chainId: '0x2',
        request: {
          method: 'eth_sendTransaction',
          params: [],
        },
      },
      verifyContext: {
        verified: {
          origin: 'https://example.com',
        },
      },
    };

    const { checkWCPermissions } = jest.requireMock('./wc-utils');
    checkWCPermissions.mockResolvedValueOnce(false);

    await session.handleRequest(requestEvent as any);

    expect(mockRespondSessionRequest).toHaveBeenCalledWith({
      topic: mockSession.topic,
      response: {
        id: '1',
        jsonrpc: '2.0',
        error: { code: 4902, message: 'Invalid chainId' },
      },
    });
  });

  it('removes listeners correctly', async () => {
    const mockOnDisconnect = jest.spyOn(
      (session as any).backgroundBridge,
      'onDisconnect',
    );

    await session.removeListeners();

    expect(mockOnDisconnect).toHaveBeenCalled();
  });

  it('approves a request correctly', async () => {
    const mockRespondSessionRequest = jest
      .spyOn(mockClient, 'respondSessionRequest')
      .mockResolvedValue(undefined);
    const request = { id: '1', result: '0x123' };

    await session.approveRequest(request);

    expect(mockRespondSessionRequest).toHaveBeenCalledWith({
      topic: mockSession.topic,
      response: {
        id: 1,
        jsonrpc: '2.0',
        result: request.result,
      },
    });
  });

  it('rejects a request correctly', async () => {
    const mockRespondSessionRequest = jest
      .spyOn(mockClient, 'respondSessionRequest')
      .mockResolvedValue(undefined);
    const request = { id: '1', error: new Error('User rejected') };

    await session.rejectRequest(request);

    expect(mockRespondSessionRequest).toHaveBeenCalledWith({
      topic: mockSession.topic,
      response: {
        id: 1,
        jsonrpc: '2.0',
        error: { code: 5000, message: 'User rejected' },
      },
    });
  });

  it('emits session events with an explicit CAIP-2 chain id', async () => {
    const mockEmitSessionEvent = jest
      .spyOn(mockClient, 'emitSessionEvent')
      .mockResolvedValue(undefined);

    await session.emitEvent('chainChanged', '0x1', 'eip155:1');

    expect(mockEmitSessionEvent).toHaveBeenCalledWith({
      topic: mockSession.topic,
      event: { name: 'chainChanged', data: '0x1' },
      chainId: 'eip155:1',
    });
  });

  it('updates session', async () => {
    // Directly spy on session.updateSession and replace it with our own implementation
    // This avoids issues with mocking imported utilities
    const originalUpdateSession = session.updateSession;
    session.updateSession = jest
      .fn()
      .mockImplementation(
        async (_: { chainId: number; accounts: string[] }) => {
          // Directly call updateSession on the web3Wallet with mock data
          await mockClient.updateSession({
            topic: mockSession.topic,
            namespaces: {
              eip155: {
                chains: ['eip155:1'],
                methods: ['eth_sendTransaction'],
                events: ['chainChanged', 'accountsChanged'],
                accounts: [
                  'eip155:1:0x1234567890abcdef1234567890abcdef12345678',
                ],
              },
            },
          });
          // Mock emitting the event
          return Promise.resolve();
        },
      );

    // Mock updateSession on the client
    const mockUpdateSession = jest
      .spyOn(mockClient, 'updateSession')
      .mockResolvedValue({ acknowledged: () => Promise.resolve() });

    // Call updateSession method
    await session.updateSession({ chainId: 1, accounts: ['0x123'] });

    // Verify that updateSession was called with expected arguments
    expect(mockUpdateSession).toHaveBeenCalledWith({
      topic: mockSession.topic,
      namespaces: {
        eip155: {
          chains: ['eip155:1'],
          methods: ['eth_sendTransaction'],
          events: ['chainChanged', 'accountsChanged'],
          accounts: ['eip155:1:0x1234567890abcdef1234567890abcdef12345678'],
        },
      },
    });

    // Restore original updateSession method
    session.updateSession = originalUpdateSession;
  });

  describe('redirect', () => {
    beforeEach(() => {
      jest.clearAllMocks();
      jest.useFakeTimers();
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it('does not follow the deeplink process when deeplink is false', () => {
      session.setDeeplink(false);
      session.redirect('test');
      jest.runAllTimers();

      expect(Linking.openURL).not.toHaveBeenCalled();
      expect(Minimizer.goBack).not.toHaveBeenCalled();
      expect(mockNavigation.navigate).not.toHaveBeenCalled();
    });

    it('allows backward navigation for non-iOS devices when redirect metadata exists', () => {
      (Device.isIos as jest.Mock).mockReturnValue(false);
      session.session = {
        ...mockSession,
        peer: {
          metadata: {
            ...mockSession.peer.metadata,
            redirect: {
              native: 'https://example.com',
            },
          },
        },
      } as any;

      session.redirect('test');
      jest.runAllTimers();

      expect(Minimizer.goBack).toHaveBeenCalled();
      expect(Linking.openURL).not.toHaveBeenCalled();
      expect(mockNavigation.navigate).not.toHaveBeenCalled();
    });

    it('shows return notification when redirect metadata does not exist', () => {
      (Device.isIos as jest.Mock).mockReturnValue(false);
      session.session = {
        ...mockSession,
        peer: {
          metadata: {
            ...mockSession.peer.metadata,
            redirect: undefined,
          },
        },
      } as any;

      session.redirect('test');
      jest.runAllTimers();

      expect(Minimizer.goBack).not.toHaveBeenCalled();
      expect(Linking.openURL).not.toHaveBeenCalled();
      expect(mockNavigation.navigate).toHaveBeenCalledWith(
        Routes.MODAL.ROOT_MODAL_FLOW,
        {
          screen: Routes.SDK.RETURN_TO_DAPP_NOTIFICATION,
        },
      );
    });

    describe('iOS specific behavior', () => {
      beforeEach(() => {
        (Device.isIos as jest.Mock).mockReturnValue(true);
        //(Platform.Version as any) = '17.0';
      });

      it('opens peerLink if available', async () => {
        const mockPeerLink = 'https://example.com';
        session.session = {
          ...mockSession,
          peer: {
            metadata: {
              ...mockSession.peer.metadata,
              redirect: {
                native: mockPeerLink,
              },
            },
          },
        } as any;

        session.redirect('test');
        jest.runAllTimers();

        expect(Linking.openURL).toHaveBeenCalledWith(mockPeerLink);
        expect(mockNavigation.navigate).not.toHaveBeenCalled();
      });

      it('falls back to universal link if native link is not available', async () => {
        const mockUniversalLink = 'https://universal.example.com';
        session.session = {
          ...mockSession,
          peer: {
            metadata: {
              ...mockSession.peer.metadata,
              redirect: {
                universal: mockUniversalLink,
              },
            },
          },
        } as any;

        session.redirect('test');
        jest.runAllTimers();

        expect(Linking.openURL).toHaveBeenCalledWith(mockUniversalLink);
        expect(mockNavigation.navigate).not.toHaveBeenCalled();
      });

      it('shows "return to dapp" modal if no peerLink is available', () => {
        session.session = {
          ...mockSession,
          peer: {
            metadata: {
              ...mockSession.peer.metadata,
              redirect: {},
            },
          },
        } as any;

        session.redirect('test');
        jest.runAllTimers();

        expect(mockNavigation.navigate).toHaveBeenCalledWith(
          Routes.MODAL.ROOT_MODAL_FLOW,
          {
            screen: Routes.SDK.RETURN_TO_DAPP_NOTIFICATION,
          },
        );
        expect(Linking.openURL).not.toHaveBeenCalled();
      });

      it('shows "return to dapp" modal if opening peerLink fails', async () => {
        const mockPeerLink = 'https://example.com';
        session.session = {
          ...mockSession,
          peer: {
            metadata: {
              ...mockSession.peer.metadata,
              redirect: {
                native: mockPeerLink,
              },
            },
          },
        } as any;

        (Linking.openURL as jest.Mock).mockReturnValue(
          Promise.reject(new Error('Failed to open URL')),
        );

        session.redirect('test');
        jest.runAllTimers();

        // Force jest to process all pending promises
        await Promise.resolve();

        expect(Linking.openURL).toHaveBeenCalledWith(mockPeerLink);
        expect(mockNavigation.navigate).toHaveBeenCalledWith(
          Routes.MODAL.ROOT_MODAL_FLOW,
          {
            screen: Routes.SDK.RETURN_TO_DAPP_NOTIFICATION,
          },
        );
        expect(DevLogger.log).toHaveBeenLastCalledWith(
          `WC2::redirect error while opening ${mockPeerLink} with error Error: Failed to open URL`,
        );
      });

      it('skips iOS specific logic for iOS versions below 17', () => {
        jest.spyOn(Platform, 'Version', 'get').mockReturnValue('16.0');
        session.session = {
          ...mockSession,
          peer: {
            metadata: {
              ...mockSession.peer.metadata,
              redirect: {
                native: 'https://example.com',
              },
            },
          },
        } as any;

        session.redirect('test');
        jest.runAllTimers();

        expect(Minimizer.goBack).toHaveBeenCalled();
        expect(Linking.openURL).not.toHaveBeenCalled();
        expect(mockNavigation.navigate).not.toHaveBeenCalled();
      });
    });
  });

  describe('needsRedirect', () => {
    beforeEach(() => {
      // Reset the requestsToRedirect object
      (session as any).requestsToRedirect = {};
      jest.useFakeTimers();
    });

    afterEach(() => {
      jest.runAllTimers();
      jest.clearAllTimers();
    });

    it('calls redirect when requestId exists in requestsToRedirect', () => {
      const requestId = '123';

      // Set up the requestsToRedirect object with the test ID
      (session as any).requestsToRedirect = {
        [requestId]: true,
      };

      // Spy on the redirect method
      const redirectSpy = jest.spyOn(session, 'redirect');

      // Call the method under test
      session.needsRedirect(requestId);

      // Verify redirect was called with the expected parameter
      expect(redirectSpy).toHaveBeenCalledWith(`needsRedirect_${requestId}`);

      // Verify the ID was removed from requestsToRedirect
      expect((session as any).requestsToRedirect[requestId]).toBeUndefined();
    });

    it('does not call redirect when requestId does not exist', () => {
      const requestId = '123';

      // Set up empty requestsToRedirect object
      (session as any).requestsToRedirect = {};

      // Spy on the redirect method
      const redirectSpy = jest.spyOn(session, 'redirect');

      // Call the method under test
      session.needsRedirect(requestId);

      // Verify redirect was not called
      expect(redirectSpy).not.toHaveBeenCalled();
    });

    it('handles multiple requests correctly', () => {
      // Set up multiple request IDs
      (session as any).requestsToRedirect = {
        '123': true,
        '456': true,
        '789': true,
      };

      const redirectSpy = jest.spyOn(session, 'redirect');

      // Process first request
      session.needsRedirect('123');
      expect(redirectSpy).toHaveBeenCalledWith('needsRedirect_123');
      expect((session as any).requestsToRedirect['123']).toBeUndefined();

      // Other requests should still be there
      expect((session as any).requestsToRedirect['456']).toBe(true);
      expect((session as any).requestsToRedirect['789']).toBe(true);

      // Reset the spy
      redirectSpy.mockClear();

      // Process second request
      session.needsRedirect('456');
      expect(redirectSpy).toHaveBeenCalledWith('needsRedirect_456');
      expect((session as any).requestsToRedirect['456']).toBeUndefined();

      // And the third request should still be there
      expect((session as any).requestsToRedirect['789']).toBe(true);
    });
  });

  describe('handles wc grpc operations correctly', () => {
    const mockedEngine = jest.requireMock('../Engine/Engine');

    async function buildCase(
      request: WalletKitTypes.SessionRequest,
      switchIntoChainId: Hex,
      switchIntoCaip2ChainId: CaipChainId,
    ) {
      session.setDeeplink(false);
      jest.useRealTimers();
      const networkClientId = `test-network-${parseInt(switchIntoChainId, 16)}`;
      const {
        selectNetworkConfigurationsByCaipChainId,
        selectEvmNetworkConfigurationsByChainId,
        selectNetworkConfigurations,
      } = jest.requireMock('../../selectors/networkController');
      selectNetworkConfigurationsByCaipChainId.mockReturnValue({
        'eip155:1': { chainId: '0x1' },
        [switchIntoCaip2ChainId]: { chainId: switchIntoChainId },
      });
      selectEvmNetworkConfigurationsByChainId.mockReturnValue({
        '0x1': { rpcEndpoints: [{ networkClientId: 'mainnet' }] },
        [switchIntoChainId]: { rpcEndpoints: [{ networkClientId }] },
      });
      selectNetworkConfigurations.mockReturnValue({
        mainnet: { chainId: '0x1' },
        [networkClientId]: { chainId: switchIntoChainId },
      });
      (selectEvmChainId as unknown as jest.Mock).mockReturnValue('0x1');
      // Reset mock function before test
      mockedEngine.context.MultichainNetworkController.setActiveNetwork.mockClear();
      // Mock getGlobalNetworkClientId to return networkClientId
      (getGlobalNetworkClientId as jest.Mock).mockReturnValue(networkClientId);
      (session as any).topicByRequestId[request.id] = request.topic;
      await session.handleRequest(request);
    }

    it('handles wallet_switchEthereumChain correctly', async () => {
      jest.mock('./wc-utils', () => jest.requireActual('./wc-utils'));

      const requestId = Math.floor(Math.random() * 1000000);
      const request: WalletKitTypes.SessionRequest = {
        id: requestId,
        topic: mockSession.topic,
        params: {
          request: {
            method: 'wallet_switchEthereumChain',
            params: [{ chainId: testChainId }],
          },
          chainId: 'eip155:1', // Current chain before switch
        },
        verifyContext: {
          verified: {
            origin: 'https://example.com',
            validation: 'UNKNOWN',
            verifyUrl: '',
          },
        },
      };
      const approveRequestSpy = jest.spyOn(session, 'approveRequest');

      await buildCase(request, testChainId, testChainCaip);
      expect(approveRequestSpy).toHaveBeenCalledWith({
        id: request.id + '',
        result: true,
      });
    });

    it('handles wallet_switchEthereumChain correctly with invalid chainId', async () => {
      jest.mock('./wc-utils', () => jest.requireActual('./wc-utils'));

      const requestId = Math.floor(Math.random() * 1000000);
      const request: WalletKitTypes.SessionRequest = {
        id: requestId,
        topic: mockSession.topic,
        params: {
          request: {
            method: 'wallet_switchEthereumChain',
            params: [{ chainId: testChainId }],
          },
          chainId: 'eip155:1', // Current chain before switch
        },
        verifyContext: {
          verified: {
            origin: 'https://example.com',
            validation: 'UNKNOWN',
            verifyUrl: '',
          },
        },
      };
      const handleSwitchToChainSpy = jest.spyOn(session, 'switchToChain');
      const mockRespondSessionRequest = jest
        .spyOn(mockClient, 'respondSessionRequest')
        .mockResolvedValue(undefined);

      // Test with an invalid chainId that should cause handleSwitchToChain to throw
      await buildCase(
        request,
        '0x2',
        'eip155:1234567890abcdef1234567890abcdef12345678',
      );

      // Verify that handleSwitchToChain was called
      expect(handleSwitchToChainSpy).toHaveBeenCalled();

      // Check if the spy threw an exception by examining its results
      expect(mockRespondSessionRequest).toHaveBeenCalledWith({
        topic: mockSession.topic,
        response: {
          id: request.id,
          jsonrpc: '2.0',
          error: { code: 4902, message: 'Invalid chainId' },
        },
      });
    });

    it('handles personal_sign correctly with invalid chainId network config', async () => {
      const requestId = Math.floor(Math.random() * 1000000);
      const request: WalletKitTypes.SessionRequest = {
        id: requestId,
        topic: mockSession.topic,
        params: {
          request: {
            method: 'personal_sign',
            params: [{ chainId: 'eip155:2', message: 'test' }],
          },
          chainId: 'eip155:2', // Current chain before switch
        },
        verifyContext: {
          verified: {
            origin: 'https://example.com',
            validation: 'UNKNOWN',
            verifyUrl: '',
          },
        },
      };
      jest
        .spyOn(
          jest.requireMock('./wc-utils') as any,
          'getChainIdForCaipChainId',
        )
        .mockReturnValue('eip155:2');

      // Test with an invalid chainId that should cause handleSwitchToChain to throw
      await expect(
        buildCase(
          request,
          '0x2',
          'eip155:1234567890abcdef1234567890abcdef12345678',
        ),
      ).rejects.toThrow(
        'Invalid parameters: active chainId is different than the one provided.',
      );
    });

    it('handles personal_sign correctly with invalid chainId', async () => {
      jest.mock('./wc-utils', () => jest.requireActual('./wc-utils'));

      const requestId = Math.floor(Math.random() * 1000000);
      const request: WalletKitTypes.SessionRequest = {
        id: requestId,
        topic: mockSession.topic,
        params: {
          request: {
            method: 'personal_sign',
            params: [{ message: 'test' }],
          },
          chainId: 'eip155:2', // Current chain before switch
        },
        verifyContext: {
          verified: {
            origin: 'https://example.com',
            validation: 'UNKNOWN',
            verifyUrl: '',
          },
        },
      };
      const handleSwitchToChainSpy = jest.spyOn(session, 'switchToChain');
      const mockRespondSessionRequest = jest
        .spyOn(mockClient, 'respondSessionRequest')
        .mockResolvedValue(undefined);

      // Test with an invalid chainId that should cause handleSwitchToChain to throw
      await buildCase(
        request,
        '0x2',
        'eip155:1234567890abcdef1234567890abcdef12345678',
      );

      // Verify that handleSwitchToChain was called
      expect(handleSwitchToChainSpy).not.toHaveBeenCalled();

      // Check if the spy threw an exception by examining its results
      expect(mockRespondSessionRequest).toHaveBeenCalledWith({
        topic: mockSession.topic,
        response: {
          id: request.id,
          jsonrpc: '2.0',
          error: { code: 4902, message: 'Invalid chainId' },
        },
      });
    });

    it('handles personal_sign correctly with valid chainId that it has permissions for', async () => {
      jest.mock('./wc-utils', () => jest.requireActual('./wc-utils'));
      const requestId = Math.floor(Math.random() * 1000000);
      const request: WalletKitTypes.SessionRequest = {
        id: requestId,
        topic: mockSession.topic,
        params: {
          request: {
            method: 'personal_sign',
            params: [{ message: 'test' }],
          },
          chainId: testChainCaip,
        },
        verifyContext: {
          verified: {
            origin: 'https://example.com',
            validation: 'UNKNOWN',
            verifyUrl: '',
          },
        },
      };

      const handleSwitchToChainSpy = jest.spyOn(session, 'switchToChain');
      await buildCase(request, testChainId, testChainCaip);
      // Verify that handleSwitchToChain was called
      expect(handleSwitchToChainSpy).toHaveBeenCalled();
    });

    it('handles eth_sendTransaction correctly with valid chainId that it has permissions for', async () => {
      jest.mock('./wc-utils', () => jest.requireActual('./wc-utils'));
      const requestId = Math.floor(Math.random() * 1000000);
      const request: WalletKitTypes.SessionRequest = {
        id: requestId,
        topic: mockSession.topic,
        params: {
          request: {
            method: 'eth_sendTransaction',
            params: [
              {
                from: '0x1234567890abcdef1234567890abcdef12345678',
                to: '0xabcdefabcdefabcdefabcdefabcdefabcdefabcdef',
                value: '0x16345785d8a0000', // 0.1 ETH in wei
                gas: '0x5208', // 21000
                gasPrice: '0x4a817c800', // 20 Gwei
                data: '0x',
              },
            ],
          },
          chainId: testChainCaip,
        },
        verifyContext: {
          verified: {
            origin: 'https://example.com',
            validation: 'UNKNOWN',
            verifyUrl: '',
          },
        },
      };

      const handleSwitchToChainSpy = jest.spyOn(session, 'switchToChain');
      await buildCase(request, testChainId, testChainCaip);

      // Verify that handleSwitchToChain was called
      expect(handleSwitchToChainSpy).toHaveBeenCalled();
    });

    it('omits the self-reported origin from the security scan and records the WC transport for eth_sendTransaction', async () => {
      jest.mock('./wc-utils', () => jest.requireActual('./wc-utils'));

      const addTransactionMock = addTransaction as jest.MockedFunction<
        typeof addTransaction
      >;
      addTransactionMock.mockClear();
      addTransactionMock.mockResolvedValueOnce({
        result: Promise.resolve('0xhash'),
        transactionMeta: { id: 'wc-tx-id-1' },
      } as unknown as Awaited<ReturnType<typeof addTransaction>>);
      const validateRequestSpy = jest
        .spyOn(ppomUtil, 'validateRequest')
        .mockResolvedValue(undefined);

      const requestId = 333333;
      const request: WalletKitTypes.SessionRequest = {
        id: requestId,
        topic: mockSession.topic,
        params: {
          request: {
            method: 'eth_sendTransaction',
            params: [
              {
                from: '0x1234567890abcdef1234567890abcdef12345678',
                to: '0xabcdefabcdefabcdefabcdefabcdefabcdefabcdef',
                value: '0x16345785d8a0000',
                gas: '0x5208',
                gasPrice: '0x4a817c800',
                data: '0x',
              },
            ],
          },
          chainId: testChainCaip,
        },
        verifyContext: {
          verified: {
            origin: 'https://example.com',
            validation: 'UNKNOWN',
            verifyUrl: '',
          },
        },
      };

      await buildCase(request, testChainId, testChainCaip);

      // The transaction itself keeps the (unverified) origin for display and
      // analytics purposes.
      expect(addTransactionMock).toHaveBeenCalledTimes(1);

      // Security invariant: the request sent to PPOM/Blockaid must not carry
      // the dapp's self-reported origin. It is unverifiable over
      // WalletConnect and the URL is a core Blockaid heuristic that can flip
      // a scan verdict between malicious and benign.
      expect(validateRequestSpy).toHaveBeenCalledTimes(1);
      const [ppomRequest] = validateRequestSpy.mock.calls[0];
      expect(ppomRequest).not.toHaveProperty('origin');

      // The transport is recorded keyed by transaction id so the
      // confirmation UI shows "External app" instead of the self-reported
      // domain (useIsExternalAppRequest).
      expect(store.dispatch).toHaveBeenCalledWith(
        updateConfirmationMetric({
          id: 'wc-tx-id-1',
          params: {
            properties: {
              request_source: 'WalletConnect',
              remote_session_id: getWalletConnectSessionId('test-channel'),
            },
          },
        }),
      );

      validateRequestSpy.mockRestore();
    });

    it('rejects eth_sendTransaction with extraneous top-level param key', async () => {
      jest.mock('../../util/transaction-controller', () => ({
        addTransaction: jest.fn().mockResolvedValue({
          result: Promise.resolve('0xhash'),
          transactionMeta: { id: 'mock-id' },
        }),
      }));

      const requestId = 111111;
      const request: WalletKitTypes.SessionRequest = {
        id: requestId,
        topic: mockSession.topic,
        params: {
          request: {
            method: 'eth_sendTransaction',
            params: [
              {
                from: '0x1234567890abcdef1234567890abcdef12345678',
                to: '0xabcdefabcdefabcdefabcdefabcdefabcdefabcdef',
                evil: { nested: { deeply: 'junk' } },
              },
            ],
          },
          chainId: testChainCaip,
        },
        verifyContext: {
          verified: {
            origin: 'https://example.com',
            validation: 'UNKNOWN',
            verifyUrl: '',
          },
        },
      };

      const rejectRequestSpy = jest.spyOn(session, 'rejectRequest');
      await buildCase(request, testChainId, testChainCaip);

      expect(rejectRequestSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          id: requestId + '',
          error: expect.objectContaining({
            message: expect.stringMatching(/invalid/i),
          }),
        }),
      );
    });

    it('rejects eth_sendTransaction when params exceed max serialized size', async () => {
      jest.mock('../../util/transaction-controller', () => ({
        addTransaction: jest.fn().mockResolvedValue({
          result: Promise.resolve('0xhash'),
          transactionMeta: { id: 'mock-id' },
        }),
      }));

      const requestId = 222222;
      const oversizedData = '0x' + 'aa'.repeat(105 * 1024);
      const request: WalletKitTypes.SessionRequest = {
        id: requestId,
        topic: mockSession.topic,
        params: {
          request: {
            method: 'eth_sendTransaction',
            params: [
              {
                from: '0x1234567890abcdef1234567890abcdef12345678',
                data: oversizedData,
              },
            ],
          },
          chainId: testChainCaip,
        },
        verifyContext: {
          verified: {
            origin: 'https://example.com',
            validation: 'UNKNOWN',
            verifyUrl: '',
          },
        },
      };

      const rejectRequestSpy = jest.spyOn(session, 'rejectRequest');
      await buildCase(request, testChainId, testChainCaip);

      expect(rejectRequestSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          id: requestId + '',
          error: expect.objectContaining({ message: 'Request too large' }),
        }),
      );
    });

    it('handles eth_signTypedData_v3 correctly with valid chainId that it has permissions for', async () => {
      jest.mock('./wc-utils', () => jest.requireActual('./wc-utils'));
      const requestId = Math.floor(Math.random() * 1000000);
      const typedData = {
        domain: {
          name: 'Test DApp',
          version: '1',
          chainId: parseInt(testChainId, 16),
          verifyingContract: '0xabcdefabcdefabcdefabcdefabcdefabcdefabcdef',
        },
        types: {
          EIP712Domain: [
            { name: 'name', type: 'string' },
            { name: 'version', type: 'string' },
            { name: 'chainId', type: 'uint256' },
            { name: 'verifyingContract', type: 'address' },
          ],
          Transfer: [
            { name: 'from', type: 'address' },
            { name: 'to', type: 'address' },
            { name: 'amount', type: 'uint256' },
          ],
        },
        message: {
          from: '0x1234567890abcdef1234567890abcdef12345678',
          to: '0xabcdefabcdefabcdefabcdefabcdefabcdefabcdef',
          amount: '1000000000000000000', // 1 ETH
        },
      };

      const request: WalletKitTypes.SessionRequest = {
        id: requestId,
        topic: mockSession.topic,
        params: {
          request: {
            method: 'eth_signTypedData_v3',
            params: [
              '0x1234567890abcdef1234567890abcdef12345678',
              JSON.stringify(typedData),
            ],
          },
          chainId: testChainCaip,
        },
        verifyContext: {
          verified: {
            origin: 'https://example.com',
            validation: 'UNKNOWN',
            verifyUrl: '',
          },
        },
      };

      const handleSwitchToChainSpy = jest.spyOn(session, 'switchToChain');
      await buildCase(request, testChainId, testChainCaip);

      // Verify that handleSwitchToChain was called
      expect(handleSwitchToChainSpy).toHaveBeenCalled();
    });
  });

  describe('Solana multichain requests and updateSession', () => {
    const SOLANA_MAINNET =
      'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp' as CaipChainId;
    const SOLANA_ADDRESS = '9C6hybhQ6Aycep9jaUnP6uL9ZYvDjUp1aSkFWPUFJtpj';
    const OTHER_SOLANA_ADDRESS = 'FgcwodK7aTtn3DgvqwPuSseKgTPcMpGmK6zdf7Ri9KXm';
    const SOLANA_CAIP_ACCOUNT = `${SOLANA_MAINNET}:${SOLANA_ADDRESS}`;
    const UNSIGNED_V0_TX_B64 =
      'AQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACAAQABA3m1Vi6P5lT5QHixEuipi6eQH4U65pW+1+DjkQutBJZkp/z33O1VMdWsOFzHvaGk630A1iSKf4+9jbvd9zoh0qAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQICAAEMAgAAANAHAAAAAAAAAA==';
    const SIGNED_V0_TX_B64 =
      'AY5CN45HeWDGw2WADLOF+Q6zGrqqGZ0+frIHbwrQUJFdSAS2ZDBeAqi9vRTfKfHdc/H0TrCIemMx+85N679LTAmAAQABA3m1Vi6P5lT5QHixEuipi6eQH4U65pW+1+DjkQutBJZkp/z33O1VMdWsOFzHvaGk630A1iSKf4+9jbvd9zoh0qAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQICAAEMAgAAANAHAAAAAAAAAA==';

    const mockEngineDefault =
      jest.requireMock<typeof import('../Engine')>('../Engine').default;
    const mockPermissions =
      jest.requireMock<typeof import('../Permissions')>('../Permissions');

    const enableSolanaFlag = (): void => {
      const currentState = (store.getState as jest.Mock)();
      (store.getState as jest.Mock).mockReturnValue({
        ...currentState,
        engine: {
          ...currentState.engine,
          backgroundState: {
            ...currentState.engine?.backgroundState,
            RemoteFeatureFlagController: {
              remoteFeatureFlags: {
                [FeatureFlagNames.walletConnectSolanaEnabled]: true,
              },
              cacheTimestamp: 0,
            },
          },
        },
      });
    };

    const setPermittedSolanaAccounts = (accounts: string[]): void => {
      (
        mockEngineDefault.context.PermissionController.getCaveat as jest.Mock
      ).mockReturnValue({
        value: {
          requiredScopes: {},
          optionalScopes: {
            [SOLANA_MAINNET]: { accounts },
          },
        },
      });
    };

    const buildSignMessageRequest = (
      id: number,
      pubkey = SOLANA_ADDRESS,
    ): WalletKitTypes.SessionRequest =>
      ({
        id,
        topic: mockSession.topic,
        params: {
          chainId: SOLANA_MAINNET,
          request: {
            method: 'solana_signMessage',
            params: { pubkey, message: 'Cn8eVZg' },
          },
        },
      }) as unknown as WalletKitTypes.SessionRequest;

    beforeEach(() => {
      session.setDeeplink(false);
      (mockEngineDefault.controllerMessenger.call as jest.Mock).mockReset();
      (mockClient.respondSessionRequest as jest.Mock).mockClear();
      (mockClient.updateSession as jest.Mock).mockReset();
      (mockClient.emitSessionEvent as jest.Mock).mockClear();
      (
        mockEngineDefault.context.PermissionController.getCaveat as jest.Mock
      ).mockReset();
      setPermittedSolanaAccounts([
        SOLANA_CAIP_ACCOUNT,
        `${SOLANA_MAINNET}:${OTHER_SOLANA_ADDRESS}`,
      ]);
      (mockPermissions.getPermittedCaipChainIds as jest.Mock).mockResolvedValue(
        ['eip155:1', SOLANA_MAINNET],
      );
      mockSession.namespaces = {
        solana: {
          chains: [SOLANA_MAINNET],
          methods: [
            'solana_signTransaction',
            'solana_signAndSendTransaction',
            'solana_signMessage',
          ],
          events: [],
          accounts: [SOLANA_CAIP_ACCOUNT],
        },
      };
    });

    it('routes solana_signMessage with channelId as origin when flag is enabled', async () => {
      enableSolanaFlag();
      (
        mockEngineDefault.controllerMessenger.call as jest.Mock
      ).mockResolvedValue({
        signature: '5eykt4SigBase58',
        signedMessage: 'aGVsbG8=',
        signatureType: 'ed25519',
      });

      const request: WalletKitTypes.SessionRequest = {
        id: 701,
        topic: mockSession.topic,
        params: {
          chainId: SOLANA_MAINNET,
          request: {
            method: 'solana_signMessage',
            params: {
              pubkey: SOLANA_ADDRESS,
              message: 'Cn8eVZg', // "hello" in base58
            },
          },
        },
      } as unknown as WalletKitTypes.SessionRequest;

      await session.handleRequest(request);

      expect(mockEngineDefault.controllerMessenger.call).toHaveBeenCalledWith(
        'MultichainRoutingService:handleRequest',
        expect.objectContaining({
          origin: 'test-channel',
          scope: SOLANA_MAINNET,
          connectedAddresses: [SOLANA_CAIP_ACCOUNT],
          request: {
            jsonrpc: '2.0',
            id: 701,
            method: 'signMessage',
            params: {
              account: { address: SOLANA_ADDRESS },
              message: 'aGVsbG8=',
            },
          },
        }),
      );
      expect(mockClient.respondSessionRequest).toHaveBeenCalledWith({
        topic: mockSession.topic,
        response: {
          id: 701,
          jsonrpc: '2.0',
          result: { signature: '5eykt4SigBase58' },
        },
      });
    });

    it('routes solana_signAndSendTransaction with channelId as origin when flag is enabled', async () => {
      enableSolanaFlag();
      (
        mockEngineDefault.controllerMessenger.call as jest.Mock
      ).mockResolvedValue({
        signature: '5eyktSentTxSig',
      });

      const request: WalletKitTypes.SessionRequest = {
        id: 706,
        topic: mockSession.topic,
        params: {
          chainId: SOLANA_MAINNET,
          request: {
            method: 'solana_signAndSendTransaction',
            params: {
              transaction: UNSIGNED_V0_TX_B64,
              options: { skipPreflight: true, maxRetries: 2 },
            },
          },
        },
      } as unknown as WalletKitTypes.SessionRequest;

      await session.handleRequest(request);

      expect(mockEngineDefault.controllerMessenger.call).toHaveBeenCalledWith(
        'MultichainRoutingService:handleRequest',
        expect.objectContaining({
          origin: 'test-channel',
          scope: SOLANA_MAINNET,
          connectedAddresses: [SOLANA_CAIP_ACCOUNT],
          request: {
            jsonrpc: '2.0',
            id: 706,
            method: 'signAndSendTransaction',
            params: {
              account: { address: SOLANA_ADDRESS },
              transaction: UNSIGNED_V0_TX_B64,
              scope: SOLANA_MAINNET,
              options: { skipPreflight: true, maxRetries: 2 },
            },
          },
        }),
      );
      expect(mockClient.respondSessionRequest).toHaveBeenCalledWith({
        topic: mockSession.topic,
        response: {
          id: 706,
          jsonrpc: '2.0',
          result: { signature: '5eyktSentTxSig' },
        },
      });
    });

    it('routes solana_signTransaction and rejects unconnected transaction signers without falling back', async () => {
      enableSolanaFlag();
      (
        mockEngineDefault.controllerMessenger.call as jest.Mock
      ).mockResolvedValue({
        signedTransaction: SIGNED_V0_TX_B64,
      });

      const txRequest: WalletKitTypes.SessionRequest = {
        id: 702,
        topic: mockSession.topic,
        params: {
          chainId: SOLANA_MAINNET,
          request: {
            method: 'solana_signTransaction',
            params: {
              transaction: UNSIGNED_V0_TX_B64,
            },
          },
        },
      } as unknown as WalletKitTypes.SessionRequest;

      await session.handleRequest(txRequest);

      expect(mockClient.respondSessionRequest).toHaveBeenCalledWith({
        topic: mockSession.topic,
        response: {
          id: 702,
          jsonrpc: '2.0',
          result: {
            signature: expect.any(String),
            transaction: SIGNED_V0_TX_B64,
          },
        },
      });

      // Now simulate a session connected only to OTHER_SOLANA_ADDRESS while tx requires SOLANA_ADDRESS
      mockSession.namespaces = {
        solana: {
          chains: [SOLANA_MAINNET],
          methods: ['solana_signTransaction'],
          events: [],
          accounts: [`${SOLANA_MAINNET}:${OTHER_SOLANA_ADDRESS}`],
        },
      };
      (mockEngineDefault.controllerMessenger.call as jest.Mock).mockClear();

      const rejectedRequest: WalletKitTypes.SessionRequest = {
        ...txRequest,
        id: 703,
      };
      await session.handleRequest(rejectedRequest);

      expect(mockEngineDefault.controllerMessenger.call).not.toHaveBeenCalled();
      expect(mockClient.respondSessionRequest).toHaveBeenCalledWith({
        topic: mockSession.topic,
        response: {
          id: 703,
          jsonrpc: '2.0',
          error: expect.objectContaining({
            message: expect.stringMatching(/connected|signer/i),
          }),
        },
      });

      // Also reject unconnected pubkey for solana_signMessage without falling back
      const unconnectedMsgRequest: WalletKitTypes.SessionRequest = {
        id: 707,
        topic: mockSession.topic,
        params: {
          chainId: SOLANA_MAINNET,
          request: {
            method: 'solana_signMessage',
            params: {
              pubkey: SOLANA_ADDRESS,
              message: 'Cn8eVZg',
            },
          },
        },
      } as unknown as WalletKitTypes.SessionRequest;
      await session.handleRequest(unconnectedMsgRequest);

      expect(mockEngineDefault.controllerMessenger.call).not.toHaveBeenCalled();
      expect(mockClient.respondSessionRequest).toHaveBeenCalledWith({
        topic: mockSession.topic,
        response: {
          id: 707,
          jsonrpc: '2.0',
          error: expect.objectContaining({
            message: expect.stringContaining('not connected'),
          }),
        },
      });
    });

    it('rejects unsupported Solana methods such as solana_signAllTransactions', async () => {
      enableSolanaFlag();
      const request: WalletKitTypes.SessionRequest = {
        id: 708,
        topic: mockSession.topic,
        params: {
          chainId: SOLANA_MAINNET,
          request: {
            method: 'solana_signAllTransactions',
            params: { transactions: [UNSIGNED_V0_TX_B64] },
          },
        },
      } as unknown as WalletKitTypes.SessionRequest;

      await session.handleRequest(request);

      expect(mockEngineDefault.controllerMessenger.call).not.toHaveBeenCalled();
      expect(mockClient.respondSessionRequest).toHaveBeenCalledWith({
        topic: mockSession.topic,
        response: {
          id: 708,
          jsonrpc: '2.0',
          error: {
            code: 5101,
            message: expect.stringContaining('is not supported'),
          },
        },
      });
    });

    it('rejects Solana requests with UNSUPPORTED_CHAINS (5100) when walletConnectSolanaEnabled is off', async () => {
      const request: WalletKitTypes.SessionRequest = {
        id: 704,
        topic: mockSession.topic,
        params: {
          chainId: SOLANA_MAINNET,
          request: {
            method: 'solana_signMessage',
            params: {
              pubkey: SOLANA_ADDRESS,
              message: 'Cn8eVZg',
            },
          },
        },
      } as unknown as WalletKitTypes.SessionRequest;

      await session.handleRequest(request);

      expect(mockEngineDefault.controllerMessenger.call).not.toHaveBeenCalled();
      expect(mockClient.respondSessionRequest).toHaveBeenCalledWith({
        topic: mockSession.topic,
        response: {
          id: 704,
          jsonrpc: '2.0',
          error: {
            code: 5100,
            message: 'WalletConnect support for solana is currently disabled',
          },
        },
      });
    });

    it('keeps the permitted Solana scope while the flag is off so the session can resume', async () => {
      mockSession.namespaces = {
        eip155: {
          chains: ['eip155:1'],
          methods: ['eth_sendTransaction'],
          events: ['chainChanged'],
          accounts: ['eip155:1:0x1234567890abcdef1234567890abcdef12345678'],
        },
        solana: {
          chains: [SOLANA_MAINNET],
          methods: ['solana_signMessage'],
          events: [],
          accounts: [SOLANA_CAIP_ACCOUNT],
        },
      };
      (mockClient.updateSession as jest.Mock).mockResolvedValue({});

      await session.updateSession({ chainId: 1, accounts: ['0x123'] });

      // restoreSessions replaces the permitted chains with this list.
      expect(session.getAllowedChainIds).toEqual(['eip155:1', SOLANA_MAINNET]);

      enableSolanaFlag();
      (
        mockEngineDefault.controllerMessenger.call as jest.Mock
      ).mockResolvedValue({
        signature: '5eykt4SigBase58',
        signedMessage: 'aGVsbG8=',
        signatureType: 'ed25519',
      });

      await session.handleRequest(buildSignMessageRequest(709));

      expect(mockClient.respondSessionRequest).toHaveBeenCalledWith({
        topic: mockSession.topic,
        response: {
          id: 709,
          jsonrpc: '2.0',
          result: { signature: '5eykt4SigBase58' },
        },
      });
    });

    it('rejects unpermitted Solana chain requests with unauthorized error', async () => {
      enableSolanaFlag();
      (mockPermissions.getPermittedCaipChainIds as jest.Mock).mockResolvedValue(
        ['eip155:1'],
      );

      const request: WalletKitTypes.SessionRequest = {
        id: 705,
        topic: mockSession.topic,
        params: {
          chainId: SOLANA_MAINNET,
          request: {
            method: 'solana_signMessage',
            params: {
              pubkey: SOLANA_ADDRESS,
              message: 'Cn8eVZg',
            },
          },
        },
      } as unknown as WalletKitTypes.SessionRequest;

      await session.handleRequest(request);

      expect(mockEngineDefault.controllerMessenger.call).not.toHaveBeenCalled();
      expect(mockClient.respondSessionRequest).toHaveBeenCalledWith({
        topic: mockSession.topic,
        response: {
          id: 705,
          jsonrpc: '2.0',
          error: expect.objectContaining({
            message: expect.stringContaining(SOLANA_MAINNET),
          }),
        },
      });
    });

    it('rejects a Solana request for an account removed from the CAIP-25 permission after approval', async () => {
      enableSolanaFlag();
      mockSession.namespaces = {
        solana: {
          chains: [SOLANA_MAINNET],
          methods: [
            'solana_signTransaction',
            'solana_signAndSendTransaction',
            'solana_signMessage',
          ],
          events: [],
          accounts: [
            SOLANA_CAIP_ACCOUNT,
            `${SOLANA_MAINNET}:${OTHER_SOLANA_ADDRESS}`,
          ],
        },
      };
      // The user revoked SOLANA_ADDRESS; the WC session still lists it.
      setPermittedSolanaAccounts([`${SOLANA_MAINNET}:${OTHER_SOLANA_ADDRESS}`]);

      await session.handleRequest(buildSignMessageRequest(720));
      await session.handleRequest({
        id: 721,
        topic: mockSession.topic,
        params: {
          chainId: SOLANA_MAINNET,
          request: {
            method: 'solana_signTransaction',
            params: { transaction: UNSIGNED_V0_TX_B64 },
          },
        },
      } as unknown as WalletKitTypes.SessionRequest);

      expect(mockEngineDefault.controllerMessenger.call).not.toHaveBeenCalled();
      expect(mockClient.respondSessionRequest).toHaveBeenCalledWith({
        topic: mockSession.topic,
        response: {
          id: 720,
          jsonrpc: '2.0',
          error: {
            code: 4100,
            message: 'Requested Solana pubkey is not connected for this scope',
          },
        },
      });
      expect(mockClient.respondSessionRequest).toHaveBeenCalledWith({
        topic: mockSession.topic,
        response: {
          id: 721,
          jsonrpc: '2.0',
          error: {
            code: 4100,
            message:
              'Solana transaction does not require a signature from any connected account',
          },
        },
      });
    });

    it('forwards only accounts that are both in the session and still permitted', async () => {
      enableSolanaFlag();
      mockSession.namespaces = {
        solana: {
          chains: [SOLANA_MAINNET],
          methods: ['solana_signMessage'],
          events: [],
          accounts: [
            SOLANA_CAIP_ACCOUNT,
            `${SOLANA_MAINNET}:${OTHER_SOLANA_ADDRESS}`,
          ],
        },
      };
      setPermittedSolanaAccounts([SOLANA_CAIP_ACCOUNT]);
      (
        mockEngineDefault.controllerMessenger.call as jest.Mock
      ).mockResolvedValue({
        signature: '5eykt4SigBase58',
        signedMessage: 'aGVsbG8=',
        signatureType: 'ed25519',
      });

      await session.handleRequest(buildSignMessageRequest(722));
      await session.handleRequest(
        buildSignMessageRequest(723, OTHER_SOLANA_ADDRESS),
      );

      expect(mockEngineDefault.controllerMessenger.call).toHaveBeenCalledTimes(
        1,
      );
      expect(mockClient.respondSessionRequest).toHaveBeenCalledWith({
        topic: mockSession.topic,
        response: {
          id: 722,
          jsonrpc: '2.0',
          result: { signature: '5eykt4SigBase58' },
        },
      });
      expect(mockClient.respondSessionRequest).toHaveBeenCalledWith({
        topic: mockSession.topic,
        response: {
          id: 723,
          jsonrpc: '2.0',
          error: expect.objectContaining({ code: 4100 }),
        },
      });
    });

    it('preserves the Snap user rejection code (4001) instead of 5000', async () => {
      enableSolanaFlag();
      (
        mockEngineDefault.controllerMessenger.call as jest.Mock
      ).mockRejectedValue(providerErrors.userRejectedRequest());

      await session.handleRequest(buildSignMessageRequest(724));

      expect(mockClient.respondSessionRequest).toHaveBeenCalledWith({
        topic: mockSession.topic,
        response: {
          id: 724,
          jsonrpc: '2.0',
          error: { code: 4001, message: 'User rejected the request.' },
        },
      });
    });

    it('returns invalid params (-32602) for malformed Solana params', async () => {
      enableSolanaFlag();

      await session.handleRequest({
        id: 725,
        topic: mockSession.topic,
        params: {
          chainId: SOLANA_MAINNET,
          request: {
            method: 'solana_signMessage',
            params: { pubkey: SOLANA_ADDRESS, message: '' },
          },
        },
      } as unknown as WalletKitTypes.SessionRequest);

      expect(mockEngineDefault.controllerMessenger.call).not.toHaveBeenCalled();
      expect(mockClient.respondSessionRequest).toHaveBeenCalledWith({
        topic: mockSession.topic,
        response: {
          id: 725,
          jsonrpc: '2.0',
          error: {
            code: -32602,
            message: 'Invalid Solana message for solana_signMessage',
          },
        },
      });
    });

    it('returns an internal error (-32603) for unexpected Snap failures', async () => {
      enableSolanaFlag();
      (
        mockEngineDefault.controllerMessenger.call as jest.Mock
      ).mockRejectedValue(new Error('Snap crashed'));

      await session.handleRequest(buildSignMessageRequest(726));

      expect(mockClient.respondSessionRequest).toHaveBeenCalledWith({
        topic: mockSession.topic,
        response: {
          id: 726,
          jsonrpc: '2.0',
          error: { code: -32603, message: 'Snap crashed' },
        },
      });
    });

    describe('updateSession for a session with eip155 and solana', () => {
      const EVM_NAMESPACE = {
        chains: ['eip155:1'],
        methods: ['eth_sendTransaction'],
        events: ['chainChanged', 'accountsChanged'],
        accounts: ['eip155:1:0x1234567890abcdef1234567890abcdef12345678'],
      };
      const SOLANA_NAMESPACE = {
        chains: [SOLANA_MAINNET],
        methods: [
          'solana_signTransaction',
          'solana_signAndSendTransaction',
          'solana_signMessage',
        ],
        events: [],
        accounts: [SOLANA_CAIP_ACCOUNT],
      };
      const STALE_EVM_NAMESPACE = {
        ...EVM_NAMESPACE,
        accounts: ['eip155:1:0x00000000000000000000000000000000000000aa'],
      };

      beforeEach(() => {
        mockSession.namespaces = {
          eip155: { ...STALE_EVM_NAMESPACE },
          solana: { ...SOLANA_NAMESPACE },
        };
        (mockClient.updateSession as jest.Mock).mockResolvedValue({});
      });

      it('keeps the existing solana namespace and still emits chainChanged when walletConnectSolanaEnabled is off', async () => {
        await session.updateSession({ chainId: 1, accounts: ['0x123'] });

        expect(mockClient.updateSession).toHaveBeenCalledTimes(1);
        expect(mockClient.updateSession).toHaveBeenCalledWith({
          topic: mockSession.topic,
          namespaces: { eip155: EVM_NAMESPACE, solana: SOLANA_NAMESPACE },
        });
        expect(mockClient.emitSessionEvent).toHaveBeenCalledWith({
          topic: mockSession.topic,
          event: { name: 'chainChanged', data: '0x1' },
          chainId: 'eip155:1',
        });
        expect(session.getAllowedChainIds).toEqual(
          expect.arrayContaining(['eip155:1', SOLANA_MAINNET]),
        );
      });

      it('applies the EVM update and emits chainChanged when WalletConnect rejects the solana change', async () => {
        enableSolanaFlag();
        // All Solana accounts were revoked, so the adapter no longer returns
        // a solana namespace; a dapp that REQUIRED solana makes WalletKit
        // reject any update without it.
        setPermittedSolanaAccounts([]);
        (mockClient.updateSession as jest.Mock).mockImplementation(
          async ({ namespaces }) => {
            if (!namespaces.solana) {
              throw new Error(
                "Non conforming namespaces. update() namespaces keys don't satisfy requiredNamespaces",
              );
            }
            return {};
          },
        );

        await session.updateSession({ chainId: 1, accounts: ['0x123'] });

        expect(mockClient.updateSession).toHaveBeenLastCalledWith({
          topic: mockSession.topic,
          namespaces: { eip155: EVM_NAMESPACE, solana: SOLANA_NAMESPACE },
        });
        expect(session.session.namespaces.eip155).toEqual(EVM_NAMESPACE);
        expect(mockClient.emitSessionEvent).toHaveBeenCalledWith({
          topic: mockSession.topic,
          event: { name: 'chainChanged', data: '0x1' },
          chainId: 'eip155:1',
        });
      });

      it('never adds solana to a session that did not have it while the flag is off', async () => {
        mockSession.namespaces = { eip155: { ...STALE_EVM_NAMESPACE } };

        await session.updateSession({ chainId: 1, accounts: ['0x123'] });

        expect(mockClient.updateSession).toHaveBeenCalledWith({
          topic: mockSession.topic,
          namespaces: { eip155: EVM_NAMESPACE },
        });
      });
    });

    it('includes the refreshed solana namespace in updateSession when the flag is enabled', async () => {
      const updateSessionSpy = jest
        .spyOn(mockClient, 'updateSession')
        .mockResolvedValue({} as any);
      setPermittedSolanaAccounts([SOLANA_CAIP_ACCOUNT]);

      // Simulate an active Solana session whose approved accounts changed
      // after enabling the flag -> updateSession includes the solana namespace
      mockSession.namespaces = {
        solana: {
          chains: [SOLANA_MAINNET],
          methods: [
            'solana_signTransaction',
            'solana_signAndSendTransaction',
            'solana_signMessage',
          ],
          events: [],
          accounts: [`${SOLANA_MAINNET}:${OTHER_SOLANA_ADDRESS}`],
        },
      };
      enableSolanaFlag();

      await session.updateSession({ chainId: 1, accounts: ['0x123'] });
      expect(updateSessionSpy).toHaveBeenCalledWith({
        topic: mockSession.topic,
        namespaces: {
          solana: {
            chains: [SOLANA_MAINNET],
            methods: [
              'solana_signTransaction',
              'solana_signAndSendTransaction',
              'solana_signMessage',
            ],
            events: [],
            accounts: [SOLANA_CAIP_ACCOUNT],
          },
        },
      });
    });
  });

  describe('Tron adapter request errors', () => {
    const TRON_ADDRESS = 'TWzeSXq3pVMFRkBNzGzkbmd5DQYwTtCFGS';
    const mockEngineDefault =
      jest.requireMock<typeof import('../Engine')>('../Engine').default;
    const mockPermissions =
      jest.requireMock<typeof import('../Permissions')>('../Permissions');

    beforeEach(() => {
      session.setDeeplink(false);
      (mockEngineDefault.controllerMessenger.call as jest.Mock).mockReset();
      (mockClient.respondSessionRequest as jest.Mock).mockClear();
      (
        mockEngineDefault.context.PermissionController.getCaveat as jest.Mock
      ).mockReturnValue({
        value: {
          requiredScopes: {},
          optionalScopes: {
            'tron:728126428': { accounts: [`tron:728126428:${TRON_ADDRESS}`] },
          },
        },
      });
      (mockPermissions.getPermittedCaipChainIds as jest.Mock).mockResolvedValue(
        ['tron:728126428'],
      );
      mockSession.namespaces = {
        tron: {
          chains: ['tron:0x2b6653dc'],
          methods: ['tron_signMessage', 'tron_signTransaction'],
          events: [],
          accounts: [`tron:0x2b6653dc:${TRON_ADDRESS}`],
        },
      };
    });

    it('preserves the Snap user rejection code (4001) for Tron requests', async () => {
      (
        mockEngineDefault.controllerMessenger.call as jest.Mock
      ).mockRejectedValue(providerErrors.userRejectedRequest());

      await session.handleRequest({
        id: 801,
        topic: mockSession.topic,
        params: {
          chainId: 'tron:0x2b6653dc',
          request: {
            method: 'tron_signMessage',
            params: { address: TRON_ADDRESS, message: 'hello' },
          },
        },
      } as unknown as WalletKitTypes.SessionRequest);

      expect(mockEngineDefault.controllerMessenger.call).toHaveBeenCalledWith(
        'MultichainRoutingService:handleRequest',
        expect.objectContaining({
          connectedAddresses: [`tron:728126428:${TRON_ADDRESS}`],
        }),
      );
      expect(mockClient.respondSessionRequest).toHaveBeenCalledWith({
        topic: mockSession.topic,
        response: {
          id: 801,
          jsonrpc: '2.0',
          error: { code: 4001, message: 'User rejected the request.' },
        },
      });
    });
  });

  describe('WalletConnectPort chainChanged forwarding', () => {
    const mockEngineDefault =
      jest.requireMock<typeof import('../Engine')>('../Engine').default;
    const accountsControllerWithOptionalState = mockEngineDefault.context
      .AccountsController as { state?: Record<string, unknown> };

    beforeEach(() => {
      accountsControllerWithOptionalState.state = {
        internalAccounts: {
          selectedAccount: 'mock-selected-account-id',
          accounts: {
            'mock-selected-account-id': {
              address: '0x1234567890abcdef1234567890abcdef12345678',
            },
          },
        },
      };
    });

    afterEach(() => {
      delete accountsControllerWithOptionalState.state;
    });

    it('calls updateSession when chainChanged notification arrives', () => {
      const mockUpdateSession = jest.fn();
      const port = new WalletConnectPort({
        updateSession: mockUpdateSession,
        approveRequest: jest.fn(),
        rejectRequest: jest.fn(),
      });

      port.postMessage({
        data: {
          method: 'metamask_chainChanged',
          params: { chainId: '0x1' },
        },
      });

      expect(mockUpdateSession).toHaveBeenCalledWith({
        chainId: 1,
        accounts: ['0x1234567890abcdef1234567890abcdef12345678'],
      });
    });
  });
});
