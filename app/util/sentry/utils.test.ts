/* eslint-disable dot-notation */
import { shouldIgnoreSpan } from '@sentry/core';
import {
  Scope,
  captureFeedback,
  getClient,
  getGlobalScope,
  init as sentryInit,
  reactNativeTracingIntegration,
  reactNavigationIntegration,
  setTag as sentrySetTag,
  spotlightIntegration,
} from '@sentry/react-native';
import {
  deriveSentryEnvironment,
  excludeExpectedErrors,
  excludeEvents,
  captureSentryFeedback,
  maskObject,
  sentryStateMask,
  AllProperties,
  rewriteReport,
  rewriteBreadcrumb,
  setEASUpdateContext,
  isSentryEnabled,
  getNavIntegration,
  setupSentry,
  EXPECTED_USER_STORAGE_404_IGNORE_SPANS,
} from './utils';
import { DeepPartial } from '../test/renderWithProvider';
import { RootState } from '../../reducers';
import { NetworkStatus } from '@metamask/network-controller';
import { EthScope } from '@metamask/keyring-api';
import { TraceName, flushBufferedTraces, hasMetricsConsent } from '../trace';
import { beginNavigationInitializationAppStart } from './navigationInitializationAppStart';
import { resetOutgoingRequestAnnotationForTesting } from './outgoingRequestContext';
import { store } from '../../store';
import extractEthJsErrorMessage from '../extractEthJsErrorMessage';
import { Performance } from '../../core/Performance';
import Device from '../device';
import { Platform } from 'react-native';
import { getTraceTags } from './tags';
import { AvatarAccountType } from '../../component-library/components/Avatars/Avatar';
import { OTA_VERSION } from '../../constants/ota';
import { flushStartupStageSpans } from '../../core/Performance/startupStageSpans';
import type { Json } from '@metamask/utils';
import { getInvalidMockedFeatureFlag } from '../../selectors/featureFlagController/mocks';
const mockedCaptureFeedback = jest.mocked(captureFeedback);
const mockedGetClient = jest.mocked(getClient);
const mockedGetGlobalScope = jest.mocked(getGlobalScope);

jest.mock('../../store', () => ({
  store: {
    getState: jest.fn(),
  },
}));

jest.mock('../extractEthJsErrorMessage', () => ({
  __esModule: true,
  default: jest.fn((message) => message),
}));

jest.mock('../../core/Performance', () => ({
  Performance: {
    appLaunchTime: 1640995200000,
  },
}));

jest.mock('../../core/Performance/startupStageSpans', () => ({
  flushStartupStageSpans: jest.fn(),
}));

jest.mock('../device', () => ({
  __esModule: true,
  default: {
    isAndroid: jest.fn(() => true),
  },
}));

jest.mock('./tags', () => ({
  getTraceTags: jest.fn(() => ({ mockTag: 'mockValue' })),
}));

jest.mock('../trace', () => ({
  flushBufferedTraces: jest.fn().mockResolvedValue(undefined),
  hasMetricsConsent: jest.fn().mockResolvedValue(true),
  TraceName: {
    UIStartup: 'UIStartup',
    SwapQuoteFetch: 'Swap Quote Fetch',
  },
}));

jest.mock('./navigationInitializationAppStart', () => ({
  beginNavigationInitializationAppStart: jest.fn(),
}));

jest.mock('../../constants/ota', () => ({
  OTA_VERSION: 'v1',
}));

jest.mock('expo-updates', () => ({
  updateId: 'test-update-id-123',
  isEmbeddedLaunch: false,
  channel: 'production',
  runtimeVersion: '1.0.0',
  manifest: {
    metadata: {
      updateGroup: 'test-group-id',
    },
    extra: {
      expoClient: {
        owner: 'test-owner',
        slug: 'test-project',
      },
    },
  },
}));

// eslint-disable-next-line @typescript-eslint/no-require-imports, import-x/no-commonjs
const mockExpoUpdatesValues = require('expo-updates') as {
  updateId: string;
  isEmbeddedLaunch: boolean;
  channel: string;
  runtimeVersion: string;
  manifest: {
    metadata?: { updateGroup?: string };
    extra?: { expoClient?: { owner?: string; slug?: string } };
  };
};

describe('deriveSentryEnvironment', () => {
  it('returns flask-production for non-dev production environment and flask build type', async () => {
    const METAMASK_ENVIRONMENT = 'production';
    const METAMASK_BUILD_TYPE = 'flask';
    const isDev = false;

    const env = deriveSentryEnvironment(
      isDev,
      METAMASK_ENVIRONMENT,
      METAMASK_BUILD_TYPE,
    );
    expect(env).toBe('flask-production');
  });

  it('returns flask-dev for non-dev undefined environment and flask build type', async () => {
    const METAMASK_BUILD_TYPE = 'flask';
    const isDev = false;

    const env = deriveSentryEnvironment(isDev, undefined, METAMASK_BUILD_TYPE);
    expect(env).toBe(`flask-dev`);
  });

  it('returns flask-main for non-dev flask environment main build type', async () => {
    const METAMASK_BUILD_TYPE = 'flask';
    const METAMASK_ENVIRONMENT = 'main';
    const isDev = false;

    const env = deriveSentryEnvironment(
      isDev,
      METAMASK_ENVIRONMENT,
      METAMASK_BUILD_TYPE,
    );
    expect(env).toBe(`flask-main`);
  });

  it('returns dev for non-dev dev environment and undefined build type', async () => {
    const isDev = false;
    const METAMASK_ENVIRONMENT = 'dev';

    const env = deriveSentryEnvironment(isDev, METAMASK_ENVIRONMENT);
    expect(env).toBe('development');
  });

  it('returns development for non-dev with both undefined environment and build type', async () => {
    const isDev = false;

    const env = deriveSentryEnvironment(isDev);
    expect(env).toBe('development');
  });

  it('returns production for non-dev production environment and undefined  build type', async () => {
    const METAMASK_ENVIRONMENT = 'production';
    const isDev = false;

    const env = deriveSentryEnvironment(isDev, METAMASK_ENVIRONMENT, undefined);
    expect(env).toBe('production');
  });

  it('returns development for dev environment', async () => {
    const isDev = true;

    const env = deriveSentryEnvironment(isDev, '', '');
    expect(env).toBe('development');
  });

  it('returns development for dev environment regardless of environment and build type', async () => {
    const isDev = true;
    const METAMASK_ENVIRONMENT = 'production';
    const METAMASK_BUILD_TYPE = 'flask';

    const env = deriveSentryEnvironment(
      isDev,
      METAMASK_ENVIRONMENT,
      METAMASK_BUILD_TYPE,
    );
    expect(env).toBe('development');
  });

  it('returns main-rc for rc environment and main build type', async () => {
    const METAMASK_ENVIRONMENT = 'rc';
    const isDev = false;

    const env = deriveSentryEnvironment(isDev, METAMASK_ENVIRONMENT, 'main');
    expect(env).toBe('main-rc');
  });

  it('returns main-beta for beta environment and main build type', async () => {
    const METAMASK_ENVIRONMENT = 'beta';
    const isDev = false;

    const env = deriveSentryEnvironment(isDev, METAMASK_ENVIRONMENT, 'main');
    expect(env).toBe('main-beta');
  });
});

describe('isSentryEnabled', () => {
  beforeEach(() => {
    mockedGetClient.mockReset();
  });

  it('returns false when no Sentry client exists', () => {
    mockedGetClient.mockReturnValue(undefined);

    const result = isSentryEnabled();

    expect(result).toBe(false);
  });

  it('returns false when the Sentry client is explicitly disabled', () => {
    mockedGetClient.mockReturnValue({
      getOptions: () => ({ enabled: false }),
    } as ReturnType<typeof getClient>);

    const result = isSentryEnabled();

    expect(result).toBe(false);
  });

  it('returns true when the Sentry client uses the default enabled option', () => {
    mockedGetClient.mockReturnValue({
      getOptions: () => ({}),
    } as ReturnType<typeof getClient>);

    const result = isSentryEnabled();

    expect(result).toBe(true);
  });
});

