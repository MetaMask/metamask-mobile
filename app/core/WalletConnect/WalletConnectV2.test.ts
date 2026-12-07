/* eslint-disable @typescript-eslint/no-explicit-any */
/* eslint-disable @typescript-eslint/no-require-imports */
import { ERROR_MESSAGES, WC2Manager } from './WalletConnectV2';
import StorageWrapper from '../../store/storage-wrapper';
import AppConstants from '../AppConstants';
import { IWalletKit } from '@reown/walletkit';
import WalletConnect2Session from './WalletConnect2Session';
// eslint-disable-next-line import-x/no-namespace
import * as wcUtils from './wc-utils';
import { getPermittedCaipChainIds } from '../Permissions';
import Engine from '../Engine';
import { SessionTypes } from '@walletconnect/types';
import { Core } from '@walletconnect/core';
import { getSdkError } from '@walletconnect/utils';
import Routes from '../../constants/navigation/Routes';
import { store } from '../../store';
import { ActionType } from '../../actions/sdk';
// eslint-disable-next-line import-x/no-namespace
import * as waitUtil from '../SDKConnect/utils/wait.util';
import { MetaMetricsEvents } from '../Analytics/MetaMetrics.events';
import { FeatureFlagNames } from '../../constants/featureFlags';
import { getWalletConnectSessionId } from './wc-analytics';
import { trackWalletConnectEvent } from '../../util/analytics/walletConnectTracking';