describe('excludeExpectedErrors', () => {
  it.each([
    'MetaMask Pay: Fiat: Fiat order failed',
    'MetaMask Pay: Fiat: Fiat order cancelled',
    'MetaMask Pay: Fiat: Fiat order id_expired',
  ])('drops a terminal fiat order failure: %s', (value) => {
    expect(
      excludeExpectedErrors({ exception: { values: [{ value }] } }),
    ).toBeNull();
  });

  it('keeps a fiat order polling timeout', () => {
    const event = {
      exception: {
        values: [{ value: 'MetaMask Pay: Fiat: Fiat order polling timed out' }],
      },
    };
    expect(excludeExpectedErrors(event)).toBe(event);
  });

  it('keeps an unrelated error', () => {
    const event = { exception: { values: [{ value: 'Deposit failed' }] } };
    expect(excludeExpectedErrors(event)).toBe(event);
  });

  it('reads event.message when there is no exception value', () => {
    expect(excludeExpectedErrors({ message: 'Fiat order failed' })).toBeNull();
  });

  it('returns null for a null event', () => {
    expect(excludeExpectedErrors(null)).toBeNull();
  });
});

describe('excludeEvents', () => {
  const mockStore = jest.mocked(store);
  const mockDevice = jest.mocked(Device);
  const mockPerformance = jest.mocked(Performance);
  const mockGetTraceTags = jest.mocked(getTraceTags);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns performance event Route Change', async () => {
    const event = { transaction: 'Route Change' };
    const eventExcluded = excludeEvents(event);
    expect(eventExcluded).toBe(null);
  });

  it('returns performance event anything', async () => {
    const event = { transaction: 'Login' };
    const eventExcluded = excludeEvents(event);
    expect(eventExcluded).toBe(event);
  });

  it('drops the NavigationChildren wrapper transaction', async () => {
    const event = { transaction: 'NavigationChildren' };
    const eventExcluded = excludeEvents(event);
    expect(eventExcluded).toBeNull();
  });

  it('returns performance event null if empty', async () => {
    const eventExcluded = excludeEvents(null);
    expect(eventExcluded).toBe(null);
  });

  it('should handle UIStartup events on Android and set trace tags and format app launch time', () => {
    const mockState = { test: 'state' } as unknown as RootState;
    mockStore.getState.mockReturnValue(mockState);
    mockGetTraceTags.mockReturnValue({ tag1: 'value1' });
    mockDevice.isAndroid.mockReturnValue(true);
    mockPerformance.appLaunchTime = 1640995200123;

    const event = {
      transaction: TraceName.UIStartup,
      start_timestamp: 1,
    };

    const result = excludeEvents(event) as unknown as Record<string, unknown>;

    expect(result).toBeTruthy();
    expect(result.tags).toEqual({ tag1: 'value1' });
    expect(mockGetTraceTags).toHaveBeenCalledWith(mockState);
    expect(result.start_timestamp).toBe(1640995200.123);
  });

  it('should handle UIStartup events on non-Android platforms', () => {
    mockDevice.isAndroid.mockReturnValue(false);

    const event = {
      transaction: TraceName.UIStartup,
      start_timestamp: 1234567890,
    };

    const result = excludeEvents(event) as unknown as Record<string, unknown>;

    expect(result).toBeTruthy();
    expect(result.start_timestamp).toBe(1234567890);
  });

  it('keeps UIStartup events on Android when appLaunchTime is not yet set', () => {
    const previousAppLaunchTime = mockPerformance.appLaunchTime;
    mockDevice.isAndroid.mockReturnValue(true);
    mockPerformance.appLaunchTime = undefined as unknown as number;

    const event = {
      transaction: TraceName.UIStartup,
      start_timestamp: 1234567890,
    };

    const result = excludeEvents(event) as unknown as Record<string, unknown>;

    expect(result).toBeTruthy();
    expect(result.start_timestamp).toBe(1234567890);
    mockPerformance.appLaunchTime = previousAppLaunchTime;
  });

  it('drops event when trace.timed_out flag is true', () => {
    const event = {
      transaction: 'Onboarding - Overall Journey',
      contexts: {
        trace: {
          span_id: 'abc123',
          trace_id: 'def456',
          data: {
            'trace.timed_out': true,
          },
        },
      },
    };

    const result = excludeEvents(event);
    expect(result).toBeNull();
  });

  it('keeps event when trace.timed_out flag is absent', () => {
    const event = {
      transaction: 'Onboarding - Overall Journey',
      contexts: {
        trace: {
          span_id: 'abc123',
          trace_id: 'def456',
          data: {
            'some.other.attr': 'value',
          },
        },
      },
    };

    const result = excludeEvents(event);
    expect(result).toBe(event);
  });

  it('returns main-exp for experimental environment and main build type', async () => {
    const METAMASK_ENVIRONMENT = 'exp';
    const isDev = false;

    const env = deriveSentryEnvironment(isDev, METAMASK_ENVIRONMENT, 'main');
    expect(env).toBe('main-exp');
  });
});

describe('captureSentryFeedback', () => {
  it('captures Sentry user feedback', async () => {
    const mockSentryId = '123';
    const mockComments = 'Comment';
    captureSentryFeedback({
      sentryId: mockSentryId,
      comments: mockComments,
    });
    expect(mockedCaptureFeedback).toHaveBeenCalledWith({
      associatedEventId: mockSentryId,
      message: mockComments,
      name: '',
      email: '',
    });
  });

  describe('maskObject', () => {
    const rootState: DeepPartial<RootState> = {
      legalNotices: {
        isPna25Acknowledged: true,
        newPrivacyPolicyToastClickedOrClosed: true,
        newPrivacyPolicyToastShownDate: null,
      },
      collectibles: { favorites: {}, isNftFetchingProgress: false },
      engine: {
        backgroundState: {
          // `AccountTrackerController`/`CurrencyRateController` no longer exist
          // in `EngineState`; `AssetsController` is now the sole source of
          // asset/balance/price data and `sentryStateMask` masks it entirely
          // (see `AssetsController: { [AllProperties]: false }` above).
          AssetsController: {
            selectedCurrency: 'usd',
            assetsInfo: {
              'eip155:1/slip44:60': {
                type: 'native',
                symbol: 'ETH',
                name: 'Ethereum',
                decimals: 18,
              },
            },
            assetsBalance: {
              '1be55f5b-eba9-41a7-a9ed-a6a8274aca27': {
                'eip155:1/slip44:60': { amount: '0' },
              },
            },
            assetsPrice: {},
            customAssets: {},
            assetPreferences: {},
          },
          AccountsController: {
            internalAccounts: {
              accounts: {
                '1be55f5b-eba9-41a7-a9ed-a6a8274aca27': {
                  address: '0x6312c98831d74754f86dd4936668a13b7e9ba411',
                  id: '1be55f5b-eba9-41a7-a9ed-a6a8274aca27',
                  metadata: {
                    importTime: 1720023898234,
                    keyring: {
                      type: 'HD Key Tree',
                    },
                    lastSelected: 1720023898236,
                    name: 'Account 1',
                  },
                  methods: [
                    'personal_sign',
                    'eth_signTransaction',
                    'eth_signTypedData_v1',
                    'eth_signTypedData_v3',
                    'eth_signTypedData_v4',
                  ],
                  scopes: [EthScope.Eoa],
                  options: {},
                  type: 'eip155:eoa',
                },
                '2be55f5b-eba9-41a7-a9ed-a6a8274aca28': {
                  address: '0x1234567890abcdef1234567890abcdef12345678',
                  id: '2be55f5b-eba9-41a7-a9ed-a6a8274aca28',
                  metadata: {
                    importTime: 1720023898235,
                    keyring: {
                      type: 'HD Key Tree',
                    },
                    lastSelected: 1720023898237,
                    name: 'Account 2',
                  },
                  scopes: [EthScope.Eoa],
                  methods: ['personal_sign', 'eth_signTransaction'],
                  options: {},
                  type: 'eip155:eoa',
                },
              },
              selectedAccount: '1be55f5b-eba9-41a7-a9ed-a6a8274aca27',
            },
          },
          AddressBookController: {
            addressBook: {},
          },
          ApprovalController: {
            approvalFlows: [],
            pendingApprovalCount: 0,
            pendingApprovals: {},
          },
          GasFeeController: {
            estimatedGasFeeTimeBounds: {},
            gasEstimateType: 'none',
            gasFeeEstimates: {},
            gasFeeEstimatesByChainId: {},
            nonRPCGasFeeApisDisabled: false,
          },
          KeyringController: {
            isUnlocked: true,
            keyrings: [
              {
                accounts: [
                  '0x6312c98831d74754f86dd4936668a13b7e9ba411',
                  '0xf2ecb579d1225711c2c117f3ab22554357372c822',
                ],
                type: 'HD Key Tree',
              },
              {
                type: 'QR Hardware Wallet Device',
                accounts: [],
              },
            ],
            vault: '{"cipher":""}',
          },
          LoggingController: {
            logs: {},
          },
          NetworkController: {
            networkConfigurationsByChainId: {},
            networksMetadata: {
              mainnet: {
                EIPS: {
                  1559: true,
                },
                status: NetworkStatus.Available,
              },
            },
            selectedNetworkClientId: 'mainnet',
          },
          NftController: {
            allNftContracts: {},
            allNfts: {},
            ignoredNfts: [],
          },
          PermissionController: undefined,
          PreferencesController: {
            displayNftMedia: true,
            featureFlags: {},
            ipfsGateway: 'https://dweb.link/ipfs/',
            isIpfsGatewayEnabled: true,
            isMultiAccountBalancesEnabled: true,
            securityAlertsEnabled: true,
            showTestNetworks: false,
            smartTransactionsOptInStatus: false,
            useNftDetection: true,
            useSafeChainsListValidation: true,
            useTokenDetection: true,
            useTransactionSimulations: true,
          },
          SmartTransactionsController: {
            smartTransactionsState: {
              fees: {},
              feesByChainId: {
                '0x1': {},
                '0xaa36a7': {},
              },
              liveness: true,
              livenessByChainId: {
                '0x1': true,
                '0xaa36a7': true,
              },
              smartTransactions: {
                '0x1': [],
              },
            },
          },
        },
      },
      privacy: {},
      bookmarks: {},
      browser: {
        activeTab: null,
        favicons: [],
        history: [],
        tabs: [],
        visitedDappsByHostname: {},
        whitelist: [],
      },
      modals: {
        collectibleContractModalVisible: false,
        dappTransactionModalVisible: false,
        networkModalVisible: false,
        receiveAsset: undefined,
        receiveModalVisible: false,
        shouldNetworkSwitchPopToWallet: true,
        signMessageModalVisible: true,
      },
      settings: {
        basicFunctionalityEnabled: true,
        hideZeroBalanceTokens: false,
        lockTime: 30000,
        primaryCurrency: 'ETH',
        searchEngine: 'Google',
        avatarAccountType: AvatarAccountType.Maskicon,
      },
      alert: {
        autodismiss: null,
        content: null,
        data: null,
        isVisible: false,
      },
      securityAlerts: {
        alerts: {},
      },
      user: {
        ambiguousAddressEntries: {},
        backUpSeedphraseVisible: false,
        gasEducationCarouselSeen: false,
        initialScreen: '',
        isAuthChecked: false,
        loadingMsg: '',
        loadingSet: false,
        passwordSet: true,
        protectWalletModalVisible: false,
        seedphraseBackedUp: true,
        userLoggedIn: true,
      },
      onboarding: {
        events: [],
      },
      notification: {
        notification: {
          notificationsSettings: {},
        },
        notifications: [],
      },
      swaps: {
        '0x1': {
          isLive: true,
        },
        featureFlags: undefined,
        hasOnboarded: true,
        isLive: true,
      },
      fiatOrders: {
        activationKeys: [],
        authenticationUrls: [],
        customOrderIds: [],
        getStartedAgg: false,
        getStartedSell: false,
        getStartedDeposit: false,
        networks: [],
        orders: [],
        selectedPaymentMethodAgg: null,
        selectedRegionAgg: null,
        selectedRegionDeposit: null,
      },
      infuraAvailability: {
        isBlocked: false,
      },
      navigation: {
        currentBottomNavRoute: 'Wallet',
        currentRoute: 'Login',
      },
      networkOnboarded: {
        networkOnboardedState: {},
        networkState: {
          nativeToken: '',
          networkType: '',
          networkUrl: '',
          showNetworkOnboarding: false,
        },
        switchedNetwork: {
          networkStatus: false,
          networkUrl: '',
        },
      },
      security: {
        allowLoginWithRememberMe: false,
        dataCollectionForMarketing: null,
        isNFTAutoDetectionModalViewed: false,
      },
      sdk: {
        connections: {},
        approvedHosts: {},
        dappConnections: {},
        wc2Metadata: undefined,
      },
      experimentalSettings: {
        securityAlertsEnabled: true,
      },
      rpcEvents: {
        signingEvent: {
          eventStage: 'idle',
          rpcName: '',
        },
      },
      accounts: {
        reloadAccounts: false,
      },
      inpageProvider: {
        networkId: '1',
      },
      confirmationMetrics: {
        metricsById: {},
      },
    };

    it('masks initial root state fixture', () => {
      const maskedState = maskObject(rootState, sentryStateMask);
      expect(maskedState).toBeDefined();
      expect(typeof maskedState).toBe('object');
      expect(maskedState).toHaveProperty('engine');
      expect(maskedState).toHaveProperty('user');
      expect(maskedState).toHaveProperty('settings');
    });

    it('handles undefined mask', () => {
      const maskedState = maskObject(rootState, undefined);
      expect(maskedState).toEqual({
        accounts: 'object',
        alert: 'object',
        bookmarks: 'object',
        browser: 'object',
        collectibles: 'object',
        engine: 'object',
        experimentalSettings: 'object',
        fiatOrders: 'object',
        infuraAvailability: 'object',
        inpageProvider: 'object',
        legalNotices: 'object',
        modals: 'object',
        navigation: 'object',
        networkOnboarded: 'object',
        notification: 'object',
        onboarding: 'object',
        privacy: 'object',
        rpcEvents: 'object',
        sdk: 'object',
        security: 'object',
        securityAlerts: 'object',
        settings: 'object',
        swaps: 'object',
        confirmationMetrics: 'object',
        user: 'object',
      });
    });

    it('handles empty rootState', () => {
      const maskedState = maskObject({}, sentryStateMask);
      expect(maskedState).toEqual({});
    });

    it('handles rootState with more keys than what is defined in the mask', () => {
      const maskedState = maskObject(rootState, { legalNotices: true });
      expect(maskedState).toEqual({
        legalNotices: {
          isPna25Acknowledged: true,
          newPrivacyPolicyToastClickedOrClosed: true,
          newPrivacyPolicyToastShownDate: null,
        },
        accounts: 'object',
        alert: 'object',
        bookmarks: 'object',
        browser: 'object',
        collectibles: 'object',
        engine: 'object',
        experimentalSettings: 'object',
        fiatOrders: 'object',
        infuraAvailability: 'object',
        inpageProvider: 'object',
        modals: 'object',
        navigation: 'object',
        networkOnboarded: 'object',
        notification: 'object',
        onboarding: 'object',
        privacy: 'object',
        rpcEvents: 'object',
        sdk: 'object',
        security: 'object',
        securityAlerts: 'object',
        settings: 'object',
        swaps: 'object',
        confirmationMetrics: 'object',
        user: 'object',
      });
    });

    it('handles submask with { [AllProperties]: false, enabled: true }', () => {
      const submask = {
        [AllProperties]: false,
        enabled: true,
      };
      const maskedState = maskObject(rootState, submask);
      expect(maskedState).toEqual({
        accounts: 'object',
        alert: 'object',
        bookmarks: 'object',
        browser: 'object',
        collectibles: 'object',
        engine: 'object',
        experimentalSettings: 'object',
        fiatOrders: 'object',
        infuraAvailability: 'object',
        inpageProvider: 'object',
        legalNotices: 'object',
        modals: 'object',
        navigation: 'object',
        networkOnboarded: 'object',
        notification: 'object',
        onboarding: 'object',
        privacy: 'object',
        rpcEvents: 'object',
        sdk: 'object',
        security: 'object',
        securityAlerts: 'object',
        settings: 'object',
        swaps: 'object',
        confirmationMetrics: 'object',
        user: 'object',
      });
    });

    it('masks sensitive data in AccountsController while preserving other fields', () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const maskedState = maskObject(rootState, sentryStateMask) as any;
      const maskedAccounts =
        maskedState.engine.backgroundState.AccountsController.internalAccounts
          .accounts;

      const maskedAccount1 =
        maskedAccounts['1be55f5b-eba9-41a7-a9ed-a6a8274aca27'];
      const maskedAccount2 =
        maskedAccounts['2be55f5b-eba9-41a7-a9ed-a6a8274aca28'];

      // Verify addresses are masked
      expect(maskedAccount1.address).toBe('string');
      expect(maskedAccount2.address).toBe('string');

      // Verify non-sensitive data is preserved for account 1
      expect(maskedAccount1.id).toBe('1be55f5b-eba9-41a7-a9ed-a6a8274aca27');
      expect(maskedAccount1.type).toBe('eip155:eoa');
      expect(maskedAccount1.options).toEqual({});
      expect(maskedAccount1.methods).toEqual([
        'personal_sign',
        'eth_signTransaction',
        'eth_signTypedData_v1',
        'eth_signTypedData_v3',
        'eth_signTypedData_v4',
      ]);
      expect(maskedAccount1.scopes).toEqual([EthScope.Eoa]);
      expect(maskedAccount1.metadata).toEqual({
        importTime: 1720023898234,
        keyring: { type: 'HD Key Tree' },
        lastSelected: 1720023898236,
        name: 'Account 1',
      });

      // Verify non-sensitive data is preserved for account 2
      expect(maskedAccount2.id).toBe('2be55f5b-eba9-41a7-a9ed-a6a8274aca28');
      expect(maskedAccount2.type).toBe('eip155:eoa');
      expect(maskedAccount2.options).toEqual({});
      expect(maskedAccount2.methods).toEqual([
        'personal_sign',
        'eth_signTransaction',
      ]);
      expect(maskedAccount2.scopes).toEqual([EthScope.Eoa]);
      expect(maskedAccount2.metadata).toEqual({
        importTime: 1720023898235,
        keyring: { type: 'HD Key Tree' },
        lastSelected: 1720023898237,
        name: 'Account 2',
      });

      // Verify selected account is preserved
      const selectedAccountId =
        maskedState.engine.backgroundState.AccountsController.internalAccounts
          .selectedAccount;
      expect(selectedAccountId).toBe('1be55f5b-eba9-41a7-a9ed-a6a8274aca27');
    });

    it('masks sensitive data in KeyringController while preserving type', () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const maskedState = maskObject(rootState, sentryStateMask) as any;

      const maskedKeyringController =
        maskedState.engine.backgroundState.KeyringController;

      expect(maskedKeyringController.keyrings).toEqual({
        '0': {
          accounts: {
            '0': 'string',
            '1': 'string',
          },
          type: 'HD Key Tree',
        },
        '1': {
          accounts: {},
          type: 'QR Hardware Wallet Device',
        },
      });

      // Verify vault is masked
      expect(maskedKeyringController.vault).toBe('string');

      // keyrings should now be an object with numeric keys instead of an array
      expect(typeof maskedKeyringController.keyrings).toBe('object');

      const firstKeyring = maskedKeyringController.keyrings['0'];
      const secondKeyring = maskedKeyringController.keyrings['1'];

      // Verify first keyring type is preserved
      expect(firstKeyring.type).toBe('HD Key Tree');

      // Accounts are now an object as well
      expect(typeof firstKeyring.accounts).toBe('object');
      // Check that accounts have numeric keys and their values are masked
      expect(firstKeyring.accounts['0']).toBe('string');
      expect(firstKeyring.accounts['1']).toBe('string');

      // Verify second keyring type is preserved
      expect(secondKeyring.type).toBe('QR Hardware Wallet Device');

      // The second keyring has no accounts, so it should be an empty object
      expect(typeof secondKeyring.accounts).toBe('object');
      expect(Object.keys(secondKeyring.accounts).length).toBe(0);
    });
  });

  it('handle root state with value null and mask false', () => {
    const submask = {
      [AllProperties]: false,
    };
    const maskedState = maskObject(
      {
        SnapsController: {
          enabled: undefined,
          data: null,
          exampleObj: {},
        },
      },
      {
        SnapsController: submask,
      },
    );
    expect(maskedState).toEqual({
      SnapsController: {
        enabled: 'undefined',
        data: 'null',
        exampleObj: 'object',
      },
    });
  });
});