jest.mock('../AppConstants', () => ({
  WALLET_CONNECT: {
    PROJECT_ID: 'test-project-id',
    LIMIT_SESSIONS: 20,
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
  DEEPLINKS: {
    ORIGIN_DEEPLINK: 'deeplink-origin',
  },
}));

const mockNavigation = {
  getCurrentRoute: jest.fn().mockReturnValue({ name: 'Home' }),
  navigate: jest.fn(),
  canGoBack: jest.fn(),
  goBack: jest.fn(),
} as any;

jest.mock('../NavigationService', () => ({
  __esModule: true,
  default: {
    get navigation() {
      return mockNavigation;
    },
    set navigation(value) {
      // Mock setter - does nothing but prevents errors
    },
  },
}));

// Stub only the emitter. getWalletConnectSessionId stays real so the
// assertions below exercise the actual id derivation.
jest.mock('../../util/analytics/walletConnectTracking', () => ({
  trackWalletConnectEvent: jest.fn(),
}));

jest.mock('@reown/walletkit', () => {
  const mockClient = {
    approveRequest: jest.fn(),
    rejectRequest: jest.fn(),
    updateSession: jest.fn().mockResolvedValue(true),
    getPendingSessionRequests: jest.fn(),
    getPendingSessionProposals: jest.fn(),
    emitSessionEvent: jest.fn(),
    getActiveSessions: jest.fn().mockReturnValue({
      'test-topic': {
        topic: 'test-topic',
        pairingTopic: 'test-pairing',
        peer: {
          metadata: { url: 'https://example.com', name: 'Test App', icons: [] },
        },
      },
    }),
    approveSession: jest.fn(),
    rejectSession: jest.fn(),
    disconnectSession: jest.fn(function ({ topic }) {
      delete this.sessions?.[topic];
      return Promise.resolve(true);
    }),
    on: jest.fn(),
    respondSessionRequest: jest.fn(),
    core: {
      pairing: {
        pair: jest.fn().mockResolvedValue({
          topic: 'test-topic',
          expiry: 10000000,
          relay: {
            protocol: 'irn',
          },
          active: true,
          peerMetadata: {
            name: 'Test App',
            description: 'Test App Description',
            url: 'https://example.com',
            icons: ['https://example.com/icon.png'],
          },
          methods: ['eth_sendTransaction'],
        }),
      },
    },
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
    SingleEthereum: {
      init: jest.fn().mockResolvedValue(mockClient),
    },
  };
});

jest.mock('../Engine', () => ({
  controllerMessenger: {
    subscribe: jest.fn(),
    unsubscribe: jest.fn(),
  },
  context: {
    AccountsController: {
      getSelectedAccount: jest.fn().mockReturnValue({
        address: '0x1234567890abcdef1234567890abcdef12345678',
      }),
    },
    KeyringController: {
      isUnlocked: jest.fn().mockReturnValue(true),
    },
    PermissionController: {
      requestPermissions: jest.fn().mockResolvedValue(true),
      getPermission: jest.fn().mockReturnValue({
        id: 'mockPermissionId',
      }),
      revokeAllPermissions: jest.fn(),
      hasPermission: jest.fn().mockReturnValue(false),
      revokePermission: jest.fn(),
      getCaveat: jest
        .fn()
        .mockImplementation((_origin, permissionName, caveatType) => {
          if (
            permissionName === 'endowment:caip25' &&
            caveatType === 'caip25'
          ) {
            return {
              type: 'caip25',
              value: {
                requiredScopes: {},
                optionalScopes: {
                  'eip155:1': {
                    methods: [
                      'eth_sendTransaction',
                      'eth_signTransaction',
                      'eth_sign',
                    ],
                    notifications: ['eth_subscription'],
                    accounts: [
                      'eip155:1:0x1234567890abcdef1234567890abcdef12345678',
                    ],
                  },
                },
                sessionProperties: {},
                isMultichainOrigin: false,
              },
            };
          }
          return null;
        }),
      updateCaveat: jest.fn(),
    },
  },
}));

jest.mock('../Permissions', () => ({
  ...jest.requireActual('../Permissions'),
  getPermittedAccounts: jest
    .fn()
    .mockReturnValue(['0x1234567890abcdef1234567890abcdef12345678']),
  getPermittedCaipChainIds: jest.fn().mockResolvedValue(['eip155:1']),
  updatePermittedChains: jest.fn(),
}));

jest.mock('../../selectors/networkController', () => ({
  selectEvmChainId: jest.fn().mockReturnValue('0x1'),
  selectProviderConfig: jest.fn().mockReturnValue({
    type: 'mainnet',
    chainId: '0x1',
    ticker: 'ETH',
  }),
  selectEvmNetworkConfigurationsByChainId: jest.fn().mockReturnValue({}),
  selectNetworkConfigurationsByCaipChainId: jest.fn().mockReturnValue({
    'eip155:1': { name: 'Ethereum Mainnet' },
    'eip155:137': { name: 'Polygon' },
  }),
  selectSelectedNetworkClientId: jest.fn().mockReturnValue('mainnet'),
  selectNetworkClientId: jest.fn().mockReturnValue('mainnet'),
  selectRpcUrl: jest.fn().mockReturnValue('https://mainnet.infura.io/v3/123'),
}));

jest.mock('../../core/Multichain/utils', () => ({
  isNonEvmChainId: jest.fn().mockReturnValue(false),
}));

jest.mock('../../store/storage-wrapper', () => ({
  setItem: jest.fn(),
  getItem: jest.fn(),
}));

jest.mock('./WalletConnect2Session', () => ({
  __esModule: true,
  default: jest.fn().mockImplementation(() => ({
    updateSession: jest.fn(),
    handleRequest: jest.fn(),
    removeListeners: jest.fn(),
    setDeeplink: jest.fn(),
    isHandlingRequest: jest.fn().mockReturnValue(false),
    getCurrentChainId: jest.fn().mockReturnValue('0x1'),
    getAllowedChainIds: ['eip155:1'],
  })),
}));

jest.mock('../BackgroundBridge/BackgroundBridge', () => ({
  __esModule: true,
  default: jest.fn().mockImplementation(() => ({
    inpageProvider: {},
  })),
}));

jest.mock('./wc-utils', () => ({
  ...jest.requireActual('./wc-utils'),
  getScopedPermissions: jest.fn().mockResolvedValue({
    eip155: {
      chains: ['eip155:1'],
      methods: ['eth_sendTransaction', 'eth_signTransaction', 'eth_sign'],
      events: ['chainChanged', 'accountsChanged'],
      accounts: ['eip155:1:0x1234567890abcdef1234567890abcdef12345678'],
    },
  }),
  showWCLoadingState: jest.fn(),
  hideWCLoadingState: jest.fn(),
}));

jest.mock('@walletconnect/core', () => ({
  Core: jest.fn().mockImplementation((opts) => ({
    projectId: opts?.projectId,
    logger: opts?.logger,
  })),
}));

jest.mock('../SDKConnect/utils/wait.util', () => ({
  wait: jest.fn().mockResolvedValue(undefined),
  waitForKeychainUnlocked: jest.fn().mockResolvedValue(undefined),
}));

// `store` is a global jest.fn mock (testSetup.js), so `jest.spyOn` returns it
// as-is and `restoreAllMocks` does not undo `mockReturnValue` overrides.
const initialGetStateImplementation = (
  store.getState as jest.Mock
).getMockImplementation();

describe('WC2Manager', () => {
  let manager: WC2Manager;
  let mockApproveSession: jest.SpyInstance;
  const _sessions: { [topic: string]: WalletConnect2Session } = {};

  beforeEach(async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (WC2Manager as any).instance = undefined;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (WC2Manager as any)._initialized = false;
    const initResult = await WC2Manager.init({
      sessions: _sessions,
    });
    if (!initResult) {
      throw new Error('Failed to initialize WC2Manager');
    }
    manager = initResult;

    // Access private property for testing using unknown cast
    const web3Wallet = (manager as unknown as { web3Wallet: IWalletKit })
      .web3Wallet;
    mockApproveSession = jest.spyOn(web3Wallet, 'approveSession');
  });

  afterEach(() => {
    jest.clearAllMocks();
    // Spies on real modules (StorageWrapper, wcUtils, store, ...) would
    // otherwise leak into later tests in this single-describe file.
    jest.restoreAllMocks();
    (store.getState as jest.Mock).mockImplementation(
      initialGetStateImplementation,
    );
    // Reset WC2Manager singleton state
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (WC2Manager as any).instance = undefined;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (WC2Manager as any)._initialized = false;
  });

  it('should correctly handle a session proposal', async () => {
    mockApproveSession.mockResolvedValue({
      topic: 'test-topic',
      pairingTopic: 'test-pairing',
      peer: {
        metadata: { url: 'https://example.com', name: 'Test App', icons: [] },
      },
    });

    const mockSessionProposal = {
      id: 1,
      params: {
        id: 1,
        pairingTopic: 'test-pairing',
        proposer: {
          publicKey: 'test-public-key',
          metadata: {
            name: 'Test App',
            description: 'Test App',
            url: 'https://example.com',
            icons: ['https://example.com/icon.png'],
          },
        },
        expiryTimestamp: Date.now() + 300000,
        relays: [{ protocol: 'irn' }],
        requiredNamespaces: {
          eip155: {
            chains: ['eip155:1'],
            methods: ['eth_sendTransaction'],
            events: ['chainChanged', 'accountsChanged'],
          },
        },
        optionalNamespaces: {},
      },
      verifyContext: {
        verified: {
          verifyUrl: 'https://example.com',
          validation: 'VALID' as const,
          origin: 'https://example.com',
        },
      },
    };

    await manager.onSessionProposal(mockSessionProposal);

    expect(mockApproveSession).toHaveBeenCalledWith({
      id: 1,
      namespaces: {
        eip155: {
          chains: ['eip155:1'],
          methods: expect.any(Array),
          events: ['chainChanged', 'accountsChanged'],
          accounts: ['eip155:1:0x1234567890abcdef1234567890abcdef12345678'],
        },
      },
    });
  });

  describe('WC2Manager Initialization', () => {
    it('should initialize correctly when called with valid inputs', async () => {
      const result = await WC2Manager.init({});
      expect(result).toBeInstanceOf(WC2Manager);
    });

    it('should return undefined and skip initialization when isWC2Enabled is false', async () => {
      // Save the current mock implementation
      const originalMock = jest.requireMock('../AppConstants');

      // Temporarily mock AppConstants with empty PROJECT_ID
      jest.doMock('../AppConstants', () => ({
        ...originalMock,
        WALLET_CONNECT: {
          ...originalMock.WALLET_CONNECT,
          PROJECT_ID: '', // Empty string makes isWC2Enabled false
        },
      }));

      // Clear module cache to get fresh imports with the new mock
      jest.resetModules();

      // Re-require the module with the new mock
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const WalletConnectV2Module = require('./WalletConnectV2');
      const { WC2Manager: TestWC2Manager, isWC2Enabled } =
        WalletConnectV2Module;

      // Reset singleton state
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (TestWC2Manager as any).instance = undefined;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (TestWC2Manager as any)._initialized = false;

      // Verify isWC2Enabled is indeed false
      expect(isWC2Enabled).toBe(false);

      const result = await TestWC2Manager.init({});

      // Should return undefined when WC2 is not enabled (early return)
      expect(result).toBeUndefined();

      // Restore the original mock for other tests
      jest.doMock('../AppConstants', () => originalMock);
      jest.resetModules();
    });

    it('should return undefined and skip initialization when navigation is undefined', async () => {
      // Mock NavigationService to return undefined navigation
      jest.doMock('../NavigationService', () => ({
        __esModule: true,
        default: {
          get navigation() {
            return undefined;
          },
        },
      }));

      // Reset modules to apply the new mock
      jest.resetModules();

      // Reset singleton state
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const WalletConnectV2Module = require('./WalletConnectV2');
      const { WC2Manager: TestWC2Manager } = WalletConnectV2Module;

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (TestWC2Manager as any).instance = undefined;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (TestWC2Manager as any)._initialized = false;

      const consoleWarnSpy = jest.spyOn(console, 'warn').mockImplementation();

      const result = await TestWC2Manager.init({});

      // Should return undefined when navigation is not available
      expect(result).toBeUndefined();
      expect(consoleWarnSpy).toHaveBeenCalledWith(
        'WC2::init missing navigation --- SKIP INIT',
      );

      consoleWarnSpy.mockRestore();

      // Restore the original NavigationService mock
      jest.doMock('../NavigationService', () => ({
        __esModule: true,
        default: {
          get navigation() {
            return mockNavigation;
          },
          set navigation(value) {
            // Mock setter - does nothing but prevents errors
          },
        },
      }));
      jest.resetModules();
    });

    it('should return existing instance when already initialized', async () => {
      // First, initialize normally to create an instance
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (WC2Manager as any).instance = undefined;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (WC2Manager as any)._initialized = false;

      const firstInstance = await WC2Manager.init({});
      expect(firstInstance).toBeInstanceOf(WC2Manager);

      // Now try to initialize again - should return the same instance
      const secondInstance = await WC2Manager.init({});

      // Should return the same instance, not create a new one
      expect(secondInstance).toBe(firstInstance);
      expect(secondInstance).toBeInstanceOf(WC2Manager);
    });

    describe('session restore', () => {
      const SESSION_RESTORE_STAGGER_MS = 200;

      const makeSession = (index: number) => ({
        topic: `topic-${index}`,
        pairingTopic: `pairing-${index}`,
        peer: {
          metadata: {
            url: `https://dapp-${index}.example.com`,
            name: `DApp ${index}`,
            icons: [],
          },
        },
      });

      // The WalletKit mock always resolves to the same singleton mockClient.
      // We access it through the manager created by the outer beforeEach so
      // we can configure getActiveSessions before each fresh init() call.
      let walletKitClient: IWalletKit;

      beforeEach(() => {
        walletKitClient = (manager as unknown as { web3Wallet: IWalletKit })
          .web3Wallet;
        (WC2Manager as any).instance = undefined;
        (WC2Manager as any)._initialized = false;
        jest.clearAllMocks();
      });

      it('calls updateSession for each active session on startup', async () => {
        const sessions = [makeSession(1), makeSession(2), makeSession(3)];
        (walletKitClient.getActiveSessions as jest.Mock).mockReturnValueOnce(
          Object.fromEntries(sessions.map((s) => [s.topic, s])),
        );

        const mockUpdateSession = jest.fn().mockResolvedValue(undefined);
        (WalletConnect2Session as jest.Mock).mockImplementation(() => ({
          updateSession: mockUpdateSession,
          handleRequest: jest.fn(),
          removeListeners: jest.fn(),
          setDeeplink: jest.fn(),
          isHandlingRequest: jest.fn().mockReturnValue(false),
          getCurrentChainId: jest.fn().mockReturnValue('0x1'),
          getAllowedChainIds: ['eip155:1'],
        }));

        await WC2Manager.init({});

        expect(mockUpdateSession).toHaveBeenCalledTimes(sessions.length);
      });

      it('does not start the next updateSession before the previous one resolves', async () => {
        const sessions = [makeSession(1), makeSession(2), makeSession(3)];
        (walletKitClient.getActiveSessions as jest.Mock).mockReturnValueOnce(
          Object.fromEntries(sessions.map((s) => [s.topic, s])),
        );

        let concurrentCallCount = 0;
        let maxConcurrentCalls = 0;
        const mockUpdateSession = jest.fn().mockImplementation(async () => {
          concurrentCallCount++;
          maxConcurrentCalls = Math.max(
            maxConcurrentCalls,
            concurrentCallCount,
          );
          await Promise.resolve();
          concurrentCallCount--;
        });

        (WalletConnect2Session as jest.Mock).mockImplementation(() => ({
          updateSession: mockUpdateSession,
          handleRequest: jest.fn(),
          removeListeners: jest.fn(),
          setDeeplink: jest.fn(),
          isHandlingRequest: jest.fn().mockReturnValue(false),
          getCurrentChainId: jest.fn().mockReturnValue('0x1'),
          getAllowedChainIds: ['eip155:1'],
        }));

        await WC2Manager.init({});

        expect(maxConcurrentCalls).toBe(1);
      });

      it('inserts a delay between successive session restores', async () => {
        const sessions = [makeSession(1), makeSession(2), makeSession(3)];
        (walletKitClient.getActiveSessions as jest.Mock).mockReturnValueOnce(
          Object.fromEntries(sessions.map((s) => [s.topic, s])),
        );

        const waitSpy = jest.spyOn(waitUtil, 'wait');

        await WC2Manager.init({});

        const staggerCalls = waitSpy.mock.calls.filter(
          ([ms]) => ms === SESSION_RESTORE_STAGGER_MS,
        );
        // One stagger wait after each restored session
        expect(staggerCalls).toHaveLength(sessions.length);
      });

      it('skips sessions with internal/invalid URLs without restoring them', async () => {
        // ORIGIN_METAMASK ('metamask') is a member of INTERNAL_ORIGINS
        const internalUrl = 'metamask';
        const sessions = [
          {
            topic: 'internal-topic',
            pairingTopic: 'internal-pairing',
            peer: {
              metadata: { url: internalUrl, name: 'Internal', icons: [] },
            },
          },
          makeSession(2),
        ];
        (walletKitClient.getActiveSessions as jest.Mock).mockReturnValueOnce(
          Object.fromEntries(sessions.map((s) => [s.topic, s])),
        );

        const mockUpdateSession = jest.fn().mockResolvedValue(undefined);
        (WalletConnect2Session as jest.Mock).mockImplementation(() => ({
          updateSession: mockUpdateSession,
          handleRequest: jest.fn(),
          removeListeners: jest.fn(),
          setDeeplink: jest.fn(),
          isHandlingRequest: jest.fn().mockReturnValue(false),
          getCurrentChainId: jest.fn().mockReturnValue('0x1'),
          getAllowedChainIds: ['eip155:1'],
        }));

        const consoleSpy = jest.spyOn(console, 'warn').mockImplementation();

        await WC2Manager.init({});

        // Only the valid session is restored
        expect(mockUpdateSession).toHaveBeenCalledTimes(1);

        consoleSpy.mockRestore();
      });
    });
  });

  describe('WC2Manager Sessions', () => {
    it('should return active sessions', () => {
      const sessions = manager.getSessions();
      expect(sessions.length).toBeGreaterThan(0);
      expect(sessions[0].topic).toEqual('test-topic');
    });

    it('should return the correct session for a given topic', () => {
      const session = manager.getSession('test-topic');
      expect(session).toBeDefined();
      expect(session?.topic).toEqual('test-topic');
    });

    it('should return undefined for a non-existent topic', () => {
      const session = manager.getSession('non-existent-topic');
      expect(session).toBeUndefined();
    });
  });

  describe('WC2Manager connect', () => {
    it('includes v2 URIs in paired sessions', async () => {
      const mockWcUri = 'wc://testv2uri?sessionTopic=test-topic';

      await manager.connect({
        wcUri: mockWcUri,
        redirectUrl: 'https://example.com',
        origin: AppConstants.DEEPLINKS.ORIGIN_DEEPLINK,
      });

      const pairedSessions = manager.getSessions();
      expect(pairedSessions.length).toBeGreaterThan(0);
    });

    it('does not connect if URI is invalid', async () => {
      const mockWcUri = 'invalid-uri';

      await manager.connect({
        wcUri: mockWcUri,
        redirectUrl: 'https://example.com',
        origin: AppConstants.DEEPLINKS.ORIGIN_DEEPLINK,
      });

      const sessions = manager.getSessions();
      expect(sessions.length).toBe(1);
    });

    it('includes and stores deepink session', async () => {
      const mockWcUri =
        'wc:7f6e504bfad60b485450578e05678441fa7a8ea2b3d7d678ef6c72a2efe0f6ad@2?relay-protocol=irn&symKey=587d5484ce2a2a6ee3ba1962fdd7e8588e06200c46823bd18fbd67def96ad303';

      const storageSpy = jest.spyOn(StorageWrapper, 'setItem');

      await manager.connect({
        wcUri: mockWcUri,
        redirectUrl: 'https://example.com',
        origin: AppConstants.DEEPLINKS.ORIGIN_DEEPLINK,
      });

      const pairedSessions = manager.getSessions();
      expect(pairedSessions.length).toBeGreaterThan(0);

      expect(storageSpy).toHaveBeenCalledWith(
        AppConstants.WALLET_CONNECT.DEEPLINK_SESSIONS,
        expect.any(String),
      );
    });

    it('shows loading indicator for existing sessionTopic connections', async () => {
      const mockWcUri = 'wc://test@2?sessionTopic=test-topic';
      const showLoadingSpy = jest.spyOn(wcUtils, 'showWCLoadingState');

      await manager.connect({
        wcUri: mockWcUri,
        redirectUrl: 'https://example.com',
        origin: AppConstants.DEEPLINKS.ORIGIN_DEEPLINK,
      });

      expect(showLoadingSpy).toHaveBeenCalledTimes(1);
    });

    it('logs a warning and returns early for WalletConnect v1 URIs', async () => {
      const mockWcUri = 'wc:00e46b69-d0cc-4b3e-b6a2-cee442f97188@1';
      const consoleSpy = jest.spyOn(console, 'warn').mockImplementation();
      const mockWeb3Wallet = (manager as unknown as { web3Wallet: IWalletKit })
        .web3Wallet;
      const pairingSpy = jest.spyOn(mockWeb3Wallet.core.pairing, 'pair');

      await manager.connect({
        wcUri: mockWcUri,
        redirectUrl: 'https://example.com',
        origin: 'qrcode',
      });

      // Verify the deprecation warning is logged
      expect(consoleSpy).toHaveBeenCalledWith(
        expect.stringContaining('WalletConnect V1 is no longer supported'),
      );
      expect(consoleSpy).toHaveBeenCalledWith(
        expect.stringContaining('V1 was shut down on June 28, 2023'),
      );
      expect(consoleSpy).toHaveBeenCalledWith(
        expect.stringContaining(mockWcUri),
      );

      // Verify that V2 pairing was NOT called (early return)
      expect(pairingSpy).not.toHaveBeenCalled();

      consoleSpy.mockRestore();
    });

    it('logs a warning to console on invalid URIs', async () => {
      const mockWcUri = 'invalid:uri';
      const consoleSpy = jest.spyOn(console, 'warn').mockImplementation();

      await manager.connect({
        wcUri: mockWcUri,
        redirectUrl: 'https://example.com',
        origin: 'qrcode',
      });

      expect(consoleSpy).toHaveBeenCalledWith(
        'Invalid wallet connect uri',
        mockWcUri,
      );
      consoleSpy.mockRestore();
    });
  });

  describe('WC2Manager session request handling', () => {
    let mockWeb3Wallet: IWalletKit;

    beforeEach(() => {
      mockWeb3Wallet = (manager as unknown as { web3Wallet: IWalletKit })
        .web3Wallet;
    });

    it('should handle session requests through event emission', async () => {
      // Get the callback that was registered for 'session_request'
      const sessionRequestCallback = (
        mockWeb3Wallet.on as jest.Mock
      ).mock.calls.find(([event]) => event === 'session_request')?.[1];

      expect(sessionRequestCallback).toBeDefined();

      const mockRequest = {
        topic: 'test-topic',
        id: 1,
        params: {
          request: {
            method: 'eth_sendTransaction',
            params: [],
          },
        },
        verifyContext: {
          verified: {
            verifyUrl: 'https://example.com',
            validation: 'VALID' as const,
            origin: 'https://example.com',
          },
        },
      };

      // Call the callback directly
      await sessionRequestCallback(mockRequest);

      const session = manager.getSession('test-topic');
      expect(session).toBeDefined();
    });

    it('rejects invalid session requests through event emission', async () => {
      const sessionRequestCallback = (
        mockWeb3Wallet.on as jest.Mock
      ).mock.calls.find(([event]) => event === 'session_request')?.[1];

      expect(sessionRequestCallback).toBeDefined();

      const mockRequest = {
        topic: 'invalid-topic',
        id: 1,
        params: {
          request: {
            method: 'eth_sendTransaction',
            params: [],
          },
        },
        verifyContext: {
          verified: {
            verifyUrl: 'https://example.com',
            validation: 'VALID' as const,
            origin: 'https://example.com',
          },
        },
      };

      const respondSpy = jest.spyOn(mockWeb3Wallet, 'respondSessionRequest');

      // Call the callback directly
      await sessionRequestCallback(mockRequest);

      expect(respondSpy).toHaveBeenCalledWith({
        topic: 'invalid-topic',
        response: {
          id: 1,
          jsonrpc: '2.0',
          error: { code: 1, message: ERROR_MESSAGES.INVALID_ID },
        },
      });
    });

    it('logs an error to console on session request error', async () => {
      const sessionRequestCallback = (
        mockWeb3Wallet.on as jest.Mock
      ).mock.calls.find(([event]) => event === 'session_request')?.[1];

      const mockRequest = {
        topic: 'test-topic',
        id: 1,
        params: {
          request: {
            method: 'eth_sendTransaction',
            params: [],
          },
        },
        verifyContext: {
          verified: {
            verifyUrl: 'https://example.com',
            validation: 'VALID' as const,
            origin: 'https://example.com',
          },
        },
      };

      // Mock an error in session handling
      const session = manager.getSession('test-topic');
      if (session) {
        const mockSession = _sessions[session.topic];
        mockSession.handleRequest = jest
          .fn()
          .mockRejectedValue(new Error('Test error'));
      }

      const consoleSpy = jest.spyOn(console, 'error').mockImplementation();

      await sessionRequestCallback(mockRequest);

      expect(consoleSpy).toHaveBeenCalledWith(
        'WC2::onSessionRequest() Error while handling request',
        expect.any(Error),
      );

      consoleSpy.mockRestore();
    });
  });

  describe('WC2Manager removeSession', () => {
    it('should correctly remove a session and revoke permissions', async () => {
      const session = manager.getSession('test-topic');
      expect(session).toBeDefined();

      const revokeAllPermissionsSpy = jest.spyOn(
        Engine.context.PermissionController,
        'revokeAllPermissions',
      );

      await manager.removeSession(session as SessionTypes.Struct);

      const removedSession = manager.getSession('test-topic');
      expect(removedSession).toEqual({
        pairingTopic: 'test-pairing',
        peer: {
          metadata: { icons: [], name: 'Test App', url: 'https://example.com' },
        },
        topic: 'test-topic',
      });
      expect(revokeAllPermissionsSpy).toHaveBeenCalledWith('test-pairing');
    });
  });

  describe('WC2Manager removeAll', () => {
    it('should remove all sessions and clear storage', async () => {
      const clearStorageSpy = jest.spyOn(StorageWrapper, 'setItem');

      await manager.removeAll();

      const sessions = manager.getSessions();
      expect(sessions.length).toEqual(1);
      expect(clearStorageSpy).toHaveBeenCalledWith(
        AppConstants.WALLET_CONNECT.DEEPLINK_SESSIONS,
        JSON.stringify({}),
      );
    });

    it('revokes permissions for each active session', async () => {
      const revokeAllPermissionsSpy = jest.spyOn(
        Engine.context.PermissionController,
        'revokeAllPermissions',
      );

      await manager.removeAll();

      expect(revokeAllPermissionsSpy).toHaveBeenCalledWith('test-pairing');
    });

    it('calls removeListeners on each WalletConnect2Session before clearing local sessions', async () => {
      const removeListenersA = jest.fn().mockResolvedValue(undefined);
      const removeListenersB = jest.fn().mockResolvedValue(undefined);
      (manager as unknown as { sessions: Record<string, unknown> }).sessions = {
        'topic-a': { removeListeners: removeListenersA },
        'topic-b': { removeListeners: removeListenersB },
      };

      await manager.removeAll();

      expect(removeListenersA).toHaveBeenCalledTimes(1);
      expect(removeListenersB).toHaveBeenCalledTimes(1);
      expect(
        (manager as unknown as { sessions: Record<string, unknown> }).sessions,
      ).toEqual({});
    });
  });

  describe('WC2Manager isWalletConnect', () => {
    it('returns true for valid WalletConnect origins', () => {
      const result = manager.isWalletConnect('https://example.com');
      expect(result).toBe(true);
    });

    it('returns false for invalid WalletConnect origins', () => {
      const result = manager.isWalletConnect('https://invalid.com');
      expect(result).toBe(false);
    });
  });

  describe('WC2Manager session proposal handling', () => {
    it('returns rejectSession event to wallet on proposal rejection', async () => {
      const mockPermissionController = Engine.context.PermissionController;
      (
        mockPermissionController.requestPermissions as jest.Mock
      ).mockRejectedValueOnce(new Error('User rejected'));

      const mockSessionProposal = {
        id: 1,
        params: {
          id: 1,
          pairingTopic: 'test-pairing',
          proposer: {
            publicKey: 'test-public-key',
            metadata: {
              name: 'Test App',
              description: 'Test App',
              url: 'https://example.com',
              icons: ['https://example.com/icon.png'],
            },
          },
          requiredNamespaces: {
            eip155: {
              chains: ['eip155:1'],
              methods: ['eth_sendTransaction'],
              events: ['chainChanged'],
            },
          },
          optionalNamespaces: {
            eip155: {
              chains: ['eip155:1'],
              methods: ['eth_sendTransaction'],
              events: ['chainChanged'],
            },
          },
          expiryTimestamp: 10000000,
          relays: [
            {
              protocol: 'irn',
            },
          ],
        },
        verifyContext: {
          verified: {
            verifyUrl: 'https://example.com',
            validation: 'VALID' as const,
            origin: 'https://example.com',
          },
        },
      };

      const mockWeb3Wallet = (manager as unknown as { web3Wallet: IWalletKit })
        .web3Wallet;
      const rejectSessionSpy = jest.spyOn(mockWeb3Wallet, 'rejectSession');

      await manager.onSessionProposal(mockSessionProposal);

      expect(rejectSessionSpy).toHaveBeenCalledWith({
        id: 1,
        reason: expect.any(Object),
      });
    });

    it('approves a Tron-only proposal with the namespace built by the multichain adapter', async () => {
      mockApproveSession.mockResolvedValue({
        topic: 'test-topic',
        pairingTopic: 'test-pairing',
        peer: {
          metadata: { url: 'https://example.com', name: 'Test App', icons: [] },
        },
      });

      const tronAddress = 'TWzeSXq3pVMFRkBNzGzkbmd5DQYwTtCFGS';
      const tronCaipAccount = `tron:728126428:${tronAddress}`;

      const getPermittedCaipChainIdsMock =
        getPermittedCaipChainIds as unknown as jest.Mock;
      const originalgetPermittedCaipChainIdsImpl =
        getPermittedCaipChainIdsMock.getMockImplementation();
      getPermittedCaipChainIdsMock.mockResolvedValue(['tron:728126428']);

      const permissionController = Engine.context
        .PermissionController as unknown as { getCaveat: jest.Mock };
      const originalGetCaveatImpl =
        permissionController.getCaveat.getMockImplementation();
      permissionController.getCaveat.mockImplementation(
        (_origin: string, permissionName: string) => {
          if (permissionName === 'endowment:caip25') {
            return {
              type: 'authorizedScopes',
              value: {
                requiredScopes: {},
                optionalScopes: {
                  'tron:728126428': {
                    accounts: [tronCaipAccount],
                  },
                },
                sessionProperties: {},
                isMultichainOrigin: false,
              },
            };
          }
          return null;
        },
      );

      const getScopedPermissionsMock =
        wcUtils.getScopedPermissions as jest.Mock;
      getScopedPermissionsMock.mockResolvedValueOnce({});

      const tronProposal = {
        id: 42,
        params: {
          id: 42,
          pairingTopic: 'tron-pairing',
          proposer: {
            publicKey: 'tron-public-key',
            metadata: {
              name: 'Tron Dapp',
              description: 'Tron Dapp',
              url: 'https://tron.example.com',
              icons: ['https://tron.example.com/icon.png'],
            },
          },
          expiryTimestamp: Date.now() + 300000,
          relays: [{ protocol: 'irn' }],
          requiredNamespaces: {},
          optionalNamespaces: {
            tron: {
              chains: ['tron:0x2b6653dc'],
              methods: ['tron_signTransaction', 'tron_signMessage'],
              events: [],
            },
          },
        },
        verifyContext: {
          verified: {
            verifyUrl: 'https://tron.example.com',
            validation: 'VALID' as const,
            origin: 'https://tron.example.com',
          },
        },
      };

      await manager.onSessionProposal(tronProposal);

      expect(mockApproveSession).toHaveBeenCalledTimes(1);
      const approveCall = mockApproveSession.mock.calls[0][0];

      expect(Object.keys(approveCall.namespaces)).toEqual(['tron']);

      expect(approveCall.namespaces.tron).toEqual({
        chains: ['tron:0x2b6653dc'],
        methods: ['tron_signTransaction', 'tron_signMessage'],
        events: [],
        accounts: [`tron:0x2b6653dc:${tronAddress}`],
      });

      expect(approveCall.sessionProperties).toEqual({
        tron_method_version: 'v1',
      });

      if (originalgetPermittedCaipChainIdsImpl) {
        getPermittedCaipChainIdsMock.mockImplementation(
          originalgetPermittedCaipChainIdsImpl,
        );
      } else {
        getPermittedCaipChainIdsMock.mockResolvedValue(['eip155:1']);
      }
      if (originalGetCaveatImpl) {
        permissionController.getCaveat.mockImplementation(
          originalGetCaveatImpl,
        );
      }
    });

    it('seeds requested eip155 chains into the permission request when a proposal mixes eip155 with an adapter namespace (Tron)', async () => {
      // Regression test for WPN-1704: a proposal with both eip155 and tron
      // used to raise a permission request whose only chain scopes were
      // Tron's, so the approval UI pre-selected Tron only and eip155 settled
      // with no accounts.
      mockApproveSession.mockResolvedValue({
        topic: 'test-topic',
        pairingTopic: 'mixed-pairing',
        peer: {
          metadata: { url: 'https://example.com', name: 'Test App', icons: [] },
        },
      });

      const mixedProposal = {
        id: 43,
        params: {
          id: 43,
          pairingTopic: 'mixed-pairing',
          proposer: {
            publicKey: 'mixed-public-key',
            metadata: {
              name: 'Multichain Dapp',
              description: 'Multichain Dapp',
              url: 'https://multichain.example.com',
              icons: ['https://multichain.example.com/icon.png'],
            },
          },
          expiryTimestamp: Date.now() + 300000,
          relays: [{ protocol: 'irn' }],
          requiredNamespaces: {},
          optionalNamespaces: {
            eip155: {
              chains: ['eip155:1', 'eip155:137'],
              methods: ['eth_sendTransaction', 'personal_sign'],
              events: ['chainChanged', 'accountsChanged'],
            },
            tron: {
              chains: ['tron:0x2b6653dc'],
              methods: ['tron_signTransaction', 'tron_signMessage'],
              events: [],
            },
          },
        },
        verifyContext: {
          verified: {
            verifyUrl: 'https://multichain.example.com',
            validation: 'VALID' as const,
            origin: 'https://multichain.example.com',
          },
        },
      };

      await manager.onSessionProposal(mixedProposal);

      const requestPermissionsMock = Engine.context.PermissionController
        .requestPermissions as jest.Mock;
      expect(requestPermissionsMock).toHaveBeenCalledTimes(1);

      const requestedCaveatValue =
        requestPermissionsMock.mock.calls[0][1]['endowment:caip25'].caveats[0]
          .value;

      // Both the requested eip155 chains and the Tron adapter scope must be
      // present so the approval UI pre-selects EVM and Tron together.
      expect(Object.keys(requestedCaveatValue.optionalScopes)).toEqual(
        expect.arrayContaining(['eip155:1', 'eip155:137', 'tron:728126428']),
      );
    });

    it('omits the optional solana namespace from an EVM proposal when walletConnectSolanaEnabled is off', async () => {
      mockApproveSession.mockResolvedValue({
        topic: 'test-topic',
        pairingTopic: 'solana-off-pairing',
        peer: {
          metadata: { url: 'https://example.com', name: 'Test App', icons: [] },
        },
      });

      const solanaAddress = '9C6hybhQ6Aycep9jaUnP6uL9ZYvDjUp1aSkFWPUFJtpj';
      const solanaMainnet = 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp';
      const getPermittedCaipChainIdsMock =
        getPermittedCaipChainIds as unknown as jest.Mock;
      const originalPermittedImpl =
        getPermittedCaipChainIdsMock.getMockImplementation();
      getPermittedCaipChainIdsMock.mockResolvedValue([solanaMainnet]);

      const permissionController = Engine.context
        .PermissionController as unknown as { getCaveat: jest.Mock };
      const originalCaveatImpl =
        permissionController.getCaveat.getMockImplementation();
      permissionController.getCaveat.mockImplementation(
        (_origin: string, permissionName: string) => {
          if (permissionName === 'endowment:caip25') {
            return {
              type: 'authorizedScopes',
              value: {
                requiredScopes: {},
                optionalScopes: {
                  [solanaMainnet]: {
                    accounts: [`${solanaMainnet}:${solanaAddress}`],
                  },
                },
                sessionProperties: {},
                isMultichainOrigin: false,
              },
            };
          }
          return null;
        },
      );

      const solanaProposal = {
        id: 44,
        params: {
          id: 44,
          pairingTopic: 'solana-off-pairing',
          proposer: {
            publicKey: 'solana-public-key',
            metadata: {
              name: 'Solana Dapp',
              description: 'Solana Dapp',
              url: 'https://solana.example.com',
              icons: ['https://solana.example.com/icon.png'],
            },
          },
          expiryTimestamp: Date.now() + 300000,
          relays: [{ protocol: 'irn' }],
          requiredNamespaces: {
            eip155: {
              chains: ['eip155:1'],
              methods: ['eth_sendTransaction'],
              events: ['chainChanged', 'accountsChanged'],
            },
          },
          optionalNamespaces: {
            solana: {
              chains: [solanaMainnet],
              methods: [
                'solana_signTransaction',
                'solana_signAndSendTransaction',
                'solana_signMessage',
              ],
              events: [],
            },
          },
        },
        verifyContext: {
          verified: {
            verifyUrl: 'https://solana.example.com',
            validation: 'VALID' as const,
            origin: 'https://solana.example.com',
          },
        },
      };

      await manager.onSessionProposal(solanaProposal);

      const requestPermissionsMock = Engine.context.PermissionController
        .requestPermissions as jest.Mock;
      const requestedCaveatValue =
        requestPermissionsMock.mock.calls[0][1]['endowment:caip25'].caveats[0]
          .value;
      expect(requestedCaveatValue.optionalScopes).not.toHaveProperty(
        solanaMainnet,
      );
      expect(
        Object.keys(mockApproveSession.mock.calls[0][0].namespaces),
      ).toEqual(['eip155']);

      if (originalPermittedImpl) {
        getPermittedCaipChainIdsMock.mockImplementation(originalPermittedImpl);
      }
      if (originalCaveatImpl) {
        permissionController.getCaveat.mockImplementation(originalCaveatImpl);
      }
    });

    it('approves a Solana Mainnet proposal when walletConnectSolanaEnabled is on', async () => {
      const baseState = store.getState();
      jest.spyOn(store, 'getState').mockReturnValue({
        ...baseState,
        engine: {
          ...baseState?.engine,
          backgroundState: {
            ...baseState?.engine?.backgroundState,
            RemoteFeatureFlagController: {
              remoteFeatureFlags: {
                [FeatureFlagNames.walletConnectSolanaEnabled]: true,
              },
              cacheTimestamp: 0,
            },
          },
        },
      });

      mockApproveSession.mockResolvedValue({
        topic: 'test-topic',
        pairingTopic: 'solana-pairing',
        peer: {
          metadata: { url: 'https://example.com', name: 'Test App', icons: [] },
        },
      });

      const solanaAddress = '9C6hybhQ6Aycep9jaUnP6uL9ZYvDjUp1aSkFWPUFJtpj';
      const solanaMainnet = 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp';
      const solanaCaipAccount = `${solanaMainnet}:${solanaAddress}`;

      const getPermittedCaipChainIdsMock =
        getPermittedCaipChainIds as unknown as jest.Mock;
      const originalPermittedImpl =
        getPermittedCaipChainIdsMock.getMockImplementation();
      getPermittedCaipChainIdsMock.mockResolvedValue([solanaMainnet]);

      const permissionController = Engine.context
        .PermissionController as unknown as { getCaveat: jest.Mock };
      const originalCaveatImpl =
        permissionController.getCaveat.getMockImplementation();
      permissionController.getCaveat.mockImplementation(
        (_origin: string, permissionName: string) => {
          if (permissionName === 'endowment:caip25') {
            return {
              type: 'authorizedScopes',
              value: {
                requiredScopes: {},
                optionalScopes: {
                  [solanaMainnet]: {
                    accounts: [solanaCaipAccount],
                  },
                },
                sessionProperties: {},
                isMultichainOrigin: false,
              },
            };
          }
          return null;
        },
      );

      (wcUtils.getScopedPermissions as jest.Mock).mockResolvedValueOnce({});

      const solanaProposal = {
        id: 45,
        params: {
          id: 45,
          pairingTopic: 'solana-pairing',
          proposer: {
            publicKey: 'solana-public-key',
            metadata: {
              name: 'Solana Dapp',
              description: 'Solana Dapp',
              url: 'https://solana.example.com',
              icons: ['https://solana.example.com/icon.png'],
            },
          },
          expiryTimestamp: Date.now() + 300000,
          relays: [{ protocol: 'irn' }],
          requiredNamespaces: {},
          optionalNamespaces: {
            solana: {
              chains: [
                solanaMainnet,
                'solana:4sGjMW1sUnHzSxGspuhpqLDx6wiyjNtZ',
              ],
              methods: [
                'solana_signTransaction',
                'solana_signAndSendTransaction',
                'solana_signMessage',
              ],
              events: [],
            },
          },
        },
        verifyContext: {
          verified: {
            verifyUrl: 'https://solana.example.com',
            validation: 'VALID' as const,
            origin: 'https://solana.example.com',
          },
        },
      };

      await manager.onSessionProposal(solanaProposal);

      const requestPermissionsMock = Engine.context.PermissionController
        .requestPermissions as jest.Mock;
      const requestedCaveatValue =
        requestPermissionsMock.mock.calls[0][1]['endowment:caip25'].caveats[0]
          .value;
      expect(Object.keys(requestedCaveatValue.optionalScopes)).toEqual(
        expect.arrayContaining([solanaMainnet]),
      );
      expect(requestedCaveatValue.optionalScopes).not.toHaveProperty(
        'solana:4sGjMW1sUnHzSxGspuhpqLDx6wiyjNtZ',
      );

      expect(mockApproveSession).toHaveBeenCalledTimes(1);
      const approveCall = mockApproveSession.mock.calls[0][0];
      expect(Object.keys(approveCall.namespaces)).toEqual(['solana']);
      expect(approveCall.namespaces.solana).toEqual({
        chains: [solanaMainnet],
        methods: [
          'solana_signTransaction',
          'solana_signAndSendTransaction',
          'solana_signMessage',
        ],
        events: [],
        accounts: [solanaCaipAccount],
      });

      if (originalPermittedImpl) {
        getPermittedCaipChainIdsMock.mockImplementation(originalPermittedImpl);
      }
      if (originalCaveatImpl) {
        permissionController.getCaveat.mockImplementation(originalCaveatImpl);
      }
    });

    it('seeds eip155 and solana scopes together when walletConnectSolanaEnabled is on', async () => {
      const baseState = store.getState();
      jest.spyOn(store, 'getState').mockReturnValue({
        ...baseState,
        engine: {
          ...baseState?.engine,
          backgroundState: {
            ...baseState?.engine?.backgroundState,
            RemoteFeatureFlagController: {
              remoteFeatureFlags: {
                [FeatureFlagNames.walletConnectSolanaEnabled]: true,
              },
              cacheTimestamp: 0,
            },
          },
        },
      });

      mockApproveSession.mockResolvedValue({
        topic: 'test-topic',
        pairingTopic: 'mixed-solana-pairing',
        peer: {
          metadata: { url: 'https://example.com', name: 'Test App', icons: [] },
        },
      });

      const solanaMainnet = 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp';

      const mixedProposal = {
        id: 46,
        params: {
          id: 46,
          pairingTopic: 'mixed-solana-pairing',
          proposer: {
            publicKey: 'mixed-solana-key',
            metadata: {
              name: 'Mixed Dapp',
              description: 'Mixed Dapp',
              url: 'https://mixed.example.com',
              icons: ['https://mixed.example.com/icon.png'],
            },
          },
          expiryTimestamp: Date.now() + 300000,
          relays: [{ protocol: 'irn' }],
          requiredNamespaces: {},
          optionalNamespaces: {
            eip155: {
              chains: ['eip155:1'],
              methods: ['eth_sendTransaction'],
              events: ['chainChanged'],
            },
            solana: {
              chains: [solanaMainnet],
              methods: ['solana_signMessage'],
              events: [],
            },
          },
        },
        verifyContext: {
          verified: {
            verifyUrl: 'https://mixed.example.com',
            validation: 'VALID' as const,
            origin: 'https://mixed.example.com',
          },
        },
      };

      await manager.onSessionProposal(mixedProposal);

      const requestPermissionsMock = Engine.context.PermissionController
        .requestPermissions as jest.Mock;
      const mixedCaveat =
        requestPermissionsMock.mock.calls[0][1]['endowment:caip25'].caveats[0]
          .value;
      expect(Object.keys(mixedCaveat.optionalScopes)).toEqual(
        expect.arrayContaining(['eip155:1', solanaMainnet]),
      );
    });

    describe('proposals the wallet cannot satisfy', () => {
      const SOLANA_MAINNET = 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp';
      const SOLANA_DEVNET = 'solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1';
      const SOLANA_LEGACY_MAINNET = 'solana:4sGjMW1sUnHzSxGspuhpqLDx6wiyjNtZ';
      const SOLANA_METHODS = [
        'solana_signTransaction',
        'solana_signAndSendTransaction',
        'solana_signMessage',
      ];

      let rejectSessionSpy: jest.SpyInstance;

      const enableSolanaFlag = () => {
        const baseState = store.getState();
        jest.spyOn(store, 'getState').mockReturnValue({
          ...baseState,
          engine: {
            ...baseState?.engine,
            backgroundState: {
              ...baseState?.engine?.backgroundState,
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

      const buildProposal = (
        id: number,
        {
          requiredNamespaces = {},
          optionalNamespaces = {},
        }: {
          requiredNamespaces?: Record<string, unknown>;
          optionalNamespaces?: Record<string, unknown>;
        },
      ) =>
        ({
          id,
          params: {
            id,
            pairingTopic: `unsatisfiable-pairing-${id}`,
            proposer: {
              publicKey: 'unsatisfiable-key',
              metadata: {
                name: 'Dapp',
                description: 'Dapp',
                url: 'https://dapp.example.com',
                icons: [],
              },
            },
            expiryTimestamp: Date.now() + 300000,
            relays: [{ protocol: 'irn' }],
            requiredNamespaces,
            optionalNamespaces,
          },
          verifyContext: {
            verified: {
              verifyUrl: 'https://dapp.example.com',
              validation: 'VALID' as const,
              origin: 'https://dapp.example.com',
            },
          },
        }) as any;

      beforeEach(() => {
        const web3Wallet = (manager as unknown as { web3Wallet: IWalletKit })
          .web3Wallet;
        rejectSessionSpy = jest
          .spyOn(web3Wallet, 'rejectSession')
          .mockResolvedValue(undefined);
        (
          Engine.context.PermissionController.hasPermission as jest.Mock
        ).mockReturnValue(false);
      });

      it.each([
        [
          'a Devnet-only Solana proposal',
          'UNSUPPORTED_CHAINS',
          {
            optionalNamespaces: {
              solana: {
                chains: [SOLANA_DEVNET],
                methods: SOLANA_METHODS,
                events: [],
              },
            },
          },
        ],
        [
          'a legacy-genesis-only Solana proposal',
          'UNSUPPORTED_CHAINS',
          {
            optionalNamespaces: {
              solana: {
                chains: [SOLANA_LEGACY_MAINNET],
                methods: SOLANA_METHODS,
                events: [],
              },
            },
          },
        ],
        [
          'a required Solana namespace that also requires Devnet',
          'UNSUPPORTED_CHAINS',
          {
            requiredNamespaces: {
              solana: {
                chains: [SOLANA_MAINNET, SOLANA_DEVNET],
                methods: SOLANA_METHODS,
                events: [],
              },
            },
          },
        ],
        [
          'a required Solana namespace with an unsupported method',
          'UNSUPPORTED_METHODS',
          {
            requiredNamespaces: {
              solana: {
                chains: [SOLANA_MAINNET],
                methods: ['solana_signAllTransactions'],
                events: [],
              },
            },
          },
        ],
        [
          'a required Solana namespace with an unsupported event',
          'UNSUPPORTED_EVENTS',
          {
            requiredNamespaces: {
              solana: {
                chains: [SOLANA_MAINNET],
                methods: ['solana_signMessage'],
                events: ['accountsChanged'],
              },
            },
          },
        ],
        [
          'a required chain-scoped Solana Devnet key next to optional EVM',
          'UNSUPPORTED_CHAINS',
          {
            requiredNamespaces: {
              [SOLANA_DEVNET]: {
                methods: ['solana_signMessage'],
                events: [],
              },
            },
            optionalNamespaces: {
              eip155: {
                chains: ['eip155:1'],
                methods: ['eth_sendTransaction'],
                events: ['chainChanged'],
              },
            },
          },
        ],
      ] as const)(
        'rejects %s with %s before prompting the user',
        async (_label, sdkErrorKey, namespaces) => {
          enableSolanaFlag();
          const proposal = buildProposal(60, namespaces);

          await manager.onSessionProposal(proposal);

          expect(
            Engine.context.PermissionController.requestPermissions,
          ).not.toHaveBeenCalled();
          expect(mockApproveSession).not.toHaveBeenCalled();
          expect(rejectSessionSpy).toHaveBeenCalledWith({
            id: 60,
            reason: getSdkError(sdkErrorKey),
          });
        },
      );

      it('rejects a Solana-only proposal with UNSUPPORTED_NAMESPACE_KEY when walletConnectSolanaEnabled is off', async () => {
        const proposal = buildProposal(61, {
          optionalNamespaces: {
            solana: {
              chains: [SOLANA_MAINNET],
              methods: SOLANA_METHODS,
              events: [],
            },
          },
        });

        await manager.onSessionProposal(proposal);

        expect(
          Engine.context.PermissionController.requestPermissions,
        ).not.toHaveBeenCalled();
        expect(mockApproveSession).not.toHaveBeenCalled();
        expect(rejectSessionSpy).toHaveBeenCalledWith({
          id: 61,
          reason: getSdkError('UNSUPPORTED_NAMESPACE_KEY'),
        });
      });

      it('rejects a proposal that requires Solana next to EVM when walletConnectSolanaEnabled is off', async () => {
        const proposal = buildProposal(62, {
          requiredNamespaces: {
            eip155: {
              chains: ['eip155:1'],
              methods: ['eth_sendTransaction'],
              events: ['chainChanged'],
            },
            solana: {
              chains: [SOLANA_MAINNET],
              methods: SOLANA_METHODS,
              events: [],
            },
          },
        });

        await manager.onSessionProposal(proposal);

        expect(
          Engine.context.PermissionController.requestPermissions,
        ).not.toHaveBeenCalled();
        expect(rejectSessionSpy).toHaveBeenCalledWith({
          id: 62,
          reason: getSdkError('UNSUPPORTED_NAMESPACE_KEY'),
        });
      });

      it('still prompts for EVM when the optional Solana part is Devnet-only', async () => {
        enableSolanaFlag();
        mockApproveSession.mockResolvedValue({
          topic: 'test-topic',
          pairingTopic: 'unsatisfiable-pairing-63',
          peer: {
            metadata: { url: 'https://example.com', name: 'Dapp', icons: [] },
          },
        });
        const proposal = buildProposal(63, {
          requiredNamespaces: {
            eip155: {
              chains: ['eip155:1'],
              methods: ['eth_sendTransaction'],
              events: ['chainChanged'],
            },
          },
          optionalNamespaces: {
            solana: {
              chains: [SOLANA_DEVNET],
              methods: SOLANA_METHODS,
              events: [],
            },
          },
        });

        await manager.onSessionProposal(proposal);

        expect(
          Engine.context.PermissionController.requestPermissions,
        ).toHaveBeenCalledTimes(1);
        expect(rejectSessionSpy).not.toHaveBeenCalled();
        expect(
          Object.keys(mockApproveSession.mock.calls[0][0].namespaces),
        ).toEqual(['eip155']);
      });

      it('rejects the proposal and revokes the permission it just granted when approveSession fails', async () => {
        const permissionController = Engine.context
          .PermissionController as unknown as {
          hasPermission: jest.Mock;
          revokePermission: jest.Mock;
        };
        permissionController.hasPermission
          .mockReturnValueOnce(false)
          .mockReturnValue(true);
        mockApproveSession.mockRejectedValueOnce(
          new Error(
            "Non conforming namespaces. approve() namespaces chains don't satisfy required namespaces.",
          ),
        );
        jest.spyOn(console, 'error').mockImplementation();
        const proposal = buildProposal(64, {
          requiredNamespaces: {
            eip155: {
              chains: ['eip155:1', 'eip155:137'],
              methods: ['eth_sendTransaction'],
              events: ['chainChanged'],
            },
          },
        });

        await manager.onSessionProposal(proposal);

        expect(rejectSessionSpy).toHaveBeenCalledWith({
          id: 64,
          reason: getSdkError('SESSION_SETTLEMENT_FAILED'),
        });
        expect(permissionController.revokePermission).toHaveBeenCalledWith(
          'unsatisfiable-pairing-64',
          'endowment:caip25',
        );
      });

      it('keeps the permission when approveSession fails after the session was settled locally', async () => {
        const permissionController = Engine.context
          .PermissionController as unknown as {
          hasPermission: jest.Mock;
          revokePermission: jest.Mock;
        };
        permissionController.hasPermission
          .mockReturnValueOnce(false)
          .mockReturnValue(true);
        const web3Wallet = (manager as unknown as { web3Wallet: IWalletKit })
          .web3Wallet;
        (web3Wallet.getActiveSessions as jest.Mock).mockReturnValueOnce({
          'settled-topic': {
            topic: 'settled-topic',
            pairingTopic: 'unsatisfiable-pairing-66',
          },
        });
        mockApproveSession.mockRejectedValueOnce(
          new Error('Acknowledgement timed out'),
        );
        jest.spyOn(console, 'error').mockImplementation();
        const proposal = buildProposal(66, {
          requiredNamespaces: {
            eip155: {
              chains: ['eip155:1'],
              methods: ['eth_sendTransaction'],
              events: ['chainChanged'],
            },
          },
        });

        await manager.onSessionProposal(proposal);

        expect(permissionController.revokePermission).not.toHaveBeenCalled();
      });

      it('keeps a pre-existing permission when approveSession fails', async () => {
        const permissionController = Engine.context
          .PermissionController as unknown as {
          hasPermission: jest.Mock;
          revokePermission: jest.Mock;
        };
        permissionController.hasPermission.mockReturnValue(true);
        mockApproveSession.mockRejectedValueOnce(new Error('relay down'));
        jest.spyOn(console, 'error').mockImplementation();
        const proposal = buildProposal(65, {
          requiredNamespaces: {
            eip155: {
              chains: ['eip155:1'],
              methods: ['eth_sendTransaction'],
              events: ['chainChanged'],
            },
          },
        });

        await manager.onSessionProposal(proposal);

        expect(rejectSessionSpy).toHaveBeenCalledWith({
          id: 65,
          reason: getSdkError('SESSION_SETTLEMENT_FAILED'),
        });
        expect(permissionController.revokePermission).not.toHaveBeenCalled();
      });
    });

    it('logs "invalid wallet status" error to console on session proposal with invalid wallet status', async () => {
      const mockSessionProposal = {
        id: 1,
        params: {
          id: 1,
          pairingTopic: 'test-pairing',
          proposer: {
            publicKey: 'test-public-key',
            metadata: {
              name: 'Test App',
              description: 'Test App',
              url: 'https://example.com',
              icons: ['https://example.com/icon.png'],
            },
          },
          requiredNamespaces: {
            eip155: {
              chains: ['eip155:1'],
              methods: ['eth_sendTransaction'],
              events: ['chainChanged'],
            },
          },
          optionalNamespaces: {
            eip155: {
              chains: ['eip155:1'],
              methods: ['eth_sendTransaction'],
              events: ['chainChanged'],
            },
          },
          expiryTimestamp: 10000000,
          relays: [
            {
              protocol: 'irn',
            },
          ],
        },
        verifyContext: {
          verified: {
            verifyUrl: 'https://example.com',
            validation: 'VALID' as const,
            origin: 'https://example.com',
          },
        },
      };

      // Mock approveSession to throw an error to trigger the catch block
      mockApproveSession.mockRejectedValueOnce(
        new Error('Session approval failed'),
      );

      const consoleSpy = jest.spyOn(console, 'error').mockImplementation();

      await manager.onSessionProposal(mockSessionProposal);

      expect(consoleSpy).toHaveBeenCalledWith(
        'invalid wallet status',
        expect.any(Error),
      );
      consoleSpy.mockRestore();
    });
  });

  describe('WalletConnect connection telemetry', () => {
    const PAIRING_TOPIC = 'telemetry-pairing-topic';
    const mockTrack = trackWalletConnectEvent as jest.Mock;

    const createProposal = (url = 'https://example.com') => ({
      id: 1,
      params: {
        id: 1,
        pairingTopic: PAIRING_TOPIC,
        proposer: {
          publicKey: 'test-public-key',
          metadata: {
            name: 'Test App',
            description: 'Test App',
            url,
            icons: ['https://example.com/icon.png'],
          },
        },
        requiredNamespaces: {
          eip155: {
            chains: ['eip155:1'],
            methods: ['eth_sendTransaction'],
            events: ['chainChanged'],
          },
        },
        optionalNamespaces: {},
        expiryTimestamp: Date.now() + 300000,
        relays: [{ protocol: 'irn' }],
      },
      verifyContext: {
        verified: {
          verifyUrl: 'https://example.com',
          validation: 'VALID' as const,
          origin: 'https://example.com',
        },
      },
    });

    const callsFor = (event: unknown) =>
      mockTrack.mock.calls.filter(([emitted]) => emitted === event);

    const approveSuccessfully = () => {
      mockApproveSession.mockResolvedValue({
        topic: 'test-topic',
        pairingTopic: PAIRING_TOPIC,
        peer: {
          metadata: { url: 'https://example.com', name: 'Test App', icons: [] },
        },
      });
    };

    it('emits a received event tagged as the walletconnect transport', async () => {
      approveSuccessfully();

      await manager.onSessionProposal(createProposal());

      expect(
        callsFor(MetaMetricsEvents.REMOTE_CONNECTION_REQUEST_RECEIVED),
      ).toHaveLength(1);
      expect(
        callsFor(MetaMetricsEvents.REMOTE_CONNECTION_REQUEST_RECEIVED)[0][1],
      ).toEqual(
        expect.objectContaining({
          transport_type: 'walletconnect',
          remote_session_id: getWalletConnectSessionId(PAIRING_TOPIC),
          dapp_url: 'https://example.com',
        }),
      );
    });

    it('emits an established event carrying the same session id as the received event', async () => {
      approveSuccessfully();

      await manager.onSessionProposal(createProposal());

      const received = callsFor(
        MetaMetricsEvents.REMOTE_CONNECTION_REQUEST_RECEIVED,
      );
      const established = callsFor(
        MetaMetricsEvents.REMOTE_CONNECTION_ESTABLISHED,
      );

      expect(established).toHaveLength(1);
      // Pairing received -> established on one id is what makes connection
      // success rate computable.
      expect(established[0][1].remote_session_id).toBe(
        received[0][1].remote_session_id,
      );
    });

    it('emits rejected rather than failed when the user declines the approval', async () => {
      approveSuccessfully();
      (
        Engine.context.PermissionController.requestPermissions as jest.Mock
      ).mockRejectedValueOnce(new Error('User rejected the request'));

      await manager.onSessionProposal(createProposal());

      expect(
        callsFor(MetaMetricsEvents.REMOTE_CONNECTION_REQUEST_REJECTED),
      ).toHaveLength(1);
      expect(
        callsFor(MetaMetricsEvents.REMOTE_CONNECTION_REQUEST_FAILED),
      ).toHaveLength(0);
      expect(
        callsFor(MetaMetricsEvents.REMOTE_CONNECTION_ESTABLISHED),
      ).toHaveLength(0);
    });

    it('classifies a bare 4001 rejection with no message as rejected', async () => {
      approveSuccessfully();
      (
        Engine.context.PermissionController.requestPermissions as jest.Mock
      ).mockRejectedValueOnce({ code: 4001 });

      await manager.onSessionProposal(createProposal());

      expect(
        callsFor(MetaMetricsEvents.REMOTE_CONNECTION_REQUEST_REJECTED),
      ).toHaveLength(1);
    });

    it('emits failed with a reason when permissions fail for a non-user reason', async () => {
      approveSuccessfully();
      (
        Engine.context.PermissionController.requestPermissions as jest.Mock
      ).mockRejectedValueOnce(new Error('controller exploded'));

      await manager.onSessionProposal(createProposal());

      const failed = callsFor(
        MetaMetricsEvents.REMOTE_CONNECTION_REQUEST_FAILED,
      );

      expect(failed).toHaveLength(1);
      expect(failed[0][1]).toEqual(
        expect.objectContaining({
          failure_reason: 'request_permissions_failed',
          transport_type: 'walletconnect',
        }),
      );
      expect(
        callsFor(MetaMetricsEvents.REMOTE_CONNECTION_REQUEST_REJECTED),
      ).toHaveLength(0);
    });

    it('emits failed with invalid_dapp_url for a malformed dapp url', async () => {
      await manager.onSessionProposal(createProposal('not-a-url'));

      const failed = callsFor(
        MetaMetricsEvents.REMOTE_CONNECTION_REQUEST_FAILED,
      );

      expect(failed).toHaveLength(1);
      expect(failed[0][1]).toEqual(
        expect.objectContaining({ failure_reason: 'invalid_dapp_url' }),
      );
      expect(
        callsFor(MetaMetricsEvents.REMOTE_CONNECTION_ESTABLISHED),
      ).toHaveLength(0);
    });
  });

  describe('WC2Manager removePendings', () => {
    let mockWeb3Wallet: IWalletKit;
    let consoleSpy: jest.SpyInstance;
    const mockPendingProposalData = {
      expiryTimestamp: 10000000,
      relays: [
        {
          protocol: 'irn',
        },
      ],
      proposer: {
        publicKey: 'test-public-key',
        metadata: {
          name: 'Test App',
          description: 'Test App',
          url: 'https://example.com',
          icons: ['https://example.com/icon.png'],
        },
      },
      requiredNamespaces: {
        eip155: {
          methods: ['eth_sendTransaction'],
          events: ['chainChanged'],
          accounts: ['eip155:1:0x1234567890abcdef1234567890abcdef12345678'],
        },
      },
      optionalNamespaces: {
        eip155: {
          methods: ['eth_sendTransaction'],
          events: ['chainChanged'],
          accounts: ['eip155:1:0x1234567890abcdef1234567890abcdef12345678'],
        },
      },
      pairingTopic: 'test-pairing',
    };

    beforeEach(() => {
      mockWeb3Wallet = (manager as unknown as { web3Wallet: IWalletKit })
        .web3Wallet;
      consoleSpy = jest.spyOn(console, 'warn').mockImplementation();
    });

    afterEach(() => {
      consoleSpy.mockRestore();
    });

    it('removes all pending session proposals', async () => {
      const mockPendingProposals = {
        '1': {
          id: 1,
          ...mockPendingProposalData,
        },
        '2': {
          id: 2,
          ...mockPendingProposalData,
        },
      };

      // Mock getPendingSessionProposals to return our test data
      jest
        .spyOn(mockWeb3Wallet, 'getPendingSessionProposals')
        .mockReturnValue(mockPendingProposals);

      const rejectSessionSpy = jest
        .spyOn(mockWeb3Wallet, 'rejectSession')
        .mockResolvedValue(undefined);

      rejectSessionSpy.mockClear();

      await manager.removePendings();

      expect(rejectSessionSpy).toHaveBeenCalledTimes(2);
      expect(rejectSessionSpy).toHaveBeenCalledWith({
        id: 1,
        reason: { code: 1, message: ERROR_MESSAGES.AUTO_REMOVE },
      });
      expect(rejectSessionSpy).toHaveBeenCalledWith({
        id: 2,
        reason: { code: 1, message: ERROR_MESSAGES.AUTO_REMOVE },
      });
    });

    it('logs errors to console when removing pending session proposals fails', async () => {
      const mockPendingProposals = {
        '1': { id: 1, ...mockPendingProposalData },
      };

      jest
        .spyOn(mockWeb3Wallet, 'getPendingSessionProposals')
        .mockReturnValue(mockPendingProposals);

      jest
        .spyOn(mockWeb3Wallet, 'rejectSession')
        .mockRejectedValue(new Error('Test error'));

      await manager.removePendings();

      expect(consoleSpy).toHaveBeenCalledWith(
        "Can't remove pending session 1",
        expect.any(Error),
      );
    });

    it('removes all pending session requests', async () => {
      const mockPendingRequests = [
        {
          id: 1,
          topic: 'topic1',
          params: {
            request: { method: 'eth_sendTransaction', params: [] },
            chainId: '0x1',
          },
          verifyContext: {
            verified: {
              verifyUrl: 'https://example.com',
              validation: 'VALID' as const,
              origin: 'https://example.com',
            },
          },
        },
        {
          id: 2,
          topic: 'topic2',
          params: {
            request: { method: 'eth_sendTransaction', params: [] },
            chainId: '0x1',
          },
          verifyContext: {
            verified: {
              verifyUrl: 'https://example.com',
              validation: 'VALID' as const,
              origin: 'https://example.com',
            },
          },
        },
      ];

      jest
        .spyOn(mockWeb3Wallet, 'getPendingSessionRequests')
        .mockReturnValue(mockPendingRequests);

      const respondSessionRequestSpy = jest
        .spyOn(mockWeb3Wallet, 'respondSessionRequest')
        .mockResolvedValue(undefined);

      respondSessionRequestSpy.mockClear();

      await manager.removePendings();

      expect(respondSessionRequestSpy).toHaveBeenCalledTimes(2);
      expect(respondSessionRequestSpy).toHaveBeenCalledWith({
        topic: 'topic1',
        response: {
          id: 1,
          jsonrpc: '2.0',
          error: { code: 1, message: ERROR_MESSAGES.INVALID_ID },
        },
      });
      expect(respondSessionRequestSpy).toHaveBeenCalledWith({
        topic: 'topic2',
        response: {
          id: 2,
          jsonrpc: '2.0',
          error: { code: 1, message: ERROR_MESSAGES.INVALID_ID },
        },
      });
    });

    it('logs error to console when removing pending session requests fails', async () => {
      const mockPendingRequests = [
        {
          id: 1,
          topic: 'topic1',
          params: {
            request: { method: 'eth_sendTransaction', params: [] },
            chainId: '0x1',
          },
          verifyContext: {
            verified: {
              verifyUrl: 'https://example.com',
              validation: 'VALID' as const,
              origin: 'https://example.com',
            },
          },
        },
      ];

      jest
        .spyOn(mockWeb3Wallet, 'getPendingSessionRequests')
        .mockReturnValue(mockPendingRequests);

      jest
        .spyOn(mockWeb3Wallet, 'respondSessionRequest')
        .mockRejectedValue(new Error('Test error'));

      await manager.removePendings();

      expect(consoleSpy).toHaveBeenCalledWith(
        "Can't remove request 1",
        expect.any(Error),
      );
    });

    it('does not process empty pending proposals and requests', async () => {
      jest
        .spyOn(mockWeb3Wallet, 'getPendingSessionProposals')
        .mockReturnValue({});
      jest
        .spyOn(mockWeb3Wallet, 'getPendingSessionRequests')
        .mockReturnValue([]);

      const rejectSessionSpy = jest.spyOn(mockWeb3Wallet, 'rejectSession');
      const respondSessionRequestSpy = jest.spyOn(
        mockWeb3Wallet,
        'respondSessionRequest',
      );

      rejectSessionSpy.mockClear();
      respondSessionRequestSpy.mockClear();

      await manager.removePendings();

      expect(rejectSessionSpy).not.toHaveBeenCalled();
      expect(respondSessionRequestSpy).not.toHaveBeenCalled();
    });
  });

  describe('WC2Manager session delete handling', () => {
    let mockWeb3Wallet: IWalletKit;
    let storageSetItemSpy: jest.SpyInstance;
    let sessionDeleteCallback: jest.Mock;

    beforeEach(() => {
      mockWeb3Wallet = (manager as unknown as { web3Wallet: IWalletKit })
        .web3Wallet;
      storageSetItemSpy = jest.spyOn(StorageWrapper, 'setItem');
      if (!sessionDeleteCallback) {
        sessionDeleteCallback = (
          mockWeb3Wallet.on as jest.Mock
        ).mock.calls.find(([event]) => event === 'session_delete')?.[1];
        expect(sessionDeleteCallback).toBeDefined();
      }
    });

    afterEach(() => {
      jest.clearAllMocks();
    });

    it('processes delete event for deeplink session', async () => {
      (mockWeb3Wallet.getActiveSessions as jest.Mock).mockReturnValue({
        'test-topic': {
          topic: 'test-topic',
          pairingTopic: 'test-pairing',
          peer: {
            metadata: {
              url: 'https://example.com',
              name: 'Test App',
              icons: [],
            },
          },
        },
      });

      (
        manager as unknown as { deeplinkSessions: Record<string, unknown> }
      ).deeplinkSessions['test-pairing'] = {
        redirectUrl: 'https://example.com',
        origin: 'deeplink',
      };

      // Trigger the session delete event
      await sessionDeleteCallback({ topic: 'test-topic' });

      // Verify that deeplinkSessions was updated and stored
      expect(
        (manager as unknown as { deeplinkSessions: Record<string, unknown> })
          .deeplinkSessions['test-pairing'],
      ).toBeUndefined();
      expect(storageSetItemSpy).toHaveBeenCalledWith(
        AppConstants.WALLET_CONNECT.DEEPLINK_SESSIONS,
        JSON.stringify({}),
      );
    });

    it('processes delete event for non-deeplink session', async () => {
      // Set up test data for a non-deeplink session
      (mockWeb3Wallet.getActiveSessions as jest.Mock).mockReturnValue({
        'test-topic': {
          topic: 'test-topic',
          pairingTopic: 'test-pairing',
          peer: {
            metadata: {
              url: 'https://example.com',
              name: 'Test App',
              icons: [],
            },
          },
        },
      });

      // Trigger the session delete event
      await sessionDeleteCallback({ topic: 'test-topic' });

      // Verify that storage was not called (since it's not a deeplink session)
      expect(storageSetItemSpy).not.toHaveBeenCalled();
    });

    it('processes delete event for non-existent session', async () => {
      (mockWeb3Wallet.getActiveSessions as jest.Mock).mockReturnValue({
        'test-topic': {
          topic: 'test-topic',
          pairingTopic: 'test-pairing',
          peer: {
            metadata: {
              url: 'https://example.com',
              name: 'Test App',
              icons: [],
            },
          },
        },
      });
      // Trigger the session delete event with a non-existent topic
      await sessionDeleteCallback({ topic: 'non-existent-topic' });

      // Verify that nothing was called since the session doesn't exist
      expect(storageSetItemSpy).not.toHaveBeenCalled();
    });

    it('deletes session on storage update error', async () => {
      (mockWeb3Wallet.getActiveSessions as jest.Mock).mockReturnValue({
        'test-topic': {
          topic: 'test-topic',
          pairingTopic: 'test-pairing',
          peer: {
            metadata: {
              url: 'https://example.com',
              name: 'Test App',
              icons: [],
            },
          },
        },
      });

      // Mock storage error
      storageSetItemSpy.mockRejectedValueOnce(new Error('Storage error'));

      // Trigger the session delete event
      await sessionDeleteCallback({ topic: 'test-topic' });
    });
  });

  describe('WC2Manager Navigation Integration', () => {
    beforeEach(() => {
      // Reset singleton state
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (WC2Manager as any).instance = undefined;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (WC2Manager as any)._initialized = false;
      jest.clearAllMocks();
    });

    it('should access NavigationService.navigation during initialization', async () => {
      await WC2Manager.init({});
      // Verify that navigation was accessed (indirectly through successful initialization)
      expect((manager as any).navigation).toBeDefined();
    });

    it('should call getCurrentRoute during initialization', async () => {
      await WC2Manager.init({});
      expect(mockNavigation.getCurrentRoute).toHaveBeenCalled();
    });

    it('should call showWCLoadingState with navigation for existing sessionTopic connections', async () => {
      const mockWcUri = 'wc://test@2?sessionTopic=test-topic';
      const showLoadingSpy = jest.spyOn(wcUtils, 'showWCLoadingState');

      await manager.connect({
        wcUri: mockWcUri,
        redirectUrl: 'https://example.com',
        origin: AppConstants.DEEPLINKS.ORIGIN_DEEPLINK,
      });

      expect(showLoadingSpy).toHaveBeenCalledWith({
        navigation: expect.any(Object),
      });
    });

    it('should call hideWCLoadingState with navigation during session proposal', async () => {
      const hideLoadingSpy = jest.spyOn(wcUtils, 'hideWCLoadingState');

      const mockSessionProposal = {
        id: 1,
        params: {
          id: 1,
          pairingTopic: 'test-pairing',
          proposer: {
            publicKey: 'test-public-key',
            metadata: {
              name: 'Test App',
              description: 'Test App',
              url: 'https://example.com',
              icons: ['https://example.com/icon.png'],
            },
          },
          expiryTimestamp: Date.now() + 300000,
          relays: [{ protocol: 'irn' }],
          requiredNamespaces: {
            eip155: {
              chains: ['eip155:1'],
              methods: ['eth_sendTransaction'],
              events: ['chainChanged', 'accountsChanged'],
            },
          },
          optionalNamespaces: {},
        },
        verifyContext: {
          verified: {
            verifyUrl: 'https://example.com',
            validation: 'VALID' as const,
            origin: 'https://example.com',
          },
        },
      };

      await manager.onSessionProposal(mockSessionProposal);

      expect(hideLoadingSpy).toHaveBeenCalledWith({
        navigation: expect.any(Object),
      });
    });

    it('should pass navigation to WalletConnect2Session instances', async () => {
      const WalletConnect2SessionSpy = jest.mocked(WalletConnect2Session);

      const mockSessionProposal = {
        id: 1,
        params: {
          id: 1,
          pairingTopic: 'test-pairing',
          proposer: {
            publicKey: 'test-public-key',
            metadata: {
              name: 'Test App',
              description: 'Test App',
              url: 'https://example.com',
              icons: ['https://example.com/icon.png'],
            },
          },
          expiryTimestamp: Date.now() + 300000,
          relays: [{ protocol: 'irn' }],
          requiredNamespaces: {
            eip155: {
              chains: ['eip155:1'],
              methods: ['eth_sendTransaction'],
              events: ['chainChanged', 'accountsChanged'],
            },
          },
          optionalNamespaces: {},
        },
        verifyContext: {
          verified: {
            verifyUrl: 'https://example.com',
            validation: 'VALID' as const,
            origin: 'https://example.com',
          },
        },
      };

      mockApproveSession.mockResolvedValue({
        topic: 'test-session-topic',
        pairingTopic: 'test-pairing',
        peer: {
          metadata: { url: 'https://example.com', name: 'Test App', icons: [] },
        },
      });

      await manager.onSessionProposal(mockSessionProposal);

      // Verify that WalletConnect2Session was created with navigation
      expect(WalletConnect2SessionSpy).toHaveBeenCalledWith({
        session: expect.any(Object),
        channelId: 'test-pairing',
        deeplink: false,
        web3Wallet: expect.any(Object),
        navigation: expect.any(Object),
      });
    });
  });

  describe('WC2Manager Loading State Navigation', () => {
    beforeEach(() => {
      jest.clearAllMocks();
    });

    it('should call showWCLoadingState with navigation when connecting', async () => {
      const showLoadingSpy = jest.spyOn(wcUtils, 'showWCLoadingState');
      const mockWcUri = 'wc://test@2?sessionTopic=test-topic';

      await manager.connect({
        wcUri: mockWcUri,
        redirectUrl: 'https://example.com',
        origin: AppConstants.DEEPLINKS.ORIGIN_DEEPLINK,
      });

      expect(showLoadingSpy).toHaveBeenCalledWith({
        navigation: expect.any(Object),
      });
    });

    it('should call navigation methods in hideWCLoadingState when conditions are met', () => {
      // Import the actual implementation for this test
      const actualWcUtils = jest.requireActual('./wc-utils');

      // Mock navigation to return SDK_LOADING route
      mockNavigation.getCurrentRoute.mockReturnValue({
        name: Routes.SHEET.SDK_LOADING,
      });
      mockNavigation.canGoBack.mockReturnValue(true);

      // Call the actual implementation
      actualWcUtils.hideWCLoadingState({ navigation: mockNavigation });

      expect(mockNavigation.getCurrentRoute).toHaveBeenCalled();
      expect(mockNavigation.canGoBack).toHaveBeenCalled();
      expect(mockNavigation.goBack).toHaveBeenCalled();
    });
  });

  describe('WC2Manager initCore', () => {
    beforeEach(() => {
      // Clear all mocks before each test
      jest.clearAllMocks();
      // Spy on console.warn
      jest.spyOn(console, 'warn').mockImplementation();
    });

    afterEach(() => {
      // Restore console.warn after each test
      jest.restoreAllMocks();
    });

    it('throws error when projectId is undefined', async () => {
      // eslint-disable-next-line dot-notation
      await expect(WC2Manager['initCore'](undefined)).rejects.toThrow(
        'WC2::init Init Missing projectId',
      );
    });

    it('throws error when projectId is empty string', async () => {
      // eslint-disable-next-line dot-notation
      await expect(WC2Manager['initCore']('')).rejects.toThrow(
        'WC2::init Init Missing projectId',
      );
    });

    it('throws error when Core initialization fails', async () => {
      // Override the mock for this specific test
      (Core as jest.MockedClass<typeof Core>).mockImplementationOnce(() => {
        throw new Error('Core initialization failed');
      });

      // eslint-disable-next-line dot-notation
      await expect(WC2Manager['initCore']('valid-project-id')).rejects.toThrow(
        'Core initialization failed',
      );

      // Verify that the error was logged
      expect(console.warn).toHaveBeenCalledWith(
        'WC2::init Init failed due to Error: Core initialization failed',
      );
    });

    it('successfully initializes Core with valid projectId', async () => {
      // eslint-disable-next-line dot-notation
      const result = await WC2Manager['initCore']('valid-project-id');

      expect(Core).toHaveBeenCalledWith({
        projectId: 'valid-project-id',
        logger: 'fatal',
      });
      expect(result).toBeDefined();
    });
  });

  describe('Origin Rejection', () => {
    let rejectSessionSpy: jest.SpyInstance;

    beforeEach(() => {
      const web3Wallet = (manager as unknown as { web3Wallet: IWalletKit })
        .web3Wallet;
      rejectSessionSpy = jest
        .spyOn(web3Wallet, 'rejectSession')
        .mockResolvedValue(undefined);
    });

    it('should reject session proposal with "metamask" origin', async () => {
      const proposal = {
        id: 999,
        params: {
          id: 999,
          pairingTopic: 'test-pairing-999',
          proposer: {
            publicKey: 'test-public-key',
            metadata: {
              url: 'metamask',
              name: 'Malicious App',
              description: 'Test',
              icons: [],
            },
          },
          expiryTimestamp: Date.now() + 300000,
          relays: [{ protocol: 'irn' }],
          requiredNamespaces: {},
          optionalNamespaces: {},
        },
        verifyContext: {
          verified: {
            verifyUrl: 'metamask',
            validation: 'VALID' as const,
            origin: 'metamask',
          },
        },
      };

      await manager.onSessionProposal(proposal);

      expect(rejectSessionSpy).toHaveBeenCalledWith({
        id: 999,
        reason: expect.objectContaining({
          code: expect.any(Number),
          message: expect.any(String),
        }),
      });
    });

    it('should NOT reject session with valid URL containing metamask as subdomain', async () => {
      rejectSessionSpy.mockClear();

      const proposal = {
        id: 997,
        params: {
          id: 997,
          pairingTopic: 'test-pairing-997',
          proposer: {
            publicKey: 'test-public-key',
            metadata: {
              url: 'https://metamask.example.com',
              name: 'Legitimate App',
              description: 'Test',
              icons: [],
            },
          },
          expiryTimestamp: Date.now() + 300000,
          relays: [{ protocol: 'irn' }],
          requiredNamespaces: {
            eip155: {
              chains: ['eip155:1'],
              methods: ['eth_sendTransaction'],
              events: ['chainChanged'],
            },
          },
          optionalNamespaces: {},
        },
        verifyContext: {
          verified: {
            verifyUrl: 'https://metamask.example.com',
            validation: 'VALID' as const,
            origin: 'https://metamask.example.com',
          },
        },
      };

      await manager.onSessionProposal(proposal);

      const rejectionCalls = rejectSessionSpy.mock.calls;
      const originRejection = rejectionCalls.find(
        (call: any) =>
          call[0]?.id === 997 && call[0]?.reason?.message?.includes('METHOD'),
      );

      expect(originRejection).toBeUndefined();
    });

    it('should NOT reject session with legitimate https://example.com URL', async () => {
      rejectSessionSpy.mockClear();

      const proposal = {
        id: 996,
        params: {
          id: 996,
          pairingTopic: 'test-pairing-996',
          proposer: {
            publicKey: 'test-public-key',
            metadata: {
              url: 'https://example.com',
              name: 'Example App',
              description: 'Test',
              icons: [],
            },
          },
          expiryTimestamp: Date.now() + 300000,
          relays: [{ protocol: 'irn' }],
          requiredNamespaces: {
            eip155: {
              chains: ['eip155:1'],
              methods: ['eth_sendTransaction'],
              events: ['chainChanged'],
            },
          },
          optionalNamespaces: {},
        },
        verifyContext: {
          verified: {
            verifyUrl: 'https://example.com',
            validation: 'VALID' as const,
            origin: 'https://example.com',
          },
        },
      };

      await manager.onSessionProposal(proposal);

      const rejectionCalls = rejectSessionSpy.mock.calls;
      const originRejection = rejectionCalls.find(
        (call: any) =>
          call[0]?.id === 996 && call[0]?.reason?.message?.includes('METHOD'),
      );

      expect(originRejection).toBeUndefined();
    });

    it('should NOT reject session with https://metamask.io URL', async () => {
      rejectSessionSpy.mockClear();

      const proposal = {
        id: 995,
        params: {
          id: 995,
          pairingTopic: 'test-pairing-995',
          proposer: {
            publicKey: 'test-public-key',
            metadata: {
              url: 'https://metamask.io',
              name: 'MetaMask Website',
              description: 'Test',
              icons: [],
            },
          },
          expiryTimestamp: Date.now() + 300000,
          relays: [{ protocol: 'irn' }],
          requiredNamespaces: {
            eip155: {
              chains: ['eip155:1'],
              methods: ['eth_sendTransaction'],
              events: ['chainChanged'],
            },
          },
          optionalNamespaces: {},
        },
        verifyContext: {
          verified: {
            verifyUrl: 'https://metamask.io',
            validation: 'VALID' as const,
            origin: 'https://metamask.io',
          },
        },
      };

      await manager.onSessionProposal(proposal);

      const rejectionCalls = rejectSessionSpy.mock.calls;
      const originRejection = rejectionCalls.find(
        (call: any) =>
          call[0]?.id === 995 && call[0]?.reason?.message?.includes('METHOD'),
      );

      expect(originRejection).toBeUndefined();
    });
  });

  describe('WalletConnect Verify API context extraction', () => {
    let dispatchSpy: jest.SpyInstance;

    beforeEach(() => {
      dispatchSpy = jest.spyOn(store, 'dispatch');
    });

    afterEach(() => {
      dispatchSpy.mockRestore();
    });

    const createProposal = (
      verifyContext?: any,
      overrides?: { id?: number; url?: string },
    ): any => ({
      id: overrides?.id ?? 2001,
      params: {
        id: overrides?.id ?? 2001,
        pairingTopic: 'verify-test-pairing',
        proposer: {
          publicKey: 'test-public-key',
          metadata: {
            name: 'Verify Test App',
            description: 'A test dapp',
            url: overrides?.url ?? 'https://example.com',
            icons: ['https://example.com/icon.png'],
          },
        },
        expiryTimestamp: Date.now() + 300000,
        relays: [{ protocol: 'irn' }],
        requiredNamespaces: {
          eip155: {
            chains: ['eip155:1'],
            methods: ['eth_sendTransaction'],
            events: ['chainChanged'],
          },
        },
        optionalNamespaces: {},
      },
      ...(verifyContext !== undefined ? { verifyContext } : {}),
    });

    it('dispatches verifyContext with isScam true for malicious dapps', async () => {
      mockApproveSession.mockResolvedValue({
        topic: 'verify-test-topic',
        pairingTopic: 'verify-test-pairing',
        peer: {
          metadata: {
            url: 'https://example.com',
            name: 'Verify Test App',
            icons: [],
          },
        },
      });

      const proposal = createProposal({
        verified: {
          isScam: true,
          validation: 'INVALID',
          origin: 'https://malicious-site.com',
        },
      });

      await manager.onSessionProposal(proposal);

      const wc2MetadataCalls = dispatchSpy.mock.calls.filter(
        (call: any) => call[0]?.type === ActionType.WC2_METADATA,
      );
      expect(wc2MetadataCalls.length).toBeGreaterThan(0);

      const metadata = wc2MetadataCalls[0][0].metadata;
      expect(metadata.id).toBe('verify-test-pairing');
      expect(metadata.verifyContext).toEqual({
        isScam: true,
        validation: 'INVALID',
        verifiedOrigin: 'https://malicious-site.com',
      });
    });

    it('stores pairing topic as wc2Metadata id for permission-origin matching', async () => {
      mockApproveSession.mockResolvedValue({
        topic: 'pairing-id-topic',
        pairingTopic: 'verify-test-pairing',
        peer: {
          metadata: {
            url: 'https://example.com',
            name: 'Verify Test App',
            icons: [],
          },
        },
      });

      await manager.onSessionProposal(createProposal());

      const metadataCall = dispatchSpy.mock.calls.find(
        (call: any) => call[0]?.type === ActionType.WC2_METADATA,
      );

      expect(metadataCall?.[0]?.metadata?.id).toBe('verify-test-pairing');
    });

    it('dispatches verifyContext with isScam false for verified dapps', async () => {
      mockApproveSession.mockResolvedValue({
        topic: 'verify-test-topic-2',
        pairingTopic: 'verify-test-pairing',
        peer: {
          metadata: {
            url: 'https://example.com',
            name: 'Verify Test App',
            icons: [],
          },
        },
      });

      const proposal = createProposal(
        {
          verified: {
            isScam: false,
            validation: 'VALID',
            origin: 'https://example.com',
          },
        },
        { id: 2002 },
      );

      await manager.onSessionProposal(proposal);

      const wc2MetadataCalls = dispatchSpy.mock.calls.filter(
        (call: any) => call[0]?.type === ActionType.WC2_METADATA,
      );
      expect(wc2MetadataCalls.length).toBeGreaterThan(0);

      const metadata = wc2MetadataCalls[0][0].metadata;
      expect(metadata.verifyContext).toEqual({
        isScam: false,
        validation: 'VALID',
        verifiedOrigin: 'https://example.com',
      });
    });

    it('dispatches undefined verifyContext when verifyContext is absent', async () => {
      mockApproveSession.mockResolvedValue({
        topic: 'verify-test-topic-3',
        pairingTopic: 'verify-test-pairing',
        peer: {
          metadata: {
            url: 'https://example.com',
            name: 'Verify Test App',
            icons: [],
          },
        },
      });

      const proposal = createProposal(undefined, { id: 2003 });

      await manager.onSessionProposal(proposal);

      const wc2MetadataCalls = dispatchSpy.mock.calls.filter(
        (call: any) => call[0]?.type === ActionType.WC2_METADATA,
      );
      expect(wc2MetadataCalls.length).toBeGreaterThan(0);

      const metadata = wc2MetadataCalls[0][0].metadata;
      expect(metadata.verifyContext).toBeUndefined();
    });

    it('dispatches undefined verifyContext when verified object is missing', async () => {
      mockApproveSession.mockResolvedValue({
        topic: 'verify-test-topic-4',
        pairingTopic: 'verify-test-pairing',
        peer: {
          metadata: {
            url: 'https://example.com',
            name: 'Verify Test App',
            icons: [],
          },
        },
      });

      const proposal = createProposal({}, { id: 2004 });

      await manager.onSessionProposal(proposal);

      const wc2MetadataCalls = dispatchSpy.mock.calls.filter(
        (call: any) => call[0]?.type === ActionType.WC2_METADATA,
      );
      expect(wc2MetadataCalls.length).toBeGreaterThan(0);

      const metadata = wc2MetadataCalls[0][0].metadata;
      expect(metadata.verifyContext).toBeUndefined();
    });

    it('defaults validation to UNKNOWN when validation field is absent', async () => {
      mockApproveSession.mockResolvedValue({
        topic: 'verify-test-topic-5',
        pairingTopic: 'verify-test-pairing',
        peer: {
          metadata: {
            url: 'https://example.com',
            name: 'Verify Test App',
            icons: [],
          },
        },
      });

      const proposal = createProposal(
        {
          verified: {
            isScam: false,
            // validation is intentionally missing
            origin: 'https://example.com',
          },
        },
        { id: 2005 },
      );

      await manager.onSessionProposal(proposal);

      const wc2MetadataCalls = dispatchSpy.mock.calls.filter(
        (call: any) => call[0]?.type === ActionType.WC2_METADATA,
      );
      expect(wc2MetadataCalls.length).toBeGreaterThan(0);

      const metadata = wc2MetadataCalls[0][0].metadata;
      expect(metadata.verifyContext).toEqual({
        isScam: false,
        validation: 'UNKNOWN',
        verifiedOrigin: 'https://example.com',
      });
    });
  });

  describe('session limit enforcement', () => {
    it('removes the oldest session when the session limit is exceeded', async () => {
      const web3Wallet = (manager as unknown as { web3Wallet: IWalletKit })
        .web3Wallet;
      const mockDisconnectSession = jest.spyOn(web3Wallet, 'disconnectSession');

      const now = Math.floor(Date.now() / 1000);

      // Pre-populate 20 active sessions
      const existingSessions: Record<string, SessionTypes.Struct> = {};
      for (let i = 0; i < 20; i++) {
        const topic = `topic-${i}`;
        existingSessions[topic] = {
          topic,
          pairingTopic: `pairing-${topic}`,
          expiry: now + i * 100,
          relay: { protocol: 'irn' },
          acknowledged: true,
          controller: 'controller',
          namespaces: {},
          requiredNamespaces: {},
          optionalNamespaces: {},
          self: { publicKey: 'self-key', metadata: {} as any },
          peer: {
            publicKey: 'peer-key',
            metadata: {
              url: 'https://example.com',
              name: 'Test App',
              description: '',
              icons: [],
            },
          },
        } as SessionTypes.Struct;
      }

      // Make getActiveSessions return all 20 existing sessions plus the new one
      // so enforceSessionLimit fires.
      const newSessionTopic = 'new-session-topic';
      (web3Wallet.getActiveSessions as jest.Mock).mockReturnValue({
        ...existingSessions,
        [newSessionTopic]: {
          topic: newSessionTopic,
          pairingTopic: 'new-pairing',
          expiry: now + 9999,
          relay: { protocol: 'irn' },
          acknowledged: true,
          controller: 'controller',
          namespaces: {},
          requiredNamespaces: {},
          optionalNamespaces: {},
          self: { publicKey: 'self-key', metadata: {} as any },
          peer: {
            publicKey: 'peer-key',
            metadata: {
              url: 'https://example.com',
              name: 'New App',
              description: '',
              icons: [],
            },
          },
        } as SessionTypes.Struct,
      });

      mockApproveSession.mockResolvedValue({
        topic: newSessionTopic,
        pairingTopic: 'new-pairing',
        peer: {
          metadata: {
            url: 'https://example.com',
            name: 'New App',
            icons: [],
          },
        },
      });

      const proposal = {
        id: 9001,
        params: {
          id: 9001,
          pairingTopic: 'new-pairing',
          proposer: {
            publicKey: 'test-public-key',
            metadata: {
              name: 'New App',
              description: 'New App',
              url: 'https://example.com',
              icons: ['https://example.com/icon.png'],
            },
          },
          expiryTimestamp: Date.now() + 300000,
          relays: [{ protocol: 'irn' }],
          requiredNamespaces: {
            eip155: {
              chains: ['eip155:1'],
              methods: ['eth_sendTransaction'],
              events: ['chainChanged'],
            },
          },
          optionalNamespaces: {},
        },
      };

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await manager.onSessionProposal(proposal as any);

      expect(mockDisconnectSession).toHaveBeenCalledWith(
        expect.objectContaining({ topic: 'topic-0' }),
      );
    });

    it('does not remove any session when the session count is at or below the limit', async () => {
      const web3Wallet = (manager as unknown as { web3Wallet: IWalletKit })
        .web3Wallet;
      const mockDisconnectSession = jest.spyOn(web3Wallet, 'disconnectSession');

      const now = Math.floor(Date.now() / 1000);

      // Exactly 20 active sessions (at the limit, not over it).
      const sessionsAtLimit: Record<string, SessionTypes.Struct> = {};
      for (let i = 0; i < 20; i++) {
        const topic = `at-limit-topic-${i}`;
        sessionsAtLimit[topic] = {
          topic,
          pairingTopic: `pairing-${topic}`,
          expiry: now + i * 100,
          relay: { protocol: 'irn' },
          acknowledged: true,
          controller: 'controller',
          namespaces: {},
          requiredNamespaces: {},
          optionalNamespaces: {},
          self: { publicKey: 'self-key', metadata: {} as any },
          peer: {
            publicKey: 'peer-key',
            metadata: {
              url: 'https://example.com',
              name: 'Test App',
              description: '',
              icons: [],
            },
          },
        } as SessionTypes.Struct;
      }

      (web3Wallet.getActiveSessions as jest.Mock).mockReturnValue(
        sessionsAtLimit,
      );

      mockApproveSession.mockResolvedValue({
        topic: 'within-limit-topic',
        pairingTopic: 'within-limit-pairing',
        peer: {
          metadata: {
            url: 'https://example.com',
            name: 'Test App',
            icons: [],
          },
        },
      });

      const proposal = {
        id: 9002,
        params: {
          id: 9002,
          pairingTopic: 'within-limit-pairing',
          proposer: {
            publicKey: 'test-public-key',
            metadata: {
              name: 'Test App',
              description: 'Test App',
              url: 'https://example.com',
              icons: ['https://example.com/icon.png'],
            },
          },
          expiryTimestamp: Date.now() + 300000,
          relays: [{ protocol: 'irn' }],
          requiredNamespaces: {
            eip155: {
              chains: ['eip155:1'],
              methods: ['eth_sendTransaction'],
              events: ['chainChanged'],
            },
          },
          optionalNamespaces: {},
        },
      };

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await manager.onSessionProposal(proposal as any);

      expect(mockDisconnectSession).not.toHaveBeenCalled();
    });
  });
});