describe('rewriteBreadcrumb', () => {
  it('should rewrite breadcrumb URL to protocol only', () => {
    const breadcrumb = {
      data: {
        url: 'https://example.com/path?query=value',
        otherData: 'should remain',
      },
    };

    const result = rewriteBreadcrumb(breadcrumb);

    expect(result.data?.url).toBe('https:');
    expect(result.data?.otherData).toBe('should remain');
  });

  it('should rewrite breadcrumb to field to protocol only', () => {
    const breadcrumb = {
      data: {
        to: 'http://example.com/path',
        otherData: 'should remain',
      },
    };

    const result = rewriteBreadcrumb(breadcrumb);

    expect(result.data?.to).toBe('http:');
    expect(result.data?.otherData).toBe('should remain');
  });

  it('should rewrite breadcrumb from field to protocol only', () => {
    const breadcrumb = {
      data: {
        from: 'https://example.com/path',
        otherData: 'should remain',
      },
    };

    const result = rewriteBreadcrumb(breadcrumb);

    expect(result.data?.from).toBe('https:');
    expect(result.data?.otherData).toBe('should remain');
  });

  it('should handle breadcrumb with multiple URL fields', () => {
    const breadcrumb = {
      data: {
        url: 'https://example.com/path',
        to: 'http://another.com/path',
        from: 'ftp://third.com/path',
      },
    };

    const result = rewriteBreadcrumb(breadcrumb);

    expect(result.data?.url).toBe('https:');
    expect(result.data?.to).toBe('http:');
    expect(result.data?.from).toBe('ftp:');
  });

  it('should handle breadcrumb without data', () => {
    const breadcrumb = { message: 'test' };

    const result = rewriteBreadcrumb(breadcrumb);

    expect(result).toEqual({ message: 'test' });
  });

  it('should handle invalid URLs gracefully', () => {
    const breadcrumb = {
      data: {
        url: 'invalid-url',
      },
    };

    expect(() => rewriteBreadcrumb(breadcrumb)).toThrow();
  });
});

describe('rewriteReport', () => {
  const mockStore = jest.mocked(store);
  const mockExtractEthJsErrorMessage = jest.mocked(extractEthJsErrorMessage);

  beforeEach(() => {
    jest.clearAllMocks();
    mockStore.getState.mockReturnValue({} as unknown as RootState);
  });

  it('groups disk-full persist errors during rewriteReport', () => {
    const report = {
      exception: {
        values: [
          {
            value:
              "File '/var/mobile/.../persistStore/persist-root' could not be written; out of space",
          },
        ],
      },
      contexts: {},
    };

    const result = rewriteReport(report);

    expect(result.fingerprint).toEqual(['disk-space-full', 'persist:root']);
    expect(result.exception?.values?.[0]?.value).toBe(
      'Device storage full: failed to persist persist:root',
    );
    expect(result.tags?.error_category).toBe('disk_full');
    expect(result.tags?.persist_key).toBe('persist:root');
  });

  it('does not apply disk-full grouping to unrelated Sentry reports', () => {
    const originalMessage =
      'Network request failed while fetching token prices';
    const report = {
      exception: {
        values: [
          {
            type: 'Error',
            value: originalMessage,
          },
        ],
      },
      tags: { feature: 'token-prices' },
      contexts: {},
    };

    const result = rewriteReport(report);

    expect(result.fingerprint).toBeUndefined();
    expect(result.exception?.values?.[0]?.value).toBe(originalMessage);
    expect(result.tags?.error_category).toBeUndefined();
    expect(result.tags?.persist_key).toBeUndefined();
    expect(result.tags?.feature).toBe('token-prices');
  });

  it('groups multiple absolute paths for the same persist key identically', () => {
    const messages = [
      "File '/var/mobile/Containers/Data/Application/AAA111/Documents/persistStore/persist-root' could not be written; volume is out of space",
      "File '/data/user/0/io.metamask/files/persistStore/persist-root' could not be written; No space left on device",
    ];

    const results = messages.map((value) =>
      rewriteReport({
        exception: { values: [{ value }] },
        contexts: {},
      }),
    );

    expect(results[0].fingerprint).toEqual(['disk-space-full', 'persist:root']);
    expect(results[1].fingerprint).toEqual(results[0].fingerprint);
    expect(results[0].exception?.values?.[0]?.value).toBe(
      results[1].exception?.values?.[0]?.value,
    );
  });

  it('should remove SES from stack trace', () => {
    const report = {
      exception: {
        values: [
          {
            stacktrace: {
              frames: [
                { filename: 'app:///ses.cjs' },
                { filename: 'app:///main.js' },
              ],
            },
          },
        ],
      },
      contexts: {},
    };

    const result = rewriteReport(report);

    expect(result.exception?.values?.[0]?.stacktrace?.frames).toHaveLength(1);
    expect(
      result.exception?.values?.[0]?.stacktrace?.frames?.[0]?.filename,
    ).toBe('app:///main.js');
  });

  it('should simplify complex error messages', () => {
    mockExtractEthJsErrorMessage.mockReturnValue('Simplified error');

    const report = {
      message: 'Complex error message',
      exception: {
        values: [
          {
            value: 'Another complex error',
          },
        ],
      },
      contexts: {},
    };

    rewriteReport(report);

    expect(mockExtractEthJsErrorMessage).toHaveBeenCalledWith(
      'Complex error message',
    );
    expect(mockExtractEthJsErrorMessage).toHaveBeenCalledWith(
      'Another complex error',
    );
  });

  it('should simplify "Transaction Failed: known transaction" errors', () => {
    mockExtractEthJsErrorMessage.mockReturnValue(
      'Transaction Failed: known transaction: 0x1234567890abcdef',
    );

    const report = {
      message: 'Transaction Failed: known transaction: 0x1234567890abcdef',
      contexts: {},
    };

    const result = rewriteReport(report);

    expect(result.message).toBe('Transaction Failed: known transaction');
  });

  it('should sanitize URLs not in allowlist from error messages', () => {
    const message = 'Error fetching from https://bad-site.com/api';
    mockExtractEthJsErrorMessage.mockReturnValue(message);
    const report = {
      message,
      contexts: {},
    };

    const result = rewriteReport(report);

    expect(result.message).toBe('Error fetching from **');
  });

  it('should preserve allowlisted URLs in error messages', () => {
    const message = 'Error fetching from https://etherscan.io/api';
    mockExtractEthJsErrorMessage.mockReturnValue(message);
    const report = {
      message,
      contexts: {},
    };

    const result = rewriteReport(report);

    expect(result.message).toBe(message);
  });

  it('should process URLs in exception values', () => {
    const message = 'Exception with URL https://bad-site.com/api';
    mockExtractEthJsErrorMessage.mockReturnValue(message);
    const report = {
      message: 'Top level error',
      exception: {
        values: [
          {
            value: message,
          },
        ],
      },
      contexts: {},
    };

    const result = rewriteReport(report);

    expect(result.exception?.values?.[0]?.value).toBe('Exception with URL **');
  });

  it('should sanitize Ethereum addresses from error messages', () => {
    const message =
      'Error with address 0x1234567890abcdef1234567890abcdef12345678';
    mockExtractEthJsErrorMessage.mockReturnValue(message);
    const report = {
      message,
      contexts: {},
    };

    const result = rewriteReport(report);

    expect(result.message).toBe('Error with address **');
  });

  it('should sanitize addresses from exception values', () => {
    const message =
      'Transaction failed for 0xabcdefabcdefabcdefabcdefabcdefabcdefabcd';
    mockExtractEthJsErrorMessage.mockReturnValue(message);
    const report = {
      message: 'Top level error',
      exception: {
        values: [
          {
            value: message,
          },
        ],
      },
      contexts: {},
    };

    const result = rewriteReport(report);

    expect(result.exception?.values?.[0]?.value).toBe(
      'Transaction failed for **',
    );
  });

  it('should sanitize multiple addresses from error messages', () => {
    const message =
      'Transfer from 0x1234567890abcdef1234567890abcdef12345678 to 0xabcdefabcdefabcdefabcdefabcdefabcdefabcd failed';
    mockExtractEthJsErrorMessage.mockReturnValue(message);
    const report = {
      message,
      contexts: {},
    };

    const result = rewriteReport(report);

    expect(result.message).toContain('**');
  });

  it('should not sanitize short hex strings that are not addresses', () => {
    const message = 'Transaction ID 0x123abc should not be sanitized';
    mockExtractEthJsErrorMessage.mockReturnValue(message);
    const report = {
      message,
      contexts: {},
    };

    const result = rewriteReport(report);

    expect(result.message).toBe(message);
  });

  it('should remove device timezone and name', () => {
    const report = {
      contexts: {
        device: {
          name: 'Test Device',
          timezone: 'America/New_York',
          other: 'should remain',
        },
      },
    };

    const result = rewriteReport(report);

    expect(result.contexts?.device?.timezone).toBe(null);
    expect(result.contexts?.device?.name).toBe(null);
    expect(result.contexts?.device?.other).toBe('should remain');
  });

  it('should handle report without device context', () => {
    const report = {
      contexts: {},
    };

    const result = rewriteReport(report);

    expect(result.contexts).toBeDefined();
  });

  it('should handle errors during report processing', () => {
    mockStore.getState.mockImplementation(() => {
      throw new Error('Store error');
    });

    const report = {
      contexts: {},
    };

    expect(() => rewriteReport(report)).toThrow('Store error');
  });
});

describe('setEASUpdateContext', () => {
  const manifestMock = mockExpoUpdatesValues.manifest;
  const scopeMock = { setTag: jest.fn() };

  beforeEach(() => {
    jest.clearAllMocks();
    mockedGetGlobalScope.mockReturnValue(scopeMock as unknown as Scope);
    mockExpoUpdatesValues.isEmbeddedLaunch = false;

    manifestMock.metadata = {
      updateGroup: 'test-group-id',
    };
    manifestMock.extra = {
      expoClient: {
        owner: 'test-owner',
        slug: 'test-project',
      },
    };
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('sets Sentry tags for OTA update metadata', () => {
    setEASUpdateContext();

    expect(mockedGetGlobalScope).toHaveBeenCalledTimes(1);
    expect(scopeMock.setTag).toHaveBeenCalledWith(
      'expo-update-id',
      mockExpoUpdatesValues.updateId,
    );
    expect(scopeMock.setTag).toHaveBeenCalledWith(
      'expo-is-embedded-update',
      mockExpoUpdatesValues.isEmbeddedLaunch,
    );
    expect(scopeMock.setTag).toHaveBeenCalledWith(
      'expo-update-group-id',
      'test-group-id',
    );
    expect(scopeMock.setTag).toHaveBeenCalledWith(
      'expo-update-debug-url',
      'https://expo.dev/accounts/test-owner/projects/test-project/updates/test-group-id',
    );
    expect(scopeMock.setTag).toHaveBeenCalledWith(
      'expo-ota-version',
      OTA_VERSION,
    );
    expect(scopeMock.setTag).toHaveBeenCalledWith(
      'expo-runtime-version',
      mockExpoUpdatesValues.runtimeVersion,
    );
  });

  it('marks debug url as not applicable for embedded updates without metadata', () => {
    manifestMock.metadata = undefined;
    mockExpoUpdatesValues.isEmbeddedLaunch = true;

    setEASUpdateContext();

    expect(scopeMock.setTag).toHaveBeenCalledWith(
      'expo-update-debug-url',
      'not applicable for embedded updates',
    );
    expect(scopeMock.setTag).not.toHaveBeenCalledWith(
      'expo-update-group-id',
      expect.anything(),
    );
  });

  it('warns when retrieving the Sentry scope fails', () => {
    const error = new Error('scope failure');
    mockedGetGlobalScope.mockImplementation(() => {
      throw error;
    });
    const consoleWarnSpy = jest
      .spyOn(console, 'warn')
      .mockImplementation(() => undefined);

    setEASUpdateContext();

    expect(consoleWarnSpy).toHaveBeenCalledWith(
      'Failed to set EAS update context in Sentry:',
      error,
    );
    expect(scopeMock.setTag).not.toHaveBeenCalled();
  });
});

describe('getNavIntegration', () => {
  it('returns an object that exposes registerNavigationContainer', () => {
    const integration = getNavIntegration();
    expect(integration).toBeDefined();
    expect(typeof integration.registerNavigationContainer).toBe('function');
  });

  it('returns the same instance on repeated calls (memoised)', () => {
    expect(getNavIntegration()).toBe(getNavIntegration());
  });

  it('is created lazily with enableTimeToInitialDisplay: true so TTID spans are emitted', () => {
    // getNavIntegration() is lazy: nothing runs at import time. isolateModules
    // gives us a fresh module registry; calling getNavIntegration() inside it
    // triggers creation and records the factory call on the shared jest.fn() mock.
    const mockedFactory = jest.mocked(reactNavigationIntegration);
    mockedFactory.mockClear();
    jest.isolateModules(() => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const utils = require('./utils') as typeof import('./utils');
      utils.getNavIntegration();
    });
    expect(mockedFactory).toHaveBeenCalledWith(
      expect.objectContaining({ enableTimeToInitialDisplay: true }),
    );
  });

  it('returns the no-op stub when hasTestOverrides is true', () => {
    // Covers lines 644-646 (_noOpNavIntegration object + its arrow function body)
    // and lines 651-653 (the hasTestOverrides early-return branch).
    // Uses isolateModules + doMock so the flag is set before utils.ts is evaluated.

    // Track the factory BEFORE the isolated block. reactNavigationIntegration is a
    // single jest.fn() created in testSetup.js and shared across all module registries,
    // so clearing it here and asserting after the block is valid — exactly the same
    // pattern used by the laziness test above.
    const mockedFactory = jest.mocked(reactNavigationIntegration);
    mockedFactory.mockClear();

    jest.isolateModules(() => {
      jest.doMock('../test/utils', () => ({
        hasTestOverrides: true,
        isE2EOrExpEnvironment: false,
      }));
      const { getNavIntegration: fresh } =
        require('./utils') as typeof import('./utils'); // eslint-disable-line @typescript-eslint/no-require-imports
      const stub = fresh();
      // The stub exposes registerNavigationContainer but it is a no-op
      expect(typeof stub.registerNavigationContainer).toBe('function');
      // Actually invoke the arrow function to cover its body
      expect(stub.registerNavigationContainer({} as never)).toBeUndefined();
    });

    // Critical guard: the real Sentry factory must NOT have been invoked when
    // hasTestOverrides is true. Removing the early-return from getNavIntegration()
    // would cause reactNavigationIntegration() to be called, making this fail.
    // Without this assertion the test passes whether the early-return exists or not
    // because jest.fn() also returns a function that returns undefined.
    expect(mockedFactory).not.toHaveBeenCalled();
  });
});

describe('EXPECTED_USER_STORAGE_404_IGNORE_SPANS', () => {
  const makeSpan = (
    description: string,
    statusCode: number,
    op: string = 'http.client',
  ): {
    description: string;
    op: string;
    attributes: Record<string, number>;
  } => ({
    description,
    op,
    attributes: { 'http.response.status_code': statusCode },
  });

  it('drops the assets-watchlist GET 404', () => {
    expect(
      shouldIgnoreSpan(
        makeSpan(
          'GET https://user-storage.api.cx.metamask.io/api/v1/preferences/assets-watchlist',
          404,
        ),
        EXPECTED_USER_STORAGE_404_IGNORE_SPANS,
      ),
    ).toBe(true);
  });

  it('drops the custom-tokens GET 404', () => {
    expect(
      shouldIgnoreSpan(
        makeSpan(
          'GET https://user-storage.api.cx.metamask.io/api/v1/preferences/custom-tokens',
          404,
        ),
        EXPECTED_USER_STORAGE_404_IGNORE_SPANS,
      ),
    ).toBe(true);
  });

  it('keeps the assets-watchlist GET 200', () => {
    expect(
      shouldIgnoreSpan(
        makeSpan(
          'GET https://user-storage.api.cx.metamask.io/api/v1/preferences/assets-watchlist',
          200,
        ),
        EXPECTED_USER_STORAGE_404_IGNORE_SPANS,
      ),
    ).toBe(false);
  });

  it('keeps the assets-watchlist GET 500', () => {
    expect(
      shouldIgnoreSpan(
        makeSpan(
          'GET https://user-storage.api.cx.metamask.io/api/v1/preferences/assets-watchlist',
          500,
        ),
        EXPECTED_USER_STORAGE_404_IGNORE_SPANS,
      ),
    ).toBe(false);
  });

  it('keeps the assets-watchlist PUT 404', () => {
    expect(
      shouldIgnoreSpan(
        makeSpan(
          'PUT https://user-storage.api.cx.metamask.io/api/v1/preferences/assets-watchlist',
          404,
        ),
        EXPECTED_USER_STORAGE_404_IGNORE_SPANS,
      ),
    ).toBe(false);
  });

  it('keeps a preferences GET 404 on another host', () => {
    expect(
      shouldIgnoreSpan(
        makeSpan(
          'GET https://other-storage.example.com/api/v1/preferences/assets-watchlist',
          404,
        ),
        EXPECTED_USER_STORAGE_404_IGNORE_SPANS,
      ),
    ).toBe(false);
  });

  it('drops the standalone http.request wrapper for the assets-watchlist URL', () => {
    expect(
      shouldIgnoreSpan(
        makeSpan(
          'GET https://user-storage.api.cx.metamask.io/api/v1/preferences/assets-watchlist',
          404,
          'http.request',
        ),
        EXPECTED_USER_STORAGE_404_IGNORE_SPANS,
      ),
    ).toBe(true);
  });

  it('keeps the standalone http.request wrapper when the response is 200', () => {
    expect(
      shouldIgnoreSpan(
        makeSpan(
          'GET https://user-storage.api.cx.metamask.io/api/v1/preferences/assets-watchlist',
          200,
          'http.request',
        ),
        EXPECTED_USER_STORAGE_404_IGNORE_SPANS,
      ),
    ).toBe(false);
  });

  it('keeps the standalone http.request wrapper when the response is 500', () => {
    expect(
      shouldIgnoreSpan(
        makeSpan(
          'GET https://user-storage.api.cx.metamask.io/api/v1/preferences/assets-watchlist',
          500,
          'http.request',
        ),
        EXPECTED_USER_STORAGE_404_IGNORE_SPANS,
      ),
    ).toBe(false);
  });

  it('keeps the http.request wrapper for another host', () => {
    expect(
      shouldIgnoreSpan(
        makeSpan(
          'GET https://other-storage.example.com/api/v1/preferences/assets-watchlist',
          404,
          'http.request',
        ),
        EXPECTED_USER_STORAGE_404_IGNORE_SPANS,
      ),
    ).toBe(false);
  });
});

describe('setupSentry', () => {
  const mockedInit = jest.mocked(sentryInit);
  const mockedSetTag = jest.mocked(sentrySetTag);

  const originalDsn = process.env.MM_SENTRY_DSN;

  beforeEach(() => {
    mockedInit.mockClear();
    mockedSetTag.mockClear();
    jest.mocked(beginNavigationInitializationAppStart).mockClear();
    jest.mocked(flushBufferedTraces).mockClear();
    jest.mocked(hasMetricsConsent).mockResolvedValue(true);
    process.env.MM_SENTRY_DSN = 'https://test@sentry.io/1';
  });

  afterEach(() => {
    process.env.MM_SENTRY_DSN = originalDsn;
    resetOutgoingRequestAnnotationForTesting();
  });

  it('initialises Sentry with navIntegration (ReactNavigation) in the explicit integrations list', async () => {
    await setupSentry();

    expect(mockedInit).toHaveBeenCalledTimes(1);

    const initOptions = mockedInit.mock.calls[0][0] as {
      integrations: { name: string }[];
    };
    const integrationNames = initOptions.integrations.map((i) => i.name);

    // ReactNavigation (navIntegration) is the explicit addition in this PR.
    expect(integrationNames).toContain('ReactNavigation');
    // Replaces the default tracing integration so nitro-fetch is instrumented.
    expect(integrationNames).toContain('ReactNativeTracing');
    expect(reactNativeTracingIntegration).toHaveBeenCalledWith({
      traceFetch: true,
      shouldCreateSpanForRequest: expect.any(Function),
    });
  });

  it('skips request spans for the NetInfo ping only', async () => {
    await setupSentry();

    const { shouldCreateSpanForRequest } = (
      reactNativeTracingIntegration as jest.Mock
    ).mock.calls[0][0] as {
      shouldCreateSpanForRequest: (url: string) => boolean;
    };

    expect(
      shouldCreateSpanForRequest('https://clients3.google.com/generate_204'),
    ).toBe(false);
    expect(shouldCreateSpanForRequest('https://example.com/price')).toBe(true);
    expect(
      shouldCreateSpanForRequest('http://localhost:8081/index.bundle'),
    ).toBe(true);
  });

  describe('buffered startup traces', () => {
    const mockedHasMetricsConsent = jest.mocked(hasMetricsConsent);
    const mockedFlushBufferedTraces = jest.mocked(flushBufferedTraces);

    beforeEach(() => {
      mockedFlushBufferedTraces.mockClear();
    });

    afterEach(() => {
      mockedHasMetricsConsent.mockResolvedValue(true);
    });

    it('flushes buffered traces after Sentry.init when the user has consented', async () => {
      await setupSentry();

      expect(mockedFlushBufferedTraces).toHaveBeenCalledTimes(1);
      // The flush needs the client that init creates.
      expect(mockedInit.mock.invocationCallOrder[0]).toBeLessThan(
        mockedFlushBufferedTraces.mock.invocationCallOrder[0],
      );
    });

    it('does not flush buffered traces when the user has not consented', async () => {
      mockedHasMetricsConsent.mockResolvedValue(false);

      await setupSentry();

      expect(mockedFlushBufferedTraces).not.toHaveBeenCalled();
    });
  });

  describe('Spotlight', () => {
    const originalSpotlight = process.env.SENTRY_SPOTLIGHT;
    const originalDev = (global as { __DEV__?: boolean }).__DEV__;

    const getInitOptions = () =>
      mockedInit.mock.calls[0][0] as {
        integrations: { name: string }[];
        spotlight?: unknown;
      };

    afterEach(() => {
      if (originalSpotlight === undefined) {
        delete process.env.SENTRY_SPOTLIGHT;
      } else {
        process.env.SENTRY_SPOTLIGHT = originalSpotlight;
      }
      (global as { __DEV__?: boolean }).__DEV__ = originalDev;
      jest.mocked(spotlightIntegration).mockClear();
    });

    it('adds the Spotlight integration, not the init option, in dev when SENTRY_SPOTLIGHT is "true"', async () => {
      process.env.SENTRY_SPOTLIGHT = 'true';
      (global as { __DEV__?: boolean }).__DEV__ = true;

      await setupSentry();

      const options = getInitOptions();
      expect(spotlightIntegration).toHaveBeenCalledTimes(1);
      expect(options.integrations.map((i) => i.name)).toContain('Spotlight');
      // The init option is also forwarded to the native SDKs, which sends a
      // second copy of every envelope to the sidecar.
      expect(options).not.toHaveProperty('spotlight');
    });

    it.each(['false', '1', ''])(
      'does not add the Spotlight integration when SENTRY_SPOTLIGHT is "%s"',
      async (value) => {
        process.env.SENTRY_SPOTLIGHT = value;
        (global as { __DEV__?: boolean }).__DEV__ = true;

        await setupSentry();

        expect(spotlightIntegration).not.toHaveBeenCalled();
        expect(getInitOptions().integrations.map((i) => i.name)).not.toContain(
          'Spotlight',
        );
      },
    );

    it('does not add the Spotlight integration in a release build', async () => {
      process.env.SENTRY_SPOTLIGHT = 'true';
      (global as { __DEV__?: boolean }).__DEV__ = false;

      await setupSentry();

      expect(spotlightIntegration).not.toHaveBeenCalled();
      expect(getInitOptions().integrations.map((i) => i.name)).not.toContain(
        'Spotlight',
      );
    });
  });

  it('sends a startup held for Sentry once Sentry is initialised', async () => {
    jest.mocked(flushStartupStageSpans).mockClear();

    await setupSentry();

    expect(flushStartupStageSpans).toHaveBeenCalledTimes(1);
    expect(
      jest.mocked(flushStartupStageSpans).mock.invocationCallOrder[0],
    ).toBeGreaterThan(mockedInit.mock.invocationCallOrder[0]);
  });

  it('stamps perf_fix tag on transactions via beforeSendTransaction, not as a global tag', async () => {
    await setupSentry();

    // Must NOT be set globally — the tag is scoped to transactions only
    // so it never appears on error events.
    expect(mockedSetTag).not.toHaveBeenCalledWith('perf_fix', 'nav-tracing-v1');

    // Verify beforeSendTransaction stamps the tag on kept events
    const initOptions = mockedInit.mock.calls[0][0] as {
      beforeSendTransaction: (event: {
        tags?: Record<string, string>;
      }) => { tags?: Record<string, string> } | null;
    };
    const mockEvent = { transaction: 'SomeRoute', tags: {} };
    const result = initOptions.beforeSendTransaction(mockEvent);
    expect(result).not.toBeNull();
    expect((result as { tags?: Record<string, string> }).tags?.perf_fix).toBe(
      'nav-tracing-v1',
    );
  });

  it.each([
    ['WalletTabHome', 'WalletView', 'navigation'],
    ['BrowserTabHome', 'BrowserView', 'navigation'],
    ['SettingsView', 'SettingsView', 'navigation'],
    ['WalletTabHome', 'WalletTabHome', 'task'],
  ])('exports %s as %s for %s transactions', async (route, expected, op) => {
    await setupSentry();
    const data = {
      'route.name': route,
      'previous_route.name': 'BrowserTabHome',
      'route.key': 'screen-key',
    };

    const result = mockedInit.mock.calls[0][0]?.beforeSendTransaction?.(
      {
        type: 'transaction',
        transaction: route,
        contexts: {
          trace: {
            op,
            origin: 'auto.navigation.react_navigation',
            trace_id: 'a'.repeat(32),
            span_id: 'b'.repeat(16),
            data,
          },
        },
      },
      {},
    );

    expect(result).toMatchObject({
      transaction: expected,
      contexts: {
        trace: {
          data: {
            'route.name': expected,
            'previous_route.name':
              op === 'navigation' ? 'BrowserView' : 'BrowserTabHome',
            'route.key': 'screen-key',
          },
        },
      },
    });
  });

  it('returns null from beforeSendTransaction when excludeEvents filters the event', async () => {
    // Covers the `if (filtered)` false branch (lines 709-714): when excludeEvents
    // returns null the perf_fix block is skipped and null is forwarded to the SDK.
    await setupSentry();

    const initOptions = mockedInit.mock.calls[0][0] as {
      beforeSendTransaction: (event: {
        transaction?: string;
        tags?: Record<string, string>;
      }) => null | { tags?: Record<string, string> };
    };

    // 'Route Change' is always dropped by excludeEvents — exercises the null path
    const result = initOptions.beforeSendTransaction({
      transaction: 'Route Change',
      tags: {},
    });
    expect(result).toBeNull();
  });

  it('drops expected card declines in beforeSend', async () => {
    await setupSentry();

    const initOptions = mockedInit.mock.calls[0][0] as {
      beforeSend: (event: {
        exception?: { values?: { value?: string }[] };
      }) => unknown;
    };

    expect(
      initOptions.beforeSend({
        exception: {
          values: [{ value: 'MetaMask Pay: Fiat: Fiat order failed' }],
        },
      }),
    ).toBeNull();
    expect(
      initOptions.beforeSend({
        exception: {
          values: [{ value: 'MetaMask Pay: Fiat: Fiat order id_expired' }],
        },
      }),
    ).toBeNull();
  });

  it('registers outgoing request annotation when a Sentry client exists', async () => {
    const on = jest.fn();
    mockedGetClient.mockReturnValue({
      on,
    } as unknown as ReturnType<typeof getClient>);

    await setupSentry();

    expect(on).toHaveBeenCalledWith(
      'beforeOutgoingRequestSpan',
      expect.any(Function),
    );
    mockedGetClient.mockReset();
  });

  it('enables standalone app start tracing so app start survives the dropped wrapper transaction', async () => {
    await setupSentry();

    const initOptions = mockedInit.mock.calls[0][0] as {
      _experiments?: { enableStandaloneAppStartTracing?: boolean };
    };

    expect(initOptions._experiments?.enableStandaloneAppStartTracing).toBe(
      true,
    );
    expect(beginNavigationInitializationAppStart).toHaveBeenCalledTimes(1);
  });

  describe('tracesSampler', () => {
    let replacedOS: jest.ReplaceProperty<typeof Platform.OS> | undefined;
    const setPlatformOS = (os: typeof Platform.OS) => {
      replacedOS?.restore();
      replacedOS = jest.replaceProperty(Platform, 'OS', os);
    };
    const globalWithDev = global as typeof global & { __DEV__: boolean };
    const mockGetState = jest.mocked(store.getState);
    const setRemoteRates = (transactionSampleRates: Json) =>
      mockGetState.mockReturnValue({
        settings: { basicFunctionalityEnabled: true },
        ...getInvalidMockedFeatureFlag({ sentry: { transactionSampleRates } }),
      } as unknown as RootState);

    const future = '2999-01-01T00:00:00Z';

    const getInitOptions = async () => {
      await setupSentry();
      const initOptions = mockedInit.mock.calls[0][0] as {
        tracesSampleRate: number;
        tracesSampler: (context: {
          name: string;
          parentSampled?: boolean;
        }) => number | boolean;
      };
      return initOptions;
    };

    beforeEach(() => {
      mockGetState.mockReturnValue(undefined as unknown as RootState);
    });

    afterEach(() => {
      replacedOS?.restore();
      globalWithDev.__DEV__ = false;
    });

    it('inherits the parent decision, else uses tracesSampleRate, without a remote rate', async () => {
      setPlatformOS('android');
      const { tracesSampler, tracesSampleRate } = await getInitOptions();

      expect(tracesSampleRate).toBe(0.03);
      expect(tracesSampler({ name: TraceName.SwapQuoteFetch })).toBe(0.03);
      expect(
        tracesSampler({ name: TraceName.SwapQuoteFetch, parentSampled: true }),
      ).toBe(true);
      expect(
        tracesSampler({ name: TraceName.SwapQuoteFetch, parentSampled: false }),
      ).toBe(false);
    });

    it('uses the remote rate for the current platform ahead of the parent decision', async () => {
      setRemoteRates({
        [TraceName.SwapQuoteFetch]: { android: 0.25, expiresAt: future },
      });

      setPlatformOS('android');
      const { tracesSampler } = await getInitOptions();
      expect(
        tracesSampler({ name: TraceName.SwapQuoteFetch, parentSampled: false }),
      ).toBe(0.25);

      setPlatformOS('ios');
      expect(tracesSampler({ name: TraceName.SwapQuoteFetch })).toBe(0.03);
    });

    it('ignores an expired remote rate', async () => {
      const expiresAt = '2026-12-01T00:00:00Z';
      const dateNow = jest
        .spyOn(Date, 'now')
        .mockReturnValue(Date.parse(expiresAt) + 1);
      setPlatformOS('android');
      setRemoteRates({
        [TraceName.SwapQuoteFetch]: { android: 0.25, expiresAt },
      });
      const { tracesSampler } = await getInitOptions();

      expect(tracesSampler({ name: TraceName.SwapQuoteFetch })).toBe(0.03);
      dateNow.mockRestore();
    });

    it('stops using a remote rate once it expires mid-session', async () => {
      const expiresAt = '2026-12-01T00:00:00Z';
      const dateNow = jest.spyOn(Date, 'now');
      setPlatformOS('android');
      setRemoteRates({
        [TraceName.SwapQuoteFetch]: { android: 0.25, expiresAt },
      });
      const { tracesSampler } = await getInitOptions();

      dateNow.mockReturnValue(Date.parse(expiresAt) - 1);
      expect(tracesSampler({ name: TraceName.SwapQuoteFetch })).toBe(0.25);

      dateNow.mockReturnValue(Date.parse(expiresAt));
      expect(tracesSampler({ name: TraceName.SwapQuoteFetch })).toBe(0.03);
      dateNow.mockRestore();
    });

    it('keeps full sampling in dev builds even with a remote rate', async () => {
      globalWithDev.__DEV__ = true;
      setPlatformOS('android');
      setRemoteRates({
        [TraceName.SwapQuoteFetch]: { android: 0.5, expiresAt: future },
      });
      const { tracesSampler } = await getInitOptions();

      expect(tracesSampler({ name: TraceName.SwapQuoteFetch })).toBe(1);
    });
  });
});
