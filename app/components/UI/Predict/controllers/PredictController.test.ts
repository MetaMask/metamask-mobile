/* eslint-disable @typescript-eslint/ban-ts-comment */
/* eslint-disable @typescript-eslint/no-explicit-any */
import {
  Messenger,
  type MessengerActions,
  type MessengerEvents,
  MOCK_ANY_NAMESPACE,
  type MockAnyNamespace,
} from '@metamask/messenger';
import type { InternalAccount } from '@metamask/keyring-internal-api';
import type { NetworkState } from '@metamask/network-controller';
import type { SubscriptionBenefitsResponse } from '@metamask/subscription-controller';
import {
  type TransactionMeta,
  TransactionStatus,
  TransactionType,
} from '@metamask/transaction-controller';
import { Interface } from 'ethers/lib/utils';

import DevLogger from '../../../../core/SDKConnect/utils/DevLogger';
import Logger from '../../../../util/Logger';
import { analytics } from '../../../../util/analytics/analytics';
import { endTrace, trace, TraceName } from '../../../../util/trace';
import {
  addTransaction,
  addTransactionBatch,
} from '../../../../util/transaction-controller';
import { PolymarketProvider } from '../providers/polymarket/PolymarketProvider';
import { PolymarketRequestTimeoutError } from '../providers/polymarket/fetchWithTimeout';
import {
  ActiveOrderState,
  type OrderPreview,
  type PlaceOrderParams,
  PredictBalance,
  PredictClaimStatus,
  type PredictMarket,
  PredictMarketStatus,
  PredictPosition,
  PredictPositionStatus,
  PredictWithdrawStatus,
  Recurrence,
  Side,
} from '../types';
import {
  getDefaultPredictControllerState,
  OPTIMISTIC_BALANCE_MAX_AGE_MS,
  PREDICT_BLOCK_TRACKER_TIMEOUT_MS,
  PREDICT_PORTFOLIO_REQUEST_TIMEOUT_MS,
  PredictController,
  PredictControllerMessenger,
  type PredictControllerState,
} from './PredictController';
import type { PredictFeatureFlags } from '../types/flags';

import { PREDICT_ERROR_CODES } from '../constants/errors';
import { selectPredictBalanceByAddress } from '../selectors/predictController';
import { formatPrice } from '../utils/format';
import { PredictEventValues } from '../constants/eventNames';
import {
  COLLATERAL_ONRAMP_ADDRESS,
  MATIC_CONTRACTS_V2,
  MATIC_POSITIONS_PROTOCOL_CONTRACTS,
  POLYMARKET_PROVIDER_ID,
  USDC_E_ADDRESS,
} from '../providers/polymarket/constants';
import { AppState, type AppStateStatus } from 'react-native';
import {
  PolymarketEdgeBlockedError,
  arePolymarketRequestsPaused,
  resetPolymarketEdgeBlockedForTesting,
} from '../providers/polymarket/edgeBlock';
// Mock the PolymarketProvider and its dependencies
jest.mock('../providers/polymarket/PolymarketProvider');
let mockUnlocked = true;
let mockPendingLock = false;
let mockStoreChanged: (() => void) | undefined;
jest.mock('../../../../core/redux', () => ({
  store: {
    getState: () => ({
      engine: {
        backgroundState: { KeyringController: { isUnlocked: mockUnlocked } },
      },
    }),
    subscribe: (callback: () => void) => {
      mockStoreChanged = callback;
      return jest.fn();
    },
  },
}));
jest.mock('../../../../core/AppLock/AppLockService', () => ({
  default: { isAutoLockPending: () => mockPendingLock },
}));

// Mock transaction controller functions
jest.mock('../../../../util/transaction-controller', () => ({
  addTransaction: jest.fn(),
  addTransactionBatch: jest.fn(),
}));

jest.mock('../../../../util/trace', () => ({
  ...jest.requireActual('../../../../util/trace'),
  __esModule: true,
  trace: jest.fn(),
  endTrace: jest.fn(),
}));

// Default mock values for messenger actions
const DEFAULT_REMOTE_FEATURE_FLAG_STATE = {
  remoteFeatureFlags: {
    predictFeeCollection: {
      enabled: true,
      collector: '0x100c7b833bbd604a77890783439bbb9d65e31de7',
      metamaskFee: 0.02,
      providerFee: 0.02,
      waiveList: [],
    },
    predictLiveSports: {
      enabled: false,
      leagues: [],
    },
    predictMarketHighlights: {
      enabled: false,
      minimumVersion: '0.0.0',
      highlights: [],
    },
    predictWithAnyToken: {
      enabled: false,
      minimumVersion: '0.0.0',
    },
  },
  cacheTimestamp: Date.now(),
};

const REMOTE_FEATURE_FLAG_STATE_WITH_PAY_ANY_TOKEN = {
  ...DEFAULT_REMOTE_FEATURE_FLAG_STATE,
  remoteFeatureFlags: {
    ...DEFAULT_REMOTE_FEATURE_FLAG_STATE.remoteFeatureFlags,
    predictWithAnyToken: {
      enabled: true,
      minimumVersion: '0.0.0',
    },
  },
};

const REMOTE_FEATURE_FLAG_STATE_WITH_SUBSCRIPTION_FEE_WAIVER = {
  ...DEFAULT_REMOTE_FEATURE_FLAG_STATE,
  remoteFeatureFlags: {
    ...DEFAULT_REMOTE_FEATURE_FLAG_STATE.remoteFeatureFlags,
    predictSubscriptionFeeWaiverEnabled: true,
  },
};

const ELIGIBLE_PREDICT_MEMBERSHIP_BENEFITS = {
  eligible: true,
  addressRegistered: true,
  billingPeriodId: 'period-1',
  products: {
    swaps: {
      feeBips: null,
      remainingMicroUsd: null,
      exhausted: false,
    },
    perps: {
      builderFeeBips: null,
      remainingMicroUsd: null,
      exhausted: false,
    },
    predict: {
      builderCode: 'predict-pro-builder',
      remainingTxCount: 2,
      exhausted: false,
    },
  },
} satisfies SubscriptionBenefitsResponse;

const DEFAULT_NETWORK_CLIENT = {
  blockTracker: {
    checkForLatestBlock: jest.fn().mockResolvedValue(undefined),
  },
};

// Byte-exact error.message from Sentry event 21edcb35 (NSURLErrorCannotConnectToHost).
const NSURL_CANNOT_CONNECT_ERROR_MESSAGE = `Error Domain=NSURLErrorDomain Code=-1004 "Could not connect to the server." UserInfo={_kCFStreamErrorCodeKey=61, NSUnderlyingError=0x11e72e040 {Error Domain=kCFErrorDomainCFNetwork Code=-1004 "(null)" UserInfo={_NSURLErrorNWPathKey=satisfied (Path is satisfied), interface: en0[802.11], ipv4, dns, uses wifi, LQM: good, _kCFStreamErrorCodeKey=61, _kCFStreamErrorDomainKey=1}}, _NSURLErrorFailingURLSessionTaskErrorKey=LocalDataTask <23A04505-0604-4F83-ACC2-2F19E3D09182>.<445>, _NSURLErrorRelatedURLSessionTaskErrorKey=(
    "LocalDataTask <23A04505-0604-4F83-ACC2-2F19E3D09182>.<445>"
), NSLocalizedDescription=Could not connect to the server., NSErrorFailingURLStringKey=**, NSErrorFailingURLKey=**, _kCFStreamErrorDomainKey=1}
`;

const NSURL_ERROR_TIMED_OUT = -1001;
const NSURL_ERROR_SECURE_CONNECTION_FAILED = -1200;
const TIMED_OUT_DESCRIPTION = 'The request timed out.';
const SECURE_CONNECTION_FAILED_DESCRIPTION =
  'An SSL error has occurred and a secure connection to the server cannot be made.';

function nsurlErrorMessage(code: number, description: string): string {
  return NSURL_CANNOT_CONNECT_ERROR_MESSAGE.replaceAll(
    'Code=-1004',
    `Code=${code}`,
  ).replaceAll('Could not connect to the server.', description);
}

// Mock react-native-device-info for version gating
jest.mock('react-native-device-info', () => ({
  getVersion: jest.fn().mockReturnValue('99.0.0'),
}));

// Mock DevLogger (default export)
jest.mock('../../../../core/SDKConnect/utils/DevLogger', () => ({
  __esModule: true,
  default: {
    log: jest.fn(),
  },
}));

// Mock successfulFetch for geo location testing
jest.mock('@metamask/controller-utils', () => {
  const actual = jest.requireActual('@metamask/controller-utils');

  return {
    ...actual,
    successfulFetch: jest.fn(),
  };
});

// Mock analytics module
jest.mock('../../../../util/analytics/analytics', () => ({
  analytics: {
    trackEvent: jest.fn(),
    isEnabled: jest.fn(() => true),
  },
}));

const mockInvalidateQueries = jest.fn();
jest.mock('../../../../core/ReactQueryService', () => ({
  __esModule: true,
  default: {
    queryClient: {
      invalidateQueries: (...args: unknown[]) => mockInvalidateQueries(...args),
    },
  },
}));

type AllPredictControllerMessengerActions =
  MessengerActions<PredictControllerMessenger>;

type AllPredictControllerMessengerEvents =
  MessengerEvents<PredictControllerMessenger>;

type RootMessenger = Messenger<
  MockAnyNamespace,
  AllPredictControllerMessengerActions,
  AllPredictControllerMessengerEvents
>;

/**
 * Creates and returns a root messenger for testing
 *
 * @returns A messenger instance
 */
function getRootMessenger(): RootMessenger {
  return new Messenger({
    namespace: MOCK_ANY_NAMESPACE,
  });
}

const MOCK_ADDRESS = '0x1234567890123456789012345678901234567890';
const HASH_ZERO_BYTES32 =
  '0x0000000000000000000000000000000000000000000000000000000000000000';

function setActiveOrderForTest(
  controller: PredictController,
  order: PredictControllerState['activeBuyOrders'][string],
) {
  controller.updateStateForTesting((state) => {
    state.activeBuyOrders[MOCK_ADDRESS] = order;
  });
}

describe('PredictController', () => {
  let mockPolymarketProvider: jest.Mocked<PolymarketProvider>;

  function createMockPosition(
    overrides?: Partial<PredictPosition>,
  ): PredictPosition {
    return {
      id: 'position-1',
      providerId: POLYMARKET_PROVIDER_ID,
      marketId: 'market-1',
      outcomeId: 'outcome-1',
      outcome: 'Yes',
      outcomeTokenId: 'token-1',
      currentValue: 100,
      title: 'Test Market',
      icon: 'https://example.com/icon.png',
      amount: 10,
      price: 0.5,
      status: PredictPositionStatus.OPEN,
      size: 10,
      outcomeIndex: 0,
      percentPnl: 0,
      cashPnl: 0,
      claimable: false,
      initialValue: 100,
      avgPrice: 0.5,
      endDate: '2025-12-31T23:59:59Z',
      ...overrides,
    };
  }

  function createMockOrderPreview(
    overrides?: Partial<OrderPreview>,
  ): OrderPreview {
    return {
      marketId: 'market-1',
      outcomeId: 'outcome-1',
      outcomeTokenId: 'token-1',
      timestamp: Date.now(),
      side: Side.BUY,
      sharePrice: 0.5,
      maxAmountSpent: 1,
      minAmountReceived: 2,
      slippage: 0.005,
      tickSize: 0.01,
      minOrderSize: 0.01,
      negRisk: false,
      ...overrides,
    };
  }

  function createPredictMarket(
    overrides?: Partial<PredictMarket>,
  ): PredictMarket {
    return {
      id: 'market-1',
      providerId: POLYMARKET_PROVIDER_ID,
      slug: 'test-market',
      title: 'Test Market',
      description: 'Test market description',
      image: 'https://example.com/market.png',
      status: PredictMarketStatus.OPEN,
      active: true,
      recurrence: Recurrence.NONE,
      category: 'hot',
      tags: [],
      outcomes: [
        {
          id: 'outcome-1',
          providerId: POLYMARKET_PROVIDER_ID,
          marketId: 'market-1',
          title: 'Yes',
          description: 'Yes outcome',
          image: 'https://example.com/outcome.png',
          status: PredictMarketStatus.OPEN,
          active: true,
          acceptingOrders: true,
          tokens: [
            {
              id: 'token-1',
              title: 'Yes',
              price: 0.5,
            },
            {
              id: 'token-2',
              title: 'No',
              price: 0.5,
            },
          ],
          volume: 100,
          liquidity: 100,
          groupItemTitle: 'Yes',
        },
      ],
      liquidity: 100,
      volume: 100,
      ...overrides,
    };
  }

  function createMockPredictBalance(
    overrides?: Partial<PredictBalance>,
  ): PredictBalance {
    return {
      balance: 1000,
      validUntil: Date.now() + 1000,
      ...overrides,
    };
  }

  beforeEach(() => {
    mockUnlocked = true;
    mockPendingLock = false;
    mockStoreChanged = undefined;
    jest.clearAllMocks();

    // Create mock PolymarketProvider with required methods
    mockPolymarketProvider = {
      getMarkets: jest.fn(),
      listMarkets: jest.fn(),
      listFilterOptions: jest.fn(),
      searchMarkets: jest.fn(),
      getCarouselMarkets: jest.fn(),
      getMarketsByIds: jest.fn(),
      getMarketSeries: jest.fn(),
      getPositions: jest.fn(),
      getMarketDetails: jest.fn(),
      getActivity: jest.fn(),
      getCryptoPriceHistory: jest.fn(),
      placeOrder: jest.fn(),
      calculateBetAmounts: jest.fn(),
      calculateCashOutAmounts: jest.fn(),
      prepareClaim: jest.fn(),
      prepareDeposit: jest.fn(),
      getAccountState: jest.fn(),
      getBalance: jest.fn(),
      isEligible: jest.fn(),
      name: 'Polymarket',
      chainId: 137,
      getUnrealizedPnL: jest.fn(),
      previewOrder: jest.fn(),
      previewMaxBuyOrder: jest.fn(),
      prepareWithdraw: jest.fn(),
      prepareWithdrawConfirmation: jest.fn(),
      getWithdrawSimulation: jest.fn(),
      createOptimisticPositionFromPreview: jest.fn(),
      clearOptimisticPosition: jest.fn(),
      isPositionsSettling: jest.fn(),
      getCryptoTargetPrice: jest.fn(),
      invalidateAccountState: jest.fn(),
      beforePublishDepositWalletDeposit: jest.fn(),
      beforeSignClaim: jest.fn(),
      publishClaim: jest.fn(),
      sweepClaimLosers: jest.fn().mockResolvedValue([]),
      syncDepositWalletBalanceAllowanceForDepositTransaction: jest.fn(),
      refreshCryptoPriceFeedCredentials: jest.fn(),
    } as unknown as jest.Mocked<PolymarketProvider>;

    mockPolymarketProvider.getAccountState.mockResolvedValue({
      address: '0xProxyAddress' as `0x${string}`,
      isDeployed: true,
      walletType: 'safe' as const,
    });
    mockPolymarketProvider.beforePublishDepositWalletDeposit.mockResolvedValue(
      true,
    );
    mockPolymarketProvider.syncDepositWalletBalanceAllowanceForDepositTransaction.mockResolvedValue(
      undefined,
    );
    mockPolymarketProvider.publishClaim?.mockResolvedValue({
      transactionHash: undefined,
    });
    mockPolymarketProvider.getMarketDetails.mockResolvedValue(
      createPredictMarket(),
    );

    // Default safe mocks for async fire-and-forget methods
    // (prevents unhandled rejections when payWithAnyTokenConfirmation is
    // triggered by onBuyPaymentTokenChange but the async chain completes
    // after mock cleanup)
    mockPolymarketProvider.createOptimisticPositionFromPreview.mockResolvedValue(
      undefined,
    );
    mockPolymarketProvider.prepareDeposit.mockResolvedValue({
      transactions: [
        {
          params: {
            to: '0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174' as `0x${string}`,
            data: '0xa9059cbb' as `0x${string}`,
          },
          type: TransactionType.predictDeposit,
        },
      ],
      chainId: '0x89',
    });
    (addTransactionBatch as jest.Mock).mockResolvedValue({
      batchId: 'default-batch',
    });

    // Mock the PolymarketProvider constructor
    (
      PolymarketProvider as unknown as jest.MockedClass<
        typeof PolymarketProvider
      >
    ).mockImplementation(() => mockPolymarketProvider);
  });

  afterEach(() => {
    resetPolymarketEdgeBlockedForTesting();
    jest.clearAllMocks();
  });

  /**
   * Helper function to create a PredictController with proper messenger setup
   */
  function withController<ReturnValue>(
    fn: (args: {
      controller: PredictController;
      messenger: RootMessenger;
    }) => ReturnValue,
    options: {
      state?: Partial<PredictControllerState>;
      mocks?: {
        getSelectedAccount?: jest.MockedFunction<() => InternalAccount>;
        getNetworkState?: jest.MockedFunction<() => NetworkState>;
        getRemoteFeatureFlagState?: jest.MockedFunction<() => any>;
        getAccountsFromSelectedAccountGroup?: jest.MockedFunction<() => any[]>;
        estimateGas?: jest.MockedFunction<
          (
            txParams: TransactionMeta['txParams'],
            networkClientId: string,
          ) => Promise<{ gas: string; simulationFails: undefined }>
        >;
        findNetworkClientIdByChainId?: jest.MockedFunction<
          (chainId: string) => string
        >;
        getNetworkClientById?: jest.MockedFunction<(clientId: string) => any>;
        getBenefits?: jest.MockedFunction<
          () => Promise<SubscriptionBenefitsResponse>
        >;
        getGasFeeTokens?: jest.Mock;
      };
    } = {},
  ): ReturnValue {
    const { state = {}, mocks = {} } = options;

    const rootMessenger = getRootMessenger();

    // Register mock external actions
    rootMessenger.registerActionHandler(
      'AccountsController:getSelectedAccount',
      mocks.getSelectedAccount ??
        jest.fn().mockReturnValue({
          id: 'mock-account-id',
          address: '0x1234567890123456789012345678901234567890',
          metadata: { name: 'Test Account' },
        }),
    );

    rootMessenger.registerActionHandler(
      'AccountTreeController:getAccountsFromSelectedAccountGroup',
      mocks.getAccountsFromSelectedAccountGroup ??
        jest.fn().mockReturnValue([
          {
            id: 'mock-account-id',
            address: '0x1234567890123456789012345678901234567890',
            type: 'eip155:eoa',
            name: 'Test Account',
            metadata: { lastSelected: 0 },
          },
        ]),
    );

    rootMessenger.registerActionHandler(
      'NetworkController:getState',
      mocks.getNetworkState ??
        jest.fn().mockReturnValue({
          selectedNetworkClientId: 'mainnet',
        }),
    );

    rootMessenger.registerActionHandler(
      'TransactionController:estimateGas',
      mocks.estimateGas ??
        jest.fn().mockResolvedValue({
          gas: '0x5208',
          simulationFails: undefined,
        }),
    );

    rootMessenger.registerActionHandler(
      'KeyringController:signTypedMessage',
      jest.fn().mockResolvedValue('0xmocksignature'),
    );

    rootMessenger.registerActionHandler(
      'KeyringController:signPersonalMessage',
      jest.fn().mockResolvedValue('0xmocksignature'),
    );

    rootMessenger.registerActionHandler(
      'NetworkController:findNetworkClientIdByChainId',
      mocks.findNetworkClientIdByChainId ??
        jest.fn().mockReturnValue('polygon-mainnet'),
    );

    rootMessenger.registerActionHandler(
      'NetworkController:getNetworkClientById',
      mocks.getNetworkClientById ??
        jest.fn().mockReturnValue(DEFAULT_NETWORK_CLIENT),
    );

    rootMessenger.registerActionHandler(
      'RemoteFeatureFlagController:getState',
      mocks.getRemoteFeatureFlagState ??
        jest.fn().mockReturnValue(DEFAULT_REMOTE_FEATURE_FLAG_STATE),
    );

    rootMessenger.registerInitialEventPayload({
      eventType: 'RemoteFeatureFlagController:stateChange',
      getPayload: () => [
        (mocks.getRemoteFeatureFlagState?.() ??
          DEFAULT_REMOTE_FEATURE_FLAG_STATE) as never,
        [],
      ],
    });

    rootMessenger.registerActionHandler(
      'SubscriptionController:getBenefits',
      mocks.getBenefits ??
        jest.fn().mockRejectedValue(new Error('Benefits unavailable')),
    );

    rootMessenger.registerActionHandler(
      'TransactionController:getGasFeeTokens',
      mocks.getGasFeeTokens ?? jest.fn().mockResolvedValue([]),
    );

    const messenger = new Messenger<
      'PredictController',
      AllPredictControllerMessengerActions,
      AllPredictControllerMessengerEvents,
      RootMessenger
    >({
      namespace: 'PredictController',
      parent: rootMessenger,
    });

    rootMessenger.delegate({
      actions: [
        'AccountsController:getSelectedAccount',
        'AccountTreeController:getAccountsFromSelectedAccountGroup',
        'NetworkController:getState',
        'NetworkController:findNetworkClientIdByChainId',
        'NetworkController:getNetworkClientById',
        'TransactionController:estimateGas',
        'TransactionController:getGasFeeTokens',
        'KeyringController:signTypedMessage',
        'KeyringController:signPersonalMessage',
        'RemoteFeatureFlagController:getState',
        'SubscriptionController:getBenefits',
      ],
      events: [
        'TransactionController:transactionSubmitted',
        'TransactionController:transactionConfirmed',
        'TransactionController:transactionFailed',
        'TransactionController:transactionRejected',
        'TransactionController:transactionStatusUpdated',
        'RemoteFeatureFlagController:stateChange',
      ],
      messenger,
    });

    const controller = new PredictController({
      messenger,
      state,
    });

    return fn({ controller, messenger: rootMessenger });
  }

  function installOneTimeUpdateFailure({
    controller,
    shouldFail,
    errorMessage,
  }: {
    controller: PredictController;
    shouldFail: () => boolean;
    errorMessage: string;
  }): { didFail: () => boolean; restore: () => void } {
    type UpdateFn = (
      updater: (state: PredictControllerState) => void,
    ) => unknown;

    const controllerWithUpdate = controller as unknown as { update: UpdateFn };
    const originalUpdate = controllerWithUpdate.update;
    let updateFailed = false;

    controllerWithUpdate.update = (updater) => {
      if (shouldFail() && !updateFailed) {
        updateFailed = true;
        throw new Error(errorMessage);
      }

      return originalUpdate.call(controller, updater);
    };

    return {
      didFail: () => updateFailed,
      restore: () => {
        controllerWithUpdate.update = originalUpdate;
      },
    };
  }

  describe('constructor', () => {
    it('initializes with default state', () => {
      withController(({ controller }) => {
        expect(controller.state).toEqual(getDefaultPredictControllerState());
        expect(controller.state.eligibility).toEqual({
          status: 'checking',
          eligible: false,
        });
        expect(controller.state.accountMeta).toEqual({});
      });
    });

    it('gives the provider the selected EVM account address', () => {
      withController(() => {
        const [{ getSelectedAddress }] = (
          PolymarketProvider as unknown as jest.Mock
        ).mock.calls.at(-1) as [{ getSelectedAddress: () => string }];

        expect(getSelectedAddress()).toBe(MOCK_ADDRESS);
      });
    });

    it('initializes with custom state', () => {
      const customState: Partial<PredictControllerState> = {
        lastError: 'custom-error',
      };

      withController(
        ({ controller }) => {
          expect(controller.state.lastError).toBe('custom-error');
        },
        { state: customState },
      );
    });

    it('handles refreshEligibility errors in constructor', async () => {
      // Mock isEligible to throw during constructor
      const originalIsEligible = mockPolymarketProvider.isEligible;
      mockPolymarketProvider.isEligible = jest
        .fn()
        .mockRejectedValue(new Error('Eligibility check failed'));

      // Should not throw despite eligibility refresh error
      expect(() => {
        withController(({ controller }) => {
          expect(controller).toBeDefined();
        });
      }).not.toThrow();

      await new Promise((resolve) => setImmediate(resolve));
      expect(DevLogger.log).toHaveBeenCalled();

      // Restore original method
      mockPolymarketProvider.isEligible = originalIsEligible;
    });

    it('passes feature flag resolver function to polymarket provider', () => {
      withController(() => undefined);

      const constructorArgs = (
        PolymarketProvider as unknown as jest.MockedClass<
          typeof PolymarketProvider
        >
      ).mock.calls[0][0] as { getFeatureFlags?: () => unknown };

      expect(typeof constructorArgs.getFeatureFlags).toBe('function');
      expect(() => constructorArgs.getFeatureFlags?.()).not.toThrow();
    });

    it('hands the crypto price feed a new Chainlink key only when predictCryptoPriceFeed changes', () => {
      withController(({ messenger }) => {
        expect(
          mockPolymarketProvider.refreshCryptoPriceFeedCredentials,
        ).not.toHaveBeenCalled();

        messenger.publish(
          'RemoteFeatureFlagController:stateChange',
          {
            ...DEFAULT_REMOTE_FEATURE_FLAG_STATE,
            remoteFeatureFlags: {
              ...DEFAULT_REMOTE_FEATURE_FLAG_STATE.remoteFeatureFlags,
              predictLiveSports: {
                enabled: true,
                leagues: [],
              },
            },
            cacheTimestamp: 1,
          } as never,
          [],
        );

        expect(
          mockPolymarketProvider.refreshCryptoPriceFeedCredentials,
        ).not.toHaveBeenCalled();

        const updatedFlags = {
          ...DEFAULT_REMOTE_FEATURE_FLAG_STATE.remoteFeatureFlags,
          predictLiveSports: {
            enabled: true,
            leagues: [],
          },
          predictCryptoPriceFeed: {
            enabled: true,
            minimumVersion: '0.0.0',
            chainlinkApiKey: 'test-chainlink-key',
          },
        };

        messenger.publish(
          'RemoteFeatureFlagController:stateChange',
          {
            ...DEFAULT_REMOTE_FEATURE_FLAG_STATE,
            remoteFeatureFlags: updatedFlags,
            cacheTimestamp: 2,
          } as never,
          [],
        );

        expect(
          mockPolymarketProvider.refreshCryptoPriceFeedCredentials,
        ).toHaveBeenCalledTimes(1);

        messenger.publish(
          'RemoteFeatureFlagController:stateChange',
          {
            ...DEFAULT_REMOTE_FEATURE_FLAG_STATE,
            remoteFeatureFlags: {
              ...updatedFlags,
              predictWithAnyToken: {
                enabled: true,
                minimumVersion: '0.0.0',
              },
            },
            cacheTimestamp: 3,
          } as never,
          [],
        );

        expect(
          mockPolymarketProvider.refreshCryptoPriceFeedCredentials,
        ).toHaveBeenCalledTimes(1);
      });
    });

    it('subscribes to transaction events in constructor', () => {
      withController(({ controller }) => {
        // The messenger in our test setup is mocked, so we verify the controller exists
        // and that the subscription setup works without throwing errors
        expect(controller).toBeDefined();
        expect(controller.state).toBeDefined();

        // In a real scenario, the controller subscribes to these events:
        // - TransactionController:transactionSubmitted
        // - TransactionController:transactionConfirmed
        // - TransactionController:transactionFailed
        // We can verify the handlers work by testing them individually
      });
    });
  });

  describe('feature flag resolution', () => {
    it('resolves predictWithAnyToken from the effective feature flags', () => {
      withController(
        ({ controller }) => {
          expect(
            (
              controller as unknown as {
                resolveFeatureFlags: () => PredictFeatureFlags;
              }
            ).resolveFeatureFlags().predictWithAnyTokenEnabled,
          ).toBe(true);
        },
        {
          mocks: {
            getRemoteFeatureFlagState: jest
              .fn()
              .mockReturnValue(REMOTE_FEATURE_FLAG_STATE_WITH_PAY_ANY_TOKEN),
          },
        },
      );
    });
  });

  describe('markets and positions', () => {
    it('get markets successfully', async () => {
      const mockMarkets = [
        {
          id: 'm1',
          question: 'Will it rain tomorrow?',
          outcomes: ['YES', 'NO'],
        },
        {
          id: 'm2',
          question: 'Will BTC close above 70k?',
          outcomes: ['YES', 'NO'],
        },
      ];

      await withController(async ({ controller }) => {
        mockPolymarketProvider.getMarkets.mockResolvedValue({
          markets: mockMarkets as any,
          nextCursor: null,
        });

        const result = await controller.getMarkets({});

        expect(result).toEqual({
          markets: mockMarkets as any,
          nextCursor: null,
        });
        expect(controller.state.lastError).toBeNull();
        expect(mockPolymarketProvider.getMarkets).toHaveBeenCalled();
      });
    });

    it('handle errors when getting markets', async () => {
      await withController(async ({ controller }) => {
        const errorMessage = 'Network error';
        mockPolymarketProvider.getMarkets.mockRejectedValue(
          new Error(errorMessage),
        );

        await expect(controller.getMarkets({})).rejects.toThrow(errorMessage);
        expect(controller.state.lastError).toBe(errorMessage);
      });
    });

    it('lists markets by delegating to the provider', async () => {
      const mockMarkets = [
        {
          id: 'm1',
          question: 'Will it rain tomorrow?',
          outcomes: ['YES', 'NO'],
        },
      ];

      await withController(async ({ controller }) => {
        mockPolymarketProvider.listMarkets.mockResolvedValue({
          markets: mockMarkets as any,
          nextCursor: 'cursor-2',
        });

        const result = await controller.listMarkets({ order: 'liquidity' });

        expect(result).toEqual({
          markets: mockMarkets as any,
          nextCursor: 'cursor-2',
        });
        expect(mockPolymarketProvider.listMarkets).toHaveBeenCalledWith({
          order: 'liquidity',
        });
      });
    });

    it('handles errors when listing markets', async () => {
      await withController(async ({ controller }) => {
        const errorMessage = 'Network error';
        mockPolymarketProvider.listMarkets.mockRejectedValue(
          new Error(errorMessage),
        );

        await expect(controller.listMarkets({})).rejects.toThrow(errorMessage);
        expect(controller.state.lastError).toBe(errorMessage);
      });
    });

    it('lists filter options by delegating to the provider', async () => {
      const mockOptions = [
        {
          id: 'nba',
          label: 'NBA',
          source: 'hot-tags',
          params: { tagSlugs: ['nba'], order: 'volume24hr', status: 'open' },
        },
      ];

      await withController(async ({ controller }) => {
        mockPolymarketProvider.listFilterOptions.mockResolvedValue(
          mockOptions as any,
        );

        const result = await controller.listFilterOptions({
          source: 'hot-tags',
          baseTagSlug: 'all',
        });

        expect(result).toEqual(mockOptions);
        expect(mockPolymarketProvider.listFilterOptions).toHaveBeenCalledWith({
          source: 'hot-tags',
          baseTagSlug: 'all',
        });
      });
    });

    it('handles errors when listing filter options', async () => {
      await withController(async ({ controller }) => {
        const errorMessage = 'Network error';
        mockPolymarketProvider.listFilterOptions.mockRejectedValue(
          new Error(errorMessage),
        );

        await expect(
          controller.listFilterOptions({ source: 'hot-tags' }),
        ).rejects.toThrow(errorMessage);
        expect(controller.state.lastError).toBe(errorMessage);
      });
    });

    it('searches markets successfully', async () => {
      const mockMarkets = [
        {
          id: 'm1',
          question: 'Will it rain tomorrow?',
          outcomes: ['YES', 'NO'],
        },
      ];

      await withController(async ({ controller }) => {
        mockPolymarketProvider.searchMarkets.mockResolvedValue({
          markets: mockMarkets,
          totalResults: mockMarkets.length,
        } as any);

        const result = await controller.searchMarkets({ q: ' rain ' });

        expect(result).toEqual({
          markets: mockMarkets,
          totalResults: mockMarkets.length,
        });
        expect(mockPolymarketProvider.searchMarkets).toHaveBeenCalledWith({
          q: 'rain',
        });
      });
    });

    it('returns empty search results for an empty search query', async () => {
      await withController(async ({ controller }) => {
        await expect(controller.searchMarkets({ q: '   ' })).resolves.toEqual({
          markets: [],
          totalResults: 0,
        });
        expect(mockPolymarketProvider.searchMarkets).not.toHaveBeenCalled();
      });
    });

    it('handle errors when getting positions', async () => {
      await withController(async ({ controller }) => {
        const errorMessage = 'Positions fetch failed';
        mockPolymarketProvider.getPositions.mockRejectedValue(
          new Error(errorMessage),
        );

        await expect(
          controller.getPositions({
            address: '0x1234567890123456789012345678901234567890',
          }),
        ).rejects.toThrow(errorMessage);
        expect(controller.state.lastError).toBe(errorMessage);
      });
    });

    describe('getCarouselMarkets', () => {
      it('returns markets from provider', async () => {
        const mockMarkets = [{ id: 'carousel-1' }, { id: 'carousel-2' }];

        await withController(async ({ controller }) => {
          mockPolymarketProvider.getCarouselMarkets.mockResolvedValue(
            mockMarkets as any,
          );

          const result = await controller.getCarouselMarkets();

          expect(result).toEqual(mockMarkets as any);
          expect(mockPolymarketProvider.getCarouselMarkets).toHaveBeenCalled();
        });
      });

      it('updates state on success', async () => {
        await withController(async ({ controller }) => {
          controller.updateStateForTesting((state) => {
            state.lastError = 'Previous error';
          });
          mockPolymarketProvider.getCarouselMarkets.mockResolvedValue([]);

          await controller.getCarouselMarkets();

          expect(controller.state.lastError).toBeNull();
          expect(controller.state.lastUpdateTimestamp).toBeGreaterThan(0);
        });
      });

      it('updates lastError on failure and throws', async () => {
        const errorMessage = 'Carousel failed';

        await withController(async ({ controller }) => {
          mockPolymarketProvider.getCarouselMarkets.mockRejectedValue(
            new Error(errorMessage),
          );

          await expect(controller.getCarouselMarkets()).rejects.toThrow(
            errorMessage,
          );
          expect(controller.state.lastError).toBe(errorMessage);
        });
      });

      it('returns empty array when provider method is not available', async () => {
        await withController(async ({ controller }) => {
          (
            mockPolymarketProvider as unknown as {
              getCarouselMarkets?: () => Promise<unknown[]>;
            }
          ).getCarouselMarkets = undefined;

          const result = await controller.getCarouselMarkets();

          expect(result).toEqual([]);
          expect(controller.state.lastError).toBeNull();
        });
      });
    });
  });

  describe('invalidateBalanceCache', () => {
    beforeEach(() => {
      jest.useFakeTimers();
      jest.setSystemTime(new Date('2024-01-01T00:00:00.000Z'));
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it('drops the cached optimistic balance case-insensitively so getBalance fetches fresh data', async () => {
      const now = Date.now();
      mockPolymarketProvider.getBalance.mockResolvedValue(420);

      await withController(
        async ({ controller }) => {
          expect(await controller.getBalance({})).toBe(1500);
          expect(mockPolymarketProvider.getBalance).not.toHaveBeenCalled();

          controller.invalidateBalanceCache(MOCK_ADDRESS.toLowerCase());

          expect(await controller.getBalance({})).toBe(420);
          expect(mockPolymarketProvider.getBalance).toHaveBeenCalledTimes(1);
        },
        {
          state: {
            balances: {
              [MOCK_ADDRESS]: createMockPredictBalance({
                balance: 1500,
                validUntil: now + 30_000,
              }),
            },
          },
        },
      );
    });

    it('defaults to the selected EVM account and is a no-op when empty or uncached', () => {
      withController(({ controller }) => {
        controller.invalidateBalanceCache();
        expect(controller.state.balances).toEqual({});
      });

      withController(
        ({ controller }) => {
          controller.invalidateBalanceCache();
          expect(controller.state.balances).toEqual({});
        },
        {
          state: {
            balances: {
              [MOCK_ADDRESS]: createMockPredictBalance({
                balance: 900,
                validUntil: Date.now() + 30_000,
              }),
            },
          },
        },
      );

      withController(
        ({ controller }) => {
          controller.invalidateBalanceCache();
          expect(controller.state.balances[MOCK_ADDRESS]?.balance).toBe(900);
        },
        {
          mocks: {
            getAccountsFromSelectedAccountGroup: jest.fn().mockReturnValue([]),
          },
          state: {
            balances: {
              [MOCK_ADDRESS]: createMockPredictBalance({
                balance: 900,
                validUntil: Date.now() + 30_000,
              }),
            },
          },
        },
      );
    });
  });

  describe('isPositionsSettling', () => {
    it('asks the provider about the given address', () => {
      withController(({ controller }) => {
        mockPolymarketProvider.isPositionsSettling.mockReturnValue(true);

        expect(controller.isPositionsSettling('0xabc')).toBe(true);
        expect(mockPolymarketProvider.isPositionsSettling).toHaveBeenCalledWith(
          '0xabc',
        );
      });
    });

    it('defaults to the selected EVM account', () => {
      withController(({ controller }) => {
        mockPolymarketProvider.isPositionsSettling.mockReturnValue(false);

        expect(controller.isPositionsSettling()).toBe(false);
        expect(mockPolymarketProvider.isPositionsSettling).toHaveBeenCalledWith(
          MOCK_ADDRESS,
        );
      });
    });

    it('returns false without asking the provider when no EVM account is selected', () => {
      withController(
        ({ controller }) => {
          expect(controller.isPositionsSettling()).toBe(false);
          expect(
            mockPolymarketProvider.isPositionsSettling,
          ).not.toHaveBeenCalled();
        },
        {
          mocks: {
            getAccountsFromSelectedAccountGroup: jest.fn().mockReturnValue([]),
          },
        },
      );
    });
  });

  describe('getMarket', () => {
    it('get market details successfully with default provider', async () => {
      const mockMarket = {
        id: 'market-1',
        question: 'Will it rain tomorrow?',
        outcomes: ['YES', 'NO'],
        status: 'open',
      };

      await withController(async ({ controller }) => {
        mockPolymarketProvider.getMarketDetails = jest
          .fn()
          .mockResolvedValue(mockMarket);

        const result = await controller.getMarket({ marketId: 'market-1' });

        expect(result).toEqual(mockMarket);
        expect(controller.state.lastError).toBeNull();
        expect(controller.state.lastUpdateTimestamp).toBeGreaterThan(0);
        expect(mockPolymarketProvider.getMarketDetails).toHaveBeenCalledWith({
          marketId: 'market-1',
        });
      });
    });

    it('get market details successfully with custom provider', async () => {
      const mockMarket = {
        id: 'market-2',
        question: 'Will BTC hit 100k?',
        outcomes: ['YES', 'NO'],
      };

      await withController(async ({ controller }) => {
        mockPolymarketProvider.getMarketDetails = jest
          .fn()
          .mockResolvedValue(mockMarket);

        const result = await controller.getMarket({
          marketId: 'market-2',
        });

        expect(result).toEqual(mockMarket);
        expect(mockPolymarketProvider.getMarketDetails).toHaveBeenCalledWith({
          marketId: 'market-2',
        });
      });
    });

    it('throw error when marketId is empty', async () => {
      await withController(async ({ controller }) => {
        await expect(controller.getMarket({ marketId: '' })).rejects.toThrow(
          'marketId is required',
        );
      });
    });

    it('handle error when getMarketDetails throws', async () => {
      await withController(async ({ controller }) => {
        const errorMessage = 'Failed to fetch market';
        mockPolymarketProvider.getMarketDetails = jest
          .fn()
          .mockRejectedValue(new Error(errorMessage));

        await expect(
          controller.getMarket({ marketId: 'market-1' }),
        ).rejects.toThrow(errorMessage);

        expect(controller.state.lastError).toBe(errorMessage);
        expect(controller.state.lastUpdateTimestamp).toBeGreaterThan(0);
      });
    });

    it('handle non-Error objects thrown by getMarketDetails', async () => {
      await withController(async ({ controller }) => {
        mockPolymarketProvider.getMarketDetails = jest
          .fn()
          .mockRejectedValue('String error');

        await expect(
          controller.getMarket({ marketId: 'market-1' }),
        ).rejects.toThrow('PREDICT_MARKET_DETAILS_FAILED');

        expect(controller.state.lastError).toBe(
          'PREDICT_MARKET_DETAILS_FAILED',
        );
      });
    });

    it('convert number marketId to string', async () => {
      const mockMarket = { id: '123', question: 'Test?' };

      await withController(async ({ controller }) => {
        mockPolymarketProvider.getMarketDetails = jest
          .fn()
          .mockResolvedValue(mockMarket);

        const result = await controller.getMarket({ marketId: 123 as any });

        expect(result).toEqual(mockMarket);
        expect(mockPolymarketProvider.getMarketDetails).toHaveBeenCalledWith({
          marketId: '123',
        });
      });
    });
  });

  describe('getPriceHistory', () => {
    const mockPriceHistory = [
      { timestamp: 1234567890, price: 0.45 },
      { timestamp: 1234567900, price: 0.47 },
    ];

    it('get price history successfully with single provider', async () => {
      await withController(async ({ controller }) => {
        mockPolymarketProvider.getPriceHistory = jest
          .fn()
          .mockResolvedValue(mockPriceHistory);

        const result = await controller.getPriceHistory({
          marketId: 'market-1',
        });

        expect(result).toEqual(mockPriceHistory);
        expect(controller.state.lastError).toBeNull();
        expect(controller.state.lastUpdateTimestamp).toBeGreaterThan(0);
        expect(mockPolymarketProvider.getPriceHistory).toHaveBeenCalledWith({
          marketId: 'market-1',
        });
      });
    });

    it('get price history with fidelity and interval parameters', async () => {
      await withController(async ({ controller }) => {
        mockPolymarketProvider.getPriceHistory = jest
          .fn()
          .mockResolvedValue(mockPriceHistory);

        const result = await controller.getPriceHistory({
          marketId: 'market-1',
          fidelity: 100,
          interval: '1h' as any,
        });

        expect(result).toEqual(mockPriceHistory);
        expect(mockPolymarketProvider.getPriceHistory).toHaveBeenCalledWith({
          marketId: 'market-1',
          fidelity: 100,
          interval: '1h',
        });
      });
    });

    it('handle empty results from providers', async () => {
      await withController(async ({ controller }) => {
        mockPolymarketProvider.getPriceHistory = jest
          .fn()
          .mockResolvedValue([]);

        const result = await controller.getPriceHistory({
          marketId: 'market-1',
        });

        expect(result).toEqual([]);
        expect(controller.state.lastError).toBeNull();
      });
    });

    it('handle undefined results from providers', async () => {
      await withController(async ({ controller }) => {
        mockPolymarketProvider.getPriceHistory = jest
          .fn()
          .mockResolvedValue(undefined);

        const result = await controller.getPriceHistory({
          marketId: 'market-1',
        });

        expect(result).toEqual([]);
        expect(controller.state.lastError).toBeNull();
      });
    });

    it('handle error when getPriceHistory throws', async () => {
      await withController(async ({ controller }) => {
        const errorMessage = 'Failed to fetch price history';
        mockPolymarketProvider.getPriceHistory = jest
          .fn()
          .mockRejectedValue(new Error(errorMessage));

        await expect(
          controller.getPriceHistory({ marketId: 'market-1' }),
        ).rejects.toThrow(errorMessage);

        expect(controller.state.lastError).toBe(errorMessage);
        expect(controller.state.lastUpdateTimestamp).toBeGreaterThan(0);
      });
    });

    it('handle non-Error objects thrown by getPriceHistory', async () => {
      await withController(async ({ controller }) => {
        mockPolymarketProvider.getPriceHistory = jest
          .fn()
          .mockRejectedValue('String error');

        await expect(
          controller.getPriceHistory({ marketId: 'market-1' }),
        ).rejects.toBe('String error');

        expect(controller.state.lastError).toBe('PREDICT_PRICE_HISTORY_FAILED');
      });
    });
  });

  describe('getCryptoPriceHistory', () => {
    const mockCryptoPriceHistory = [
      { timestamp: 1234567890, value: 65000 },
      { timestamp: 1234567900, value: 65100 },
    ];

    it('delegates to provider.getCryptoPriceHistory', async () => {
      await withController(async ({ controller }) => {
        mockPolymarketProvider.getCryptoPriceHistory = jest
          .fn()
          .mockResolvedValue(mockCryptoPriceHistory);

        const params = {
          symbol: 'BTC',
          eventStartTime: '2025-01-01T00:00:00Z',
          variant: 'hourly',
        };

        const result = await controller.getCryptoPriceHistory(params);

        expect(result).toEqual(mockCryptoPriceHistory);
        expect(
          mockPolymarketProvider.getCryptoPriceHistory,
        ).toHaveBeenCalledWith(params);
        expect(trace).toHaveBeenCalledWith(
          expect.objectContaining({
            name: TraceName.PredictGetCryptoPriceHistory,
            tags: expect.objectContaining({
              symbol: 'BTC',
              variant: 'hourly',
            }),
          }),
        );
      });
    });

    it('returns empty array when provider method is undefined', async () => {
      await withController(async ({ controller }) => {
        (
          mockPolymarketProvider as unknown as {
            getCryptoPriceHistory?: (params: {
              symbol: string;
              eventStartTime: string;
              variant: string;
              endDate?: string;
            }) => Promise<unknown[]>;
          }
        ).getCryptoPriceHistory = undefined;

        const result = await controller.getCryptoPriceHistory({
          symbol: 'ETH',
          eventStartTime: '2025-01-01T00:00:00Z',
          variant: 'daily',
        });

        expect(result).toEqual([]);
      });
    });

    it('sets lastError and ends trace when getCryptoPriceHistory throws', async () => {
      await withController(async ({ controller }) => {
        const errorMessage = 'Failed to fetch crypto price history';
        mockPolymarketProvider.getCryptoPriceHistory = jest
          .fn()
          .mockRejectedValue(new Error(errorMessage));

        await expect(
          controller.getCryptoPriceHistory({
            symbol: 'BTC',
            eventStartTime: '2025-01-01T00:00:00Z',
            variant: 'hourly',
          }),
        ).rejects.toThrow(errorMessage);

        expect(controller.state.lastError).toBe(errorMessage);
        expect(controller.state.lastUpdateTimestamp).toBeGreaterThan(0);
        expect(endTrace).toHaveBeenCalledWith(
          expect.objectContaining({
            name: TraceName.PredictGetCryptoPriceHistory,
            data: expect.objectContaining({
              success: false,
              error: errorMessage,
            }),
          }),
        );
      });
    });

    it('uses crypto price history error code for non-Error failures', async () => {
      await withController(async ({ controller }) => {
        mockPolymarketProvider.getCryptoPriceHistory = jest
          .fn()
          .mockRejectedValue('String error');

        await expect(
          controller.getCryptoPriceHistory({
            symbol: 'BTC',
            eventStartTime: '2025-01-01T00:00:00Z',
            variant: 'hourly',
          }),
        ).rejects.toBe('String error');

        expect(controller.state.lastError).toBe(
          PREDICT_ERROR_CODES.CRYPTO_PRICE_HISTORY_FAILED,
        );
      });
    });
  });

  describe('getCryptoTargetPrice', () => {
    it('returns price from provider when available', async () => {
      await withController(async ({ controller }) => {
        mockPolymarketProvider.getCryptoTargetPrice = jest
          .fn()
          .mockResolvedValue(42000);

        const result = await controller.getCryptoTargetPrice({
          eventId: 'event-123',
          symbol: 'BTC',
          eventStartTime: '2025-01-01T00:00:00Z',
          variant: 'up',
          endDate: '2025-01-02',
        });

        expect(result).toBe(42000);
        expect(
          mockPolymarketProvider.getCryptoTargetPrice,
        ).toHaveBeenCalledWith(expect.objectContaining({ symbol: 'BTC' }));
      });
    });

    it('falls back to event price to beat when provider returns null', async () => {
      await withController(async ({ controller }) => {
        mockPolymarketProvider.getCryptoTargetPrice = jest
          .fn()
          .mockResolvedValue(null);
        mockPolymarketProvider.getMarketDetails = jest.fn().mockResolvedValue({
          priceToBeat: 75749.02,
          outcomes: [{ groupItemThreshold: 41500 }],
        });

        const result = await controller.getCryptoTargetPrice({
          eventId: 'event-123',
          symbol: 'BTC',
          eventStartTime: '2025-01-01T00:00:00Z',
          variant: 'up',
          endDate: '2025-01-02',
        });

        expect(result).toBe(75749.02);
        expect(mockPolymarketProvider.getMarketDetails).toHaveBeenCalledWith({
          marketId: 'event-123',
        });
      });
    });

    it('falls back to groupItemThreshold when provider and event price to beat are unavailable', async () => {
      await withController(async ({ controller }) => {
        mockPolymarketProvider.getCryptoTargetPrice = jest
          .fn()
          .mockResolvedValue(null);
        mockPolymarketProvider.getMarketDetails = jest.fn().mockResolvedValue({
          outcomes: [{ groupItemThreshold: 41500 }],
        });

        const result = await controller.getCryptoTargetPrice({
          eventId: 'event-123',
          symbol: 'BTC',
          eventStartTime: '2025-01-01T00:00:00Z',
          variant: 'up',
          endDate: '2025-01-02',
        });

        expect(result).toBe(41500);
        expect(mockPolymarketProvider.getMarketDetails).toHaveBeenCalledWith({
          marketId: 'event-123',
        });
      });
    });

    it('returns null when both provider and fallback fail', async () => {
      await withController(async ({ controller }) => {
        mockPolymarketProvider.getCryptoTargetPrice = jest
          .fn()
          .mockResolvedValue(null);
        mockPolymarketProvider.getMarketDetails = jest
          .fn()
          .mockRejectedValue(new Error('Network error'));

        const result = await controller.getCryptoTargetPrice({
          eventId: 'event-123',
          symbol: 'BTC',
          eventStartTime: '2025-01-01T00:00:00Z',
          variant: 'up',
          endDate: '2025-01-02',
        });

        expect(result).toBeNull();
      });
    });

    it('returns null when fallback market has no outcomes', async () => {
      await withController(async ({ controller }) => {
        mockPolymarketProvider.getCryptoTargetPrice = jest
          .fn()
          .mockResolvedValue(null);
        mockPolymarketProvider.getMarketDetails = jest
          .fn()
          .mockResolvedValue({ outcomes: [] });

        const result = await controller.getCryptoTargetPrice({
          eventId: 'event-123',
          symbol: 'BTC',
          eventStartTime: '2025-01-01T00:00:00Z',
          variant: 'up',
          endDate: '2025-01-02',
        });

        expect(result).toBeNull();
      });
    });
  });

  describe('getPrices', () => {
    const mockPrices = {
      'token-1': { BUY: 0.65, SELL: 0.64 },
      'token-2': { BUY: 0.35, SELL: 0.34 },
    };

    const createPriceQuery = (outcomeTokenId: string) => ({
      marketId: `market-${outcomeTokenId}`,
      outcomeId: `outcome-${outcomeTokenId}`,
      outcomeTokenId,
    });

    const createPriceResponse = (outcomeTokenIds: string[]) => ({
      providerId: POLYMARKET_PROVIDER_ID,
      results: outcomeTokenIds.map((outcomeTokenId) => ({
        marketId: `market-${outcomeTokenId}`,
        outcomeId: `outcome-${outcomeTokenId}`,
        outcomeTokenId,
        entry: { buy: 0.65, sell: 0.64 },
      })),
    });

    type GetPricesMock = jest.Mock<
      ReturnType<PolymarketProvider['getPrices']>,
      Parameters<PolymarketProvider['getPrices']>
    >;

    const mockGetPrices = (): GetPricesMock => {
      const getPrices = jest.fn<
        ReturnType<PolymarketProvider['getPrices']>,
        Parameters<PolymarketProvider['getPrices']>
      >();
      mockPolymarketProvider.getPrices = getPrices;
      return getPrices;
    };

    it('get prices successfully with single provider', async () => {
      await withController(async ({ controller }) => {
        mockPolymarketProvider.getPrices = jest
          .fn()
          .mockResolvedValue(mockPrices);

        const result = await controller.getPrices({
          queries: [
            {
              marketId: 'market-1',
              outcomeId: 'outcome-1',
              outcomeTokenId: 'token-1',
            },
            {
              marketId: 'market-2',
              outcomeId: 'outcome-2',
              outcomeTokenId: 'token-2',
            },
          ],
        });

        expect(result).toEqual(mockPrices);
        expect(controller.state.lastError).toBeNull();
        expect(controller.state.lastUpdateTimestamp).toBeGreaterThan(0);
        expect(mockPolymarketProvider.getPrices).toHaveBeenCalledWith({
          queries: [
            {
              marketId: 'market-1',
              outcomeId: 'outcome-1',
              outcomeTokenId: 'token-1',
            },
            {
              marketId: 'market-2',
              outcomeId: 'outcome-2',
              outcomeTokenId: 'token-2',
            },
          ],
        });
      });
    });

    it('default to polymarket provider when providerId is not specified', async () => {
      await withController(async ({ controller }) => {
        mockPolymarketProvider.getPrices = jest
          .fn()
          .mockResolvedValue(mockPrices);

        const result = await controller.getPrices({
          queries: [
            {
              marketId: 'market-1',
              outcomeId: 'outcome-1',
              outcomeTokenId: 'token-1',
            },
          ],
        });

        expect(result).toEqual(mockPrices);
        expect(mockPolymarketProvider.getPrices).toHaveBeenCalled();
      });
    });

    it('handle empty bookParams array', async () => {
      await withController(async ({ controller }) => {
        mockPolymarketProvider.getPrices = jest.fn().mockResolvedValue({
          providerId: POLYMARKET_PROVIDER_ID,
          results: [],
        });

        const result = await controller.getPrices({
          queries: [],
        });

        expect(result).toEqual({
          providerId: POLYMARKET_PROVIDER_ID,
          results: [],
        });
        expect(mockPolymarketProvider.getPrices).toHaveBeenCalledWith({
          queries: [],
        });
        expect(controller.state.lastError).toBeNull();
      });
    });

    it('handle prices with only BUY side', async () => {
      const mockBuyPrices = {
        'token-1': { BUY: 0.65 },
        'token-2': { BUY: 0.35 },
      };

      await withController(async ({ controller }) => {
        mockPolymarketProvider.getPrices = jest
          .fn()
          .mockResolvedValue(mockBuyPrices);

        const result = await controller.getPrices({
          queries: [
            {
              marketId: 'market-1',
              outcomeId: 'outcome-1',
              outcomeTokenId: 'token-1',
            },
            {
              marketId: 'market-2',
              outcomeId: 'outcome-2',
              outcomeTokenId: 'token-2',
            },
          ],
        });

        expect(result).toEqual(mockBuyPrices);
      });
    });

    it('handle prices with only SELL side', async () => {
      const mockSellPrices = {
        'token-1': { SELL: 0.64 },
        'token-2': { SELL: 0.34 },
      };

      await withController(async ({ controller }) => {
        mockPolymarketProvider.getPrices = jest
          .fn()
          .mockResolvedValue(mockSellPrices);

        const result = await controller.getPrices({
          queries: [
            {
              marketId: 'market-1',
              outcomeId: 'outcome-1',
              outcomeTokenId: 'token-1',
            },
            {
              marketId: 'market-2',
              outcomeId: 'outcome-2',
              outcomeTokenId: 'token-2',
            },
          ],
        });

        expect(result).toEqual(mockSellPrices);
      });
    });

    it('handle error when getPrices throws', async () => {
      await withController(async ({ controller }) => {
        const errorMessage = 'Failed to fetch prices';
        mockPolymarketProvider.getPrices = jest
          .fn()
          .mockRejectedValue(new Error(errorMessage));

        await expect(
          controller.getPrices({
            queries: [
              {
                marketId: 'market-1',
                outcomeId: 'outcome-1',
                outcomeTokenId: 'token-1',
              },
            ],
          }),
        ).rejects.toThrow(errorMessage);

        expect(controller.state.lastError).toBe(errorMessage);
        expect(controller.state.lastUpdateTimestamp).toBeGreaterThan(0);
      });
    });

    it('handle non-Error objects thrown by getPrices', async () => {
      await withController(async ({ controller }) => {
        mockPolymarketProvider.getPrices = jest
          .fn()
          .mockRejectedValue('String error');

        await expect(
          controller.getPrices({
            queries: [
              {
                marketId: 'market-1',
                outcomeId: 'outcome-1',
                outcomeTokenId: 'token-1',
              },
            ],
          }),
        ).rejects.toBe('String error');

        expect(controller.state.lastError).toBe('PREDICT_UNKNOWN_ERROR');
      });
    });

    it('clear previous errors on successful call', async () => {
      await withController(async ({ controller }) => {
        // First, set an error state
        controller.updateStateForTesting((state) => {
          state.lastError = 'Previous error';
        });

        mockPolymarketProvider.getPrices = jest
          .fn()
          .mockResolvedValue(mockPrices);

        await controller.getPrices({
          queries: [
            {
              marketId: 'market-1',
              outcomeId: 'outcome-1',
              outcomeTokenId: 'token-1',
            },
          ],
        });

        expect(controller.state.lastError).toBeNull();
      });
    });

    it('shares one provider request while keeping each caller query order and ids', async () => {
      await withController(async ({ controller }) => {
        const firstQueries = [
          {
            marketId: 'market-first-1',
            outcomeId: 'outcome-first-1',
            outcomeTokenId: 'token-1',
          },
          {
            marketId: 'market-first-2',
            outcomeId: 'outcome-first-2',
            outcomeTokenId: 'token-2',
          },
        ];
        const secondQueries = [
          {
            marketId: 'market-second-2',
            outcomeId: 'outcome-second-2',
            outcomeTokenId: 'token-2',
          },
          {
            marketId: 'market-second-1',
            outcomeId: 'outcome-second-1',
            outcomeTokenId: 'token-1',
          },
        ];
        const response = {
          providerId: POLYMARKET_PROVIDER_ID,
          results: [
            {
              marketId: 'market-first-1',
              outcomeId: 'outcome-first-1',
              outcomeTokenId: 'token-1',
              entry: { buy: 0.65, sell: 0.64 },
            },
            {
              marketId: 'market-first-2',
              outcomeId: 'outcome-first-2',
              outcomeTokenId: 'token-2',
              entry: { buy: 0.35, sell: 0.34 },
            },
          ],
        };
        let resolvePrices: (value: typeof response) => void = () => undefined;
        const pendingPrices = new Promise<typeof response>((resolve) => {
          resolvePrices = resolve;
        });
        const getPrices = mockGetPrices();
        getPrices.mockImplementation(async () => pendingPrices);

        const firstCall = controller.getPrices({ queries: firstQueries });
        const secondCall = controller.getPrices({ queries: secondQueries });
        resolvePrices(response);

        const [firstResult, secondResult] = await Promise.all([
          firstCall,
          secondCall,
        ]);

        expect(firstResult).toEqual(response);
        expect(secondResult).toEqual({
          providerId: POLYMARKET_PROVIDER_ID,
          results: [
            {
              marketId: 'market-second-2',
              outcomeId: 'outcome-second-2',
              outcomeTokenId: 'token-2',
              entry: { buy: 0.35, sell: 0.34 },
            },
            {
              marketId: 'market-second-1',
              outcomeId: 'outcome-second-1',
              outcomeTokenId: 'token-1',
              entry: { buy: 0.65, sell: 0.64 },
            },
          ],
        });
        expect(getPrices).toHaveBeenCalledTimes(1);
        expect(getPrices).toHaveBeenCalledWith({ queries: firstQueries });
      });
    });

    it('emits one price trace for concurrent calls sharing a provider request', async () => {
      await withController(async ({ controller }) => {
        const response = createPriceResponse(['token-1']);
        let resolvePrices: (value: typeof response) => void = () => undefined;
        const pendingPrices = new Promise<typeof response>((resolve) => {
          resolvePrices = resolve;
        });
        const getPrices = mockGetPrices();
        getPrices.mockImplementation(async () => pendingPrices);

        const firstCall = controller.getPrices({
          queries: [createPriceQuery('token-1')],
        });
        const secondCall = controller.getPrices({
          queries: [createPriceQuery('token-1')],
        });
        resolvePrices(response);
        await Promise.all([firstCall, secondCall]);

        const mockTrace = trace as jest.Mock;
        const mockEndTrace = endTrace as jest.Mock;
        const priceTraceStarts = mockTrace.mock.calls.filter(
          ([config]) => config?.name === TraceName.PredictGetPrices,
        );
        const priceTraceEnds = mockEndTrace.mock.calls.filter(
          ([config]) => config?.name === TraceName.PredictGetPrices,
        );

        expect(priceTraceStarts).toHaveLength(1);
        expect(priceTraceEnds).toHaveLength(1);
      });
    });

    it('keeps concurrent calls with different token ids separate', async () => {
      await withController(async ({ controller }) => {
        const firstResponse = createPriceResponse(['token-1']);
        const secondResponse = createPriceResponse(['token-2']);
        const getPrices = mockGetPrices();
        getPrices
          .mockResolvedValueOnce(firstResponse)
          .mockResolvedValueOnce(secondResponse);

        const firstCall = controller.getPrices({
          queries: [createPriceQuery('token-1')],
        });
        const secondCall = controller.getPrices({
          queries: [createPriceQuery('token-2')],
        });
        const [firstResult, secondResult] = await Promise.all([
          firstCall,
          secondCall,
        ]);

        expect(firstResult).toEqual(firstResponse);
        expect(secondResult).toEqual(secondResponse);
        expect(getPrices).toHaveBeenCalledTimes(2);
      });
    });

    it('starts a new provider request after a successful call settles', async () => {
      await withController(async ({ controller }) => {
        const response = createPriceResponse(['token-1']);
        const getPrices = mockGetPrices();
        getPrices.mockResolvedValue(response);
        const queries = [createPriceQuery('token-1')];

        await controller.getPrices({ queries });
        await controller.getPrices({ queries });

        expect(getPrices).toHaveBeenCalledTimes(2);
      });
    });

    it('shares an empty provider response across concurrent callers', async () => {
      await withController(async ({ controller }) => {
        const emptyResponse = {
          providerId: POLYMARKET_PROVIDER_ID,
          results: [],
        };
        const getPrices = mockGetPrices();
        getPrices.mockResolvedValue(emptyResponse);
        const queries = [createPriceQuery('token-1')];

        const [firstResult, secondResult] = await Promise.all([
          controller.getPrices({ queries }),
          controller.getPrices({ queries }),
        ]);

        expect(firstResult).toEqual(emptyResponse);
        expect(secondResult).toEqual(emptyResponse);
        expect(getPrices).toHaveBeenCalledTimes(1);
      });
    });

    it('starts a new provider request after an empty response settles', async () => {
      await withController(async ({ controller }) => {
        const emptyResponse = {
          providerId: POLYMARKET_PROVIDER_ID,
          results: [],
        };
        const recoveryResponse = createPriceResponse(['token-1']);
        const getPrices = mockGetPrices();
        getPrices
          .mockResolvedValueOnce(emptyResponse)
          .mockResolvedValueOnce(recoveryResponse);
        const queries = [createPriceQuery('token-1')];

        await expect(controller.getPrices({ queries })).resolves.toEqual(
          emptyResponse,
        );
        await expect(controller.getPrices({ queries })).resolves.toEqual(
          recoveryResponse,
        );

        expect(getPrices).toHaveBeenCalledTimes(2);
      });
    });

    it('shares a provider rejection across concurrent calls', async () => {
      await withController(async ({ controller }) => {
        const error = new Error('Failed to fetch prices');
        let rejectPrices: (reason: Error) => void = () => undefined;
        const pendingPrices = new Promise<never>((_resolve, reject) => {
          rejectPrices = reject;
        });
        const getPrices = mockGetPrices();
        getPrices.mockImplementation(async () => pendingPrices);
        const queries = [createPriceQuery('token-1')];

        const firstCall = controller.getPrices({ queries });
        const secondCall = controller.getPrices({ queries });
        rejectPrices(error);

        await expect(firstCall).rejects.toBe(error);
        await expect(secondCall).rejects.toBe(error);
        expect(getPrices).toHaveBeenCalledTimes(1);
      });
    });

    it('starts a new provider request after a rejected call settles', async () => {
      await withController(async ({ controller }) => {
        const error = new Error('Failed to fetch prices');
        const recoveryResponse = createPriceResponse(['token-1']);
        const getPrices = mockGetPrices();
        getPrices
          .mockRejectedValueOnce(error)
          .mockResolvedValueOnce(recoveryResponse);
        const queries = [createPriceQuery('token-1')];

        await expect(controller.getPrices({ queries })).rejects.toBe(error);
        await expect(controller.getPrices({ queries })).resolves.toEqual(
          recoveryResponse,
        );

        expect(getPrices).toHaveBeenCalledTimes(2);
      });
    });
  });

  describe('placeOrder', () => {
    it('place order successfully via provider', async () => {
      const mockResult = {
        success: true as const,
        response: {
          id: 'order-123',
          spentAmount: '100',
          receivedAmount: '200',
        },
      };
      await withController(async ({ controller }) => {
        mockPolymarketProvider.placeOrder.mockResolvedValue(mockResult);

        const preview = createMockOrderPreview({
          marketId: 'market-1',
          outcomeId: 'outcome-1',
          outcomeTokenId: 'token-1',
          side: Side.BUY,
        });

        const result = await controller.placeOrder({
          preview,
        });

        expect(mockPolymarketProvider.placeOrder).toHaveBeenCalledWith(
          expect.objectContaining({
            preview,
            signer: expect.objectContaining({
              address: '0x1234567890123456789012345678901234567890',
            }),
          }),
        );
        expect(mockPolymarketProvider.getMarketDetails).toHaveBeenCalledWith({
          marketId: 'market-1',
        });

        expect(result).toEqual(mockResult);
      });
    });

    it('restores standard fees when membership policy is unavailable at submission', async () => {
      await withController(
        async ({ controller }) => {
          mockPolymarketProvider.placeOrder.mockResolvedValue({
            success: true as const,
            response: {
              id: 'order-123',
              spentAmount: '100',
              receivedAmount: '200',
            },
          });

          const standardFees = {
            metamaskFee: 0.2,
            providerFee: 0.3,
            totalFee: 0.5,
            totalFeePercentage: 5,
            collector: '0x1111111111111111111111111111111111111111',
            executors: ['0x2222222222222222222222222222222222222222'],
            permit2Enabled: true,
          } as NonNullable<OrderPreview['fees']>;
          const preview = createMockOrderPreview({
            feePolicy: {
              builderCode: 'predict-pro-builder',
            },
            fees: {
              ...standardFees,
              metamaskFee: 0,
              totalFee: standardFees.providerFee,
              totalFeePercentage: 3,
            },
            originalFees: standardFees,
          });

          await controller.placeOrder({ preview });

          const submittedPreview =
            mockPolymarketProvider.placeOrder.mock.calls[0][0].preview;
          expect(submittedPreview.fees).toEqual(standardFees);
          expect(submittedPreview.feePolicy).toBeUndefined();
          expect(submittedPreview.originalFees).toBeUndefined();
        },
        {
          mocks: {
            getBenefits: jest
              .fn()
              .mockRejectedValue(new Error('Benefits unavailable')),
          },
        },
      );
    });

    it('waives the MetaMask fee when membership becomes available at submission', async () => {
      const previousFeeWaiverOverride =
        process.env.MM_PREDICT_SUBSCRIPTION_FEE_WAIVER_ENABLED;
      delete process.env.MM_PREDICT_SUBSCRIPTION_FEE_WAIVER_ENABLED;
      const fetchSpy = jest.spyOn(global, 'fetch').mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ tags: [] }),
      } as Response);

      const standardFees = {
        metamaskFee: 0.02,
        providerFee: 0.02,
        marketFee: 0.1,
        totalFee: 0.04,
        totalFeePercentage: 4,
        collector: '0x100c7b833bbd604a77890783439bbb9d65e31de7',
        executors: [],
        permit2Enabled: false,
      } as NonNullable<OrderPreview['fees']>;

      try {
        await withController(
          async ({ controller }) => {
            mockPolymarketProvider.placeOrder.mockResolvedValue({
              success: true as const,
              response: {
                id: 'order-123',
                spentAmount: '100',
                receivedAmount: '200',
              },
            });
            const preview = createMockOrderPreview({
              fees: standardFees,
              maxAmountSpent: 1,
            });

            await controller.placeOrder({ preview });

            const submittedPreview =
              mockPolymarketProvider.placeOrder.mock.calls[0][0].preview;
            expect(submittedPreview.feePolicy).toEqual({
              builderCode: 'predict-pro-builder',
            });
            expect(submittedPreview.fees).toEqual({
              ...standardFees,
              metamaskFee: 0,
              totalFee: standardFees.providerFee,
              totalFeePercentage: 2,
            });
            expect(submittedPreview.originalFees).toEqual(standardFees);
          },
          {
            mocks: {
              getBenefits: jest
                .fn()
                .mockResolvedValue(ELIGIBLE_PREDICT_MEMBERSHIP_BENEFITS),
              getRemoteFeatureFlagState: jest
                .fn()
                .mockReturnValue(
                  REMOTE_FEATURE_FLAG_STATE_WITH_SUBSCRIPTION_FEE_WAIVER,
                ),
            },
          },
        );
      } finally {
        fetchSpy.mockRestore();
        if (previousFeeWaiverOverride === undefined) {
          delete process.env.MM_PREDICT_SUBSCRIPTION_FEE_WAIVER_ENABLED;
        } else {
          process.env.MM_PREDICT_SUBSCRIPTION_FEE_WAIVER_ENABLED =
            previousFeeWaiverOverride;
        }
      }
    });

    it('keeps waived fees when membership is still available at submission', async () => {
      const previousFeeWaiverOverride =
        process.env.MM_PREDICT_SUBSCRIPTION_FEE_WAIVER_ENABLED;
      delete process.env.MM_PREDICT_SUBSCRIPTION_FEE_WAIVER_ENABLED;

      const standardFees = {
        metamaskFee: 0.2,
        providerFee: 0.3,
        totalFee: 0.5,
        totalFeePercentage: 5,
        collector: '0x1111111111111111111111111111111111111111',
        executors: ['0x2222222222222222222222222222222222222222'],
        permit2Enabled: true,
      } as NonNullable<OrderPreview['fees']>;
      const waivedFees = {
        ...standardFees,
        metamaskFee: 0,
        totalFee: standardFees.providerFee,
        totalFeePercentage: 3,
      };

      try {
        await withController(
          async ({ controller }) => {
            mockPolymarketProvider.placeOrder.mockResolvedValue({
              success: true as const,
              response: {
                id: 'order-123',
                spentAmount: '100',
                receivedAmount: '200',
              },
            });
            const preview = createMockOrderPreview({
              feePolicy: {
                builderCode: 'predict-pro-builder',
              },
              fees: waivedFees,
              originalFees: standardFees,
            });

            await controller.placeOrder({ preview });

            const submittedPreview =
              mockPolymarketProvider.placeOrder.mock.calls[0][0].preview;
            expect(submittedPreview.fees).toEqual(waivedFees);
            expect(submittedPreview.originalFees).toEqual(standardFees);
            expect(submittedPreview.feePolicy).toEqual({
              builderCode: 'predict-pro-builder',
            });
          },
          {
            mocks: {
              getBenefits: jest
                .fn()
                .mockResolvedValue(ELIGIBLE_PREDICT_MEMBERSHIP_BENEFITS),
              getRemoteFeatureFlagState: jest
                .fn()
                .mockReturnValue(
                  REMOTE_FEATURE_FLAG_STATE_WITH_SUBSCRIPTION_FEE_WAIVER,
                ),
            },
          },
        );
      } finally {
        if (previousFeeWaiverOverride === undefined) {
          delete process.env.MM_PREDICT_SUBSCRIPTION_FEE_WAIVER_ENABLED;
        } else {
          process.env.MM_PREDICT_SUBSCRIPTION_FEE_WAIVER_ENABLED =
            previousFeeWaiverOverride;
        }
      }
    });

    it('keeps priced fees when the preview has no membership policy', async () => {
      await withController(async ({ controller }) => {
        mockPolymarketProvider.placeOrder.mockResolvedValue({
          success: true as const,
          response: {
            id: 'order-123',
            spentAmount: '100',
            receivedAmount: '200',
          },
        });
        const pricedFees = {
          metamaskFee: 0.2,
          providerFee: 0.3,
          totalFee: 0.5,
          totalFeePercentage: 5,
          collector: '0x1111111111111111111111111111111111111111',
          executors: ['0x2222222222222222222222222222222222222222'],
          permit2Enabled: true,
        } as NonNullable<OrderPreview['fees']>;
        const preview = createMockOrderPreview({ fees: pricedFees });

        await controller.placeOrder({ preview });

        const submittedPreview =
          mockPolymarketProvider.placeOrder.mock.calls[0][0].preview;
        expect(submittedPreview.fees).toEqual(pricedFees);
        expect(submittedPreview.feePolicy).toBeUndefined();
        expect(submittedPreview.originalFees).toBeUndefined();
      });
    });

    it('drops waived fees when a membership preview has no standard fee snapshot', async () => {
      await withController(async ({ controller }) => {
        mockPolymarketProvider.placeOrder.mockResolvedValue({
          success: true as const,
          response: {
            id: 'order-123',
            spentAmount: '100',
            receivedAmount: '200',
          },
        });
        const waivedFees = {
          metamaskFee: 0,
          providerFee: 0.3,
          totalFee: 0.3,
          totalFeePercentage: 3,
          collector: '0x1111111111111111111111111111111111111111',
          executors: ['0x2222222222222222222222222222222222222222'],
          permit2Enabled: true,
        } as NonNullable<OrderPreview['fees']>;
        const preview = createMockOrderPreview({
          feePolicy: {
            builderCode: 'predict-pro-builder',
          },
          fees: waivedFees,
        });

        await controller.placeOrder({ preview });

        const submittedPreview =
          mockPolymarketProvider.placeOrder.mock.calls[0][0].preview;
        expect(submittedPreview.fees).toBeUndefined();
        expect(submittedPreview.feePolicy).toBeUndefined();
        expect(submittedPreview.originalFees).toBeUndefined();
      });
    });

    it('waives the MetaMask fee for a sell when membership becomes available at submission', async () => {
      const previousFeeWaiverOverride =
        process.env.MM_PREDICT_SUBSCRIPTION_FEE_WAIVER_ENABLED;
      delete process.env.MM_PREDICT_SUBSCRIPTION_FEE_WAIVER_ENABLED;
      const fetchSpy = jest.spyOn(global, 'fetch').mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ tags: [] }),
      } as Response);
      const standardFees = {
        metamaskFee: 0.02,
        providerFee: 0.02,
        totalFee: 0.04,
        totalFeePercentage: 4,
        collector: '0x100c7b833bbd604a77890783439bbb9d65e31de7',
        executors: [],
        permit2Enabled: false,
      } as NonNullable<OrderPreview['fees']>;

      try {
        await withController(
          async ({ controller }) => {
            mockPolymarketProvider.placeOrder.mockResolvedValue({
              success: true as const,
              response: {
                id: 'order-123',
                spentAmount: '100',
                receivedAmount: '200',
              },
            });
            const preview = createMockOrderPreview({
              side: Side.SELL,
              fees: standardFees,
              minAmountReceived: 1,
            });

            await controller.placeOrder({ preview });

            const submittedPreview =
              mockPolymarketProvider.placeOrder.mock.calls[0][0].preview;
            expect(submittedPreview.feePolicy).toEqual({
              builderCode: 'predict-pro-builder',
            });
            expect(submittedPreview.fees).toEqual({
              ...standardFees,
              metamaskFee: 0,
              totalFee: standardFees.providerFee,
              totalFeePercentage: 2,
            });
            expect(submittedPreview.originalFees).toEqual(standardFees);
          },
          {
            mocks: {
              getBenefits: jest
                .fn()
                .mockResolvedValue(ELIGIBLE_PREDICT_MEMBERSHIP_BENEFITS),
              getRemoteFeatureFlagState: jest
                .fn()
                .mockReturnValue(
                  REMOTE_FEATURE_FLAG_STATE_WITH_SUBSCRIPTION_FEE_WAIVER,
                ),
            },
          },
        );
      } finally {
        fetchSpy.mockRestore();
        if (previousFeeWaiverOverride === undefined) {
          delete process.env.MM_PREDICT_SUBSCRIPTION_FEE_WAIVER_ENABLED;
        } else {
          process.env.MM_PREDICT_SUBSCRIPTION_FEE_WAIVER_ENABLED =
            previousFeeWaiverOverride;
        }
      }
    });

    it('leaves fees unset when membership becomes available for a preview without fees', async () => {
      const previousFeeWaiverOverride =
        process.env.MM_PREDICT_SUBSCRIPTION_FEE_WAIVER_ENABLED;
      delete process.env.MM_PREDICT_SUBSCRIPTION_FEE_WAIVER_ENABLED;

      try {
        await withController(
          async ({ controller }) => {
            mockPolymarketProvider.placeOrder.mockResolvedValue({
              success: true as const,
              response: {
                id: 'order-123',
                spentAmount: '100',
                receivedAmount: '200',
              },
            });
            const preview = createMockOrderPreview();

            await controller.placeOrder({ preview });

            const submittedPreview =
              mockPolymarketProvider.placeOrder.mock.calls[0][0].preview;
            expect(submittedPreview.feePolicy).toEqual({
              builderCode: 'predict-pro-builder',
            });
            expect(submittedPreview.fees).toBeUndefined();
            expect(submittedPreview.originalFees).toBeUndefined();
          },
          {
            mocks: {
              getBenefits: jest
                .fn()
                .mockResolvedValue(ELIGIBLE_PREDICT_MEMBERSHIP_BENEFITS),
              getRemoteFeatureFlagState: jest
                .fn()
                .mockReturnValue(
                  REMOTE_FEATURE_FLAG_STATE_WITH_SUBSCRIPTION_FEE_WAIVER,
                ),
            },
          },
        );
      } finally {
        if (previousFeeWaiverOverride === undefined) {
          delete process.env.MM_PREDICT_SUBSCRIPTION_FEE_WAIVER_ENABLED;
        } else {
          process.env.MM_PREDICT_SUBSCRIPTION_FEE_WAIVER_ENABLED =
            previousFeeWaiverOverride;
        }
      }
    });

    it('retries a post-deposit order once after the first attempt fails', async () => {
      await withController(
        async ({ controller }) => {
          const preview = createMockOrderPreview({ side: Side.BUY });
          const mockResult = {
            success: true as const,
            response: {
              id: 'order-123',
              spentAmount: '100',
              receivedAmount: '200',
            },
          };
          mockPolymarketProvider.placeOrder
            .mockRejectedValueOnce(new Error('Relay unavailable'))
            .mockResolvedValueOnce(mockResult);
          setActiveOrderForTest(controller, {
            state: ActiveOrderState.PLACING_ORDER,
            transactionId: 'tx-1',
          });
          (
            controller as unknown as {
              pendingOrderPreviews: Record<
                string,
                {
                  preview: OrderPreview;
                  signerAddress: string;
                }
              >;
            }
          ).pendingOrderPreviews['tx-1'] = {
            preview,
            signerAddress: MOCK_ADDRESS,
          };

          const result = await controller.placeOrder({
            preview,
            transactionId: 'tx-1',
          });

          expect(result).toEqual(mockResult);
          expect(mockPolymarketProvider.placeOrder).toHaveBeenCalledTimes(2);
        },
        {
          mocks: {
            getRemoteFeatureFlagState: jest
              .fn()
              .mockReturnValue(REMOTE_FEATURE_FLAG_STATE_WITH_PAY_ANY_TOKEN),
          },
        },
      );
    });

    it('stops retrying a post-deposit order after the second failure', async () => {
      await withController(
        async ({ controller, messenger }) => {
          const preview = createMockOrderPreview({
            side: Side.BUY,
            maxAmountSpent: 25,
          });
          const handler = jest.fn();
          messenger.subscribe(
            'PredictController:transactionStatusChanged',
            handler,
          );
          mockPolymarketProvider.placeOrder.mockRejectedValue(
            new Error('Relay unavailable'),
          );
          setActiveOrderForTest(controller, {
            state: ActiveOrderState.PLACING_ORDER,
            transactionId: 'tx-1',
          });
          const pendingOrderPreviews = (
            controller as unknown as {
              pendingOrderPreviews: Record<
                string,
                {
                  preview: OrderPreview;
                  signerAddress: string;
                  depositedAmount?: number;
                }
              >;
            }
          ).pendingOrderPreviews;
          pendingOrderPreviews['tx-1'] = {
            preview,
            signerAddress: MOCK_ADDRESS,
            depositedAmount: 25,
          };

          await expect(
            controller.placeOrder({
              preview,
              transactionId: 'tx-1',
            }),
          ).rejects.toThrow('Relay unavailable');

          expect(mockPolymarketProvider.placeOrder).toHaveBeenCalledTimes(2);
          expect(handler).toHaveBeenCalledWith(
            expect.objectContaining({
              type: 'order',
              status: 'failed',
              amount: 25,
              isPostDepositOrderFailure: true,
            }),
          );
          expect(pendingOrderPreviews['tx-1']).toBeUndefined();
        },
        {
          mocks: {
            getRemoteFeatureFlagState: jest
              .fn()
              .mockReturnValue(REMOTE_FEATURE_FLAG_STATE_WITH_PAY_ANY_TOKEN),
          },
        },
      );
    });

    it('publishes a post-deposit balance failure when market validation fails after deposit', async () => {
      await withController(
        async ({ controller, messenger }) => {
          const preview = createMockOrderPreview({
            side: Side.BUY,
            maxAmountSpent: 25,
          });
          const handler = jest.fn();
          messenger.subscribe(
            'PredictController:transactionStatusChanged',
            handler,
          );
          mockPolymarketProvider.getMarketDetails.mockRejectedValue(
            new Error('Network error'),
          );
          setActiveOrderForTest(controller, {
            state: ActiveOrderState.PLACING_ORDER,
            transactionId: 'tx-1',
          });
          controller.setSelectedPaymentToken({
            address: '0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174',
            chainId: '0x89',
            symbol: 'USDC',
          });
          const pendingOrderPreviews = (
            controller as unknown as {
              pendingOrderPreviews: Record<
                string,
                {
                  preview: OrderPreview;
                  signerAddress: string;
                  depositedAmount?: number;
                }
              >;
            }
          ).pendingOrderPreviews;
          pendingOrderPreviews['tx-1'] = {
            preview,
            signerAddress: MOCK_ADDRESS,
            depositedAmount: 25,
          };
          jest
            .spyOn(controller, 'initPayWithAnyToken')
            .mockResolvedValue(undefined as never);

          await expect(
            controller.placeOrder({
              preview,
              transactionId: 'tx-1',
              analyticsProperties: { marketId: 'market-1' },
            }),
          ).rejects.toThrow(PREDICT_ERROR_CODES.MARKET_BETTABLE_CHECK_FAILED);

          expect(mockPolymarketProvider.placeOrder).not.toHaveBeenCalled();
          expect(controller.state.activeBuyOrders[MOCK_ADDRESS]).toEqual({
            state: ActiveOrderState.PREVIEW,
          });
          expect(controller.state.selectedPaymentToken).toBeNull();
          expect(handler).toHaveBeenCalledWith(
            expect.objectContaining({
              type: 'order',
              status: 'failed',
              amount: 25,
              isPostDepositOrderFailure: true,
              marketId: 'market-1',
            }),
          );
          expect(pendingOrderPreviews['tx-1']).toBeUndefined();
        },
        {
          mocks: {
            getRemoteFeatureFlagState: jest
              .fn()
              .mockReturnValue(REMOTE_FEATURE_FLAG_STATE_WITH_PAY_ANY_TOKEN),
          },
        },
      );
    });

    it('emits the attempt lifecycle for a Predict balance buy', async () => {
      await withController(async ({ controller }) => {
        mockPolymarketProvider.placeOrder.mockResolvedValue({
          success: true,
          response: {
            id: 'order-123',
            spentAmount: '20',
            receivedAmount: '50',
          },
        });
        const preview = createMockOrderPreview({ side: Side.BUY });
        const analyticsProperties = {
          marketId: 'market-1',
          transactionType: 'mm_predict_buy' as const,
        };
        const attempt = controller.startPredictBuyAttempt({
          amountUsd: 25,
          paymentMethod: 'predict_balance',
          analyticsProperties,
          sharePrice: preview.sharePrice,
          orderType: preview.orderType,
        });

        await controller.placeOrder({
          preview,
          analyticsProperties,
          attempt,
        });

        const trackedEvents = (
          analytics.trackEvent as jest.Mock
        ).mock.calls.map(([event]) => event);
        const attemptEvents = trackedEvents.filter(
          (event) =>
            event.name === 'Predict Trade Transaction' &&
            event.properties?.attempt_id === attempt.attemptId,
        );

        expect(attemptEvents.map((event) => event.properties.status)).toEqual([
          'attempt_started',
          'submitted',
          'succeeded',
        ]);
        expect(
          attemptEvents.every(
            (event) => event.sensitiveProperties?.amount_usd === 25,
          ),
        ).toBe(true);
        expect(
          trackedEvents.find((event) => event.name === 'Trade Completed')
            ?.sensitiveProperties?.usd_trade_value,
        ).toBe(20);
      });
    });

    it.each([
      {
        error: PREDICT_ERROR_CODES.BUY_ORDER_NOT_FULLY_FILLED,
        expectedStatus: 'order_failed',
      },
      {
        error: 'Network request failed',
        expectedStatus: 'failed',
      },
    ])(
      'classifies an order error as $expectedStatus',
      async ({ error, expectedStatus }) => {
        await withController(async ({ controller }) => {
          mockPolymarketProvider.placeOrder.mockRejectedValue(new Error(error));
          const preview = createMockOrderPreview({ side: Side.BUY });

          await expect(
            controller.placeOrder({
              preview,
              analyticsProperties: {
                marketId: 'market-1',
                transactionType: 'mm_predict_buy',
              },
              attempt: {
                attemptId: 'failed-attempt',
                amountUsd: 25,
                paymentMethod: 'predict_balance',
              },
            }),
          ).rejects.toThrow(error);

          const attemptEvents = (analytics.trackEvent as jest.Mock).mock.calls
            .map(([event]) => event)
            .filter(
              (event) => event.properties?.attempt_id === 'failed-attempt',
            );

          expect(attemptEvents.map((event) => event.properties.status)).toEqual(
            ['submitted', expectedStatus],
          );
        });
      },
    );

    it('preserves one attempt through a retryable failure and retry', async () => {
      await withController(async ({ controller }) => {
        const preview = createMockOrderPreview({ side: Side.BUY });
        const analyticsProperties = {
          marketId: 'market-1',
          transactionType: 'mm_predict_buy' as const,
        };
        const attempt = controller.startPredictBuyAttempt({
          amountUsd: 25,
          paymentMethod: 'predict_balance',
          analyticsProperties,
        });
        mockPolymarketProvider.placeOrder
          .mockRejectedValueOnce(
            new Error(PREDICT_ERROR_CODES.BUY_ORDER_NOT_FULLY_FILLED),
          )
          .mockResolvedValueOnce({
            success: true,
            response: {
              id: 'order-123',
              spentAmount: '25',
              receivedAmount: '50',
            },
          });

        await expect(
          controller.placeOrder({
            preview,
            analyticsProperties,
            attempt,
          }),
        ).rejects.toThrow(PREDICT_ERROR_CODES.BUY_ORDER_NOT_FULLY_FILLED);

        expect(controller.getRetryablePredictBuyAttempt()).toEqual(attempt);

        await controller.placeOrder({
          preview,
          analyticsProperties,
          attempt: controller.getRetryablePredictBuyAttempt(),
        });

        const attemptEvents = (analytics.trackEvent as jest.Mock).mock.calls
          .map(([event]) => event)
          .filter(
            (event) =>
              event.name === 'Predict Trade Transaction' &&
              event.properties?.attempt_id === attempt.attemptId,
          );

        expect(attemptEvents.map((event) => event.properties.status)).toEqual([
          'attempt_started',
          'submitted',
          'order_failed',
          'submitted',
          'succeeded',
        ]);
        expect(controller.getRetryablePredictBuyAttempt()).toBeUndefined();
      });
    });

    it('cancels one retryable attempt once', async () => {
      await withController(async ({ controller }) => {
        const preview = createMockOrderPreview({ side: Side.BUY });
        const analyticsProperties = {
          marketId: 'market-1',
          transactionType: 'mm_predict_buy' as const,
        };
        const attempt = controller.startPredictBuyAttempt({
          amountUsd: 25,
          paymentMethod: 'predict_balance',
          analyticsProperties,
        });
        mockPolymarketProvider.placeOrder.mockRejectedValue(
          new Error(PREDICT_ERROR_CODES.BUY_ORDER_NOT_FULLY_FILLED),
        );

        await expect(
          controller.placeOrder({
            preview,
            analyticsProperties,
            attempt,
          }),
        ).rejects.toThrow(PREDICT_ERROR_CODES.BUY_ORDER_NOT_FULLY_FILLED);

        expect(controller.cancelRetryablePredictBuyAttempt()).toBe(true);
        expect(controller.cancelRetryablePredictBuyAttempt()).toBe(false);

        const terminalEvents = (analytics.trackEvent as jest.Mock).mock.calls
          .map(([event]) => event)
          .filter(
            (event) =>
              event.properties?.attempt_id === attempt.attemptId &&
              event.properties?.status === 'cancelled',
          );

        expect(terminalEvents).toHaveLength(1);
      });
    });

    it('keeps retryable attempts isolated by account', async () => {
      let accountAddress = MOCK_ADDRESS;
      const secondAddress = '0x2222222222222222222222222222222222222222';
      const getAccountsFromSelectedAccountGroup = jest.fn(() => [
        {
          id: `account-${accountAddress}`,
          address: accountAddress,
          type: 'eip155:eoa',
          name: 'Test Account',
          metadata: { lastSelected: 0 },
        },
      ]);

      await withController(
        async ({ controller }) => {
          const preview = createMockOrderPreview({ side: Side.BUY });
          const analyticsProperties = {
            marketId: 'market-1',
            transactionType: 'mm_predict_buy' as const,
          };
          mockPolymarketProvider.placeOrder.mockRejectedValue(
            new Error(PREDICT_ERROR_CODES.BUY_ORDER_NOT_FULLY_FILLED),
          );

          const firstAttempt = controller.startPredictBuyAttempt({
            amountUsd: 25,
            paymentMethod: 'predict_balance',
            analyticsProperties,
          });
          await expect(
            controller.placeOrder({
              address: accountAddress,
              preview,
              analyticsProperties,
              attempt: firstAttempt,
            }),
          ).rejects.toThrow(PREDICT_ERROR_CODES.BUY_ORDER_NOT_FULLY_FILLED);

          accountAddress = secondAddress;
          const secondAttempt = controller.startPredictBuyAttempt({
            amountUsd: 30,
            paymentMethod: 'pay_with_any_token',
            analyticsProperties,
          });
          await expect(
            controller.placeOrder({
              address: accountAddress,
              preview,
              analyticsProperties,
              attempt: secondAttempt,
            }),
          ).rejects.toThrow(PREDICT_ERROR_CODES.BUY_ORDER_NOT_FULLY_FILLED);

          expect(controller.getRetryablePredictBuyAttempt()).toEqual(
            secondAttempt,
          );
          accountAddress = MOCK_ADDRESS;
          expect(controller.getRetryablePredictBuyAttempt()).toEqual(
            firstAttempt,
          );
        },
        { mocks: { getAccountsFromSelectedAccountGroup } },
      );
    });

    it.each([
      ['proposed_resolution', PREDICT_ERROR_CODES.MARKET_PENDING_RESOLUTION],
      ['in_dispute', PREDICT_ERROR_CODES.MARKET_PENDING_RESOLUTION],
      ['finalized_resolution', PREDICT_ERROR_CODES.MARKET_NOT_ACCEPTING_BETS],
      ['closed', PREDICT_ERROR_CODES.MARKET_NOT_ACCEPTING_BETS],
    ])(
      'blocks orders before provider submission when live outcome status is %s',
      async (resolutionStatus, errorCode) => {
        await withController(async ({ controller }) => {
          const market = createPredictMarket();
          mockPolymarketProvider.getMarketDetails.mockResolvedValue({
            ...market,
            outcomes: [
              {
                ...market.outcomes[0],
                resolutionStatus,
              },
            ],
          });

          await expect(
            controller.placeOrder({
              preview: createMockOrderPreview(),
            }),
          ).rejects.toThrow(errorCode);

          expect(mockPolymarketProvider.placeOrder).not.toHaveBeenCalled();
          expect(controller.state.lastError).toBe(errorCode);
          expect(controller.state.lastUpdateTimestamp).toBeGreaterThan(0);
        });
      },
    );

    it('blocks sell orders when the live outcome is not accepting orders', async () => {
      await withController(async ({ controller }) => {
        const market = createPredictMarket();
        mockPolymarketProvider.getMarketDetails.mockResolvedValue({
          ...market,
          outcomes: [
            {
              ...market.outcomes[0],
              acceptingOrders: false,
            },
          ],
        });

        await expect(
          controller.placeOrder({
            preview: createMockOrderPreview({ side: Side.SELL }),
          }),
        ).rejects.toThrow(PREDICT_ERROR_CODES.MARKET_NOT_ACCEPTING_BETS);

        expect(mockPolymarketProvider.placeOrder).not.toHaveBeenCalled();
        expect(controller.state.lastError).toBe(
          PREDICT_ERROR_CODES.MARKET_NOT_ACCEPTING_BETS,
        );
      });
    });

    it('blocks orders when the live market is inactive', async () => {
      await withController(async ({ controller }) => {
        mockPolymarketProvider.getMarketDetails.mockResolvedValue(
          createPredictMarket({
            active: false,
          }),
        );

        await expect(
          controller.placeOrder({
            preview: createMockOrderPreview(),
          }),
        ).rejects.toThrow(PREDICT_ERROR_CODES.MARKET_NOT_ACCEPTING_BETS);

        expect(mockPolymarketProvider.placeOrder).not.toHaveBeenCalled();
      });
    });

    it('fails closed when the live market does not include the preview outcome', async () => {
      await withController(async ({ controller }) => {
        mockPolymarketProvider.getMarketDetails.mockResolvedValue({
          ...createPredictMarket(),
          outcomes: [],
        });

        await expect(
          controller.placeOrder({
            preview: createMockOrderPreview(),
          }),
        ).rejects.toThrow(PREDICT_ERROR_CODES.MARKET_BETTABLE_CHECK_FAILED);

        expect(mockPolymarketProvider.placeOrder).not.toHaveBeenCalled();
        expect(controller.state.lastError).toBe(
          PREDICT_ERROR_CODES.MARKET_BETTABLE_CHECK_FAILED,
        );
      });
    });

    it('fails closed when the live market status check fails', async () => {
      await withController(async ({ controller }) => {
        mockPolymarketProvider.getMarketDetails.mockRejectedValue(
          new Error('Network error'),
        );

        await expect(
          controller.placeOrder({
            preview: createMockOrderPreview(),
          }),
        ).rejects.toThrow(PREDICT_ERROR_CODES.MARKET_BETTABLE_CHECK_FAILED);

        expect(mockPolymarketProvider.placeOrder).not.toHaveBeenCalled();
        expect(controller.state.lastError).toBe(
          PREDICT_ERROR_CODES.MARKET_BETTABLE_CHECK_FAILED,
        );
      });
    });

    it('preserves selectedPaymentToken when the pay-with-any-token market status check fails', async () => {
      await withController(
        async ({ controller }) => {
          const selectedPaymentToken = {
            address: '0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174',
            chainId: '0x89',
            symbol: 'USDC',
          };

          setActiveOrderForTest(controller, {
            state: ActiveOrderState.PAY_WITH_ANY_TOKEN,
          });
          controller.setSelectedPaymentToken(selectedPaymentToken);
          mockPolymarketProvider.getMarketDetails.mockRejectedValue(
            new Error('Network error'),
          );

          await expect(
            controller.placeOrder({
              preview: createMockOrderPreview({ side: Side.BUY }),
              transactionId: 'tx-1',
            }),
          ).rejects.toThrow(PREDICT_ERROR_CODES.MARKET_BETTABLE_CHECK_FAILED);

          expect(controller.state.selectedPaymentToken).toEqual(
            selectedPaymentToken,
          );
          expect(controller.state.activeBuyOrders[MOCK_ADDRESS]).toEqual({
            state: ActiveOrderState.PREVIEW,
            error: PREDICT_ERROR_CODES.MARKET_BETTABLE_CHECK_FAILED,
            errorStage: 'order',
          });
          expect(mockPolymarketProvider.placeOrder).not.toHaveBeenCalled();
        },
        {
          mocks: {
            getRemoteFeatureFlagState: jest
              .fn()
              .mockReturnValue(REMOTE_FEATURE_FLAG_STATE_WITH_PAY_ANY_TOKEN),
          },
        },
      );
    });

    it('blocks pay-with-any-token buys before deposit side effects', async () => {
      await withController(
        async ({ controller }) => {
          setActiveOrderForTest(controller, {
            state: ActiveOrderState.PAY_WITH_ANY_TOKEN,
          });
          const market = createPredictMarket();
          mockPolymarketProvider.getMarketDetails.mockResolvedValue({
            ...market,
            outcomes: [
              {
                ...market.outcomes[0],
                resolutionStatus: 'proposed_resolution',
              },
            ],
          });

          await expect(
            controller.placeOrder({
              preview: createMockOrderPreview({ side: Side.BUY }),
              transactionId: 'tx-1',
            }),
          ).rejects.toThrow(PREDICT_ERROR_CODES.MARKET_PENDING_RESOLUTION);

          expect(
            mockPolymarketProvider.createOptimisticPositionFromPreview,
          ).not.toHaveBeenCalled();
          expect(
            mockPolymarketProvider.clearOptimisticPosition,
          ).not.toHaveBeenCalled();
          expect(mockPolymarketProvider.placeOrder).not.toHaveBeenCalled();
          expect(controller.state.activeBuyOrders[MOCK_ADDRESS]).toEqual({
            state: ActiveOrderState.PREVIEW,
            error: PREDICT_ERROR_CODES.MARKET_PENDING_RESOLUTION,
            errorStage: 'order',
          });
        },
        {
          mocks: {
            getRemoteFeatureFlagState: jest
              .fn()
              .mockReturnValue(REMOTE_FEATURE_FLAG_STATE_WITH_PAY_ANY_TOKEN),
          },
        },
      );
    });

    it('does not invalidate queries directly on successful buy order when predictWithAnyToken is enabled', async () => {
      const mockResult = {
        success: true as const,
        response: {
          id: 'order-123',
          spentAmount: '100',
          receivedAmount: '200',
        },
      };
      await withController(
        async ({ controller }) => {
          mockPolymarketProvider.placeOrder.mockResolvedValue(mockResult);
          mockInvalidateQueries.mockClear();

          const preview = createMockOrderPreview({ side: Side.BUY });

          await controller.placeOrder({ preview });

          expect(mockInvalidateQueries).not.toHaveBeenCalled();
        },
        {
          mocks: {
            getRemoteFeatureFlagState: jest
              .fn()
              .mockReturnValue(REMOTE_FEATURE_FLAG_STATE_WITH_PAY_ANY_TOKEN),
          },
        },
      );
    });

    it('does not invalidate queries on successful sell order even when predictWithAnyToken is enabled', async () => {
      const mockResult = {
        success: true as const,
        response: {
          id: 'order-123',
          spentAmount: '200',
          receivedAmount: '100',
        },
      };
      await withController(
        async ({ controller }) => {
          mockPolymarketProvider.placeOrder.mockResolvedValue(mockResult);
          mockInvalidateQueries.mockClear();

          const preview = createMockOrderPreview({ side: Side.SELL });

          await controller.placeOrder({ preview });

          expect(mockInvalidateQueries).not.toHaveBeenCalled();
        },
        {
          mocks: {
            getRemoteFeatureFlagState: jest
              .fn()
              .mockReturnValue(REMOTE_FEATURE_FLAG_STATE_WITH_PAY_ANY_TOKEN),
          },
        },
      );
    });

    it('does not invalidate queries on successful buy order when predictWithAnyToken is disabled', async () => {
      const mockResult = {
        success: true as const,
        response: {
          id: 'order-123',
          spentAmount: '100',
          receivedAmount: '200',
        },
      };
      await withController(async ({ controller }) => {
        mockPolymarketProvider.placeOrder.mockResolvedValue(mockResult);
        mockInvalidateQueries.mockClear();

        const preview = createMockOrderPreview({ side: Side.BUY });

        await controller.placeOrder({ preview });

        expect(mockInvalidateQueries).not.toHaveBeenCalled();
      });
    });

    it('logs the routed outcome version to Sentry when an order fails', async () => {
      const orderError = new Error('Order placement failed');
      const errorSpy = jest
        .spyOn(Logger, 'error')
        .mockImplementation(() => undefined);

      try {
        await withController(async ({ controller }) => {
          mockPolymarketProvider.placeOrder.mockRejectedValue(orderError);
          const preview = createMockOrderPreview({
            side: Side.BUY,
            outcomeVersion: 'v2',
          });

          await expect(controller.placeOrder({ preview })).rejects.toThrow(
            'Order placement failed',
          );

          expect(errorSpy).toHaveBeenCalledWith(
            orderError,
            expect.objectContaining({
              context: expect.objectContaining({
                data: expect.objectContaining({
                  method: 'placeOrder',
                  outcomeVersion: 'v2',
                }),
              }),
            }),
          );
        });
      } finally {
        errorSpy.mockRestore();
      }
    });

    it('does not invalidate queries when buy order fails', async () => {
      await withController(
        async ({ controller }) => {
          mockPolymarketProvider.placeOrder.mockRejectedValue(
            new Error('Order placement failed'),
          );
          mockInvalidateQueries.mockClear();

          const preview = createMockOrderPreview({ side: Side.BUY });

          await expect(controller.placeOrder({ preview })).rejects.toThrow(
            'Order placement failed',
          );

          expect(mockInvalidateQueries).not.toHaveBeenCalled();
        },
        {
          mocks: {
            getRemoteFeatureFlagState: jest
              .fn()
              .mockReturnValue(REMOTE_FEATURE_FLAG_STATE_WITH_PAY_ANY_TOKEN),
          },
        },
      );
    });

    it('publishes order confirmed event on successful buy order when predictWithAnyToken is enabled', async () => {
      const mockResult = {
        success: true as const,
        response: {
          id: 'order-123',
          spentAmount: '100',
          receivedAmount: '200',
        },
      };
      await withController(
        async ({ controller, messenger }) => {
          mockPolymarketProvider.placeOrder.mockResolvedValue(mockResult);
          const handler = jest.fn();
          messenger.subscribe(
            'PredictController:transactionStatusChanged',
            handler,
          );

          const preview = createMockOrderPreview({ side: Side.BUY });

          await controller.placeOrder({ preview });

          expect(handler).toHaveBeenCalledWith(
            expect.objectContaining({
              type: 'order',
              status: 'confirmed',
            }),
          );
        },
        {
          mocks: {
            getRemoteFeatureFlagState: jest
              .fn()
              .mockReturnValue(REMOTE_FEATURE_FLAG_STATE_WITH_PAY_ANY_TOKEN),
          },
        },
      );
    });

    it('publishes order confirmed event when there is an active buy order', async () => {
      const mockResult = {
        success: true as const,
        response: {
          id: 'order-123',
          spentAmount: '100',
          receivedAmount: '200',
        },
      };
      await withController(
        async ({ controller, messenger }) => {
          mockPolymarketProvider.placeOrder.mockResolvedValue(mockResult);
          setActiveOrderForTest(controller, {
            state: ActiveOrderState.PLACING_ORDER,
          });
          const handler = jest.fn();
          messenger.subscribe(
            'PredictController:transactionStatusChanged',
            handler,
          );

          const preview = createMockOrderPreview({ side: Side.BUY });

          await controller.placeOrder({ preview });

          expect(handler).toHaveBeenCalledWith(
            expect.objectContaining({ type: 'order', status: 'confirmed' }),
          );
        },
        {
          mocks: {
            getRemoteFeatureFlagState: jest
              .fn()
              .mockReturnValue(REMOTE_FEATURE_FLAG_STATE_WITH_PAY_ANY_TOKEN),
          },
        },
      );
    });

    it('does not publish order event on successful sell order even when predictWithAnyToken is enabled', async () => {
      const mockResult = {
        success: true as const,
        response: {
          id: 'order-123',
          spentAmount: '200',
          receivedAmount: '100',
        },
      };
      await withController(
        async ({ controller, messenger }) => {
          mockPolymarketProvider.placeOrder.mockResolvedValue(mockResult);
          const handler = jest.fn();
          messenger.subscribe(
            'PredictController:transactionStatusChanged',
            handler,
          );

          const preview = createMockOrderPreview({ side: Side.SELL });

          await controller.placeOrder({ preview });

          expect(handler).not.toHaveBeenCalledWith(
            expect.objectContaining({ type: 'order' }),
          );
        },
        {
          mocks: {
            getRemoteFeatureFlagState: jest
              .fn()
              .mockReturnValue(REMOTE_FEATURE_FLAG_STATE_WITH_PAY_ANY_TOKEN),
          },
        },
      );
    });

    it('does not publish order event on successful buy order when predictWithAnyToken is disabled', async () => {
      const mockResult = {
        success: true as const,
        response: {
          id: 'order-123',
          spentAmount: '100',
          receivedAmount: '200',
        },
      };
      await withController(async ({ controller, messenger }) => {
        mockPolymarketProvider.placeOrder.mockResolvedValue(mockResult);
        const handler = jest.fn();
        messenger.subscribe(
          'PredictController:transactionStatusChanged',
          handler,
        );

        const preview = createMockOrderPreview({ side: Side.BUY });

        await controller.placeOrder({ preview });

        expect(handler).not.toHaveBeenCalledWith(
          expect.objectContaining({ type: 'order' }),
        );
      });
    });

    it('publishes order failed event when buy order fails and there is no active buy order', async () => {
      await withController(
        async ({ controller, messenger }) => {
          mockPolymarketProvider.placeOrder.mockRejectedValue(
            new Error('Order placement failed'),
          );
          const handler = jest.fn();
          messenger.subscribe(
            'PredictController:transactionStatusChanged',
            handler,
          );

          const preview = createMockOrderPreview({ side: Side.BUY });

          await expect(
            controller.placeOrder({
              preview,
              transactionId: 'tx-background',
            }),
          ).rejects.toThrow('Order placement failed');

          expect(handler).toHaveBeenCalledWith(
            expect.objectContaining({
              type: 'order',
              status: 'failed',
            }),
          );
        },
        {
          mocks: {
            getRemoteFeatureFlagState: jest
              .fn()
              .mockReturnValue(REMOTE_FEATURE_FLAG_STATE_WITH_PAY_ANY_TOKEN),
          },
        },
      );
    });

    it('publishes order failed event when buy order fails and there is an active buy order', async () => {
      await withController(
        async ({ controller, messenger }) => {
          mockPolymarketProvider.placeOrder.mockRejectedValue(
            new Error('Order placement failed'),
          );
          const handler = jest.fn();
          messenger.subscribe(
            'PredictController:transactionStatusChanged',
            handler,
          );
          setActiveOrderForTest(controller, {
            state: ActiveOrderState.PLACING_ORDER,
            transactionId: 'tx-active',
          });

          const preview = createMockOrderPreview({ side: Side.BUY });

          await expect(
            controller.placeOrder({
              preview,
              transactionId: 'tx-background',
            }),
          ).rejects.toThrow('Order placement failed');

          expect(handler).toHaveBeenCalledWith(
            expect.objectContaining({ type: 'order', status: 'failed' }),
          );
        },
        {
          mocks: {
            getRemoteFeatureFlagState: jest
              .fn()
              .mockReturnValue(REMOTE_FEATURE_FLAG_STATE_WITH_PAY_ANY_TOKEN),
          },
        },
      );
    });

    it('handle place order errors', async () => {
      await withController(async ({ controller }) => {
        // Mock the provider to throw an error
        mockPolymarketProvider.placeOrder.mockImplementation(() =>
          Promise.reject(new Error('Order placement failed')),
        );

        const preview = createMockOrderPreview({ side: Side.SELL });

        await expect(
          controller.placeOrder({
            preview,
          }),
        ).rejects.toThrow('Order placement failed');

        expect(controller.state.lastError).toBe('Order placement failed');
      });
    });

    it('throws provider error when placeOrder returns success false', async () => {
      await withController(async ({ controller }) => {
        mockPolymarketProvider.placeOrder.mockResolvedValue({
          success: false,
          error: 'Order rejected by provider',
        } as any);

        const preview = createMockOrderPreview({ side: Side.BUY });

        await expect(
          controller.placeOrder({
            preview,
          }),
        ).rejects.toThrow('Order rejected by provider');
      });
    });

    it('updates state with lastError when place order fails', async () => {
      await withController(async ({ controller }) => {
        mockPolymarketProvider.placeOrder.mockImplementation(() =>
          Promise.reject(new Error('Network error')),
        );

        const preview = createMockOrderPreview({ side: Side.BUY });

        await expect(
          controller.placeOrder({
            preview,
          }),
        ).rejects.toThrow('Network error');

        expect(controller.state.lastError).toBe('Network error');
        expect(controller.state.lastUpdateTimestamp).toBeGreaterThan(0);
      });
    });

    it('logs error details when place order fails', async () => {
      await withController(async ({ controller }) => {
        mockPolymarketProvider.placeOrder.mockImplementation(() =>
          Promise.reject(new Error('Provider error')),
        );

        const preview = createMockOrderPreview({ side: Side.SELL });
        const params = {
          preview,
        };

        await expect(controller.placeOrder(params)).rejects.toThrow(
          'Provider error',
        );

        expect(DevLogger.log).toHaveBeenCalledWith(
          'PredictController: Place order failed',
          expect.objectContaining({
            error: 'Provider error',
            timestamp: expect.any(String),
            params,
          }),
        );
      });
    });

    it('handle non-Error objects thrown by placeOrder', async () => {
      await withController(async ({ controller }) => {
        // Mock the provider to throw a non-Error object
        mockPolymarketProvider.placeOrder.mockImplementation(() =>
          Promise.reject('String error'),
        );

        const preview = createMockOrderPreview({ side: Side.SELL });

        await expect(
          controller.placeOrder({
            preview,
          }),
        ).rejects.toThrow('PREDICT_PLACE_ORDER_FAILED');

        expect(controller.state.lastError).toBe('PREDICT_PLACE_ORDER_FAILED');
      });
    });

    it('pass signer with signPersonalMessage to placeOrder', async () => {
      const mockTxMeta = { id: 'tx-signer-sell' } as any;
      await withController(async ({ controller }) => {
        mockPolymarketProvider.placeOrder.mockResolvedValue({
          success: true as const,
          response: {
            id: 'sell-order-signer',
            spentAmount: '100',
            receivedAmount: '200',
          },
        });

        (addTransaction as jest.Mock).mockResolvedValue({
          transactionMeta: mockTxMeta,
        });

        const preview = createMockOrderPreview({
          outcomeId: 'outcome-1',
          outcomeTokenId: 'outcome-token-1',
          side: Side.SELL,
        });

        await controller.placeOrder({
          preview,
        });

        // Verify that signPersonalMessage is included in the signer object
        expect(mockPolymarketProvider.placeOrder).toHaveBeenCalledWith(
          expect.objectContaining({
            signer: expect.objectContaining({
              signPersonalMessage: expect.any(Function),
              signTypedMessage: expect.any(Function),
            }),
          }),
        );
      });
    });

    it('skips analytics tracking when analyticsProperties not provided', async () => {
      await withController(async ({ controller }) => {
        mockPolymarketProvider.placeOrder.mockResolvedValue({
          success: true,
          response: {
            id: 'order-789',
            spentAmount: '1.0',
            receivedAmount: '2.0',
          },
        } as any);

        const preview = createMockOrderPreview({ side: Side.SELL });

        await controller.placeOrder({
          preview,
        });

        expect(mockPolymarketProvider.getAccountState).not.toHaveBeenCalled();
      });
    });
  });

  describe('refreshEligibility', () => {
    it('defers the first check until unlock', async () => {
      mockUnlocked = false;
      await withController(async ({ controller }) => {
        expect(mockPolymarketProvider.isEligible).not.toHaveBeenCalled();
        mockUnlocked = true;
        mockStoreChanged?.();
        expect(mockPolymarketProvider.isEligible).toHaveBeenCalledTimes(1);
        await controller.refreshEligibility();
        controller.destroy();
      });
    });

    it('resumes after a skipped auto-lock without a Redux unlock transition', async () => {
      const listener = jest
        .spyOn(AppState, 'addEventListener')
        .mockReturnValue({ remove: jest.fn() });
      mockPolymarketProvider.isEligible.mockResolvedValue({
        isEligible: true,
        country: 'PT',
      });
      try {
        await withController(async ({ controller }) => {
          await controller.refreshEligibility();
          const change = listener.mock.calls.at(-1)?.[1] as (
            state: AppStateStatus,
          ) => void;
          change('background');
          mockPendingLock = true;
          change('active');
          mockStoreChanged?.();
          expect(arePolymarketRequestsPaused()).toBe(true);

          mockPendingLock = false;
          mockStoreChanged?.();
          expect(arePolymarketRequestsPaused()).toBe(false);
          controller.destroy();
        });
      } finally {
        listener.mockRestore();
      }
    });

    it.each([
      { elapsed: 60_000, pendingLock: false, attempts: 1 },
      { elapsed: 180_000, pendingLock: true, attempts: 1 },
      { elapsed: 180_000, pendingLock: false, attempts: 2 },
    ])(
      'makes $attempts probe(s) after $elapsed ms with pendingLock=$pendingLock',
      async ({ elapsed, pendingLock, attempts }) => {
        const listener = jest
          .spyOn(AppState, 'addEventListener')
          .mockReturnValue({ remove: jest.fn() });
        jest.useFakeTimers({ now: 1000 });
        mockPolymarketProvider.isEligible
          .mockRejectedValueOnce(new Error('no response'))
          .mockResolvedValue({ isEligible: true, country: 'PT' });
        try {
          await withController(async ({ controller }) => {
            const change = listener.mock.calls.at(-1)?.[1] as (
              state: AppStateStatus,
            ) => void;
            await controller.refreshEligibility();
            change('background');
            jest.setSystemTime(1000 + elapsed);
            mockPendingLock = pendingLock;
            change('active');
            expect(mockPolymarketProvider.isEligible).toHaveBeenCalledTimes(
              attempts,
            );
            expect(arePolymarketRequestsPaused()).toBe(true);
            if (attempts === 2) {
              await controller.refreshEligibility();
              expect(arePolymarketRequestsPaused()).toBe(false);
            }
            controller.destroy();
          });
        } finally {
          listener.mockRestore();
          jest.useRealTimers();
        }
      },
    );
    it('update eligibility for all providers successfully', async () => {
      await withController(async ({ controller }) => {
        await controller.refreshEligibility();
        mockPolymarketProvider.isEligible.mockClear();
        mockPolymarketProvider.isEligible.mockResolvedValue({
          isEligible: true,
          country: 'PT',
        });

        await controller.refreshEligibility();

        expect(controller.state.eligibility).toEqual({
          status: 'eligible',
          country: 'PT',
          eligible: true,
        });
        expect(mockPolymarketProvider.isEligible).toHaveBeenCalled();
      });
    });

    it('handle provider.isEligible() throwing error', async () => {
      await withController(async ({ controller }) => {
        await controller.refreshEligibility();
        mockPolymarketProvider.isEligible.mockClear();
        const errorMessage = 'Eligibility check failed';
        mockPolymarketProvider.isEligible.mockRejectedValue(
          new Error(errorMessage),
        );

        await controller.refreshEligibility();

        expect(controller.state.eligibility).toEqual({
          status: 'unavailable',
          eligible: false,
        });
        expect(mockPolymarketProvider.isEligible).toHaveBeenCalled();
      });
    });

    it('sets ineligible without reporting when Polymarket is edge blocked', async () => {
      await withController(async ({ controller }) => {
        await controller.refreshEligibility();
        mockPolymarketProvider.isEligible.mockClear();
        mockPolymarketProvider.isEligible.mockRejectedValue(
          new PolymarketEdgeBlockedError(451),
        );

        const result = await controller.refreshEligibility();

        expect(result).toEqual({
          status: 'ineligible',
          country: 'UNKNOWN',
          eligible: false,
        });
        expect(controller.state.eligibility).toEqual(result);
      });
    });

    it('returns unavailable when provider eligibility check fails', async () => {
      await withController(async ({ controller }) => {
        await controller.refreshEligibility();
        mockPolymarketProvider.isEligible.mockClear();
        mockPolymarketProvider.isEligible.mockRejectedValue('Non-error object');

        const result = await controller.refreshEligibility();

        expect(result).toEqual({ status: 'unavailable', eligible: false });
        expect(controller.state.eligibility).toEqual({
          status: 'unavailable',
          eligible: false,
        });
      });
    });

    describe('local geoblocking', () => {
      it('sets eligibility to false when provider returns eligible but country is DE', async () => {
        await withController(async ({ controller }) => {
          await controller.refreshEligibility();
          mockPolymarketProvider.isEligible.mockClear();
          mockPolymarketProvider.isEligible.mockResolvedValue({
            isEligible: true,
            country: 'DE',
          });

          await controller.refreshEligibility();

          expect(controller.state.eligibility).toEqual({
            status: 'ineligible',
            country: 'DE',
            eligible: false,
          });
          expect(mockPolymarketProvider.isEligible).toHaveBeenCalled();
        });
      });

      it('sets eligibility to false when provider returns eligible but country is RO', async () => {
        await withController(async ({ controller }) => {
          await controller.refreshEligibility();
          mockPolymarketProvider.isEligible.mockClear();
          mockPolymarketProvider.isEligible.mockResolvedValue({
            isEligible: true,
            country: 'RO',
          });

          await controller.refreshEligibility();

          expect(controller.state.eligibility).toEqual({
            status: 'ineligible',
            country: 'RO',
            eligible: false,
          });
          expect(mockPolymarketProvider.isEligible).toHaveBeenCalled();
        });
      });

      it('sets eligibility to true when provider returns eligible and country is US', async () => {
        await withController(async ({ controller }) => {
          await controller.refreshEligibility();
          mockPolymarketProvider.isEligible.mockClear();
          mockPolymarketProvider.isEligible.mockResolvedValue({
            isEligible: true,
            country: 'US',
          });

          await controller.refreshEligibility();

          expect(controller.state.eligibility).toEqual({
            status: 'eligible',
            country: 'US',
            eligible: true,
          });
          expect(mockPolymarketProvider.isEligible).toHaveBeenCalled();
        });
      });

      it('sets eligibility to false when provider returns ineligible regardless of country', async () => {
        await withController(async ({ controller }) => {
          await controller.refreshEligibility();
          mockPolymarketProvider.isEligible.mockClear();
          mockPolymarketProvider.isEligible.mockResolvedValue({
            isEligible: false,
            country: 'US',
          });

          await controller.refreshEligibility();

          expect(controller.state.eligibility).toEqual({
            status: 'ineligible',
            country: 'US',
            eligible: false,
          });
          expect(mockPolymarketProvider.isEligible).toHaveBeenCalled();
        });
      });

      it('treats a missing country as unavailable', async () => {
        await withController(async ({ controller }) => {
          await controller.refreshEligibility();
          mockPolymarketProvider.isEligible.mockClear();
          mockPolymarketProvider.isEligible.mockResolvedValue({
            isEligible: true,
            country: undefined,
          } as never);

          const result = await controller.refreshEligibility();

          expect(result).toEqual({ status: 'unavailable', eligible: false });
          expect(controller.state.eligibility).toEqual({
            status: 'unavailable',
            eligible: false,
          });
        });
      });

      it('treats a null country as unavailable', async () => {
        await withController(async ({ controller }) => {
          await controller.refreshEligibility();
          mockPolymarketProvider.isEligible.mockClear();
          mockPolymarketProvider.isEligible.mockResolvedValue({
            isEligible: true,
            country: null as any,
          });

          await controller.refreshEligibility();

          expect(controller.state.eligibility).toEqual({
            status: 'unavailable',
            eligible: false,
          });
        });
      });

      it('treats an empty country as unavailable', async () => {
        await withController(async ({ controller }) => {
          await controller.refreshEligibility();
          mockPolymarketProvider.isEligible.mockClear();
          mockPolymarketProvider.isEligible.mockResolvedValue({
            isEligible: true,
            country: '',
          });

          await controller.refreshEligibility();

          expect(controller.state.eligibility).toEqual({
            status: 'unavailable',
            eligible: false,
          });
        });
      });
    });

    it('does not preserve a previous eligible result after a failed refresh', async () => {
      await withController(async ({ controller }) => {
        await controller.refreshEligibility();
        mockPolymarketProvider.isEligible.mockResolvedValue({
          isEligible: true,
          country: 'US',
        });
        await controller.refreshEligibility();
        expect(controller.state.eligibility).toEqual({
          status: 'eligible',
          country: 'US',
          eligible: true,
        });
        mockPolymarketProvider.isEligible.mockRejectedValue(
          new Error('Eligibility check failed'),
        );

        const result = await controller.refreshEligibility();

        expect(result).toEqual({ status: 'unavailable', eligible: false });
        expect(controller.state.eligibility).toEqual({
          status: 'unavailable',
          eligible: false,
        });
      });
    });

    it('keeps a confirmed eligible result while a re-check is in flight', async () => {
      await withController(async ({ controller }) => {
        await controller.refreshEligibility();
        mockPolymarketProvider.isEligible.mockResolvedValue({
          isEligible: true,
          country: 'US',
        });
        await controller.refreshEligibility();
        expect(controller.state.eligibility).toEqual({
          status: 'eligible',
          country: 'US',
          eligible: true,
        });

        let resolveEligible:
          | ((value: { isEligible: boolean; country: string }) => void)
          | undefined;
        mockPolymarketProvider.isEligible.mockReturnValue(
          new Promise((resolve) => {
            resolveEligible = resolve;
          }),
        );

        const refresh = controller.refreshEligibility();

        // A slow re-check must not drop the user into `checking`, which the
        // action guard treats as a connectivity failure.
        expect(controller.state.eligibility).toEqual({
          status: 'eligible',
          country: 'US',
          eligible: true,
        });

        resolveEligible?.({ isEligible: true, country: 'PT' });
        await expect(refresh).resolves.toEqual({
          status: 'eligible',
          country: 'PT',
          eligible: true,
        });
        expect(controller.state.eligibility).toEqual({
          status: 'eligible',
          country: 'PT',
          eligible: true,
        });
      });
    });

    it('keeps a confirmed ineligible result while a re-check is in flight', async () => {
      await withController(async ({ controller }) => {
        await controller.refreshEligibility();
        mockPolymarketProvider.isEligible.mockResolvedValue({
          isEligible: false,
          country: 'DE',
        });
        await controller.refreshEligibility();
        expect(controller.state.eligibility).toEqual({
          status: 'ineligible',
          country: 'DE',
          eligible: false,
        });

        let resolveEligible:
          | ((value: { isEligible: boolean; country: string }) => void)
          | undefined;
        mockPolymarketProvider.isEligible.mockReturnValue(
          new Promise((resolve) => {
            resolveEligible = resolve;
          }),
        );

        const refresh = controller.refreshEligibility();

        expect(controller.state.eligibility).toEqual({
          status: 'ineligible',
          country: 'DE',
          eligible: false,
        });

        resolveEligible?.({ isEligible: true, country: 'US' });
        await expect(refresh).resolves.toEqual({
          status: 'eligible',
          country: 'US',
          eligible: true,
        });
        expect(controller.state.eligibility).toEqual({
          status: 'eligible',
          country: 'US',
          eligible: true,
        });
      });
    });

    it('reports checking while a retry after an unavailable result is in flight', async () => {
      await withController(async ({ controller }) => {
        await controller.refreshEligibility();
        mockPolymarketProvider.isEligible.mockRejectedValue(
          new Error('Eligibility check failed'),
        );
        await controller.refreshEligibility();
        expect(controller.state.eligibility).toEqual({
          status: 'unavailable',
          eligible: false,
        });

        let resolveEligible:
          | ((value: { isEligible: boolean; country: string }) => void)
          | undefined;
        mockPolymarketProvider.isEligible.mockReturnValue(
          new Promise((resolve) => {
            resolveEligible = resolve;
          }),
        );

        const refresh = controller.refreshEligibility();

        expect(controller.state.eligibility).toEqual({
          status: 'checking',
          eligible: false,
        });

        resolveEligible?.({ isEligible: true, country: 'US' });
        await expect(refresh).resolves.toEqual({
          status: 'eligible',
          country: 'US',
          eligible: true,
        });
      });
    });

    it('shares one provider request across concurrent refreshes', async () => {
      await withController(async ({ controller }) => {
        await controller.refreshEligibility();
        mockPolymarketProvider.isEligible.mockClear();

        let resolveEligible:
          | ((value: { isEligible: boolean; country: string }) => void)
          | undefined;
        mockPolymarketProvider.isEligible.mockReturnValue(
          new Promise((resolve) => {
            resolveEligible = resolve;
          }),
        );

        const first = controller.refreshEligibility();
        const second = controller.refreshEligibility();

        expect(mockPolymarketProvider.isEligible).toHaveBeenCalledTimes(1);

        resolveEligible?.({ isEligible: true, country: 'PT' });
        await expect(first).resolves.toEqual({
          status: 'eligible',
          country: 'PT',
          eligible: true,
        });
        await expect(second).resolves.toEqual({
          status: 'eligible',
          country: 'PT',
          eligible: true,
        });
      });
    });

    it('returns the resulting eligibility status', async () => {
      await withController(async ({ controller }) => {
        await controller.refreshEligibility();
        mockPolymarketProvider.isEligible.mockClear();
        mockPolymarketProvider.isEligible.mockResolvedValue({
          isEligible: false,
          country: 'FR',
        });

        await expect(controller.refreshEligibility()).resolves.toEqual({
          status: 'ineligible',
          country: 'FR',
          eligible: false,
        });
      });
    });

    it('logs expected geoblock timeouts without reporting them as Sentry errors', async () => {
      const timeoutError = new PolymarketRequestTimeoutError(
        new Error('The operation was aborted'),
      );
      mockPolymarketProvider.isEligible.mockRejectedValue(timeoutError);

      const logSpy = jest
        .spyOn(Logger, 'log')
        .mockImplementation(() => undefined);
      const errorSpy = jest
        .spyOn(Logger, 'error')
        .mockImplementation(() => undefined);

      try {
        await withController(async ({ controller }) => {
          const result = await controller.refreshEligibility();

          expect(result).toEqual({ status: 'unavailable', eligible: false });
          expect(logSpy).toHaveBeenCalledWith(
            'Predict geoblock request ended by expected timeout/cancellation:',
            timeoutError.message,
            expect.any(Object),
          );
          expect(errorSpy).not.toHaveBeenCalled();
        });
      } finally {
        logSpy.mockRestore();
        errorSpy.mockRestore();
      }
    });

    it('reports an iOS secure-connection failure to Sentry', async () => {
      const networkError = new Error(
        nsurlErrorMessage(
          NSURL_ERROR_SECURE_CONNECTION_FAILED,
          SECURE_CONNECTION_FAILED_DESCRIPTION,
        ),
      );
      mockPolymarketProvider.isEligible.mockRejectedValue(networkError);
      const errorSpy = jest
        .spyOn(Logger, 'error')
        .mockImplementation(() => undefined);

      try {
        await withController(async ({ controller }) => {
          const result = await controller.refreshEligibility();

          expect(result).toEqual({ status: 'unavailable', eligible: false });
          expect(errorSpy).toHaveBeenCalled();
        });
      } finally {
        errorSpy.mockRestore();
      }
    });

    it('reports a geoblock HTTP 500 to Sentry', async () => {
      mockPolymarketProvider.isEligible.mockRejectedValue(
        new Error('Polymarket geoblock check failed with status 500'),
      );
      const errorSpy = jest
        .spyOn(Logger, 'error')
        .mockImplementation(() => undefined);

      try {
        await withController(async ({ controller }) => {
          const result = await controller.refreshEligibility();

          expect(result).toEqual({ status: 'unavailable', eligible: false });
          expect(errorSpy).toHaveBeenCalled();
        });
      } finally {
        errorSpy.mockRestore();
      }
    });

    it('resolves eligible via geoblock bypass even when the endpoint fails', async () => {
      const previous = process.env.MM_PREDICT_SKIP_GEOBLOCK;
      process.env.MM_PREDICT_SKIP_GEOBLOCK = 'true';
      try {
        await withController(async ({ controller }) => {
          mockPolymarketProvider.isEligible.mockRejectedValue(
            new Error('Eligibility check failed'),
          );

          const result = await controller.refreshEligibility();

          expect(result).toEqual({
            status: 'eligible',
            country: 'N/A',
            eligible: true,
          });
          expect(controller.state.eligibility).toEqual({
            status: 'eligible',
            country: 'N/A',
            eligible: true,
          });
          expect(mockPolymarketProvider.isEligible).not.toHaveBeenCalled();
        });
      } finally {
        if (previous === undefined) {
          delete process.env.MM_PREDICT_SKIP_GEOBLOCK;
        } else {
          process.env.MM_PREDICT_SKIP_GEOBLOCK = previous;
        }
      }
    });
  });

  describe('isLocallyGeoblocked', () => {
    it('returns true for blocked country DE', () => {
      withController(({ controller }) => {
        const region = { country: 'DE' };

        const result = (controller as any).isLocallyGeoblocked(region);

        expect(result).toBe(true);
      });
    });

    it('returns true for blocked country RO', () => {
      withController(({ controller }) => {
        const region = { country: 'RO' };

        const result = (controller as any).isLocallyGeoblocked(region);

        expect(result).toBe(true);
      });
    });

    it('returns false for non-blocked country US', () => {
      withController(({ controller }) => {
        const region = { country: 'US' };

        const result = (controller as any).isLocallyGeoblocked(region);

        expect(result).toBe(false);
      });
    });

    it('returns false for empty string country code', () => {
      withController(({ controller }) => {
        const region = { country: '' };

        const result = (controller as any).isLocallyGeoblocked(region);

        expect(result).toBe(false);
      });
    });

    it('returns false for lowercase blocked country code de', () => {
      withController(({ controller }) => {
        const region = { country: 'de' };

        const result = (controller as any).isLocallyGeoblocked(region);

        expect(result).toBe(false);
      });
    });

    it('returns false for country code with extra spaces', () => {
      withController(({ controller }) => {
        const region = { country: ' DE ' };

        const result = (controller as any).isLocallyGeoblocked(region);

        expect(result).toBe(false);
      });
    });

    it('returns false for partial match DES', () => {
      withController(({ controller }) => {
        const region = { country: 'DES' };

        const result = (controller as any).isLocallyGeoblocked(region);

        expect(result).toBe(false);
      });
    });
  });

  describe('getMarkets with hidden markets', () => {
    const createMockMarket = (
      id: string,
      slug = `slug-${id}`,
      category = 'ending-soon',
    ) => ({
      id,
      slug,
      title: `Market ${id}`,
      category,
      outcomes: ['YES', 'NO'],
      status: 'open',
    });

    const createHiddenFlagState = (flag: {
      enabled: boolean;
      minimumVersion?: string;
      hidden: {
        category: string;
        marketIds?: string[];
        slugs?: string[];
      }[];
    }) => ({
      remoteFeatureFlags: {
        predictHiddenMarkets: {
          ...flag,
          minimumVersion: flag.minimumVersion ?? '0.0.0',
        },
      },
      cacheTimestamp: Date.now(),
    });

    it('removes markets hidden by id for the matching category', async () => {
      await withController(
        async ({ controller }) => {
          mockPolymarketProvider.getMarkets.mockResolvedValue({
            markets: [
              createMockMarket('market-1'),
              createMockMarket('hidden-market'),
              createMockMarket('market-2'),
            ] as any,
            nextCursor: 'next-cursor',
          });

          const result = await controller.getMarkets({
            category: 'ending-soon',
          });

          expect(result.markets.map((market) => market.id)).toEqual([
            'market-1',
            'market-2',
          ]);
          expect(result.nextCursor).toBe('next-cursor');
        },
        {
          mocks: {
            getRemoteFeatureFlagState: jest.fn().mockReturnValue(
              createHiddenFlagState({
                enabled: true,
                hidden: [
                  { category: 'ending-soon', marketIds: ['hidden-market'] },
                ],
              }),
            ),
          },
        },
      );
    });

    it('removes markets hidden by slug for the matching category', async () => {
      await withController(
        async ({ controller }) => {
          mockPolymarketProvider.getMarkets.mockResolvedValue({
            markets: [
              createMockMarket('market-1'),
              createMockMarket('market-2', 'guinea-bissau-election'),
            ] as any,
            nextCursor: null,
          });

          const result = await controller.getMarkets({
            category: 'ending-soon',
          });

          expect(result.markets.map((market) => market.id)).toEqual([
            'market-1',
          ]);
        },
        {
          mocks: {
            getRemoteFeatureFlagState: jest.fn().mockReturnValue(
              createHiddenFlagState({
                enabled: true,
                hidden: [
                  {
                    category: 'ending-soon',
                    slugs: ['guinea-bissau-election'],
                  },
                ],
              }),
            ),
          },
        },
      );
    });

    it('applies hiding on paginated pages with afterCursor', async () => {
      await withController(
        async ({ controller }) => {
          mockPolymarketProvider.getMarkets.mockResolvedValue({
            markets: [
              createMockMarket('hidden-market'),
              createMockMarket('market-1'),
            ] as any,
            nextCursor: null,
          });

          const result = await controller.getMarkets({
            category: 'ending-soon',
            afterCursor: 'cursor-1',
          });

          expect(result.markets.map((market) => market.id)).toEqual([
            'market-1',
          ]);
        },
        {
          mocks: {
            getRemoteFeatureFlagState: jest.fn().mockReturnValue(
              createHiddenFlagState({
                enabled: true,
                hidden: [
                  { category: 'ending-soon', marketIds: ['hidden-market'] },
                ],
              }),
            ),
          },
        },
      );
    });

    it('does not hide markets in other categories', async () => {
      await withController(
        async ({ controller }) => {
          mockPolymarketProvider.getMarkets.mockResolvedValue({
            markets: [
              createMockMarket('hidden-market', 'slug-hidden', 'trending'),
            ] as any,
            nextCursor: null,
          });

          const result = await controller.getMarkets({
            category: 'trending',
          });

          expect(result.markets.map((market) => market.id)).toEqual([
            'hidden-market',
          ]);
        },
        {
          mocks: {
            getRemoteFeatureFlagState: jest.fn().mockReturnValue(
              createHiddenFlagState({
                enabled: true,
                hidden: [
                  { category: 'ending-soon', marketIds: ['hidden-market'] },
                ],
              }),
            ),
          },
        },
      );
    });

    it('does not hide markets when the flag is disabled', async () => {
      await withController(
        async ({ controller }) => {
          mockPolymarketProvider.getMarkets.mockResolvedValue({
            markets: [createMockMarket('hidden-market')] as any,
            nextCursor: null,
          });

          const result = await controller.getMarkets({
            category: 'ending-soon',
          });

          expect(result.markets.map((market) => market.id)).toEqual([
            'hidden-market',
          ]);
        },
        {
          mocks: {
            getRemoteFeatureFlagState: jest.fn().mockReturnValue(
              createHiddenFlagState({
                enabled: false,
                hidden: [
                  { category: 'ending-soon', marketIds: ['hidden-market'] },
                ],
              }),
            ),
          },
        },
      );
    });
  });

  describe('getMarkets with market highlights', () => {
    const createMockMarket = (id: string, category = 'trending') => ({
      id,
      title: `Market ${id}`,
      category,
      outcomes: ['YES', 'NO'],
      status: 'open',
    });

    const createFlagState = (flag: {
      enabled: boolean;
      minimumVersion?: string;
      highlights: {
        category: string;
        markets?: string[];
        series?: string[];
      }[];
    }) => ({
      remoteFeatureFlags: {
        predictFeeCollection: {
          enabled: true,
          collector: '0x100c7b833bbd604a77890783439bbb9d65e31de7',
          metamaskFee: 0.02,
          providerFee: 0.02,
          waiveList: [],
        },
        predictLiveSports: {
          enabled: false,
          leagues: [],
        },
        predictMarketHighlights: {
          ...flag,
          minimumVersion: flag.minimumVersion ?? '0.0.0',
        },
      },
      cacheTimestamp: Date.now(),
    });

    it('prepends highlighted markets when flag is enabled and no afterCursor', async () => {
      const regularMarkets = [
        createMockMarket('regular-1'),
        createMockMarket('regular-2'),
      ];
      const highlightedMarkets = [
        createMockMarket('highlight-1'),
        createMockMarket('highlight-2'),
      ];

      await withController(
        async ({ controller }) => {
          mockPolymarketProvider.getMarkets.mockResolvedValue({
            markets: regularMarkets as any,
            nextCursor: 'next-cursor',
          });
          mockPolymarketProvider.getMarketsByIds.mockResolvedValue(
            highlightedMarkets as any,
          );

          const result = await controller.getMarkets({
            category: 'trending',
          });

          expect(result.markets).toHaveLength(4);
          expect(result.markets[0].id).toBe('highlight-1');
          expect(result.markets[1].id).toBe('highlight-2');
          expect(result.markets[2].id).toBe('regular-1');
          expect(result.markets[3].id).toBe('regular-2');
          expect(result.markets[0].isHighlighted).toBe(true);
          expect(result.markets[1].isHighlighted).toBe(true);
          expect(result.markets[2].isHighlighted).toBeUndefined();
          expect(result.nextCursor).toBe('next-cursor');
          expect(mockPolymarketProvider.getMarketsByIds).toHaveBeenCalledWith([
            'highlight-1',
            'highlight-2',
          ]);
        },
        {
          mocks: {
            getRemoteFeatureFlagState: jest.fn().mockReturnValue(
              createFlagState({
                enabled: true,
                highlights: [
                  {
                    category: 'trending',
                    markets: ['highlight-1', 'highlight-2'],
                  },
                ],
              }),
            ),
          },
        },
      );
    });

    it('skips highlights when afterCursor is provided', async () => {
      const regularMarkets = [createMockMarket('regular-1')];

      await withController(
        async ({ controller }) => {
          mockPolymarketProvider.getMarkets.mockResolvedValue({
            markets: regularMarkets as any,
            nextCursor: null,
          });

          const result = await controller.getMarkets({
            category: 'trending',
            afterCursor: 'cursor-1',
          });

          expect(result.markets).toHaveLength(1);
          expect(result.markets[0].id).toBe('regular-1');
          expect(mockPolymarketProvider.getMarketsByIds).not.toHaveBeenCalled();
        },
        {
          mocks: {
            getRemoteFeatureFlagState: jest.fn().mockReturnValue(
              createFlagState({
                enabled: true,
                highlights: [
                  { category: 'trending', markets: ['highlight-1'] },
                ],
              }),
            ),
          },
        },
      );
    });

    it('skips highlights when flag is disabled', async () => {
      const regularMarkets = [createMockMarket('regular-1')];

      await withController(
        async ({ controller }) => {
          mockPolymarketProvider.getMarkets.mockResolvedValue({
            markets: regularMarkets as any,
            nextCursor: null,
          });

          const result = await controller.getMarkets({
            category: 'trending',
          });

          expect(result.markets).toHaveLength(1);
          expect(result.markets[0].id).toBe('regular-1');
          expect(mockPolymarketProvider.getMarketsByIds).not.toHaveBeenCalled();
        },
        {
          mocks: {
            getRemoteFeatureFlagState: jest.fn().mockReturnValue(
              createFlagState({
                enabled: false,
                highlights: [
                  { category: 'trending', markets: ['highlight-1'] },
                ],
              }),
            ),
          },
        },
      );
    });

    it('skips highlights when category is not provided', async () => {
      const regularMarkets = [createMockMarket('regular-1')];

      await withController(
        async ({ controller }) => {
          mockPolymarketProvider.getMarkets.mockResolvedValue({
            markets: regularMarkets as any,
            nextCursor: null,
          });

          const result = await controller.getMarkets({});

          expect(result.markets).toHaveLength(1);
          expect(mockPolymarketProvider.getMarketsByIds).not.toHaveBeenCalled();
        },
        {
          mocks: {
            getRemoteFeatureFlagState: jest.fn().mockReturnValue(
              createFlagState({
                enabled: true,
                highlights: [
                  { category: 'trending', markets: ['highlight-1'] },
                ],
              }),
            ),
          },
        },
      );
    });

    it('skips highlights when category has no configured highlights', async () => {
      const regularMarkets = [createMockMarket('regular-1')];

      await withController(
        async ({ controller }) => {
          mockPolymarketProvider.getMarkets.mockResolvedValue({
            markets: regularMarkets as any,
            nextCursor: null,
          });

          const result = await controller.getMarkets({
            category: 'trending',
          });

          expect(result.markets).toHaveLength(1);
          expect(mockPolymarketProvider.getMarketsByIds).not.toHaveBeenCalled();
        },
        {
          mocks: {
            getRemoteFeatureFlagState: jest.fn().mockReturnValue(
              createFlagState({
                enabled: true,
                highlights: [{ category: 'crypto', markets: ['highlight-1'] }],
              }),
            ),
          },
        },
      );
    });

    it('filters duplicates from regular results when highlighted market appears in both', async () => {
      const regularMarkets = [
        createMockMarket('regular-1'),
        createMockMarket('duplicate-market'),
        createMockMarket('regular-2'),
      ];
      const highlightedMarkets = [createMockMarket('duplicate-market')];

      await withController(
        async ({ controller }) => {
          mockPolymarketProvider.getMarkets.mockResolvedValue({
            markets: regularMarkets as any,
            nextCursor: null,
          });
          mockPolymarketProvider.getMarketsByIds.mockResolvedValue(
            highlightedMarkets as any,
          );

          const result = await controller.getMarkets({
            category: 'trending',
          });

          expect(result.markets).toHaveLength(3);
          expect(result.markets[0].id).toBe('duplicate-market');
          expect(result.markets[1].id).toBe('regular-1');
          expect(result.markets[2].id).toBe('regular-2');
          expect(result.markets[0].isHighlighted).toBe(true);
        },
        {
          mocks: {
            getRemoteFeatureFlagState: jest.fn().mockReturnValue(
              createFlagState({
                enabled: true,
                highlights: [
                  { category: 'trending', markets: ['duplicate-market'] },
                ],
              }),
            ),
          },
        },
      );
    });

    it('handles empty highlights array gracefully', async () => {
      const regularMarkets = [createMockMarket('regular-1')];

      await withController(
        async ({ controller }) => {
          mockPolymarketProvider.getMarkets.mockResolvedValue({
            markets: regularMarkets as any,
            nextCursor: null,
          });

          const result = await controller.getMarkets({
            category: 'trending',
          });

          expect(result.markets).toHaveLength(1);
          expect(result.markets[0].id).toBe('regular-1');
          expect(mockPolymarketProvider.getMarketsByIds).not.toHaveBeenCalled();
        },
        {
          mocks: {
            getRemoteFeatureFlagState: jest.fn().mockReturnValue(
              createFlagState({
                enabled: true,
                highlights: [{ category: 'trending', markets: [] }],
              }),
            ),
          },
        },
      );
    });

    it('handles an empty getMarketsByIds result gracefully', async () => {
      const regularMarkets = [createMockMarket('regular-1')];

      await withController(
        async ({ controller }) => {
          mockPolymarketProvider.getMarkets.mockResolvedValue({
            markets: regularMarkets as any,
            nextCursor: null,
          });
          mockPolymarketProvider.getMarketsByIds.mockResolvedValue([]);

          const result = await controller.getMarkets({
            category: 'trending',
          });

          expect(result.markets).toHaveLength(1);
          expect(result.markets[0].id).toBe('regular-1');
        },
        {
          mocks: {
            getRemoteFeatureFlagState: jest.fn().mockReturnValue(
              createFlagState({
                enabled: true,
                highlights: [
                  { category: 'trending', markets: ['highlight-1'] },
                ],
              }),
            ),
          },
        },
      );
    });

    it('propagates getMarketsByIds rejections so the caller sees the failure', async () => {
      const regularMarkets = [createMockMarket('regular-1')];

      await withController(
        async ({ controller }) => {
          mockPolymarketProvider.getMarkets.mockResolvedValue({
            markets: regularMarkets as any,
            nextCursor: null,
          });
          mockPolymarketProvider.getMarketsByIds.mockRejectedValue(
            new Error('market-ids provider failed'),
          );

          await expect(
            controller.getMarkets({ category: 'trending' }),
          ).rejects.toBeDefined();
        },
        {
          mocks: {
            getRemoteFeatureFlagState: jest.fn().mockReturnValue(
              createFlagState({
                enabled: true,
                highlights: [
                  { category: 'trending', markets: ['highlight-1'] },
                ],
              }),
            ),
          },
        },
      );
    });

    it('uses default flag when predictMarketHighlights is not in remote config', async () => {
      const regularMarkets = [createMockMarket('regular-1')];

      await withController(
        async ({ controller }) => {
          mockPolymarketProvider.getMarkets.mockResolvedValue({
            markets: regularMarkets as any,
            nextCursor: null,
          });

          const result = await controller.getMarkets({
            category: 'trending',
          });

          expect(result.markets).toHaveLength(1);
          expect(mockPolymarketProvider.getMarketsByIds).not.toHaveBeenCalled();
        },
        {
          mocks: {
            getRemoteFeatureFlagState: jest.fn().mockReturnValue({
              remoteFeatureFlags: {
                predictFeeCollection:
                  DEFAULT_REMOTE_FEATURE_FLAG_STATE.remoteFeatureFlags
                    .predictFeeCollection,
                predictLiveSports:
                  DEFAULT_REMOTE_FEATURE_FLAG_STATE.remoteFeatureFlags
                    .predictLiveSports,
                // predictMarketHighlights intentionally omitted to test fallback
              },
              cacheTimestamp: Date.now(),
            }),
          },
        },
      );
    });

    it('fetches highlights for first page when afterCursor is undefined', async () => {
      const regularMarkets = [createMockMarket('regular-1')];
      const highlightedMarkets = [createMockMarket('highlight-1')];

      await withController(
        async ({ controller }) => {
          mockPolymarketProvider.getMarkets.mockResolvedValue({
            markets: regularMarkets as any,
            nextCursor: null,
          });
          mockPolymarketProvider.getMarketsByIds.mockResolvedValue(
            highlightedMarkets as any,
          );

          const result = await controller.getMarkets({
            category: 'trending',
          });

          expect(result.markets).toHaveLength(2);
          expect(result.markets[0].id).toBe('highlight-1');
          expect(result.markets[1].id).toBe('regular-1');
          expect(mockPolymarketProvider.getMarketsByIds).toHaveBeenCalled();
        },
        {
          mocks: {
            getRemoteFeatureFlagState: jest.fn().mockReturnValue(
              createFlagState({
                enabled: true,
                highlights: [
                  { category: 'trending', markets: ['highlight-1'] },
                ],
              }),
            ),
          },
        },
      );
    });

    it('preserves order of highlighted markets from config', async () => {
      const regularMarkets = [createMockMarket('regular-1')];
      const highlightedMarkets = [
        createMockMarket('third'),
        createMockMarket('first'),
        createMockMarket('second'),
      ];

      await withController(
        async ({ controller }) => {
          mockPolymarketProvider.getMarkets.mockResolvedValue({
            markets: regularMarkets as any,
            nextCursor: null,
          });
          mockPolymarketProvider.getMarketsByIds.mockResolvedValue(
            highlightedMarkets as any,
          );

          const result = await controller.getMarkets({
            category: 'trending',
          });

          expect(result.markets[0].id).toBe('third');
          expect(result.markets[1].id).toBe('first');
          expect(result.markets[2].id).toBe('second');
        },
        {
          mocks: {
            getRemoteFeatureFlagState: jest.fn().mockReturnValue(
              createFlagState({
                enabled: true,
                highlights: [
                  {
                    category: 'trending',
                    markets: ['third', 'first', 'second'],
                  },
                ],
              }),
            ),
          },
        },
      );
    });

    it('handles missing highlights array in flag gracefully', async () => {
      const regularMarkets = [createMockMarket('regular-1')];

      await withController(
        async ({ controller }) => {
          mockPolymarketProvider.getMarkets.mockResolvedValue({
            markets: regularMarkets as any,
            nextCursor: null,
          });

          const result = await controller.getMarkets({
            category: 'trending',
          });

          expect(result.markets).toHaveLength(1);
          expect(result.markets[0].id).toBe('regular-1');
          expect(mockPolymarketProvider.getMarketsByIds).not.toHaveBeenCalled();
        },
        {
          mocks: {
            getRemoteFeatureFlagState: jest.fn().mockReturnValue({
              remoteFeatureFlags: {
                predictFeeCollection: {
                  enabled: true,
                  collector: '0x100c7b833bbd604a77890783439bbb9d65e31de7',
                  metamaskFee: 0.02,
                  providerFee: 0.02,
                  waiveList: [],
                },
                predictLiveSports: {
                  enabled: false,
                  leagues: [],
                },
                predictMarketHighlights: { enabled: true },
              },
              cacheTimestamp: Date.now(),
            }),
          },
        },
      );
    });

    it('keeps market in regular results when highlight fetch fails for that market', async () => {
      const regularMarketsIncludingFailedHighlight = [
        createMockMarket('highlight-1'),
        createMockMarket('regular-1'),
      ];
      const onlySuccessfullyFetchedHighlights = [
        createMockMarket('highlight-2'),
      ];

      await withController(
        async ({ controller }) => {
          mockPolymarketProvider.getMarkets.mockResolvedValue({
            markets: regularMarketsIncludingFailedHighlight as any,
            nextCursor: null,
          });
          mockPolymarketProvider.getMarketsByIds.mockResolvedValue(
            onlySuccessfullyFetchedHighlights as any,
          );

          const result = await controller.getMarkets({
            category: 'trending',
          });

          expect(result.markets).toHaveLength(3);
          expect(result.markets[0].id).toBe('highlight-2');
          expect(result.markets[1].id).toBe('highlight-1');
          expect(result.markets[2].id).toBe('regular-1');
          expect(result.markets[0].isHighlighted).toBe(true);
          expect(result.markets[1].isHighlighted).toBeUndefined();
        },
        {
          mocks: {
            getRemoteFeatureFlagState: jest.fn().mockReturnValue(
              createFlagState({
                enabled: true,
                highlights: [
                  {
                    category: 'trending',
                    markets: ['highlight-1', 'highlight-2'],
                  },
                ],
              }),
            ),
          },
        },
      );
    });

    it('filters out closed highlighted markets', async () => {
      const regularMarkets = [createMockMarket('regular-1')];
      const closedHighlightedMarket = {
        ...createMockMarket('highlight-1'),
        status: 'closed',
      };
      const openHighlightedMarket = {
        ...createMockMarket('highlight-2'),
        status: 'open',
      };

      await withController(
        async ({ controller }) => {
          mockPolymarketProvider.getMarkets.mockResolvedValue({
            markets: regularMarkets as any,
            nextCursor: null,
          });
          mockPolymarketProvider.getMarketsByIds.mockResolvedValue([
            closedHighlightedMarket,
            openHighlightedMarket,
          ] as any);

          const result = await controller.getMarkets({
            category: 'trending',
          });

          expect(result.markets).toHaveLength(2);
          expect(result.markets[0].id).toBe('highlight-2');
          expect(result.markets[1].id).toBe('regular-1');
          expect(result.markets[0].isHighlighted).toBe(true);
          expect(
            result.markets.find((m) => m.id === 'highlight-1'),
          ).toBeUndefined();
        },
        {
          mocks: {
            getRemoteFeatureFlagState: jest.fn().mockReturnValue(
              createFlagState({
                enabled: true,
                highlights: [
                  {
                    category: 'trending',
                    markets: ['highlight-1', 'highlight-2'],
                  },
                ],
              }),
            ),
          },
        },
      );
    });

    it('filters out resolved highlighted markets', async () => {
      const regularMarkets = [createMockMarket('regular-1')];
      const resolvedHighlightedMarket = {
        ...createMockMarket('highlight-1'),
        status: 'resolved',
      };

      await withController(
        async ({ controller }) => {
          mockPolymarketProvider.getMarkets.mockResolvedValue({
            markets: regularMarkets as any,
            nextCursor: null,
          });
          mockPolymarketProvider.getMarketsByIds.mockResolvedValue([
            resolvedHighlightedMarket,
          ] as any);

          const result = await controller.getMarkets({
            category: 'trending',
          });

          expect(result.markets).toHaveLength(1);
          expect(result.markets[0].id).toBe('regular-1');
        },
        {
          mocks: {
            getRemoteFeatureFlagState: jest.fn().mockReturnValue(
              createFlagState({
                enabled: true,
                highlights: [
                  {
                    category: 'trending',
                    markets: ['highlight-1'],
                  },
                ],
              }),
            ),
          },
        },
      );
    });

    it('skips highlights when version requirement not met', async () => {
      const regularMarkets = [createMockMarket('regular-1')];

      await withController(
        async ({ controller }) => {
          mockPolymarketProvider.getMarkets.mockResolvedValue({
            markets: regularMarkets as any,
            nextCursor: null,
          });

          const result = await controller.getMarkets({
            category: 'trending',
          });

          expect(result.markets).toHaveLength(1);
          expect(result.markets[0].id).toBe('regular-1');
          expect(mockPolymarketProvider.getMarketsByIds).not.toHaveBeenCalled();
        },
        {
          mocks: {
            getRemoteFeatureFlagState: jest.fn().mockReturnValue(
              createFlagState({
                enabled: true,
                minimumVersion: '999.0.0',
                highlights: [
                  {
                    category: 'trending',
                    markets: ['highlight-1'],
                  },
                ],
              }),
            ),
          },
        },
      );
    });

    it('resolves a series highlight to its currently live market and prepends it', async () => {
      const expiredMarket = {
        ...createMockMarket('series-expired'),
        endDate: new Date(Date.now() - 60_000).toISOString(),
      };
      const liveMarket = {
        ...createMockMarket('series-live'),
        endDate: new Date(Date.now() + 60_000).toISOString(),
      };
      const regularMarkets = [createMockMarket('regular-1')];

      await withController(
        async ({ controller }) => {
          mockPolymarketProvider.getMarkets.mockResolvedValue({
            markets: regularMarkets as any,
            nextCursor: null,
          });
          mockPolymarketProvider.getMarketSeries.mockResolvedValue([
            expiredMarket,
            liveMarket,
          ] as any);

          const result = await controller.getMarkets({ category: 'crypto' });

          expect(result.markets).toHaveLength(2);
          expect(result.markets[0].id).toBe('series-live');
          expect(result.markets[0].isHighlighted).toBe(true);
          expect(result.markets[1].id).toBe('regular-1');
          expect(result.markets[1].isHighlighted).toBeUndefined();
          expect(mockPolymarketProvider.getMarketSeries).toHaveBeenCalledWith(
            expect.objectContaining({
              seriesId: 'series-abc',
              endDateMin: expect.any(String),
              endDateMax: expect.any(String),
              limit: 50,
            }),
          );
          expect(mockPolymarketProvider.getMarketsByIds).not.toHaveBeenCalled();
        },
        {
          mocks: {
            getRemoteFeatureFlagState: jest.fn().mockReturnValue(
              createFlagState({
                enabled: true,
                highlights: [{ category: 'crypto', series: ['series-abc'] }],
              }),
            ),
          },
        },
      );
    });

    it('prepends market-id highlights before series-resolved highlights when both are configured', async () => {
      const directMarket = createMockMarket('direct-1');
      const liveSeriesMarket = {
        ...createMockMarket('series-live'),
        endDate: new Date(Date.now() + 60_000).toISOString(),
      };
      const regularMarkets = [createMockMarket('regular-1')];

      await withController(
        async ({ controller }) => {
          mockPolymarketProvider.getMarkets.mockResolvedValue({
            markets: regularMarkets as any,
            nextCursor: null,
          });
          mockPolymarketProvider.getMarketsByIds.mockResolvedValue([
            directMarket,
          ] as any);
          mockPolymarketProvider.getMarketSeries.mockResolvedValue([
            liveSeriesMarket,
          ] as any);

          const result = await controller.getMarkets({ category: 'crypto' });

          expect(result.markets).toHaveLength(3);
          expect(result.markets.map((m) => m.id)).toEqual([
            'direct-1',
            'series-live',
            'regular-1',
          ]);
          expect(result.markets[0].isHighlighted).toBe(true);
          expect(result.markets[1].isHighlighted).toBe(true);
          expect(result.markets[2].isHighlighted).toBeUndefined();
        },
        {
          mocks: {
            getRemoteFeatureFlagState: jest.fn().mockReturnValue(
              createFlagState({
                enabled: true,
                highlights: [
                  {
                    category: 'crypto',
                    markets: ['direct-1'],
                    series: ['series-abc'],
                  },
                ],
              }),
            ),
          },
        },
      );
    });

    it('falls back to the nearest market when no future market exists in the series window', async () => {
      const expiredMarket = {
        ...createMockMarket('series-expired'),
        endDate: new Date(Date.now() - 60_000).toISOString(),
      };

      await withController(
        async ({ controller }) => {
          mockPolymarketProvider.getMarkets.mockResolvedValue({
            markets: [],
            nextCursor: null,
          });
          mockPolymarketProvider.getMarketSeries.mockResolvedValue([
            expiredMarket,
          ] as any);

          const result = await controller.getMarkets({ category: 'crypto' });

          expect(result.markets).toHaveLength(1);
          expect(result.markets[0].id).toBe('series-expired');
          expect(result.markets[0].isHighlighted).toBe(true);
        },
        {
          mocks: {
            getRemoteFeatureFlagState: jest.fn().mockReturnValue(
              createFlagState({
                enabled: true,
                highlights: [{ category: 'crypto', series: ['series-abc'] }],
              }),
            ),
          },
        },
      );
    });

    it('skips a series highlight when the series returns no markets', async () => {
      const regularMarkets = [createMockMarket('regular-1')];

      await withController(
        async ({ controller }) => {
          mockPolymarketProvider.getMarkets.mockResolvedValue({
            markets: regularMarkets as any,
            nextCursor: null,
          });
          mockPolymarketProvider.getMarketSeries.mockResolvedValue([]);

          const result = await controller.getMarkets({ category: 'crypto' });

          expect(result.markets).toHaveLength(1);
          expect(result.markets[0].id).toBe('regular-1');
          expect(result.markets[0].isHighlighted).toBeUndefined();
        },
        {
          mocks: {
            getRemoteFeatureFlagState: jest.fn().mockReturnValue(
              createFlagState({
                enabled: true,
                highlights: [{ category: 'crypto', series: ['series-empty'] }],
              }),
            ),
          },
        },
      );
    });

    it('filters out series-resolved markets that are not open', async () => {
      const closedSeriesMarket = {
        ...createMockMarket('series-closed'),
        endDate: new Date(Date.now() + 60_000).toISOString(),
        status: 'closed',
      };
      const regularMarkets = [createMockMarket('regular-1')];

      await withController(
        async ({ controller }) => {
          mockPolymarketProvider.getMarkets.mockResolvedValue({
            markets: regularMarkets as any,
            nextCursor: null,
          });
          mockPolymarketProvider.getMarketSeries.mockResolvedValue([
            closedSeriesMarket,
          ] as any);

          const result = await controller.getMarkets({ category: 'crypto' });

          expect(result.markets).toHaveLength(1);
          expect(result.markets[0].id).toBe('regular-1');
          expect(
            result.markets.find((m) => m.id === 'series-closed'),
          ).toBeUndefined();
        },
        {
          mocks: {
            getRemoteFeatureFlagState: jest.fn().mockReturnValue(
              createFlagState({
                enabled: true,
                highlights: [{ category: 'crypto', series: ['series-abc'] }],
              }),
            ),
          },
        },
      );
    });

    it('silently skips a series highlight when getMarketSeries throws', async () => {
      const regularMarkets = [createMockMarket('regular-1')];

      await withController(
        async ({ controller }) => {
          mockPolymarketProvider.getMarkets.mockResolvedValue({
            markets: regularMarkets as any,
            nextCursor: null,
          });
          mockPolymarketProvider.getMarketSeries.mockRejectedValue(
            new Error('series provider failed'),
          );

          const result = await controller.getMarkets({ category: 'crypto' });

          expect(result.markets).toHaveLength(1);
          expect(result.markets[0].id).toBe('regular-1');
          expect(result.markets[0].isHighlighted).toBeUndefined();
        },
        {
          mocks: {
            getRemoteFeatureFlagState: jest.fn().mockReturnValue(
              createFlagState({
                enabled: true,
                highlights: [{ category: 'crypto', series: ['series-abc'] }],
              }),
            ),
          },
        },
      );
    });

    it('still resolves remaining series highlights when one entry in the batch throws', async () => {
      const liveMarket = {
        ...createMockMarket('series-live'),
        endDate: new Date(Date.now() + 60_000).toISOString(),
      };

      await withController(
        async ({ controller }) => {
          mockPolymarketProvider.getMarkets.mockResolvedValue({
            markets: [createMockMarket('regular-1')] as any,
            nextCursor: null,
          });
          mockPolymarketProvider.getMarketSeries
            .mockImplementationOnce(() =>
              Promise.reject(new Error('first series failed')),
            )
            .mockImplementationOnce(() => Promise.resolve([liveMarket] as any));

          const result = await controller.getMarkets({ category: 'crypto' });

          expect(result.markets).toHaveLength(2);
          expect(result.markets[0].id).toBe('series-live');
          expect(result.markets[0].isHighlighted).toBe(true);
          expect(result.markets[1].id).toBe('regular-1');
          expect(mockPolymarketProvider.getMarketSeries).toHaveBeenCalledTimes(
            2,
          );
        },
        {
          mocks: {
            getRemoteFeatureFlagState: jest.fn().mockReturnValue(
              createFlagState({
                enabled: true,
                highlights: [
                  {
                    category: 'crypto',
                    series: ['series-failing', 'series-healthy'],
                  },
                ],
              }),
            ),
          },
        },
      );
    });

    it('picks the live market even when the series returns many earlier-ending events first', async () => {
      // Regression guard for the endDate-ASC + limit interaction.
      // For a 5m series, the provider's default pagination places ~12 past
      // events ahead of the live slot. The fetch limit must be high enough
      // (SERIES_MAX_EVENTS) that the live market is included in the response.
      const now = Date.now();
      const pastMarkets = Array.from({ length: 12 }, (_, i) => ({
        ...createMockMarket(`series-past-${i}`),
        endDate: new Date(now - (12 - i) * 5 * 60_000).toISOString(),
      }));
      const liveMarket = {
        ...createMockMarket('series-live'),
        endDate: new Date(now + 60_000).toISOString(),
      };

      await withController(
        async ({ controller }) => {
          mockPolymarketProvider.getMarkets.mockResolvedValue({
            markets: [createMockMarket('regular-1')] as any,
            nextCursor: null,
          });
          mockPolymarketProvider.getMarketSeries.mockResolvedValue([
            ...pastMarkets,
            liveMarket,
          ] as any);

          const result = await controller.getMarkets({ category: 'crypto' });

          expect(result.markets[0].id).toBe('series-live');
          expect(result.markets[0].isHighlighted).toBe(true);
          expect(mockPolymarketProvider.getMarketSeries).toHaveBeenCalledWith(
            expect.objectContaining({ limit: 50 }),
          );
        },
        {
          mocks: {
            getRemoteFeatureFlagState: jest.fn().mockReturnValue(
              createFlagState({
                enabled: true,
                highlights: [{ category: 'crypto', series: ['series-abc'] }],
              }),
            ),
          },
        },
      );
    });

    it('deduplicates when the same market is referenced both as a market id and via a series', async () => {
      const sharedMarket = {
        ...createMockMarket('shared'),
        endDate: new Date(Date.now() + 60_000).toISOString(),
      };

      await withController(
        async ({ controller }) => {
          mockPolymarketProvider.getMarkets.mockResolvedValue({
            markets: [createMockMarket('regular-1')] as any,
            nextCursor: null,
          });
          mockPolymarketProvider.getMarketsByIds.mockResolvedValue([
            sharedMarket,
          ] as any);
          mockPolymarketProvider.getMarketSeries.mockResolvedValue([
            sharedMarket,
          ] as any);

          const result = await controller.getMarkets({ category: 'crypto' });

          expect(result.markets).toHaveLength(2);
          expect(result.markets[0].id).toBe('shared');
          expect(result.markets[0].isHighlighted).toBe(true);
          expect(result.markets[1].id).toBe('regular-1');
          expect(result.markets.filter((m) => m.id === 'shared')).toHaveLength(
            1,
          );
        },
        {
          mocks: {
            getRemoteFeatureFlagState: jest.fn().mockReturnValue(
              createFlagState({
                enabled: true,
                highlights: [
                  {
                    category: 'crypto',
                    markets: ['shared'],
                    series: ['series-abc'],
                  },
                ],
              }),
            ),
          },
        },
      );
    });
  });

  describe('updateStateForTesting', () => {
    it('update state using provided updater function', () => {
      withController(({ controller }) => {
        controller.updateStateForTesting((state) => {
          state.eligibility = {
            status: 'unavailable',
          };
          state.lastError = 'Test error';
        });
        expect(controller.state.eligibility).toEqual({
          status: 'unavailable',
        });
        expect(controller.state.lastError).toBe('Test error');
      });
    });

    it('handles complex state updates', () => {
      withController(({ controller }) => {
        controller.updateStateForTesting((state) => {
          state.accountMeta = {
            polymarket: {
              '0x123': {
                isOnboarded: true,
              },
            },
          };
          state.lastError = null;
        });

        expect(
          controller.state.accountMeta.polymarket['0x123'].isOnboarded,
        ).toBe(true);
        expect(controller.state.lastError).toBeNull();
      });
    });
  });

  describe('handleTransactionSubmitted', () => {
    it('handle transaction submitted event without crashing', () => {
      withController(({ controller: _controller, messenger }) => {
        const event = {
          transactionMeta: {
            id: 'tx1',
            hash: '0xabc123',
            status: 'submitted',
            txParams: { from: '0x1', to: '0x2', value: '0x0' },
          },
        };

        // This should not throw or modify state since there's no active order
        expect(() => {
          messenger.publish(
            'TransactionController:transactionSubmitted',
            // @ts-ignore
            event,
          );
        }).not.toThrow();
      });
    });
  });

  describe('claim', () => {
    const mockClaim = {
      chainId: 1,
      transactions: [
        {
          params: {
            to: '0xclaim' as `0x${string}`,
            data: '0xclaimdata' as `0x${string}`,
            value: '0x0',
          },
        },
      ],
    };

    it('claim a single position successfully', async () => {
      // Arrange
      const mockBatchId = 'claim-batch-1';
      await withController(async ({ controller }) => {
        mockPolymarketProvider.getPositions = jest.fn().mockResolvedValue([
          {
            marketId: 'test-market',
            outcomeId: 'test-outcome',
            balance: '100',
            status: PredictPositionStatus.WON,
          },
        ]);
        mockPolymarketProvider.prepareClaim = jest
          .fn()
          .mockResolvedValue(mockClaim);
        (addTransactionBatch as jest.Mock).mockResolvedValue({
          batchId: mockBatchId,
        });
        await controller.getPositions({ claimable: true });

        // Act
        const result = await controller.claimWithConfirmation({});

        // Assert
        expect(result.batchId).toBe(mockBatchId);
        expect(result.status).toBe(PredictClaimStatus.PENDING);
        expect(mockPolymarketProvider.prepareClaim).toHaveBeenCalledWith({
          positions: expect.any(Array),
          signer: expect.objectContaining({
            address: '0x1234567890123456789012345678901234567890',
          }),
        });
        expect(addTransactionBatch).toHaveBeenCalledWith(
          expect.objectContaining({
            disableHook: true,
            disableSequential: true,
            gasFeeToken: MATIC_CONTRACTS_V2.collateral,
            overwriteUpgrade: true,
          }),
        );
      });
    });

    describe('when the provider skips positions', () => {
      const address = '0x1234567890123456789012345678901234567890';
      const v1Position = createMockPosition({
        id: 'v1-position',
        outcomeId: 'v1-outcome',
        status: PredictPositionStatus.WON,
      });
      const v2Position = createMockPosition({
        id: 'v2-position',
        outcomeId: 'v2-outcome',
        status: PredictPositionStatus.WON,
      });

      const givenClaimablePositions = async (controller: PredictController) => {
        mockPolymarketProvider.getPositions = jest
          .fn()
          .mockResolvedValue([v1Position, v2Position]);
        mockPolymarketProvider.confirmClaim = jest.fn();
        (addTransactionBatch as jest.Mock).mockResolvedValue({
          batchId: 'claim-batch-1',
        });
        await controller.getPositions({ claimable: true });
      };

      it('keeps only the claimed positions so confirmClaim leaves the skipped ones', async () => {
        await withController(async ({ controller }) => {
          await givenClaimablePositions(controller);
          mockPolymarketProvider.prepareClaim = jest
            .fn()
            .mockResolvedValue({ ...mockClaim, positions: [v1Position] });

          await controller.claimWithConfirmation({});

          expect(controller.state.claimablePositions[address]).toEqual([
            v1Position,
          ]);

          controller.confirmClaim({ address });

          expect(mockPolymarketProvider.confirmClaim).toHaveBeenCalledWith(
            expect.objectContaining({ positions: [v1Position] }),
          );
        });
      });

      it.each([
        ['no positions', undefined],
        ['every position', [v1Position, v2Position]],
      ])(
        'leaves claimable positions untouched when the provider returns %s',
        async (_label, claimedPositions) => {
          await withController(async ({ controller }) => {
            await givenClaimablePositions(controller);
            const claimableBefore =
              controller.state.claimablePositions[address];
            mockPolymarketProvider.prepareClaim = jest
              .fn()
              .mockResolvedValue({ ...mockClaim, positions: claimedPositions });

            await controller.claimWithConfirmation({});

            expect(controller.state.claimablePositions[address]).toBe(
              claimableBefore,
            );
          });
        },
      );

      it('re-throws MARKET_UNAVAILABLE and releases the pending claim', async () => {
        await withController(async ({ controller }) => {
          await givenClaimablePositions(controller);
          mockPolymarketProvider.prepareClaim = jest
            .fn()
            .mockRejectedValue(
              new Error(PREDICT_ERROR_CODES.MARKET_UNAVAILABLE),
            );

          await expect(controller.claimWithConfirmation({})).rejects.toThrow(
            PREDICT_ERROR_CODES.MARKET_UNAVAILABLE,
          );

          expect(controller.state.pendingClaims[address]).toBeUndefined();
          expect(controller.state.claimablePositions[address]).toEqual([
            v1Position,
            v2Position,
          ]);
          expect(addTransactionBatch).not.toHaveBeenCalled();
        });
      });
    });

    describe('outcome version analytics', () => {
      const address = '0x1234567890123456789012345678901234567890';
      const v1Position = createMockPosition({
        id: 'v1-position',
        outcomeId: 'v1-outcome',
        status: PredictPositionStatus.WON,
      });
      const v2Position = createMockPosition({
        id: 'v2-position',
        outcomeId: 'v2-outcome',
        status: PredictPositionStatus.WON,
      });
      const userDenied = new Error('User denied transaction signature');

      const givenClaim = async (
        controller: PredictController,
        claimResult: Record<string, unknown>,
      ) => {
        mockPolymarketProvider.getPositions = jest
          .fn()
          .mockResolvedValue([v1Position, v2Position]);
        mockPolymarketProvider.confirmClaim = jest.fn();
        mockPolymarketProvider.prepareClaim = jest
          .fn()
          .mockResolvedValue({ ...mockClaim, ...claimResult });
        await controller.getPositions({ claimable: true });
        (analytics.trackEvent as jest.Mock).mockClear();
      };

      const findClaimEvent = (status: string) =>
        (analytics.trackEvent as jest.Mock).mock.calls
          .map((call) => call[0])
          .find(
            (arg) =>
              arg?.properties?.transaction_type === 'mm_predict_claim' &&
              arg?.properties?.status === status,
          );

      it.each([
        [
          'v1',
          {
            [v1Position.outcomeId]: undefined,
            [v2Position.outcomeId]: undefined,
          },
        ],
        [
          'v2',
          {
            [v1Position.outcomeId]: 'v2',
            [v2Position.outcomeId]: 'v2',
          },
        ],
        [
          'mixed',
          {
            [v1Position.outcomeId]: undefined,
            [v2Position.outcomeId]: 'v2',
          },
        ],
      ])(
        'tracks a cancelled claim with outcome_version %s',
        async (expected, marketVersions) => {
          await withController(async ({ controller }) => {
            await givenClaim(controller, { marketVersions });
            (addTransactionBatch as jest.Mock).mockRejectedValue(userDenied);

            const result = await controller.claimWithConfirmation({});

            expect(result.status).toBe(PredictClaimStatus.CANCELLED);
            expect(findClaimEvent('cancelled').properties.outcome_version).toBe(
              expected,
            );
          });
        },
      );

      it('tracks outcome_version v1 when the kill switch leaves only CTF positions', async () => {
        await withController(async ({ controller }) => {
          await givenClaim(controller, {
            positions: [v1Position],
            marketVersions: {
              [v1Position.outcomeId]: undefined,
              [v2Position.outcomeId]: 'v2',
            },
          });
          (addTransactionBatch as jest.Mock).mockRejectedValue(userDenied);

          await controller.claimWithConfirmation({});

          expect(findClaimEvent('cancelled').properties.outcome_version).toBe(
            'v1',
          );
        });
      });

      it.each([
        [TransactionStatus.confirmed, 'succeeded'],
        [TransactionStatus.failed, 'failed'],
      ])(
        'tracks the terminal %s claim with outcome_version',
        async (transactionStatus, eventStatus) => {
          await withController(async ({ controller, messenger }) => {
            await givenClaim(controller, {
              marketVersions: {
                [v1Position.outcomeId]: 'v2',
                [v2Position.outcomeId]: 'v2',
              },
            });
            (addTransactionBatch as jest.Mock).mockResolvedValue({
              batchId: 'claim-batch-1',
            });
            await controller.claimWithConfirmation({});

            messenger.publish(
              'TransactionController:transactionStatusUpdated',
              {
                transactionMeta: {
                  id: 'claim-tx',
                  status: transactionStatus,
                  txParams: {
                    from: address,
                    to: '0x0000000000000000000000000000000000000001',
                    value: '0x0',
                    data: '0x',
                  },
                  nestedTransactions: [{ type: TransactionType.predictClaim }],
                },
              } as unknown as { transactionMeta: TransactionMeta },
            );

            expect(findClaimEvent(eventStatus).properties.outcome_version).toBe(
              'v2',
            );
          });
        },
      );

      it('logs the claim outcome version to Sentry when the claim fails before submission', async () => {
        const batchError = new Error('Batch submission failed');
        const errorSpy = jest
          .spyOn(Logger, 'error')
          .mockImplementation(() => undefined);

        try {
          await withController(async ({ controller }) => {
            await givenClaim(controller, {
              marketVersions: {
                [v1Position.outcomeId]: undefined,
                [v2Position.outcomeId]: 'v2',
              },
            });
            (addTransactionBatch as jest.Mock).mockRejectedValue(batchError);

            await expect(controller.claimWithConfirmation({})).rejects.toThrow(
              'Batch submission failed',
            );

            expect(errorSpy).toHaveBeenCalledWith(
              batchError,
              expect.objectContaining({
                context: expect.objectContaining({
                  data: expect.objectContaining({
                    method: 'claimWithConfirmation',
                    outcomeVersion: 'mixed',
                  }),
                }),
              }),
            );
          });
        } finally {
          errorSpy.mockRestore();
        }
      });
    });

    it('omits gasFeeToken when account walletType is deposit-wallet', async () => {
      const mockBatchId = 'claim-batch-deposit-wallet';
      await withController(async ({ controller }) => {
        mockPolymarketProvider.getAccountState.mockResolvedValue({
          address: '0xDepositWalletAddress' as `0x${string}`,
          isDeployed: true,
          walletType: 'deposit-wallet' as const,
        });
        mockPolymarketProvider.getPositions = jest.fn().mockResolvedValue([
          {
            marketId: 'test-market',
            outcomeId: 'test-outcome',
            balance: '100',
            status: PredictPositionStatus.WON,
          },
        ]);
        mockPolymarketProvider.prepareClaim = jest
          .fn()
          .mockResolvedValue(mockClaim);
        (addTransactionBatch as jest.Mock).mockResolvedValue({
          batchId: mockBatchId,
        });
        await controller.getPositions({ claimable: true });

        await controller.claimWithConfirmation({});

        expect(addTransactionBatch).toHaveBeenCalledWith(
          expect.objectContaining({
            gasFeeToken: undefined,
          }),
        );
      });
    });

    it('claim multiple positions successfully using batch transaction', async () => {
      // Arrange
      const mockBatchId = 'claim-batch-1';
      await withController(async ({ controller }) => {
        mockPolymarketProvider.getPositions = jest.fn().mockResolvedValue([
          {
            marketId: 'test-market-1',
            outcomeId: 'test-outcome-1',
            balance: '100',
            status: PredictPositionStatus.WON,
          },
          {
            marketId: 'test-market-2',
            outcomeId: 'test-outcome-2',
            balance: '200',
          },
        ]);
        const mockMultipleClaims = {
          chainId: 1,
          transactions: [
            {
              params: {
                to: '0xclaim' as `0x${string}`,
                data: '0xclaimdata' as `0x${string}`,
                value: '0x0',
              },
            },
            {
              params: {
                to: '0xclaim' as `0x${string}`,
                data: '0xclaimdata2' as `0x${string}`,
                value: '0x0',
              },
            },
          ],
        };
        mockPolymarketProvider.prepareClaim = jest
          .fn()
          .mockResolvedValue(mockMultipleClaims);
        (addTransactionBatch as jest.Mock).mockResolvedValue({
          batchId: mockBatchId,
        });
        await controller.getPositions({ claimable: true });

        // Act
        const result = await controller.claimWithConfirmation({});

        // Assert
        expect(result.batchId).toBe(mockBatchId);
        expect(result.status).toBe(PredictClaimStatus.PENDING);
        expect(addTransactionBatch).toHaveBeenCalled();
      });
    });

    it('handle general claim error', async () => {
      // Arrange
      await withController(async ({ controller }) => {
        mockPolymarketProvider.getPositions = jest.fn().mockResolvedValue([
          {
            marketId: 'test-market',
            outcomeId: 'test-outcome',
            balance: '100',
            status: PredictPositionStatus.WON,
          },
        ]);
        mockPolymarketProvider.prepareClaim = jest
          .fn()
          .mockImplementation(() => {
            throw new Error('Claim preparation failed');
          });
        await controller.getPositions({ claimable: true });

        // Act & Assert
        await expect(controller.claimWithConfirmation({})).rejects.toThrow(
          'Claim preparation failed',
        );
      });
    });

    it('return CANCELLED status when user denies transaction signature', async () => {
      // Arrange
      await withController(async ({ controller }) => {
        const mockClaimablePositions = [
          {
            marketId: 'market-1',
            outcomeId: 'outcome-1',
            balance: '100',
            status: PredictPositionStatus.WON,
          },
        ];

        mockPolymarketProvider.getPositions.mockResolvedValue(
          mockClaimablePositions as any,
        );
        mockPolymarketProvider.prepareClaim = jest
          .fn()
          .mockImplementation(() => {
            throw new Error('User denied transaction signature');
          });
        await controller.getPositions({ claimable: true });

        // Act
        const result = await controller.claimWithConfirmation({});

        // Assert
        expect(result.batchId).toBe('NA');
        expect(result.chainId).toBe(0);
        expect(result.status).toBe(PredictClaimStatus.CANCELLED);
      });
    });

    it('return CANCELLED status when user denial error is wrapped', async () => {
      // Arrange
      await withController(async ({ controller }) => {
        const mockClaimablePositions = [
          {
            marketId: 'market-1',
            outcomeId: 'outcome-1',
            balance: '100',
            status: PredictPositionStatus.WON,
          },
        ];

        mockPolymarketProvider.getPositions.mockResolvedValue(
          mockClaimablePositions as any,
        );
        (addTransactionBatch as jest.Mock).mockRejectedValue(
          new Error(
            'Error occurred during transaction batch: User denied transaction signature',
          ),
        );
        mockPolymarketProvider.prepareClaim = jest
          .fn()
          .mockResolvedValue(mockClaim);
        await controller.getPositions({ claimable: true });

        // Act
        const result = await controller.claimWithConfirmation({});

        // Assert
        expect(result.batchId).toBe('NA');
        expect(result.chainId).toBe(0);
        expect(result.status).toBe(PredictClaimStatus.CANCELLED);
      });
    });

    it('throws error when no claimable positions found', async () => {
      // Arrange
      await withController(async ({ controller }) => {
        mockPolymarketProvider.getPositions = jest.fn().mockResolvedValue([]);
        await controller.getPositions({ claimable: true });

        // Act & Assert
        await expect(controller.claimWithConfirmation({})).rejects.toThrow(
          'No claimable positions found',
        );
      });
    });

    it('updates error state when claim fails', async () => {
      // Arrange
      await withController(async ({ controller }) => {
        mockPolymarketProvider.getPositions = jest.fn().mockResolvedValue([
          {
            marketId: 'test-market',
            outcomeId: 'test-outcome',
            balance: '100',
            status: PredictPositionStatus.WON,
          },
        ]);
        const errorMessage = 'Claim preparation failed';
        mockPolymarketProvider.prepareClaim = jest
          .fn()
          .mockRejectedValue(new Error(errorMessage));
        await controller.getPositions({ claimable: true });

        // Act & Assert
        await expect(controller.claimWithConfirmation({})).rejects.toThrow(
          errorMessage,
        );

        expect(controller.state.lastError).toBe(errorMessage);
        expect(controller.state.lastUpdateTimestamp).toBeGreaterThan(0);
      });
    });

    it('refreshes claimable positions before failing when state is empty', async () => {
      // Arrange
      const mockBatchId = 'claim-batch-refresh';
      await withController(async ({ controller }) => {
        const wonPosition = {
          marketId: 'test-market',
          outcomeId: 'test-outcome',
          balance: '100',
          status: PredictPositionStatus.WON,
        };
        mockPolymarketProvider.getPositions = jest
          .fn()
          .mockResolvedValue([wonPosition]);
        mockPolymarketProvider.prepareClaim = jest
          .fn()
          .mockResolvedValue(mockClaim);
        (addTransactionBatch as jest.Mock).mockResolvedValue({
          batchId: mockBatchId,
        });
        expect(controller.state.claimablePositions).toEqual({});

        // Act
        const result = await controller.claimWithConfirmation({});

        // Assert
        expect(mockPolymarketProvider.getPositions).toHaveBeenCalledWith(
          expect.objectContaining({ claimable: true }),
        );
        expect(mockPolymarketProvider.prepareClaim).toHaveBeenCalledWith(
          expect.objectContaining({
            positions: [expect.objectContaining(wonPosition)],
          }),
        );
        expect(result.batchId).toBe(mockBatchId);
      });
    });

    it('throws when refreshed positions contain no won or redeemable position', async () => {
      // Arrange
      await withController(async ({ controller }) => {
        mockPolymarketProvider.getPositions = jest.fn().mockResolvedValue([
          {
            marketId: 'test-market',
            outcomeId: 'test-outcome',
            balance: '100',
            status: PredictPositionStatus.LOST,
          },
        ]);
        await controller.getPositions({ claimable: true });
        mockPolymarketProvider.prepareClaim = jest.fn();

        // Act & Assert
        await expect(controller.claimWithConfirmation({})).rejects.toThrow(
          'No claimable positions found',
        );
        expect(mockPolymarketProvider.getPositions).toHaveBeenCalledTimes(2);
        expect(mockPolymarketProvider.prepareClaim).not.toHaveBeenCalled();
      });
    });

    it('does not overwrite claimable positions while a claim is pending', async () => {
      // Arrange
      const mockBatchId = 'claim-batch-frozen';
      await withController(async ({ controller }) => {
        const wonPosition = {
          marketId: 'test-market',
          outcomeId: 'test-outcome',
          balance: '100',
          status: PredictPositionStatus.WON,
        };
        mockPolymarketProvider.getPositions = jest
          .fn()
          .mockResolvedValue([wonPosition]);
        mockPolymarketProvider.prepareClaim = jest
          .fn()
          .mockResolvedValue(mockClaim);
        (addTransactionBatch as jest.Mock).mockResolvedValue({
          batchId: mockBatchId,
        });
        await controller.getPositions({ claimable: true });
        await controller.claimWithConfirmation({});
        const signerAddress = '0x1234567890123456789012345678901234567890';
        expect(controller.state.pendingClaims[signerAddress]).toBe(mockBatchId);

        // Act: a concurrent refetch returns an empty page mid-confirmation.
        mockPolymarketProvider.getPositions.mockResolvedValue([]);
        await controller.getPositions({ address: signerAddress });
        await controller.getPositions({
          address: signerAddress.toUpperCase(),
          claimable: true,
        });

        // Assert
        expect(controller.state.claimablePositions[signerAddress]).toEqual([
          expect.objectContaining(wonPosition),
        ]);
        expect(
          controller.state.claimablePositions[signerAddress.toUpperCase()],
        ).toBeUndefined();
      });
    });

    it('collapses address casings into a single claimable positions entry', async () => {
      // Arrange: a confirmed-claim refetch keys by lowercased txParams.from,
      // later fetches key by the checksummed signer address. The address must
      // contain hex letters so the two casings are actually different strings.
      await withController(async ({ controller }) => {
        const checksumAddress = '0xAbCdEfAbCdEfAbCdEfAbCdEfAbCdEfAbCdEfAbCd';
        const lowercaseAddress = checksumAddress.toLowerCase();
        expect(lowercaseAddress).not.toBe(checksumAddress);
        mockPolymarketProvider.getPositions = jest.fn().mockResolvedValue([]);
        await controller.getPositions({
          address: lowercaseAddress,
          claimable: true,
        });

        const wonPosition = {
          marketId: 'test-market',
          outcomeId: 'test-outcome',
          balance: '100',
          status: PredictPositionStatus.WON,
        };
        mockPolymarketProvider.getPositions = jest
          .fn()
          .mockResolvedValue([wonPosition]);

        // Act
        await controller.getPositions({
          address: checksumAddress,
          claimable: true,
        });

        // Assert: one key, holding the latest positions.
        expect(Object.keys(controller.state.claimablePositions)).toEqual([
          lowercaseAddress,
        ]);
        expect(controller.state.claimablePositions[lowercaseAddress]).toEqual([
          expect.objectContaining(wonPosition),
        ]);
        expect(
          controller.state.claimablePositions[checksumAddress],
        ).toBeUndefined();
      });
    });

    it('claims positions stored under a different casing of the signer address', async () => {
      // Arrange
      const mockBatchId = 'claim-batch-casing';
      const checksumAddress = '0xAbCdEfAbCdEfAbCdEfAbCdEfAbCdEfAbCdEfAbCd';
      const lowercaseAddress = checksumAddress.toLowerCase();
      expect(lowercaseAddress).not.toBe(checksumAddress);
      await withController(
        async ({ controller }) => {
          const wonPosition = {
            marketId: 'test-market',
            outcomeId: 'test-outcome',
            balance: '100',
            status: PredictPositionStatus.WON,
          };
          mockPolymarketProvider.getPositions = jest
            .fn()
            .mockResolvedValue([wonPosition]);
          mockPolymarketProvider.prepareClaim = jest
            .fn()
            .mockResolvedValue(mockClaim);
          (addTransactionBatch as jest.Mock).mockResolvedValue({
            batchId: mockBatchId,
          });
          // Stored under the lowercased txParams.from key; the signer is
          // checksummed, which is the PRED-1321 mismatch.
          await controller.getPositions({
            address: lowercaseAddress,
            claimable: true,
          });
          mockPolymarketProvider.getPositions.mockClear();

          // Act
          const result = await controller.claimWithConfirmation({});

          // Assert: no refetch was needed, the existing entry was found.
          expect(mockPolymarketProvider.getPositions).not.toHaveBeenCalled();
          expect(mockPolymarketProvider.prepareClaim).toHaveBeenCalledWith(
            expect.objectContaining({
              positions: [expect.objectContaining(wonPosition)],
            }),
          );
          expect(result.batchId).toBe(mockBatchId);
        },
        {
          mocks: {
            getAccountsFromSelectedAccountGroup: jest.fn().mockReturnValue([
              {
                id: 'mock-account-id',
                address: checksumAddress,
                type: 'eip155:eoa',
                name: 'Test Account',
                metadata: { lastSelected: 0 },
              },
            ]),
          },
        },
      );
    });

    it('throws error when network client not found', async () => {
      // Arrange
      await withController(
        async ({ controller }) => {
          mockPolymarketProvider.getPositions = jest.fn().mockResolvedValue([
            {
              marketId: 'test-market',
              outcomeId: 'test-outcome',
              balance: '100',
              status: PredictPositionStatus.WON,
            },
          ]);

          mockPolymarketProvider.prepareClaim = jest
            .fn()
            .mockResolvedValue(mockClaim);
          await controller.getPositions({ claimable: true });

          // Act & Assert
          await expect(controller.claimWithConfirmation({})).rejects.toThrow(
            'Network client not found for chain ID',
          );
        },
        {
          mocks: {
            findNetworkClientIdByChainId: jest.fn().mockReturnValue(undefined),
          },
        },
      );
    });

    it('throws error when transaction batch returns no batchId', async () => {
      // Arrange
      await withController(
        async ({ controller }) => {
          mockPolymarketProvider.getPositions = jest.fn().mockResolvedValue([
            {
              marketId: 'test-market',
              outcomeId: 'test-outcome',
              balance: '100',
              status: PredictPositionStatus.WON,
            },
          ]);
          mockPolymarketProvider.prepareClaim = jest
            .fn()
            .mockResolvedValue(mockClaim);

          (addTransactionBatch as jest.Mock).mockResolvedValue({});
          await controller.getPositions({ claimable: true });

          // Act & Assert
          await expect(controller.claimWithConfirmation({})).rejects.toThrow(
            'Failed to get batch ID from claim transaction submission',
          );
        },
        {
          mocks: {
            findNetworkClientIdByChainId: jest.fn().mockReturnValue('mainnet'),
          },
        },
      );
    });

    it('throws error when prepareClaim returns no transactions', async () => {
      // Arrange
      await withController(async ({ controller }) => {
        mockPolymarketProvider.getPositions = jest.fn().mockResolvedValue([
          {
            marketId: 'test-market',
            outcomeId: 'test-outcome',
            balance: '100',
            status: PredictPositionStatus.WON,
          },
        ]);
        mockPolymarketProvider.prepareClaim = jest.fn().mockResolvedValue({
          chainId: 1,
          transactions: [],
        });
        await controller.getPositions({ claimable: true });

        // Act & Assert
        await expect(controller.claimWithConfirmation({})).rejects.toThrow(
          'No transactions returned from claim preparation',
        );
      });
    });

    it('throws error when prepareClaim returns undefined', async () => {
      await withController(async ({ controller }) => {
        mockPolymarketProvider.getPositions = jest.fn().mockResolvedValue([
          {
            marketId: 'test-market',
            outcomeId: 'test-outcome',
            balance: '100',
            status: PredictPositionStatus.WON,
          },
        ]);
        mockPolymarketProvider.prepareClaim = jest
          .fn()
          .mockResolvedValue(undefined as never);
        await controller.getPositions({ claimable: true });

        await expect(controller.claimWithConfirmation({})).rejects.toThrow(
          'Failed to prepare claim transaction',
        );
      });
    });

    it('throws error when prepareClaim returns no chainId', async () => {
      // Arrange
      await withController(async ({ controller }) => {
        mockPolymarketProvider.getPositions = jest.fn().mockResolvedValue([
          {
            marketId: 'test-market',
            outcomeId: 'test-outcome',
            balance: '100',
            status: PredictPositionStatus.WON,
          },
        ]);
        mockPolymarketProvider.prepareClaim = jest.fn().mockResolvedValue({
          transactions: [
            {
              params: {
                to: '0xclaim' as `0x${string}`,
                data: '0xclaimdata' as `0x${string}`,
              },
            },
          ],
        });
        await controller.getPositions({ claimable: true });

        // Act & Assert
        await expect(controller.claimWithConfirmation({})).rejects.toThrow(
          'Chain ID not provided by claim preparation',
        );
      });
    });

    it('clears error state on successful claim', async () => {
      // Arrange
      const mockBatchId = 'claim-batch-1';
      await withController(
        async ({ controller }) => {
          controller.updateStateForTesting((state) => {
            state.lastError = 'Previous error';
          });

          mockPolymarketProvider.getPositions = jest.fn().mockResolvedValue([
            {
              marketId: 'test-market',
              outcomeId: 'test-outcome',
              balance: '100',
              status: PredictPositionStatus.WON,
            },
          ]);
          mockPolymarketProvider.prepareClaim = jest
            .fn()
            .mockResolvedValue(mockClaim);

          (addTransactionBatch as jest.Mock).mockResolvedValue({
            batchId: mockBatchId,
          });
          await controller.getPositions({ claimable: true });

          // Act
          const result = await controller.claimWithConfirmation({});

          // Assert
          expect(result.batchId).toBe(mockBatchId);
          expect(controller.state.lastError).toBeNull();
          expect(controller.state.lastUpdateTimestamp).toBeGreaterThan(0);
        },
        {
          mocks: {
            findNetworkClientIdByChainId: jest.fn().mockReturnValue('mainnet'),
          },
        },
      );
    });

    it("sets pendingClaims to 'pending' before batch creation", async () => {
      // Arrange
      const signerAddress = '0x1234567890123456789012345678901234567890';
      const mockBatchId = 'claim-batch-pending';

      await withController(async ({ controller }) => {
        mockPolymarketProvider.getPositions = jest.fn().mockResolvedValue([
          {
            marketId: 'test-market',
            outcomeId: 'test-outcome',
            balance: '100',
            status: PredictPositionStatus.WON,
          },
        ]);
        mockPolymarketProvider.prepareClaim = jest
          .fn()
          .mockResolvedValue(mockClaim);

        let resolveBatch: ((value: { batchId: string }) => void) | undefined;
        const pendingBatchPromise = new Promise<{ batchId: string }>(
          (resolve) => {
            resolveBatch = resolve;
          },
        );

        (addTransactionBatch as jest.Mock).mockReturnValue(pendingBatchPromise);

        await controller.getPositions({ claimable: true });

        // Act
        const claimPromise = controller.claimWithConfirmation({});

        // Assert
        expect(controller.state.pendingClaims[signerAddress]).toBe('pending');

        resolveBatch?.({ batchId: mockBatchId });
        const result = await claimPromise;
        expect(result.batchId).toBe(mockBatchId);
      });
    });

    it('stores batchId in pendingClaims after successful batch creation', async () => {
      // Arrange
      const signerAddress = '0x1234567890123456789012345678901234567890';
      const mockBatchId = 'claim-batch-store';

      await withController(async ({ controller }) => {
        mockPolymarketProvider.getPositions = jest.fn().mockResolvedValue([
          {
            marketId: 'test-market',
            outcomeId: 'test-outcome',
            balance: '100',
            status: PredictPositionStatus.WON,
          },
        ]);
        mockPolymarketProvider.prepareClaim = jest
          .fn()
          .mockResolvedValue(mockClaim);
        (addTransactionBatch as jest.Mock).mockResolvedValue({
          batchId: mockBatchId,
        });
        await controller.getPositions({ claimable: true });

        // Act
        await controller.claimWithConfirmation({});

        // Assert
        expect(controller.state.pendingClaims[signerAddress]).toBe(mockBatchId);
      });
    });

    it('returns pending status when claim is already pending for signer address', async () => {
      // Arrange
      const signerAddress = '0x1234567890123456789012345678901234567890';
      const existingBatchId = 'already-pending-batch';

      await withController(async ({ controller }) => {
        controller.updateStateForTesting((state) => {
          state.pendingClaims = {
            [signerAddress]: existingBatchId,
          };
        });

        // Act
        const result = await controller.claimWithConfirmation({});

        // Assert
        expect(result).toEqual({
          batchId: existingBatchId,
          chainId: 0,
          status: PredictClaimStatus.PENDING,
        });
        expect(mockPolymarketProvider.prepareClaim).not.toHaveBeenCalled();
        expect(addTransactionBatch).not.toHaveBeenCalled();
      });
    });

    it('clears pendingClaims on user cancellation', async () => {
      // Arrange
      const signerAddress = '0x1234567890123456789012345678901234567890';

      await withController(async ({ controller }) => {
        mockPolymarketProvider.getPositions = jest.fn().mockResolvedValue([
          {
            marketId: 'test-market',
            outcomeId: 'test-outcome',
            balance: '100',
            status: PredictPositionStatus.WON,
          },
        ]);
        mockPolymarketProvider.prepareClaim = jest
          .fn()
          .mockRejectedValue(new Error('User denied transaction signature'));
        await controller.getPositions({ claimable: true });

        // Act
        const result = await controller.claimWithConfirmation({});

        // Assert
        expect(result.status).toBe(PredictClaimStatus.CANCELLED);
        expect(controller.state.pendingClaims[signerAddress]).toBeUndefined();
      });
    });

    it('tracks a cancelled mm_predict_claim transaction when signing is cancelled', async () => {
      await withController(async ({ controller }) => {
        mockPolymarketProvider.getPositions = jest.fn().mockResolvedValue([
          {
            marketId: 'test-market',
            outcomeId: 'test-outcome',
            balance: '100',
            status: PredictPositionStatus.WON,
          },
        ]);
        mockPolymarketProvider.prepareClaim = jest
          .fn()
          .mockRejectedValue(new Error('User denied transaction signature'));
        await controller.getPositions({ claimable: true });
        (analytics.trackEvent as jest.Mock).mockClear();

        // Act
        const result = await controller.claimWithConfirmation({
          analyticsProperties: {
            entryPoint: 'predict_market_details',
          },
        });

        // Assert
        expect(result.status).toBe(PredictClaimStatus.CANCELLED);
        const event = (analytics.trackEvent as jest.Mock).mock.calls
          .map((call) => call[0])
          .find((arg) => arg?.properties?.status === 'cancelled');
        expect(event).toBeDefined();
        expect(event.properties.transaction_type).toBe('mm_predict_claim');
        expect(event.properties.failure_reason).toBeUndefined();
        expect(event.properties.entry_point).toBe('predict_market_details');
      });
    });

    it('clears pendingClaims on claim error', async () => {
      // Arrange
      const signerAddress = '0x1234567890123456789012345678901234567890';

      await withController(async ({ controller }) => {
        mockPolymarketProvider.getPositions = jest.fn().mockResolvedValue([
          {
            marketId: 'test-market',
            outcomeId: 'test-outcome',
            balance: '100',
            status: PredictPositionStatus.WON,
          },
        ]);
        mockPolymarketProvider.prepareClaim = jest
          .fn()
          .mockResolvedValue(mockClaim);
        (addTransactionBatch as jest.Mock).mockRejectedValue(
          new Error('batch submission failed'),
        );
        await controller.getPositions({ claimable: true });

        // Act
        await expect(controller.claimWithConfirmation({})).rejects.toThrow(
          'batch submission failed',
        );

        // Assert
        expect(controller.state.pendingClaims[signerAddress]).toBeUndefined();
      });
    });

    it('treats an error with EIP-1193 code 4001 as user cancellation regardless of message', async () => {
      await withController(async ({ controller }) => {
        mockPolymarketProvider.getPositions = jest.fn().mockResolvedValue([
          {
            marketId: 'test-market',
            outcomeId: 'test-outcome',
            balance: '100',
            status: PredictPositionStatus.WON,
          },
        ]);
        mockPolymarketProvider.prepareClaim = jest.fn().mockRejectedValue(
          Object.assign(new Error('Some upstream wording change'), {
            code: 4001,
          }),
        );
        await controller.getPositions({ claimable: true });
        (analytics.trackEvent as jest.Mock).mockClear();

        // Act
        const result = await controller.claimWithConfirmation({});

        // Assert
        expect(result.status).toBe(PredictClaimStatus.CANCELLED);
        const event = (analytics.trackEvent as jest.Mock).mock.calls
          .map((call) => call[0])
          .find((arg) => arg?.properties?.status === 'cancelled');
        expect(event).toBeDefined();
        expect(event.properties.transaction_type).toBe('mm_predict_claim');
      });
    });

    it('does not record a failed claim when local bookkeeping fails after submission', async () => {
      const signerAddress = '0x1234567890123456789012345678901234567890';
      const mockBatchId = 'claim-batch-post-submit';
      let batchSubmitted = false;

      await withController(async ({ controller }) => {
        mockPolymarketProvider.getPositions = jest.fn().mockResolvedValue([
          {
            marketId: 'test-market',
            outcomeId: 'test-outcome',
            balance: '100',
            status: PredictPositionStatus.WON,
          },
        ]);
        mockPolymarketProvider.prepareClaim = jest
          .fn()
          .mockResolvedValue(mockClaim);
        (addTransactionBatch as jest.Mock).mockImplementation(async () => {
          batchSubmitted = true;
          return { batchId: mockBatchId };
        });
        await controller.getPositions({ claimable: true });

        const updateFailure = installOneTimeUpdateFailure({
          controller,
          errorMessage: 'state update failed after claim submission',
          shouldFail: () => batchSubmitted,
        });

        try {
          (analytics.trackEvent as jest.Mock).mockClear();

          // Act — should resolve with the pending claim rather than throwing,
          // so the calling hook does not record a false claim failure.
          const result = await controller.claimWithConfirmation({});

          // Assert
          expect(result).toEqual({
            batchId: mockBatchId,
            chainId: mockClaim.chainId,
            status: PredictClaimStatus.PENDING,
          });
          expect(updateFailure.didFail()).toBe(true);
          // The pending-claim lock is preserved while the claim is in flight.
          expect(controller.state.pendingClaims[signerAddress]).toBe('pending');

          const failedOrCancelledEvent = (
            analytics.trackEvent as jest.Mock
          ).mock.calls
            .map((call) => call[0])
            .find(
              (arg) =>
                arg?.properties?.transaction_type === 'mm_predict_claim' &&
                (arg?.properties?.status === 'failed' ||
                  arg?.properties?.status === 'cancelled'),
            );
          expect(failedOrCancelledEvent).toBeUndefined();
        } finally {
          updateFailure.restore();
        }
      });
    });
  });

  describe('getUnrealizedPnL', () => {
    it('successfully fetches unrealized P&L data', async () => {
      await withController(async ({ controller }) => {
        const mockUnrealizedPnL = {
          user: '0x1234567890123456789012345678901234567890',
          cashUpnl: -7.337110036077004,
          percentUpnl: -31.32290842628039,
        };

        mockPolymarketProvider.getUnrealizedPnL.mockResolvedValue(
          mockUnrealizedPnL,
        );

        const result = await controller.getUnrealizedPnL({
          address: '0x1234567890123456789012345678901234567890',
        });

        expect(result).toEqual(mockUnrealizedPnL);
        expect(controller.state.lastError).toBeNull();
        expect(controller.state.lastUpdateTimestamp).toBeGreaterThan(0);
        expect(mockPolymarketProvider.getUnrealizedPnL).toHaveBeenCalledWith({
          address: '0x1234567890123456789012345678901234567890',
        });
      });
    });

    it('uses selected account address when no address provided', async () => {
      await withController(async ({ controller }) => {
        const mockUnrealizedPnL = {
          user: '0x1234567890123456789012345678901234567890',
          cashUpnl: 0,
          percentUpnl: 0,
        };

        mockPolymarketProvider.getUnrealizedPnL.mockResolvedValue(
          mockUnrealizedPnL,
        );

        await controller.getUnrealizedPnL({});

        expect(mockPolymarketProvider.getUnrealizedPnL).toHaveBeenCalledWith({
          address: '0x1234567890123456789012345678901234567890',
        });
      });
    });

    it('handles provider errors gracefully', async () => {
      await withController(async ({ controller }) => {
        mockPolymarketProvider.getUnrealizedPnL.mockRejectedValue(
          new Error('Failed to fetch unrealized P&L'),
        );

        await expect(
          controller.getUnrealizedPnL({
            address: '0x1234567890123456789012345678901234567890',
          }),
        ).rejects.toThrow('Failed to fetch unrealized P&L');

        expect(controller.state.lastError).toBe(
          'Failed to fetch unrealized P&L',
        );
        expect(controller.state.lastUpdateTimestamp).toBeGreaterThan(0);
      });
    });

    it('handles provider returning empty data', async () => {
      await withController(async ({ controller }) => {
        mockPolymarketProvider.getUnrealizedPnL.mockRejectedValue(
          new Error('No unrealized P&L data found'),
        );

        await expect(
          controller.getUnrealizedPnL({
            address: '0x1234567890123456789012345678901234567890',
          }),
        ).rejects.toThrow('No unrealized P&L data found');

        expect(controller.state.lastError).toBe('No unrealized P&L data found');
        expect(controller.state.lastUpdateTimestamp).toBeGreaterThan(0);
      });
    });

    it('handles network errors from provider', async () => {
      await withController(async ({ controller }) => {
        mockPolymarketProvider.getUnrealizedPnL.mockRejectedValue(
          new Error('Network error'),
        );

        await expect(
          controller.getUnrealizedPnL({
            address: '0x1234567890123456789012345678901234567890',
          }),
        ).rejects.toThrow('Network error');

        expect(controller.state.lastError).toBe('Network error');
        expect(controller.state.lastUpdateTimestamp).toBeGreaterThan(0);
      });
    });

    it('handles non-Error exceptions from provider', async () => {
      await withController(async ({ controller }) => {
        mockPolymarketProvider.getUnrealizedPnL.mockRejectedValue(
          'String error',
        );

        await expect(
          controller.getUnrealizedPnL({
            address: '0x1234567890123456789012345678901234567890',
          }),
        ).rejects.toBe('String error');

        expect(controller.state.lastError).toBe(
          'Failed to fetch unrealized P&L',
        );
        expect(controller.state.lastUpdateTimestamp).toBeGreaterThan(0);
      });
    });
  });

  describe('getActivity', () => {
    const mockActivity = [
      {
        id: 'activity-1',
        providerId: POLYMARKET_PROVIDER_ID,
        entry: {
          type: 'buy' as const,
          timestamp: Date.now(),
          marketId: 'market-1',
          outcomeId: 'outcome-1',
          outcomeTokenId: 1,
          amount: 10,
          price: 0.5,
        },
        title: 'Test Market 1',
      },
      {
        id: 'activity-2',
        providerId: POLYMARKET_PROVIDER_ID,
        entry: {
          type: 'claimWinnings' as const,
          timestamp: Date.now(),
          amount: 100,
        },
        title: 'Test Market 2',
      },
    ];

    it('fetches activity successfully with default address', async () => {
      await withController(async ({ controller }) => {
        mockPolymarketProvider.getActivity.mockResolvedValue({
          activities: mockActivity,
          nextCursor: undefined,
        });

        const result = await controller.getActivity({});

        expect(result).toEqual({
          activities: mockActivity,
          nextCursor: undefined,
        });
        expect(mockPolymarketProvider.getActivity).toHaveBeenCalledWith({
          address: '0x1234567890123456789012345678901234567890',
        });
        expect(controller.state.lastError).toBeNull();
        expect(controller.state.lastUpdateTimestamp).toBeGreaterThan(0);
      });
    });

    it('fetches activity successfully with custom address', async () => {
      await withController(async ({ controller }) => {
        mockPolymarketProvider.getActivity.mockResolvedValue({
          activities: mockActivity,
          nextCursor: undefined,
        });
        const customAddress = '0xCustomAddress';

        const result = await controller.getActivity({
          address: customAddress,
        });

        expect(result).toEqual({
          activities: mockActivity,
          nextCursor: undefined,
        });
        expect(mockPolymarketProvider.getActivity).toHaveBeenCalledWith({
          address: customAddress,
        });
      });
    });

    it('fetches activity with specific provider', async () => {
      await withController(async ({ controller }) => {
        mockPolymarketProvider.getActivity.mockResolvedValue({
          activities: mockActivity,
          nextCursor: undefined,
        });

        const result = await controller.getActivity({});

        expect(result).toEqual({
          activities: mockActivity,
          nextCursor: undefined,
        });
        expect(mockPolymarketProvider.getActivity).toHaveBeenCalled();
      });
    });

    it('filters out undefined activity entries', async () => {
      await withController(async ({ controller }) => {
        mockPolymarketProvider.getActivity.mockResolvedValue({
          activities: mockActivity,
          nextCursor: undefined,
        });

        const result = await controller.getActivity({});

        expect(result).toEqual({
          activities: mockActivity,
          nextCursor: undefined,
        });
        expect(result.activities.length).toBe(2);
      });
    });

    it('handles error when getActivity throws', async () => {
      await withController(async ({ controller }) => {
        mockPolymarketProvider.getActivity.mockRejectedValue(
          new Error('Failed to fetch activity'),
        );

        await expect(controller.getActivity({})).rejects.toThrow(
          'Failed to fetch activity',
        );

        expect(controller.state.lastError).toBe('Failed to fetch activity');
        expect(controller.state.lastUpdateTimestamp).toBeGreaterThan(0);
      });
    });

    it('handles non-Error objects thrown by getActivity', async () => {
      await withController(async ({ controller }) => {
        mockPolymarketProvider.getActivity.mockRejectedValue('String error');

        await expect(controller.getActivity({})).rejects.toBe('String error');

        expect(controller.state.lastError).toBe(
          'PREDICT_ACTIVITY_NOT_AVAILABLE',
        );
        expect(controller.state.lastUpdateTimestamp).toBeGreaterThan(0);
      });
    });

    it('returns empty array when no activity found', async () => {
      await withController(async ({ controller }) => {
        mockPolymarketProvider.getActivity.mockResolvedValue({
          activities: [],
          nextCursor: undefined,
        });

        const result = await controller.getActivity({});

        expect(result).toEqual({ activities: [], nextCursor: undefined });
        expect(controller.state.lastError).toBeNull();
      });
    });
  });

  describe('depositWithConfirmation', () => {
    it('successfully prepare and submit deposit transactions', async () => {
      // Given a valid deposit request
      const mockTransactions = [
        {
          params: {
            to: '0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174' as `0x${string}`,
            data: '0x095ea7b3000000000000000000000000' as `0x${string}`,
          },
        },
        {
          params: {
            to: '0x9876543210987654321098765432109876543210' as `0x${string}`,
            data: '0xa9059cbb000000000000000000000000' as `0x${string}`,
          },
        },
      ];

      const mockChainId = '0x89'; // Polygon
      const mockBatchId = 'batch-123';

      mockPolymarketProvider.prepareDeposit.mockResolvedValue({
        transactions: mockTransactions,
        chainId: mockChainId,
      });

      (addTransactionBatch as jest.Mock).mockResolvedValue({
        batchId: mockBatchId,
      });

      await withController(async ({ controller }) => {
        // When calling depositWithConfirmation
        const result = await controller.depositWithConfirmation({});

        // Then it should succeed
        expect(result.success).toBe(true);
        expect(result.response?.batchId).toBe(mockBatchId);

        // And prepareDeposit should be called with correct signer
        expect(mockPolymarketProvider.prepareDeposit).toHaveBeenCalledWith({
          signer: expect.objectContaining({
            address: '0x1234567890123456789012345678901234567890',
            signTypedMessage: expect.any(Function),
            signPersonalMessage: expect.any(Function),
          }),
        });

        // And addTransactionBatch should be called with correct params
        expect(addTransactionBatch).toHaveBeenCalledWith({
          from: '0x1234567890123456789012345678901234567890',
          origin: 'metamask',
          isInternal: true,
          networkClientId: 'polygon-mainnet',
          disableHook: true,
          disableSequential: true,
          overwriteUpgrade: true,
          transactions: mockTransactions,
        });
        const event = (analytics.trackEvent as jest.Mock).mock.calls
          .map((call) => call[0])
          .find(
            (arg) =>
              arg?.properties?.transaction_type ===
                'mm_predict_transaction_submission' &&
              arg?.properties?.status === 'succeeded',
          );
        expect(event).toBeDefined();
        expect(event.properties.entry_point).toBe('background');
      });
    });

    it('throw error when prepareDeposit fails', async () => {
      // Given prepareDeposit throws an error
      const errorMessage = 'Insufficient balance';
      mockPolymarketProvider.prepareDeposit.mockRejectedValue(
        new Error(errorMessage),
      );

      await withController(async ({ controller }) => {
        // When calling depositWithConfirmation
        // Then it should throw the error
        await expect(controller.depositWithConfirmation({})).rejects.toThrow(
          errorMessage,
        );
        const event = (analytics.trackEvent as jest.Mock).mock.calls
          .map((call) => call[0])
          .find(
            (arg) =>
              arg?.properties?.transaction_type === 'mm_predict_deposit' &&
              arg?.properties?.status === 'failed',
          );
        expect(event).toBeDefined();
        expect(event.properties.failure_reason).toBe(errorMessage);
      });
    });

    it('throw error when addTransactionBatch fails', async () => {
      // Given prepareDeposit succeeds but addTransactionBatch fails
      mockPolymarketProvider.prepareDeposit.mockResolvedValue({
        transactions: [
          {
            params: {
              to: '0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174' as `0x${string}`,
              data: '0x095ea7b3000000000000000000000000' as `0x${string}`,
            },
          },
        ],
        chainId: '0x89',
      });

      const errorMessage = 'Transaction submission failed';
      (addTransactionBatch as jest.Mock).mockRejectedValue(
        new Error(errorMessage),
      );

      await withController(async ({ controller }) => {
        // When calling depositWithConfirmation
        // Then it should throw the error
        await expect(controller.depositWithConfirmation({})).rejects.toThrow(
          errorMessage,
        );
        const submissionEvent = (analytics.trackEvent as jest.Mock).mock.calls
          .map((call) => call[0])
          .find(
            (arg) =>
              arg?.properties?.transaction_type ===
                'mm_predict_transaction_submission' &&
              arg?.properties?.status === 'failed',
          );
        const depositEvent = (analytics.trackEvent as jest.Mock).mock.calls
          .map((call) => call[0])
          .find(
            (arg) =>
              arg?.properties?.transaction_type === 'mm_predict_deposit' &&
              arg?.properties?.status === 'failed',
          );
        expect(submissionEvent).toBeDefined();
        expect(submissionEvent.properties.failure_reason).toBe(errorMessage);
        expect(depositEvent).toBeDefined();
        expect(depositEvent.properties.failure_reason).toBe(errorMessage);
      });
    });

    it('sanitizes the submission failure_reason when addTransactionBatch fails', async () => {
      mockPolymarketProvider.prepareDeposit.mockResolvedValue({
        transactions: [
          {
            params: {
              to: '0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174',
              data: '0x095ea7b3000000000000000000000000',
            },
          },
        ],
        chainId: '0x89',
      });
      (addTransactionBatch as jest.Mock).mockRejectedValue(
        new Error(
          'Submission failed for 0x1234567890abcdef1234567890abcdef12345678 via https://polygon-rpc.example.com/v1/secret',
        ),
      );

      await withController(async ({ controller }) => {
        await expect(controller.depositWithConfirmation({})).rejects.toThrow(
          'Submission failed',
        );

        const submissionEvent = (analytics.trackEvent as jest.Mock).mock.calls
          .map((call) => call[0])
          .find(
            (arg) =>
              arg?.properties?.transaction_type ===
                'mm_predict_transaction_submission' &&
              arg?.properties?.status === 'failed',
          );
        expect(submissionEvent.properties.failure_reason).toBe(
          'Submission failed for [redacted] via [redacted]',
        );
      });
    });

    it('sanitizes the mm_predict_deposit failure_reason when addTransactionBatch fails', async () => {
      mockPolymarketProvider.prepareDeposit.mockResolvedValue({
        transactions: [
          {
            params: {
              to: '0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174',
              data: '0x095ea7b3000000000000000000000000',
            },
          },
        ],
        chainId: '0x89',
      });
      (addTransactionBatch as jest.Mock).mockRejectedValue(
        new Error(
          `Submission failed for tx 0x${'ab'.repeat(32)} via https://polygon-rpc.example.com/v1/secret`,
        ),
      );

      await withController(async ({ controller }) => {
        await expect(controller.depositWithConfirmation({})).rejects.toThrow(
          'Submission failed',
        );

        const depositEvent = (analytics.trackEvent as jest.Mock).mock.calls
          .map((call) => call[0])
          .find(
            (arg) =>
              arg?.properties?.transaction_type === 'mm_predict_deposit' &&
              arg?.properties?.status === 'failed',
          );
        expect(depositEvent.properties.failure_reason).toBe(
          'Submission failed for tx [redacted] via [redacted]',
        );
      });
    });

    it('use correct network client ID from chain ID', async () => {
      // Given a deposit on a specific chain
      const mockChainId = '0x1'; // Mainnet
      const mockNetworkClientId = 'ethereum-mainnet';

      mockPolymarketProvider.prepareDeposit.mockResolvedValue({
        transactions: [
          {
            params: {
              to: '0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174' as `0x${string}`,
              data: '0x095ea7b3000000000000000000000000' as `0x${string}`,
            },
          },
        ],
        chainId: mockChainId,
      });

      (addTransactionBatch as jest.Mock).mockResolvedValue({
        batchId: 'batch-456',
      });

      await withController(
        async ({ controller }) => {
          // When calling depositWithConfirmation
          await controller.depositWithConfirmation({});

          // Then the correct network client ID should be resolved
          expect(addTransactionBatch).toHaveBeenCalledWith(
            expect.objectContaining({
              networkClientId: expect.any(String),
            }),
          );
        },
        {
          mocks: {
            getNetworkState: jest.fn().mockReturnValue({
              selectedNetworkClientId: mockNetworkClientId,
            }),
            findNetworkClientIdByChainId: jest
              .fn()
              .mockReturnValue(mockNetworkClientId),
          },
        },
      );
    });

    it('pass all parameters from prepareDeposit to provider', async () => {
      // Given a deposit request
      mockPolymarketProvider.prepareDeposit.mockResolvedValue({
        transactions: [
          {
            params: {
              to: '0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174' as `0x${string}`,
              data: '0x095ea7b3000000000000000000000000' as `0x${string}`,
            },
          },
        ],
        chainId: '0x89',
      });

      (addTransactionBatch as jest.Mock).mockResolvedValue({
        batchId: 'batch-789',
      });

      await withController(async ({ controller }) => {
        // When calling depositWithConfirmation
        await controller.depositWithConfirmation({});

        // Then all parameters should be passed to provider
        expect(mockPolymarketProvider.prepareDeposit).toHaveBeenCalledWith({
          signer: expect.objectContaining({
            address: '0x1234567890123456789012345678901234567890',
          }),
        });
      });
    });

    it('returns success when user denies transaction signature', async () => {
      // Given prepareDeposit succeeds but user denies the transaction
      mockPolymarketProvider.prepareDeposit.mockResolvedValue({
        transactions: [
          {
            params: {
              to: '0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174' as `0x${string}`,
              data: '0x095ea7b3000000000000000000000000' as `0x${string}`,
            },
          },
        ],
        chainId: '0x89',
      });

      (addTransactionBatch as jest.Mock).mockRejectedValue(
        new Error('User denied transaction signature'),
      );

      await withController(async ({ controller }) => {
        // When calling depositWithConfirmation
        const result = await controller.depositWithConfirmation({});

        // Then it should return success with NA batchId instead of throwing
        expect(result.success).toBe(true);
        expect(result.response?.batchId).toBe('NA');
        const cancelledEvents = (analytics.trackEvent as jest.Mock).mock.calls
          .map((call) => call[0])
          .filter((arg) => arg?.properties?.status === 'cancelled');
        expect(cancelledEvents).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              properties: expect.objectContaining({
                transaction_type: 'mm_predict_transaction_submission',
              }),
            }),
            expect.objectContaining({
              properties: expect.objectContaining({
                transaction_type: 'mm_predict_deposit',
              }),
            }),
          ]),
        );
      });
    });

    it('returns success when user denies transaction signature with additional context', async () => {
      // Given prepareDeposit succeeds but user denies with additional error context
      mockPolymarketProvider.prepareDeposit.mockResolvedValue({
        transactions: [
          {
            params: {
              to: '0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174' as `0x${string}`,
              data: '0x095ea7b3000000000000000000000000' as `0x${string}`,
            },
          },
        ],
        chainId: '0x89',
      });

      (addTransactionBatch as jest.Mock).mockRejectedValue(
        new Error(
          'Transaction failed: User denied transaction signature - cancelled in wallet',
        ),
      );

      await withController(async ({ controller }) => {
        // When calling depositWithConfirmation
        const result = await controller.depositWithConfirmation({});

        // Then it should return success with NA batchId
        expect(result.success).toBe(true);
        expect(result.response?.batchId).toBe('NA');
      });
    });

    it('throw error when prepareDeposit returns empty transactions', async () => {
      // Given prepareDeposit returns empty transactions
      mockPolymarketProvider.prepareDeposit.mockResolvedValue({
        transactions: [],
        chainId: '0x89',
      });

      await withController(async ({ controller }) => {
        // When calling depositWithConfirmation
        // Then it should throw an error
        await expect(controller.depositWithConfirmation({})).rejects.toThrow(
          'No transactions returned from deposit preparation',
        );

        // And addTransactionBatch should not be called
        expect(addTransactionBatch).not.toHaveBeenCalled();
      });
    });

    // Note: Tests for account validation errors require mocking AccountsController
    // at the module level, which is complex with the current test setup.
    // These error paths are indirectly tested through integration tests.

    it('throw error when prepareDeposit returns undefined', async () => {
      // Given prepareDeposit returns undefined
      mockPolymarketProvider.prepareDeposit.mockResolvedValue(
        undefined as never,
      );

      await withController(async ({ controller }) => {
        // When calling depositWithConfirmation
        // Then it should throw an error
        await expect(controller.depositWithConfirmation({})).rejects.toThrow(
          'Deposit preparation returned undefined',
        );
      });
    });

    it('throw error when chainId is not provided', async () => {
      // Given prepareDeposit returns result without chainId
      mockPolymarketProvider.prepareDeposit.mockResolvedValue({
        transactions: [
          {
            params: {
              to: '0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174' as `0x${string}`,
              data: '0x095ea7b3000000000000000000000000' as `0x${string}`,
            },
          },
        ],
        chainId: null as unknown as `0x${string}`,
      });

      await withController(async ({ controller }) => {
        // When calling depositWithConfirmation
        // Then it should throw an error
        await expect(controller.depositWithConfirmation({})).rejects.toThrow(
          'Chain ID not provided by deposit preparation',
        );
      });
    });

    // Note: Tests for NetworkController validation errors require mocking
    // at the module level, which is complex with the current test setup.
    // These error paths are indirectly tested through integration tests.

    it('throw error when network client is not found for deposit chain', async () => {
      mockPolymarketProvider.prepareDeposit.mockResolvedValue({
        transactions: [
          {
            params: {
              to: '0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174' as `0x${string}`,
              data: '0x095ea7b3000000000000000000000000' as `0x${string}`,
            },
          },
        ],
        chainId: '0x89',
      });

      await withController(
        async ({ controller }) => {
          await expect(controller.depositWithConfirmation({})).rejects.toThrow(
            'Network client not found for chain ID: 0x89',
          );
        },
        {
          mocks: {
            findNetworkClientIdByChainId: jest.fn().mockReturnValue(undefined),
          },
        },
      );
    });

    it('throw error when addTransactionBatch returns no batchId', async () => {
      // Given addTransactionBatch returns empty result
      mockPolymarketProvider.prepareDeposit.mockResolvedValue({
        transactions: [
          {
            params: {
              to: '0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174' as `0x${string}`,
              data: '0x095ea7b3000000000000000000000000' as `0x${string}`,
            },
          },
        ],
        chainId: '0x89',
      });

      (addTransactionBatch as jest.Mock).mockResolvedValue({});

      await withController(async ({ controller }) => {
        // When calling depositWithConfirmation
        // Then it should throw an error
        await expect(controller.depositWithConfirmation({})).rejects.toThrow(
          'Failed to get batch ID from transaction submission',
        );
      });
    });

    it('throw error when chainId format is invalid', async () => {
      // Given prepareDeposit returns invalid hex chainId
      mockPolymarketProvider.prepareDeposit.mockResolvedValue({
        transactions: [
          {
            params: {
              to: '0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174' as `0x${string}`,
              data: '0x095ea7b3000000000000000000000000' as `0x${string}`,
            },
          },
        ],
        chainId: 'not-a-hex' as `0x${string}`,
      });

      (addTransactionBatch as jest.Mock).mockResolvedValue({
        batchId: 'batch-123',
      });

      await withController(async ({ controller }) => {
        // When calling depositWithConfirmation
        // Then it should throw an error
        await expect(controller.depositWithConfirmation({})).rejects.toThrow(
          'Value must be a hexadecimal string.',
        );
        expect(addTransactionBatch).not.toHaveBeenCalled();

        const submissionEvent = (analytics.trackEvent as jest.Mock).mock.calls
          .map((call) => call[0])
          .find(
            (arg) =>
              arg?.properties?.transaction_type ===
              'mm_predict_transaction_submission',
          );
        expect(submissionEvent).toBeUndefined();
      });
    });

    it('does not track deposit failure when local bookkeeping fails after submission', async () => {
      mockPolymarketProvider.prepareDeposit.mockResolvedValue({
        transactions: [
          {
            params: {
              to: '0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174' as `0x${string}`,
              data: '0x095ea7b3000000000000000000000000' as `0x${string}`,
            },
          },
        ],
        chainId: '0x89',
      });

      let batchSubmitted = false;
      (addTransactionBatch as jest.Mock).mockImplementation(async () => {
        batchSubmitted = true;
        return {
          batchId: 'batch-123',
        };
      });

      await withController(async ({ controller }) => {
        const signerAddress = '0x1234567890123456789012345678901234567890';
        const updateFailure = installOneTimeUpdateFailure({
          controller,
          errorMessage: 'state update failed after submission',
          shouldFail: () =>
            batchSubmitted &&
            (analytics.trackEvent as jest.Mock).mock.calls
              .map((call) => call[0])
              .some(
                (arg) =>
                  arg?.properties?.transaction_type ===
                    'mm_predict_transaction_submission' &&
                  arg?.properties?.status === 'succeeded',
              ),
        });

        try {
          (analytics.trackEvent as jest.Mock).mockClear();

          await expect(controller.depositWithConfirmation({})).resolves.toEqual(
            {
              success: true,
              response: { batchId: 'batch-123' },
            },
          );

          const submissionEvent = (analytics.trackEvent as jest.Mock).mock.calls
            .map((call) => call[0])
            .find(
              (arg) =>
                arg?.properties?.transaction_type ===
                  'mm_predict_transaction_submission' &&
                arg?.properties?.status === 'succeeded',
            );
          const depositFailureEvent = (
            analytics.trackEvent as jest.Mock
          ).mock.calls
            .map((call) => call[0])
            .find(
              (arg) =>
                arg?.properties?.transaction_type === 'mm_predict_deposit' &&
                arg?.properties?.status === 'failed',
            );

          expect(updateFailure.didFail()).toBe(true);
          expect(submissionEvent).toBeDefined();
          expect(depositFailureEvent).toBeUndefined();
          expect(controller.state.pendingDeposits[signerAddress]).toBe(
            'pending',
          );
        } finally {
          updateFailure.restore();
        }
      });
    });

    it('throws error when transaction is missing params object', async () => {
      mockPolymarketProvider.prepareDeposit.mockResolvedValue({
        transactions: [{ type: 'contractInteraction' } as never],
        chainId: '0x89',
      });

      await withController(async ({ controller }) => {
        await expect(controller.depositWithConfirmation({})).rejects.toThrow(
          'Invalid transaction: transaction at index 0 is missing params object',
        );
      });
    });

    it('throws error when transaction is missing to address', async () => {
      mockPolymarketProvider.prepareDeposit.mockResolvedValue({
        transactions: [
          {
            params: {
              data: '0x095ea7b3000000000000000000000000' as `0x${string}`,
            },
          } as never,
        ],
        chainId: '0x89',
      });

      await withController(async ({ controller }) => {
        await expect(controller.depositWithConfirmation({})).rejects.toThrow(
          "Invalid transaction: transaction at index 0 is missing 'to' address",
        );
      });
    });

    it('throws error when transaction to address has invalid format', async () => {
      mockPolymarketProvider.prepareDeposit.mockResolvedValue({
        transactions: [
          {
            params: {
              to: '0xshort' as `0x${string}`,
              data: '0x095ea7b3000000000000000000000000' as `0x${string}`,
            },
          },
        ],
        chainId: '0x89',
      });

      await withController(async ({ controller }) => {
        await expect(controller.depositWithConfirmation({})).rejects.toThrow(
          "Invalid transaction: transaction at index 0 has invalid 'to' address format",
        );
      });
    });

    it('throws error when transaction data is missing', async () => {
      mockPolymarketProvider.prepareDeposit.mockResolvedValue({
        transactions: [
          {
            params: {
              to: '0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174' as `0x${string}`,
            },
          } as never,
        ],
        chainId: '0x89',
      });

      await withController(async ({ controller }) => {
        await expect(controller.depositWithConfirmation({})).rejects.toThrow(
          'Invalid transaction: transaction at index 0 is missing data',
        );
      });
    });

    it('throws error when transaction data has invalid hex format', async () => {
      mockPolymarketProvider.prepareDeposit.mockResolvedValue({
        transactions: [
          {
            params: {
              to: '0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174' as `0x${string}`,
              data: 'not-hex-data' as `0x${string}`,
            },
          },
        ],
        chainId: '0x89',
      });

      await withController(async ({ controller }) => {
        await expect(controller.depositWithConfirmation({})).rejects.toThrow(
          'Invalid transaction: transaction at index 0 has invalid data format (must be hex string starting with 0x)',
        );
      });
    });

    it('throws error when transaction data is too short', async () => {
      mockPolymarketProvider.prepareDeposit.mockResolvedValue({
        transactions: [
          {
            params: {
              to: '0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174' as `0x${string}`,
              data: '0x1234' as `0x${string}`,
            },
          },
        ],
        chainId: '0x89',
      });

      await withController(async ({ controller }) => {
        await expect(controller.depositWithConfirmation({})).rejects.toThrow(
          'Invalid transaction: transaction at index 0 has insufficient data (length: 6, minimum: 10)',
        );
      });
    });
  });

  describe('clearDepositTransaction', () => {
    it('clears deposit transaction from state', () => {
      withController(({ controller }) => {
        const address = '0x1234567890123456789012345678901234567890';

        // Set up initial deposit transaction
        controller.updateStateForTesting((state) => {
          state.pendingDeposits = {
            [address]: 'batch-id-123',
          };
        });

        // Verify transaction exists
        expect(controller.state.pendingDeposits[address]).toBe('batch-id-123');

        // Clear deposit transaction
        controller.clearPendingDeposit();

        // Verify transaction is cleared (deleted, not set to false)
        expect(controller.state.pendingDeposits[address]).toBe(undefined);
      });
    });

    it('handles clearing empty deposit transaction', () => {
      withController(({ controller }) => {
        // Ensure deposit transaction is empty
        controller.updateStateForTesting((state) => {
          state.pendingDeposits = {};
        });

        // Clear should work without error
        expect(() => controller.clearPendingDeposit()).not.toThrow();

        // Verify deposit transaction remains undefined
        const address = '0x1234567890123456789012345678901234567890';
        expect(controller.state.pendingDeposits[address]).toBe(undefined);
      });
    });
  });

  describe('clearPendingClaim', () => {
    it('clears pending claim from state', () => {
      withController(({ controller }) => {
        const address = '0x1234567890123456789012345678901234567890';

        controller.updateStateForTesting((state) => {
          state.pendingClaims = {
            [address]: 'batch-id-123',
          };
        });

        expect(controller.state.pendingClaims[address]).toBe('batch-id-123');

        controller.clearPendingClaim();

        expect(controller.state.pendingClaims[address]).toBe(undefined);
      });
    });

    it('handles clearing empty pending claim state', () => {
      withController(({ controller }) => {
        controller.updateStateForTesting((state) => {
          state.pendingClaims = {};
        });

        expect(() => controller.clearPendingClaim()).not.toThrow();

        const address = '0x1234567890123456789012345678901234567890';
        expect(controller.state.pendingClaims[address]).toBe(undefined);
      });
    });
  });

  describe('deposit transaction event handlers', () => {
    // Deposit transaction status updates are now handled by usePredictDepositToasts hook
    // rather than the controller's event handlers

    it('does not modify deposit state when different batchId', () => {
      withController(({ controller, messenger }) => {
        const address = '0x1234567890123456789012345678901234567890';
        const existingBatchId = 'existing-batch-id';

        // Set up deposit transaction
        controller.updateStateForTesting((state) => {
          state.pendingDeposits = {
            [address]: existingBatchId,
          };
        });

        const initialState = { ...controller.state };

        const event = {
          batchId: 'different-batch-id',
          id: 'tx-other',
          hash: '0xabc',
          status: 'confirmed',
          txParams: {
            from: '0x1234567890123456789012345678901234567890',
            to: '0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174',
            data: '0x095ea7b3000000000000000000000000',
            value: '0x0',
          },
        };

        messenger.publish(
          'TransactionController:transactionConfirmed',
          // @ts-ignore
          event,
        );

        // State should remain unchanged
        expect(controller.state).toEqual(initialState);
      });
    });

    it('updates deposit transaction in depositWithConfirmation', async () => {
      const mockBatchId = 'batch-store-test';
      const providerId = POLYMARKET_PROVIDER_ID;
      const address = '0x1234567890123456789012345678901234567890';

      mockPolymarketProvider.prepareDeposit.mockResolvedValue({
        transactions: [
          {
            params: {
              to: '0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174' as `0x${string}`,
              data: '0x095ea7b3000000000000000000000000' as `0x${string}`,
            },
          },
        ],
        chainId: '0x89',
      });

      (addTransactionBatch as jest.Mock).mockResolvedValue({
        batchId: mockBatchId,
      });

      await withController(async ({ controller }) => {
        // Ensure depositTransaction is empty initially
        expect(controller.state.pendingDeposits).toEqual({});

        await controller.depositWithConfirmation({
          providerId,
        });

        // Verify depositTransaction was stored with batch ID
        expect(controller.state.pendingDeposits[address]).toBe(mockBatchId);
      });
    });

    it('clears previous deposit transaction when starting new deposit', async () => {
      const oldBatchId = 'old-batch';
      const newBatchId = 'new-batch';
      const providerId = POLYMARKET_PROVIDER_ID;
      const address = '0x1234567890123456789012345678901234567890';

      mockPolymarketProvider.prepareDeposit.mockResolvedValue({
        transactions: [
          {
            params: {
              to: '0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174' as `0x${string}`,
              data: '0x095ea7b3000000000000000000000000' as `0x${string}`,
            },
          },
        ],
        chainId: '0x89',
      });

      (addTransactionBatch as jest.Mock).mockResolvedValue({
        batchId: newBatchId,
      });

      await withController(async ({ controller }) => {
        // Set up old deposit transaction
        controller.updateStateForTesting((state) => {
          state.pendingDeposits = {
            [address]: oldBatchId,
          };
        });

        // Verify old transaction exists
        expect(controller.state.pendingDeposits[address]).toBe(oldBatchId);

        // Start new deposit (should clear old batch and set to new batch ID)
        await controller.depositWithConfirmation({
          providerId,
        });

        // Verify new transaction is set with new batch ID
        expect(controller.state.pendingDeposits[address]).toBe(newBatchId);
      });
    });
  });

  describe('activeOrder and selectedPaymentToken management', () => {
    it('clearActiveOrder removes activeOrder for the address', () => {
      withController(({ controller }) => {
        setActiveOrderForTest(controller, {
          state: ActiveOrderState.PREVIEW,
        });

        controller.clearActiveOrder();

        expect(controller.state.activeBuyOrders[MOCK_ADDRESS]).toBeUndefined();
      });
    });

    it('setSelectedPaymentToken updates state with provided token', () => {
      withController(({ controller }) => {
        const token: PredictControllerState['selectedPaymentToken'] = {
          address: '0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174',
          chainId: '0x89',
          symbol: 'USDC',
        };

        controller.setSelectedPaymentToken(token);

        expect(controller.state.selectedPaymentToken).toEqual(token);
      });
    });

    it('setSelectedPaymentToken clears token when called with null', () => {
      withController(({ controller }) => {
        controller.setSelectedPaymentToken({
          address: '0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174',
          chainId: '0x89',
          symbol: 'USDC',
        });

        controller.setSelectedPaymentToken(null);

        expect(controller.state.selectedPaymentToken).toBeNull();
      });
    });
  });

  describe('selectPaymentToken', () => {
    const createAssetToken = (
      overrides: Partial<{ address: string; chainId: string; symbol: string }>,
    ) =>
      ({
        address: '0x3c499c542cef5e3811e1192ce70d8cc03d5c3359',
        chainId: '0x89',
        symbol: 'USDC.e',
        decimals: 6,
        image: '',
        name: 'USDC.e',
        balance: '0',
        logo: undefined,
        isETH: false,
        ...overrides,
      }) as any;

    it('cancels a retryable attempt when payment changes', async () => {
      await withController(async ({ controller }) => {
        const preview = createMockOrderPreview({ side: Side.BUY });
        const analyticsProperties = {
          marketId: 'market-1',
          transactionType: 'mm_predict_buy' as const,
        };
        const attempt = controller.startPredictBuyAttempt({
          amountUsd: 25,
          paymentMethod: 'predict_balance',
          analyticsProperties,
        });
        mockPolymarketProvider.placeOrder.mockRejectedValue(
          new Error(PREDICT_ERROR_CODES.BUY_ORDER_NOT_FULLY_FILLED),
        );
        await expect(
          controller.placeOrder({
            preview,
            analyticsProperties,
            attempt,
          }),
        ).rejects.toThrow(PREDICT_ERROR_CODES.BUY_ORDER_NOT_FULLY_FILLED);

        controller.selectPaymentToken(createAssetToken({}));

        const cancellationEvent = (analytics.trackEvent as jest.Mock).mock.calls
          .map(([event]) => event)
          .find(
            (event) =>
              event.properties?.attempt_id === attempt.attemptId &&
              event.properties?.status === 'cancelled',
          );
        expect(cancellationEvent?.properties.failure_reason).toBe(
          'User changed payment method after a retryable order failure',
        );
        expect(controller.getRetryablePredictBuyAttempt()).toBeUndefined();
      });
    });

    it('treats null as balance token and clears selectedPaymentToken', () => {
      withController(({ controller }) => {
        const existingToken = {
          address: '0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174',
          chainId: '0x89',
          symbol: 'USDC',
        };
        controller.setSelectedPaymentToken(existingToken);

        controller.selectPaymentToken(null);

        expect(controller.state.selectedPaymentToken).toBeNull();
      });
    });

    it('transitions PAY_WITH_ANY_TOKEN to PREVIEW when token is null', () => {
      withController(({ controller }) => {
        setActiveOrderForTest(controller, {
          state: ActiveOrderState.PAY_WITH_ANY_TOKEN,
        });

        controller.selectPaymentToken(null);

        expect(controller.state.activeBuyOrders[MOCK_ADDRESS]?.state).toBe(
          ActiveOrderState.PREVIEW,
        );
        expect(controller.state.selectedPaymentToken).toBeNull();
      });
    });

    it('sets selectedPaymentToken to null for balance placeholder address', () => {
      withController(({ controller }) => {
        controller.setSelectedPaymentToken({
          address: '0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174',
          chainId: '0x89',
          symbol: 'USDC',
        });

        controller.selectPaymentToken(
          createAssetToken({
            address: '0x0000000000000000000000000000000000000001',
          }),
        );

        expect(controller.state.selectedPaymentToken).toBeNull();
      });
    });

    it('sets selectedPaymentToken for external token', () => {
      withController(({ controller }) => {
        controller.selectPaymentToken(
          createAssetToken({
            address: '0x3c499c542cef5e3811e1192ce70d8cc03d5c3359',
            chainId: '0x89',
            symbol: 'USDC.e',
          }),
        );

        expect(controller.state.selectedPaymentToken).toEqual({
          address: '0x3c499c542cef5e3811e1192ce70d8cc03d5c3359',
          chainId: '0x89',
          symbol: 'USDC.e',
        });
      });
    });

    it('clears error and transitions PAY_WITH_ANY_TOKEN to PREVIEW for balance token', () => {
      withController(({ controller }) => {
        setActiveOrderForTest(controller, {
          transactionId: 'batch-123',
          state: ActiveOrderState.PAY_WITH_ANY_TOKEN,
          error: 'previous error',
        });

        controller.selectPaymentToken(
          createAssetToken({
            address: '0x0000000000000000000000000000000000000001',
          }),
        );

        expect(controller.state.activeBuyOrders[MOCK_ADDRESS]?.state).toBe(
          ActiveOrderState.PREVIEW,
        );
        expect(
          controller.state.activeBuyOrders[MOCK_ADDRESS]?.transactionId,
        ).toBe('batch-123');
        expect(
          controller.state.activeBuyOrders[MOCK_ADDRESS]?.error,
        ).toBeUndefined();
      });
    });

    it('clears error and transitions PREVIEW to PAY_WITH_ANY_TOKEN for external token', () => {
      withController(({ controller }) => {
        setActiveOrderForTest(controller, {
          state: ActiveOrderState.PREVIEW,
          error: 'old error',
        });

        controller.selectPaymentToken(
          createAssetToken({
            address: '0x3c499c542cef5e3811e1192ce70d8cc03d5c3359',
          }),
        );

        expect(controller.state.activeBuyOrders[MOCK_ADDRESS]?.state).toBe(
          ActiveOrderState.PAY_WITH_ANY_TOKEN,
        );
        expect(
          controller.state.activeBuyOrders[MOCK_ADDRESS]?.error,
        ).toBeUndefined();
        expect(mockPolymarketProvider.prepareDeposit).not.toHaveBeenCalled();
        expect(addTransactionBatch).not.toHaveBeenCalled();
      });
    });

    it('does not change state when in PAY_WITH_ANY_TOKEN and external token selected', () => {
      withController(({ controller }) => {
        setActiveOrderForTest(controller, {
          state: ActiveOrderState.PAY_WITH_ANY_TOKEN,
        });

        controller.selectPaymentToken(
          createAssetToken({
            address: '0x3c499c542cef5e3811e1192ce70d8cc03d5c3359',
          }),
        );

        expect(controller.state.activeBuyOrders[MOCK_ADDRESS]?.state).toBe(
          ActiveOrderState.PAY_WITH_ANY_TOKEN,
        );
      });
    });

    it('does not change state when in PREVIEW and balance token selected', () => {
      withController(({ controller }) => {
        setActiveOrderForTest(controller, {
          state: ActiveOrderState.PREVIEW,
        });

        controller.selectPaymentToken(
          createAssetToken({
            address: '0x0000000000000000000000000000000000000001',
          }),
        );

        expect(controller.state.activeBuyOrders[MOCK_ADDRESS]?.state).toBe(
          ActiveOrderState.PREVIEW,
        );
      });
    });

    it('still sets selectedPaymentToken when activeOrder is null', () => {
      withController(({ controller }) => {
        controller.clearActiveOrder();
        expect(controller.state.activeBuyOrders[MOCK_ADDRESS]).toBeUndefined();

        controller.selectPaymentToken(
          createAssetToken({
            address: '0x3c499c542cef5e3811e1192ce70d8cc03d5c3359',
            chainId: '0x89',
            symbol: 'USDC.e',
          }),
        );

        expect(controller.state.selectedPaymentToken).toEqual({
          address: '0x3c499c542cef5e3811e1192ce70d8cc03d5c3359',
          chainId: '0x89',
          symbol: 'USDC.e',
        });
      });
    });
  });

  describe('enterPayWithAnyToken', () => {
    it('moves PREVIEW to PAY_WITH_ANY_TOKEN while keeping selectedPaymentToken null', () => {
      withController(({ controller }) => {
        setActiveOrderForTest(controller, {
          state: ActiveOrderState.PREVIEW,
        });

        controller.enterPayWithAnyToken();

        expect(controller.state.activeBuyOrders[MOCK_ADDRESS]?.state).toBe(
          ActiveOrderState.PAY_WITH_ANY_TOKEN,
        );
        expect(controller.state.selectedPaymentToken).toBeNull();
      });
    });

    it('clears a stale ERC-20 selectedPaymentToken and keeps PAY_WITH_ANY_TOKEN', () => {
      withController(({ controller }) => {
        controller.setSelectedPaymentToken({
          address: '0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174',
          chainId: '0x89',
          symbol: 'USDC',
        });
        setActiveOrderForTest(controller, {
          state: ActiveOrderState.PAY_WITH_ANY_TOKEN,
        });

        controller.enterPayWithAnyToken();

        expect(controller.state.selectedPaymentToken).toBeNull();
        expect(controller.state.activeBuyOrders[MOCK_ADDRESS]?.state).toBe(
          ActiveOrderState.PAY_WITH_ANY_TOKEN,
        );
      });
    });

    it('clears active order error by default and preserves it when clearError is false', () => {
      withController(({ controller }) => {
        setActiveOrderForTest(controller, {
          state: ActiveOrderState.PREVIEW,
          error: 'Order failed',
          errorStage: 'order',
        });

        controller.enterPayWithAnyToken({ clearError: false });

        expect(controller.state.activeBuyOrders[MOCK_ADDRESS]?.state).toBe(
          ActiveOrderState.PAY_WITH_ANY_TOKEN,
        );
        expect(controller.state.activeBuyOrders[MOCK_ADDRESS]?.error).toBe(
          'Order failed',
        );

        setActiveOrderForTest(controller, {
          state: ActiveOrderState.PREVIEW,
          error: 'Order failed',
          errorStage: 'order',
        });

        controller.enterPayWithAnyToken();

        expect(controller.state.activeBuyOrders[MOCK_ADDRESS]?.state).toBe(
          ActiveOrderState.PAY_WITH_ANY_TOKEN,
        );
        expect(
          controller.state.activeBuyOrders[MOCK_ADDRESS]?.error,
        ).toBeUndefined();
      });
    });

    it('does not overwrite in-flight DEPOSITING, PLACING_ORDER, or SUCCESS states', () => {
      withController(({ controller }) => {
        for (const state of [
          ActiveOrderState.DEPOSITING,
          ActiveOrderState.PLACING_ORDER,
          ActiveOrderState.SUCCESS,
        ]) {
          setActiveOrderForTest(controller, { state });

          controller.enterPayWithAnyToken();

          expect(controller.state.activeBuyOrders[MOCK_ADDRESS]?.state).toBe(
            state,
          );
        }
      });
    });

    it('does not clear payment failure error when already in PAY_WITH_ANY_TOKEN with no ERC-20 token', () => {
      withController(({ controller }) => {
        setActiveOrderForTest(controller, {
          state: ActiveOrderState.PAY_WITH_ANY_TOKEN,
          error: 'Swap failed',
          errorStage: 'payment',
        });

        controller.enterPayWithAnyToken();

        expect(controller.state.activeBuyOrders[MOCK_ADDRESS]?.error).toBe(
          'Swap failed',
        );
        expect(controller.state.activeBuyOrders[MOCK_ADDRESS]?.errorStage).toBe(
          'payment',
        );
      });
    });

    it('causes placeOrder to enter DEPOSITING instead of submitting an unfunded CLOB order', async () => {
      await withController(
        async ({ controller }) => {
          setActiveOrderForTest(controller, {
            state: ActiveOrderState.PREVIEW,
          });

          controller.enterPayWithAnyToken();

          const preview = createMockOrderPreview({ side: Side.BUY });
          const analyticsProperties = {
            marketId: 'market-1',
            transactionType: 'mm_predict_buy' as const,
          };
          const attempt = controller.startPredictBuyAttempt({
            amountUsd: 3,
            paymentMethod: 'money_account',
            analyticsProperties,
          });

          const result = await controller.placeOrder({
            preview,
            analyticsProperties,
            attempt,
            transactionId: 'tx-money-account-1',
          });

          expect(result).toEqual({
            success: false,
            response: { status: 'deposit_in_progress' },
          });
          expect(controller.state.activeBuyOrders[MOCK_ADDRESS]?.state).toBe(
            ActiveOrderState.DEPOSITING,
          );
          expect(
            controller.state.activeBuyOrders[MOCK_ADDRESS]?.paymentTokenAddress,
          ).toBeUndefined();
          expect(
            controller.state.activeBuyOrders[MOCK_ADDRESS]?.paymentTokenSymbol,
          ).toBeUndefined();
          expect(mockPolymarketProvider.placeOrder).not.toHaveBeenCalled();
        },
        {
          mocks: {
            getRemoteFeatureFlagState: jest
              .fn()
              .mockReturnValue(REMOTE_FEATURE_FLAG_STATE_WITH_PAY_ANY_TOKEN),
          },
        },
      );
    });
  });

  describe('clearOrderError', () => {
    it('clears error from activeOrder', () => {
      withController(({ controller }) => {
        setActiveOrderForTest(controller, {
          state: ActiveOrderState.PREVIEW,
          error: 'some error',
          errorStage: 'payment',
        });

        controller.clearOrderError();

        expect(
          controller.state.activeBuyOrders[MOCK_ADDRESS]?.error,
        ).toBeUndefined();
        expect(
          controller.state.activeBuyOrders[MOCK_ADDRESS]?.errorStage,
        ).toBeUndefined();
      });
    });

    it('does nothing when activeOrder has no error', () => {
      withController(({ controller }) => {
        setActiveOrderForTest(controller, {
          state: ActiveOrderState.PREVIEW,
        });

        controller.clearOrderError();

        expect(
          controller.state.activeBuyOrders[MOCK_ADDRESS]?.error,
        ).toBeUndefined();
      });
    });

    it('does not throw when activeOrder is null', () => {
      withController(({ controller }) => {
        controller.clearActiveOrder();
        expect(controller.state.activeBuyOrders[MOCK_ADDRESS]).toBeUndefined();

        expect(() => controller.clearOrderError()).not.toThrow();
      });
    });

    it('preserves other activeOrder properties', () => {
      withController(({ controller }) => {
        setActiveOrderForTest(controller, {
          state: ActiveOrderState.PREVIEW,
          error: 'some error',
        });

        controller.clearOrderError();

        expect(controller.state.activeBuyOrders[MOCK_ADDRESS]?.state).toBe(
          ActiveOrderState.PREVIEW,
        );
      });
    });
  });

  describe('activeBuyOrder and pendingOrderPreviews', () => {
    function getPendingOrderPreviews(controller: PredictController): {
      [transactionId: string]: {
        preview: OrderPreview;
        signerAddress: string;
        analyticsProperties?: PlaceOrderParams['analyticsProperties'];
      };
    } {
      return (
        controller as unknown as {
          pendingOrderPreviews: {
            [transactionId: string]: {
              preview: OrderPreview;
              signerAddress: string;
              analyticsProperties?: PlaceOrderParams['analyticsProperties'];
            };
          };
        }
      ).pendingOrderPreviews;
    }

    it('clearActiveOrder sets activeBuyOrder to null', () => {
      withController(({ controller }) => {
        setActiveOrderForTest(controller, {
          state: ActiveOrderState.PREVIEW,
        });

        controller.clearActiveOrder();

        expect(controller.state.activeBuyOrders[MOCK_ADDRESS]).toBeUndefined();
      });
    });

    it('clearOrderError clears error on activeBuyOrder', () => {
      withController(({ controller }) => {
        setActiveOrderForTest(controller, {
          state: ActiveOrderState.PREVIEW,
          error: 'some error',
        });

        controller.clearOrderError();

        expect(
          controller.state.activeBuyOrders[MOCK_ADDRESS]?.error,
        ).toBeUndefined();
        expect(controller.state.activeBuyOrders[MOCK_ADDRESS]?.state).toBe(
          ActiveOrderState.PREVIEW,
        );
      });
    });

    it('clearActiveOrder sets activeBuyOrder to null and does not clear pendingOrderPreviews', () => {
      withController(({ controller }) => {
        setActiveOrderForTest(controller, {
          state: ActiveOrderState.SUCCESS,
        });
        getPendingOrderPreviews(controller)['tx-123'] = {
          preview: createMockOrderPreview(),
          signerAddress: MOCK_ADDRESS,
        };

        controller.clearActiveOrder();

        expect(controller.state.activeBuyOrders[MOCK_ADDRESS]).toBeUndefined();
        expect(getPendingOrderPreviews(controller)['tx-123']).toBeDefined();
      });
    });

    it('placeOrder in PAY_WITH_ANY_TOKEN stores preview in pendingOrderPreviews keyed by transactionId', async () => {
      await withController(
        async ({ controller }) => {
          setActiveOrderForTest(controller, {
            state: ActiveOrderState.PAY_WITH_ANY_TOKEN,
            transactionId: 'tx-100',
          });

          const preview = createMockOrderPreview({ side: Side.BUY });

          await controller.placeOrder({
            analyticsProperties: { marketId: 'market-1' },
            preview,
            transactionId: 'tx-100',
          });

          expect(controller.state.activeBuyOrders[MOCK_ADDRESS]?.state).toBe(
            ActiveOrderState.DEPOSITING,
          );
          expect(
            getPendingOrderPreviews(controller)['tx-100']?.preview,
          ).toEqual(preview);
          expect(
            getPendingOrderPreviews(controller)['tx-100']?.signerAddress,
          ).toBe(MOCK_ADDRESS);
        },
        {
          mocks: {
            getRemoteFeatureFlagState: jest
              .fn()
              .mockReturnValue(REMOTE_FEATURE_FLAG_STATE_WITH_PAY_ANY_TOKEN),
          },
        },
      );
    });

    it('selectPaymentToken transitions activeBuyOrder state', () => {
      withController(({ controller }) => {
        setActiveOrderForTest(controller, {
          state: ActiveOrderState.PREVIEW,
          error: 'old error',
        });

        controller.selectPaymentToken({
          address: '0x3c499c542cef5e3811e1192ce70d8cc03d5c3359',
          chainId: '0x89',
          symbol: 'USDC.e',
        } as any);

        expect(controller.state.activeBuyOrders[MOCK_ADDRESS]?.state).toBe(
          ActiveOrderState.PAY_WITH_ANY_TOKEN,
        );
      });
    });

    it('updates activeBuyOrder to SUCCESS when buy order completes regardless of transactionId mismatch', async () => {
      await withController(
        async ({ controller }) => {
          setActiveOrderForTest(controller, {
            state: ActiveOrderState.PREVIEW,
          });

          mockPolymarketProvider.placeOrder.mockResolvedValue({
            success: true,
            response: {
              id: 'order-check',
              spentAmount: '100',
              receivedAmount: '200',
            },
          });

          const preview = createMockOrderPreview({ side: Side.BUY });

          await controller.placeOrder({
            preview,
            transactionId: 'tx-1',
          });

          expect(controller.state.activeBuyOrders[MOCK_ADDRESS]?.state).toBe(
            ActiveOrderState.SUCCESS,
          );
        },
        {
          mocks: {
            getRemoteFeatureFlagState: jest
              .fn()
              .mockReturnValue(REMOTE_FEATURE_FLAG_STATE_WITH_PAY_ANY_TOKEN),
          },
        },
      );
    });
  });

  describe('payWithAnyTokenConfirmation', () => {
    it('initializes deposit batch with default active order in PREVIEW state', async () => {
      await withController(async ({ controller }) => {
        setActiveOrderForTest(controller, {
          state: ActiveOrderState.PREVIEW,
        });
        controller.setSelectedPaymentToken({
          address: '0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174',
          chainId: '0x89',
          symbol: 'USDC',
        });

        const result = await controller.initPayWithAnyToken();

        expect(result).toEqual({
          success: true,
          response: {
            batchId: 'default-batch',
          },
        });
        expect(controller.state.activeBuyOrders[MOCK_ADDRESS]?.state).toBe(
          ActiveOrderState.PREVIEW,
        );
        expect(mockPolymarketProvider.prepareDeposit).toHaveBeenCalled();
        expect(addTransactionBatch).toHaveBeenCalled();
      });
    });

    it('reuses existing activeBuyOrder when already present', async () => {
      await withController(async ({ controller }) => {
        setActiveOrderForTest(controller, {
          state: ActiveOrderState.PAY_WITH_ANY_TOKEN,
          transactionId: 'existing-tx',
        });

        const result = await controller.initPayWithAnyToken();

        expect(result.success).toBe(true);
        expect(controller.state.activeBuyOrders[MOCK_ADDRESS]?.state).toBe(
          ActiveOrderState.PAY_WITH_ANY_TOKEN,
        );
      });
    });

    it('preserves payment-stage error after successful re-init', async () => {
      await withController(async ({ controller }) => {
        setActiveOrderForTest(controller, {
          state: ActiveOrderState.PAY_WITH_ANY_TOKEN,
          error: 'Deposit reverted',
          errorStage: 'payment',
        });

        const result = await controller.initPayWithAnyToken();

        expect(result.success).toBe(true);
        expect(controller.state.activeBuyOrders[MOCK_ADDRESS]?.error).toBe(
          'Deposit reverted',
        );
        expect(controller.state.activeBuyOrders[MOCK_ADDRESS]?.errorStage).toBe(
          'payment',
        );
      });
    });

    it('clears non-payment error after successful re-init', async () => {
      await withController(async ({ controller }) => {
        setActiveOrderForTest(controller, {
          state: ActiveOrderState.PAY_WITH_ANY_TOKEN,
          error: 'Order placement failed',
          errorStage: 'order',
        });

        const result = await controller.initPayWithAnyToken();

        expect(result.success).toBe(true);
        expect(
          controller.state.activeBuyOrders[MOCK_ADDRESS]?.error,
        ).toBeUndefined();
        expect(
          controller.state.activeBuyOrders[MOCK_ADDRESS]?.errorStage,
        ).toBeUndefined();
      });
    });

    it('uses predict deposit transaction when setup transactions are present', async () => {
      const setupTransaction = {
        params: {
          to: '0x1000000000000000000000000000000000000001' as `0x${string}`,
          data: '0x095ea7b3000000000000000000000000' as `0x${string}`,
        },
        type: TransactionType.contractInteraction,
      };
      const depositTransaction = {
        params: {
          to: '0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174' as `0x${string}`,
          data: '0xa9059cbb000000000000000000000000' as `0x${string}`,
        },
        type: TransactionType.predictDeposit,
      };

      mockPolymarketProvider.prepareDeposit.mockResolvedValue({
        transactions: [setupTransaction, depositTransaction],
        chainId: '0x89',
      });

      (addTransactionBatch as jest.Mock).mockResolvedValue({
        batchId: 'tx-pay-with-any-token',
      });

      await withController(async ({ controller }) => {
        setActiveOrderForTest(controller, {
          state: ActiveOrderState.PREVIEW,
        });

        const result = await controller.initPayWithAnyToken();

        expect(result).toEqual({
          success: true,
          response: {
            batchId: 'tx-pay-with-any-token',
          },
        });

        expect(addTransactionBatch).toHaveBeenCalledWith(
          expect.objectContaining({
            from: '0x1234567890123456789012345678901234567890',
            transactions: expect.arrayContaining([
              expect.objectContaining({
                type: 'predictDepositAndOrder',
              }),
            ]),
          }),
        );
      });
    });

    it('processes batch when no predict deposit transaction type is present', async () => {
      mockPolymarketProvider.prepareDeposit.mockResolvedValue({
        transactions: [
          {
            params: {
              to: '0x1000000000000000000000000000000000000001' as `0x${string}`,
              data: '0x095ea7b3000000000000000000000000' as `0x${string}`,
            },
            type: TransactionType.contractInteraction,
          },
        ],
        chainId: '0x89',
      });

      (addTransactionBatch as jest.Mock).mockResolvedValue({
        batchId: 'batch-no-deposit',
      });

      await withController(async ({ controller }) => {
        setActiveOrderForTest(controller, {
          state: ActiveOrderState.PREVIEW,
        });

        const result = await controller.initPayWithAnyToken();

        expect(result).toEqual({
          success: true,
          response: {
            batchId: 'batch-no-deposit',
          },
        });

        expect(addTransactionBatch).toHaveBeenCalled();
      });
    });

    it('clears error on activeBuyOrder after successful batch creation', async () => {
      await withController(async ({ controller }) => {
        controller.updateStateForTesting((state) => {
          state.activeBuyOrders[MOCK_ADDRESS] = {
            state: ActiveOrderState.PREVIEW,
            error: 'previous-error',
          };
        });

        const result = await controller.initPayWithAnyToken();

        expect(result).toEqual({
          success: true,
          response: {
            batchId: 'default-batch',
          },
        });
        expect(
          controller.state.activeBuyOrders[MOCK_ADDRESS]?.error,
        ).toBeUndefined();
      });
    });

    it('does not track deposit failure when local bookkeeping fails after pay-with-any-token submission', async () => {
      let batchSubmitted = false;
      (addTransactionBatch as jest.Mock).mockImplementation(async () => {
        batchSubmitted = true;
        return {
          batchId: 'batch-pay-with-any-token',
        };
      });

      await withController(async ({ controller }) => {
        controller.updateStateForTesting((state) => {
          state.activeBuyOrders[MOCK_ADDRESS] = {
            state: ActiveOrderState.PREVIEW,
            error: 'previous-error',
          };
        });

        const updateFailure = installOneTimeUpdateFailure({
          controller,
          errorMessage:
            'state update failed after pay-with-any-token submission',
          shouldFail: () =>
            batchSubmitted &&
            (analytics.trackEvent as jest.Mock).mock.calls
              .map((call) => call[0])
              .some(
                (arg) =>
                  arg?.properties?.transaction_type ===
                    'mm_predict_transaction_submission' &&
                  arg?.properties?.status === 'succeeded',
              ),
        });

        try {
          (analytics.trackEvent as jest.Mock).mockClear();

          await expect(controller.initPayWithAnyToken()).resolves.toEqual({
            success: true,
            response: { batchId: 'batch-pay-with-any-token' },
          });

          const submissionEvent = (analytics.trackEvent as jest.Mock).mock.calls
            .map((call) => call[0])
            .find(
              (arg) =>
                arg?.properties?.transaction_type ===
                  'mm_predict_transaction_submission' &&
                arg?.properties?.status === 'succeeded',
            );
          const depositFailureEvent = (
            analytics.trackEvent as jest.Mock
          ).mock.calls
            .map((call) => call[0])
            .find(
              (arg) =>
                arg?.properties?.transaction_type === 'mm_predict_deposit' &&
                arg?.properties?.status === 'failed',
            );

          expect(updateFailure.didFail()).toBe(true);
          expect(submissionEvent).toBeDefined();
          expect(depositFailureEvent).toBeUndefined();
        } finally {
          updateFailure.restore();
        }
      });
    });
  });

  describe('transactionStatusChanged event', () => {
    const accountAddress = '0x1234567890123456789012345678901234567890';

    const createPredictTransactionMeta = ({
      nestedType,
      status,
      batchId,
      from,
    }: {
      nestedType: TransactionType;
      status: TransactionStatus;
      batchId?: string;
      from?: string;
    }) =>
      ({
        id: 'tx-1',
        status,
        batchId,
        txParams: {
          from: from ?? accountAddress,
          to: '0x0000000000000000000000000000000000000001',
          value: '0x0',
          data: '0x',
        },
        nestedTransactions: [
          {
            type: nestedType,
          },
        ],
      }) as any;

    const payoutRedemptionInterface = new Interface([
      'event PayoutRedemption(address indexed redeemer, address indexed collateralToken, bytes32 indexed parentCollectionId, bytes32 conditionId, uint256[] indexSets, uint256 payout)',
    ]);

    const createPayoutRedemptionLog = (payoutRaw: bigint) => {
      const payoutRedemptionEvent =
        payoutRedemptionInterface.getEvent('PayoutRedemption');
      const encodedLog = payoutRedemptionInterface.encodeEventLog(
        payoutRedemptionEvent,
        [
          accountAddress,
          MATIC_CONTRACTS_V2.collateral,
          HASH_ZERO_BYTES32,
          HASH_ZERO_BYTES32,
          [1],
          payoutRaw,
        ],
      );

      return {
        address: MATIC_CONTRACTS_V2.conditionalTokens,
        topics: encodedLog.topics,
        data: encodedLog.data,
      };
    };

    const transferInterface = new Interface([
      'event Transfer(address indexed from, address indexed to, uint256 value)',
    ]);

    const createPUsdMintTransferLog = (valueRaw: bigint) => {
      const transferEvent = transferInterface.getEvent('Transfer');
      const encodedLog = transferInterface.encodeEventLog(transferEvent, [
        '0x0000000000000000000000000000000000000000',
        accountAddress,
        valueRaw,
      ]);

      return {
        address: MATIC_CONTRACTS_V2.collateral,
        topics: encodedLog.topics,
        data: encodedLog.data,
      };
    };

    const createLegacySweepTransferLog = (valueRaw: bigint) => {
      const transferEvent = transferInterface.getEvent('Transfer');
      const encodedLog = transferInterface.encodeEventLog(transferEvent, [
        accountAddress,
        COLLATERAL_ONRAMP_ADDRESS,
        valueRaw,
      ]);

      return {
        address: USDC_E_ADDRESS,
        topics: encodedLog.topics,
        data: encodedLog.data,
      };
    };

    it('does not publish transaction status when no sender address can be resolved', () => {
      withController(
        ({ messenger }) => {
          const transactionStatusChangedHandler = jest.fn();
          const transactionMeta = {
            ...createPredictTransactionMeta({
              nestedType: TransactionType.predictClaim,
              status: TransactionStatus.confirmed,
            }),
            txParams: {
              to: '0x0000000000000000000000000000000000000001',
              value: '0x0',
              data: '0x',
            },
          } as any;

          messenger.subscribe(
            'PredictController:transactionStatusChanged',
            transactionStatusChangedHandler,
          );

          messenger.publish('TransactionController:transactionStatusUpdated', {
            transactionMeta,
          } as any);

          expect(transactionStatusChangedHandler).not.toHaveBeenCalled();
        },
        {
          mocks: {
            getAccountsFromSelectedAccountGroup: jest.fn().mockReturnValue([]),
          },
        },
      );
    });

    it('publishes event for predict deposit transaction with approved status', () => {
      withController(({ controller, messenger }) => {
        const transactionStatusChangedHandler = jest.fn();
        const transactionMeta = createPredictTransactionMeta({
          nestedType: TransactionType.predictDeposit,
          status: TransactionStatus.approved,
          batchId: 'batch-1',
          from: accountAddress.toUpperCase(),
        });

        messenger.subscribe(
          'PredictController:transactionStatusChanged',
          transactionStatusChangedHandler,
        );

        controller.updateStateForTesting((state) => {
          state.pendingDeposits = {
            [accountAddress]: 'batch-1',
          };
        });

        messenger.publish('TransactionController:transactionStatusUpdated', {
          transactionMeta,
        } as any);

        expect(transactionStatusChangedHandler).toHaveBeenCalledWith(
          expect.objectContaining({
            type: 'deposit',
            status: 'approved',
            senderAddress: accountAddress,
            transactionId: 'tx-1',
          }),
        );
      });
    });

    it('publishes event for deposit when pendingDeposits has placeholder before batchId is assigned', () => {
      withController(({ controller, messenger }) => {
        const transactionStatusChangedHandler = jest.fn();
        const transactionMeta = createPredictTransactionMeta({
          nestedType: TransactionType.predictDeposit,
          status: TransactionStatus.approved,
          from: accountAddress,
        });

        messenger.subscribe(
          'PredictController:transactionStatusChanged',
          transactionStatusChangedHandler,
        );

        controller.updateStateForTesting((state) => {
          state.pendingDeposits = {
            [accountAddress]: 'pending',
          };
        });

        messenger.publish('TransactionController:transactionStatusUpdated', {
          transactionMeta,
        } as any);

        expect(transactionStatusChangedHandler).toHaveBeenCalledWith(
          expect.objectContaining({
            type: 'deposit',
            status: 'approved',
            senderAddress: accountAddress,
            transactionId: 'tx-1',
          }),
        );
      });
    });

    it('does not use stale claimable positions as confirmed claim amount without actual payout data', () => {
      withController(({ controller, messenger }) => {
        const transactionStatusChangedHandler = jest.fn();
        const claimablePositions = [
          createMockPosition({
            id: 'position-1',
            status: PredictPositionStatus.WON,
            currentValue: 100,
            cashPnl: 25,
          }),
          createMockPosition({
            id: 'position-lost',

            status: PredictPositionStatus.LOST,
            currentValue: 999,
            cashPnl: -999,
          }),
        ];
        const transactionMeta = createPredictTransactionMeta({
          nestedType: TransactionType.predictClaim,
          status: TransactionStatus.confirmed,
        });

        controller.updateStateForTesting((state) => {
          state.claimablePositions = {
            [accountAddress]: claimablePositions,
          };
        });

        messenger.subscribe(
          'PredictController:transactionStatusChanged',
          transactionStatusChangedHandler,
        );

        messenger.publish('TransactionController:transactionStatusUpdated', {
          transactionMeta,
        });

        expect(transactionStatusChangedHandler).toHaveBeenCalledWith(
          expect.objectContaining({
            type: 'claim',
            status: 'confirmed',
            senderAddress: accountAddress,
            transactionId: 'tx-1',
            amount: 0,
          }),
        );
      });
    });

    it('uses claimable positions for approved claims when simulation has no token balance changes', () => {
      withController(({ controller, messenger }) => {
        const transactionStatusChangedHandler = jest.fn();
        const claimablePositions = [
          createMockPosition({
            id: 'position-1',
            status: PredictPositionStatus.WON,
            currentValue: 100,
            cashPnl: 25,
          }),
        ];
        const transactionMeta: TransactionMeta = {
          ...createPredictTransactionMeta({
            nestedType: TransactionType.predictClaim,
            status: TransactionStatus.approved,
          }),
          simulationData: {
            tokenBalanceChanges: [],
          },
        };

        controller.updateStateForTesting((state) => {
          state.claimablePositions = {
            [accountAddress]: claimablePositions,
          };
        });

        messenger.subscribe(
          'PredictController:transactionStatusChanged',
          transactionStatusChangedHandler,
        );

        messenger.publish('TransactionController:transactionStatusUpdated', {
          transactionMeta,
        });

        expect(transactionStatusChangedHandler).toHaveBeenCalledWith(
          expect.objectContaining({
            type: 'claim',
            status: 'approved',
            senderAddress: accountAddress,
            transactionId: 'tx-1',
            amount: 100,
          }),
        );
      });
    });

    it('logs malformed claim simulation differences and falls back for approved claims', () => {
      withController(({ controller, messenger }) => {
        const transactionStatusChangedHandler = jest.fn();
        const claimablePositions = [
          createMockPosition({
            id: 'position-1',
            status: PredictPositionStatus.WON,
            currentValue: 100,
            cashPnl: 25,
          }),
        ];
        const transactionMeta: TransactionMeta = {
          ...createPredictTransactionMeta({
            nestedType: TransactionType.predictClaim,
            status: TransactionStatus.approved,
          }),
          simulationData: {
            tokenBalanceChanges: [
              {
                address: MATIC_CONTRACTS_V2.collateral,
                standard: 'erc20',
                difference: '45.5',
                isDecrease: false,
              },
            ],
          },
        };

        controller.updateStateForTesting((state) => {
          state.claimablePositions = {
            [accountAddress]: claimablePositions,
          };
        });

        (DevLogger.log as jest.Mock).mockClear();
        messenger.subscribe(
          'PredictController:transactionStatusChanged',
          transactionStatusChangedHandler,
        );

        messenger.publish('TransactionController:transactionStatusUpdated', {
          transactionMeta,
        });

        expect(DevLogger.log).toHaveBeenCalledWith(
          'PredictController: Failed to parse claim simulation difference',
          expect.objectContaining({
            difference: '45.5',
          }),
        );
        expect(transactionStatusChangedHandler).toHaveBeenCalledWith(
          expect.objectContaining({
            type: 'claim',
            status: 'approved',
            senderAddress: accountAddress,
            transactionId: 'tx-1',
            amount: 100,
          }),
        );
      });
    });

    it('publishes zero amount for confirmed claim when payout redemption is zero', () => {
      withController(({ controller, messenger }) => {
        const transactionStatusChangedHandler = jest.fn();
        const claimablePositions = [
          createMockPosition({
            id: 'position-1',
            status: PredictPositionStatus.WON,
            currentValue: 534,
            cashPnl: 200,
          }),
        ];
        const transactionMeta: TransactionMeta = {
          ...createPredictTransactionMeta({
            nestedType: TransactionType.predictClaim,
            status: TransactionStatus.confirmed,
          }),
          txReceipt: {
            logs: [createPayoutRedemptionLog(0n)],
          },
        };

        controller.updateStateForTesting((state) => {
          state.claimablePositions = {
            [accountAddress]: claimablePositions,
          };
        });

        messenger.subscribe(
          'PredictController:transactionStatusChanged',
          transactionStatusChangedHandler,
        );

        messenger.publish('TransactionController:transactionStatusUpdated', {
          transactionMeta,
        });

        expect(transactionStatusChangedHandler).toHaveBeenCalledWith(
          expect.objectContaining({
            type: 'claim',
            status: 'confirmed',
            senderAddress: accountAddress,
            transactionId: 'tx-1',
            amount: 0,
          }),
        );
      });
    });

    it('uses the final pUSD mint for a mixed confirmed claim receipt', () => {
      withController(({ controller, messenger }) => {
        const transactionStatusChangedHandler = jest.fn();
        const claimablePositions = [
          createMockPosition({
            id: 'position-1',
            status: PredictPositionStatus.WON,
            currentValue: 42,
            cashPnl: 20,
          }),
        ];
        const transactionMeta: TransactionMeta = {
          ...createPredictTransactionMeta({
            nestedType: TransactionType.predictClaim,
            status: TransactionStatus.confirmed,
          }),
          txReceipt: {
            logs: [
              createPayoutRedemptionLog(BigInt(30_000_000)),
              createPUsdMintTransferLog(BigInt(42_000_000)),
            ],
          },
        };

        controller.updateStateForTesting((state) => {
          state.claimablePositions = {
            [accountAddress]: claimablePositions,
          };
        });

        messenger.subscribe(
          'PredictController:transactionStatusChanged',
          transactionStatusChangedHandler,
        );

        messenger.publish('TransactionController:transactionStatusUpdated', {
          transactionMeta,
        });

        expect(transactionStatusChangedHandler).toHaveBeenCalledWith(
          expect.objectContaining({
            type: 'claim',
            status: 'confirmed',
            senderAddress: accountAddress,
            transactionId: 'tx-1',
            amount: 42,
          }),
        );
      });
    });

    it('uses the CTF payout when a legacy sweep mints pUSD', () => {
      withController(({ messenger }) => {
        const transactionStatusChangedHandler = jest.fn();
        const transactionMeta: TransactionMeta = {
          ...createPredictTransactionMeta({
            nestedType: TransactionType.predictClaim,
            status: TransactionStatus.confirmed,
          }),
          txReceipt: {
            logs: [
              createLegacySweepTransferLog(5_000_000n),
              createPUsdMintTransferLog(5_000_000n),
              createPayoutRedemptionLog(30_000_000n),
            ],
          },
        };

        messenger.subscribe(
          'PredictController:transactionStatusChanged',
          transactionStatusChangedHandler,
        );

        messenger.publish('TransactionController:transactionStatusUpdated', {
          transactionMeta,
        });

        expect(transactionStatusChangedHandler).toHaveBeenCalledWith(
          expect.objectContaining({
            type: 'claim',
            status: 'confirmed',
            amount: 30,
          }),
        );
      });
    });

    it('removes a legacy sweep from the mixed claim settlement mint', () => {
      withController(({ messenger }) => {
        const transactionStatusChangedHandler = jest.fn();
        const transactionMeta: TransactionMeta = {
          ...createPredictTransactionMeta({
            nestedType: TransactionType.predictClaim,
            status: TransactionStatus.confirmed,
          }),
          txReceipt: {
            logs: [
              createLegacySweepTransferLog(5_000_000n),
              createPUsdMintTransferLog(5_000_000n),
              createPayoutRedemptionLog(30_000_000n),
              createPUsdMintTransferLog(42_000_000n),
            ],
          },
        };

        messenger.subscribe(
          'PredictController:transactionStatusChanged',
          transactionStatusChangedHandler,
        );

        messenger.publish('TransactionController:transactionStatusUpdated', {
          transactionMeta,
        });

        expect(transactionStatusChangedHandler).toHaveBeenCalledWith(
          expect.objectContaining({
            type: 'claim',
            status: 'confirmed',
            amount: 42,
          }),
        );
      });
    });

    it('uses a mixed claim receipt when simulation reports zero', () => {
      withController(({ messenger }) => {
        const transactionStatusChangedHandler = jest.fn();
        const transactionMeta: TransactionMeta = {
          ...createPredictTransactionMeta({
            nestedType: TransactionType.predictClaim,
            status: TransactionStatus.confirmed,
          }),
          txReceipt: {
            logs: [
              // The CTF payout is subsequently wrapped into pUSD, so summing
              // both receipt events would report 3.14 instead of 2.09.
              createPayoutRedemptionLog(1_050_000n),
              createPUsdMintTransferLog(2_090_000n),
            ],
          },
          simulationData: {
            tokenBalanceChanges: [
              {
                address: MATIC_CONTRACTS_V2.collateral,
                standard: 'erc20',
                difference: '0x0',
                isDecrease: false,
              },
            ],
          },
        };

        messenger.subscribe(
          'PredictController:transactionStatusChanged',
          transactionStatusChangedHandler,
        );

        messenger.publish('TransactionController:transactionStatusUpdated', {
          transactionMeta,
        });

        expect(transactionStatusChangedHandler).toHaveBeenCalledWith(
          expect.objectContaining({
            type: 'claim',
            status: 'confirmed',
            amount: 2.09,
          }),
        );
      });
    });

    it('uses v2 mint transfer logs for confirmed claims without CTF redemptions', () => {
      withController(({ controller, messenger }) => {
        const transactionStatusChangedHandler = jest.fn();
        const claimablePositions = [
          createMockPosition({
            id: 'position-1',
            status: PredictPositionStatus.WON,
            currentValue: 12,
            cashPnl: 4,
          }),
        ];
        const transactionMeta: TransactionMeta = {
          ...createPredictTransactionMeta({
            nestedType: TransactionType.predictClaim,
            status: TransactionStatus.confirmed,
          }),
          txReceipt: {
            logs: [createPUsdMintTransferLog(BigInt(12_000_000))],
          },
        };

        controller.updateStateForTesting((state) => {
          state.claimablePositions = {
            [accountAddress]: claimablePositions,
          };
        });

        messenger.subscribe(
          'PredictController:transactionStatusChanged',
          transactionStatusChangedHandler,
        );

        messenger.publish('TransactionController:transactionStatusUpdated', {
          transactionMeta,
        });

        expect(transactionStatusChangedHandler).toHaveBeenCalledWith(
          expect.objectContaining({
            type: 'claim',
            status: 'confirmed',
            senderAddress: accountAddress,
            transactionId: 'tx-1',
            amount: 12,
          }),
        );
      });
    });

    it('ignores collateral transfers not sourced by the zero address', () => {
      withController(({ controller, messenger }) => {
        const transactionStatusChangedHandler = jest.fn();
        const claimablePositions = [
          createMockPosition({
            id: 'position-1',
            status: PredictPositionStatus.WON,
            currentValue: 100,
            cashPnl: 25,
          }),
        ];
        const transferEvent = transferInterface.getEvent('Transfer');
        const encodedLog = transferInterface.encodeEventLog(transferEvent, [
          // Gas top-up and unrelated transfers come from the Safe or other
          // addresses, not the v2 payout sources.
          accountAddress,
          MATIC_POSITIONS_PROTOCOL_CONTRACTS.router,
          BigInt(12_000_000),
        ]);
        const transactionMeta: TransactionMeta = {
          ...createPredictTransactionMeta({
            nestedType: TransactionType.predictClaim,
            status: TransactionStatus.confirmed,
          }),
          txReceipt: {
            logs: [
              {
                address: MATIC_CONTRACTS_V2.collateral,
                topics: encodedLog.topics,
                data: encodedLog.data,
              },
            ],
          },
        };

        controller.updateStateForTesting((state) => {
          state.claimablePositions = {
            [accountAddress]: claimablePositions,
          };
        });

        messenger.subscribe(
          'PredictController:transactionStatusChanged',
          transactionStatusChangedHandler,
        );

        messenger.publish('TransactionController:transactionStatusUpdated', {
          transactionMeta,
        });

        expect(transactionStatusChangedHandler).toHaveBeenCalledWith(
          expect.objectContaining({
            type: 'claim',
            status: 'confirmed',
            senderAddress: accountAddress,
            transactionId: 'tx-1',
            amount: 0,
          }),
        );
      });
    });

    it('uses claim simulation balance changes before claimable position totals', () => {
      withController(({ controller, messenger }) => {
        const transactionStatusChangedHandler = jest.fn();
        const claimablePositions = [
          createMockPosition({
            id: 'position-1',
            status: PredictPositionStatus.WON,
            currentValue: 534,
            cashPnl: 200,
          }),
        ];
        const transactionMeta: TransactionMeta = {
          ...createPredictTransactionMeta({
            nestedType: TransactionType.predictClaim,
            status: TransactionStatus.confirmed,
          }),
          simulationData: {
            tokenBalanceChanges: [
              {
                address: MATIC_CONTRACTS_V2.collateral,
                standard: 'erc20',
                difference: '0x2b64660',
                isDecrease: false,
              },
            ],
          },
        };

        controller.updateStateForTesting((state) => {
          state.claimablePositions = {
            [accountAddress]: claimablePositions,
          };
        });

        messenger.subscribe(
          'PredictController:transactionStatusChanged',
          transactionStatusChangedHandler,
        );

        messenger.publish('TransactionController:transactionStatusUpdated', {
          transactionMeta,
        });

        expect(transactionStatusChangedHandler).toHaveBeenCalledWith(
          expect.objectContaining({
            type: 'claim',
            status: 'confirmed',
            senderAddress: accountAddress,
            transactionId: 'tx-1',
            amount: 45.5,
          }),
        );
      });
    });

    it('publishes zero amount when claim simulation has no token balance changes', () => {
      withController(({ controller, messenger }) => {
        const transactionStatusChangedHandler = jest.fn();
        const claimablePositions = [
          createMockPosition({
            id: 'position-1',
            status: PredictPositionStatus.WON,
            currentValue: 534,
            cashPnl: 200,
          }),
        ];
        const transactionMeta: TransactionMeta = {
          ...createPredictTransactionMeta({
            nestedType: TransactionType.predictClaim,
            status: TransactionStatus.confirmed,
          }),
          simulationData: {
            tokenBalanceChanges: [],
          },
        };

        controller.updateStateForTesting((state) => {
          state.claimablePositions = {
            [accountAddress]: claimablePositions,
          };
        });

        messenger.subscribe(
          'PredictController:transactionStatusChanged',
          transactionStatusChangedHandler,
        );

        messenger.publish('TransactionController:transactionStatusUpdated', {
          transactionMeta,
        });

        expect(transactionStatusChangedHandler).toHaveBeenCalledWith(
          expect.objectContaining({
            type: 'claim',
            status: 'confirmed',
            senderAddress: accountAddress,
            transactionId: 'tx-1',
            amount: 0,
          }),
        );
      });
    });

    it('clears cached balance and invalidates account state after confirmed withdrawals', async () => {
      await withController(async ({ controller, messenger }) => {
        const transactionMeta = createPredictTransactionMeta({
          nestedType: TransactionType.predictWithdraw,
          status: TransactionStatus.confirmed,
          from: accountAddress,
        });

        // Cache entries can be keyed by checksummed addresses — seed one to
        // verify the case-insensitive cleanup.
        const checksummedAddress =
          accountAddress.slice(0, 2) + accountAddress.slice(2).toUpperCase();
        controller.updateStateForTesting((state) => {
          state.balances[checksummedAddress] = {
            balance: 250,
            validUntil: Date.now() + 60_000,
          };
        });

        messenger.publish('TransactionController:transactionStatusUpdated', {
          transactionMeta,
        } as { transactionMeta: TransactionMeta });

        await Promise.resolve();

        expect(
          mockPolymarketProvider.invalidateAccountState,
        ).toHaveBeenCalledWith(accountAddress);
        expect(controller.state.balances[checksummedAddress]).toBeUndefined();
      });
    });

    it('invalidates account state and syncs deposit-wallet balance allowance after confirmed deposits', async () => {
      await withController(async ({ controller, messenger }) => {
        const transactionMeta = createPredictTransactionMeta({
          nestedType: TransactionType.predictDeposit,
          status: TransactionStatus.confirmed,
          from: accountAddress,
        });

        controller.updateStateForTesting((state) => {
          state.pendingDeposits = {
            [accountAddress]: 'pending',
          };
        });

        messenger.publish('TransactionController:transactionStatusUpdated', {
          transactionMeta,
        } as { transactionMeta: TransactionMeta });

        await Promise.resolve();

        expect(
          mockPolymarketProvider.invalidateAccountState,
        ).toHaveBeenCalledWith(accountAddress);
        expect(
          mockPolymarketProvider.syncDepositWalletBalanceAllowanceForDepositTransaction,
        ).toHaveBeenCalledWith({
          transactionMeta,
          signerAddress: accountAddress,
        });
      });
    });

    it('clears only sender pending deposit when selected account differs', () => {
      withController(({ controller, messenger }) => {
        const selectedAddress = accountAddress;
        const senderAddress = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
        const transactionMeta = createPredictTransactionMeta({
          nestedType: TransactionType.predictDeposit,
          status: TransactionStatus.failed,
          batchId: 'batch-sender',
          from: senderAddress,
        });

        controller.updateStateForTesting((state) => {
          state.pendingDeposits = {
            [selectedAddress]: 'batch-selected',
            [senderAddress]: 'batch-sender',
          };
        });

        messenger.publish('TransactionController:transactionStatusUpdated', {
          transactionMeta,
        } as any);

        expect(controller.state.pendingDeposits[selectedAddress]).toBe(
          'batch-selected',
        );
        expect(controller.state.pendingDeposits[senderAddress]).toBeUndefined();
      });
    });

    it('confirms claim for sender account when selected account differs', () => {
      withController(({ controller, messenger }) => {
        const selectedAddress = accountAddress;
        const senderAddress = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
        const senderClaimablePositions = [
          createMockPosition({
            id: 'position-sender',
            status: PredictPositionStatus.WON,
            currentValue: 50,
            cashPnl: 10,
          }),
        ];
        const selectedClaimablePositions = [
          createMockPosition({
            id: 'position-selected',
            status: PredictPositionStatus.WON,
            currentValue: 20,
            cashPnl: 5,
          }),
        ];
        const transactionMeta = createPredictTransactionMeta({
          nestedType: TransactionType.predictClaim,
          status: TransactionStatus.confirmed,
          from: senderAddress,
        });

        mockPolymarketProvider.confirmClaim = jest.fn();

        controller.updateStateForTesting((state) => {
          state.claimablePositions = {
            [selectedAddress]: selectedClaimablePositions,
            [senderAddress]: senderClaimablePositions,
          };
        });

        messenger.publish('TransactionController:transactionStatusUpdated', {
          transactionMeta,
        } as any);

        expect(mockPolymarketProvider.confirmClaim).toHaveBeenCalledWith({
          positions: senderClaimablePositions,
          signer: expect.objectContaining({ address: senderAddress }),
        });
        expect(controller.state.claimablePositions[selectedAddress]).toEqual(
          selectedClaimablePositions,
        );
        expect(controller.state.claimablePositions[senderAddress]).toEqual([]);
      });
    });

    const findPredictTradeEvent = (status: string) =>
      (analytics.trackEvent as jest.Mock).mock.calls
        .map((call) => call[0])
        .find((arg) => arg?.properties?.status === status);

    it('tracks a succeeded mm_predict_claim transaction with stashed attribution when the claim confirms', () => {
      withController(({ controller, messenger }) => {
        const claimablePositions = [
          createMockPosition({
            id: 'won-1',
            status: PredictPositionStatus.WON,
            currentValue: 75,
            marketId: 'market-xyz',
            title: 'Will it rain?',
          }),
        ];
        const transactionMeta: TransactionMeta = {
          ...createPredictTransactionMeta({
            nestedType: TransactionType.predictClaim,
            status: TransactionStatus.confirmed,
          }),
          txReceipt: {
            logs: [createPayoutRedemptionLog(75_000_000n)],
          },
        };
        mockPolymarketProvider.confirmClaim = jest.fn();

        controller.updateStateForTesting((state) => {
          state.claimablePositions = {
            [accountAddress]: claimablePositions,
          };
        });

        // Seed the stash the same way claimWithConfirmation does, so we can
        // verify the terminal handler emits the stashed attribution.
        (
          controller as unknown as {
            pendingClaimAnalytics: Record<string, unknown>;
          }
        ).pendingClaimAnalytics = {
          [accountAddress.toLowerCase()]: {
            entryPoint: 'predict_market_details',
            transactionType: 'mm_predict_claim',
            marketId: 'market-xyz',
            marketTitle: 'Will it rain?',
            claimablePositionsCount: 1,
          },
        };
        (analytics.trackEvent as jest.Mock).mockClear();

        messenger.publish('TransactionController:transactionStatusUpdated', {
          transactionMeta,
        });

        const event = findPredictTradeEvent('succeeded');
        expect(event).toBeDefined();
        expect(event.properties.transaction_type).toBe('mm_predict_claim');
        expect(event.properties.entry_point).toBe('predict_market_details');
        expect(event.properties.market_id).toBe('market-xyz');
        expect(event.properties.market_title).toBe('Will it rain?');
        expect(event.sensitiveProperties.amount_usd).toBe(75);
      });
    });

    it('tracks a failed mm_predict_claim transaction with a mapped failure_reason', () => {
      withController(({ controller, messenger }) => {
        const transactionMeta = {
          ...createPredictTransactionMeta({
            nestedType: TransactionType.predictClaim,
            status: TransactionStatus.failed,
          }),
          error: { message: 'insufficient funds for gas' },
        };

        controller.updateStateForTesting((state) => {
          state.claimablePositions = {
            [accountAddress]: [
              createMockPosition({
                status: PredictPositionStatus.WON,
                currentValue: 10,
              }),
            ],
          };
        });
        (analytics.trackEvent as jest.Mock).mockClear();

        messenger.publish('TransactionController:transactionStatusUpdated', {
          transactionMeta,
        } as unknown as { transactionMeta: TransactionMeta });

        const event = findPredictTradeEvent('failed');
        expect(event).toBeDefined();
        expect(event.properties.transaction_type).toBe('mm_predict_claim');
        expect(event.properties.failure_reason).toBe('insufficient_gas');
      });
    });

    it('includes a sanitized error_message on a failed mm_predict_claim transaction', () => {
      withController(({ controller, messenger }) => {
        const transactionMeta = {
          ...createPredictTransactionMeta({
            nestedType: TransactionType.predictClaim,
            status: TransactionStatus.failed,
          }),
          error: {
            message:
              'Gas fee token not found and insufficient native balance for 0x1234567890abcdef1234567890abcdef12345678',
          },
        };
        controller.updateStateForTesting((state) => {
          state.claimablePositions = {
            [accountAddress]: [
              createMockPosition({
                status: PredictPositionStatus.WON,
                currentValue: 10,
              }),
            ],
          };
        });
        (analytics.trackEvent as jest.Mock).mockClear();

        messenger.publish('TransactionController:transactionStatusUpdated', {
          transactionMeta,
        });

        const event = findPredictTradeEvent('failed');
        expect(event.properties.failure_reason).toBe(
          'gas_fee_token_unavailable',
        );
        expect(event.properties.error_message).toBe(
          'Gas fee token not found and insufficient native balance for [redacted]',
        );
        expect(event.sensitiveProperties.error_message).toBeUndefined();
      });
    });

    it('omits error_message on a failed mm_predict_claim transaction without an error message', () => {
      withController(({ controller, messenger }) => {
        const transactionMeta = createPredictTransactionMeta({
          nestedType: TransactionType.predictClaim,
          status: TransactionStatus.failed,
        });
        controller.updateStateForTesting((state) => {
          state.claimablePositions = {
            [accountAddress]: [
              createMockPosition({
                status: PredictPositionStatus.WON,
                currentValue: 10,
              }),
            ],
          };
        });
        (analytics.trackEvent as jest.Mock).mockClear();

        messenger.publish('TransactionController:transactionStatusUpdated', {
          transactionMeta,
        });

        const event = findPredictTradeEvent('failed');
        expect(event.properties.failure_reason).toBe('unknown');
        expect(event.properties).not.toHaveProperty('error_message');
      });
    });

    it('tracks a cancelled mm_predict_claim transaction when rejected', () => {
      withController(({ controller, messenger }) => {
        const transactionMeta = createPredictTransactionMeta({
          nestedType: TransactionType.predictClaim,
          status: TransactionStatus.rejected,
        });

        controller.updateStateForTesting((state) => {
          state.claimablePositions = {
            [accountAddress]: [
              createMockPosition({
                status: PredictPositionStatus.WON,
                currentValue: 10,
              }),
            ],
          };
        });
        (analytics.trackEvent as jest.Mock).mockClear();

        messenger.publish('TransactionController:transactionStatusUpdated', {
          transactionMeta,
        } as unknown as { transactionMeta: TransactionMeta });

        const event = findPredictTradeEvent('cancelled');
        expect(event).toBeDefined();
        expect(event.properties.transaction_type).toBe('mm_predict_claim');
        expect(event.properties.failure_reason).toBeUndefined();
      });
    });

    it('emits the terminal claim event only once when confirmed fires repeatedly', () => {
      withController(({ controller, messenger }) => {
        const transactionMeta = createPredictTransactionMeta({
          nestedType: TransactionType.predictClaim,
          status: TransactionStatus.confirmed,
        });
        mockPolymarketProvider.confirmClaim = jest.fn();

        controller.updateStateForTesting((state) => {
          state.claimablePositions = {
            [accountAddress]: [
              createMockPosition({
                status: PredictPositionStatus.WON,
                currentValue: 10,
              }),
            ],
          };
        });
        (analytics.trackEvent as jest.Mock).mockClear();

        messenger.publish('TransactionController:transactionStatusUpdated', {
          transactionMeta,
        } as unknown as { transactionMeta: TransactionMeta });
        messenger.publish('TransactionController:transactionStatusUpdated', {
          transactionMeta,
        } as unknown as { transactionMeta: TransactionMeta });

        const succeededEvents = (analytics.trackEvent as jest.Mock).mock.calls
          .map((call) => call[0])
          .filter((arg) => arg?.properties?.status === 'succeeded');
        expect(succeededEvents).toHaveLength(1);
      });
    });

    it('does not emit a duplicate terminal event after the resolution-lag guard fired', () => {
      withController(({ controller, messenger }) => {
        controller.updateStateForTesting((state) => {
          state.claimablePositions = {
            [accountAddress]: [
              createMockPosition({
                status: PredictPositionStatus.WON,
                currentValue: 10,
              }),
            ],
          };
        });
        (analytics.trackEvent as jest.Mock).mockClear();

        // Footer 5JA7 guard fires first, keyed by the claim transaction id.
        controller.trackClaimResolutionLagFailure({
          transactionId: 'tx-1',
          address: accountAddress,
        });

        // The confirmation rejection arrives afterwards for the same tx id.
        const transactionMeta = createPredictTransactionMeta({
          nestedType: TransactionType.predictClaim,
          status: TransactionStatus.rejected,
        });
        messenger.publish('TransactionController:transactionStatusUpdated', {
          transactionMeta,
        } as unknown as { transactionMeta: TransactionMeta });

        const failedEvents = (analytics.trackEvent as jest.Mock).mock.calls
          .map((call) => call[0])
          .filter((arg) => arg?.properties?.status === 'failed');
        expect(failedEvents).toHaveLength(1);
        expect(failedEvents[0].properties.failure_reason).toBe(
          'pending_resolution',
        );
        expect(findPredictTradeEvent('succeeded')).toBeUndefined();
      });
    });

    it('does not let a stale terminal update for an old claim suppress or misattribute a newer claim', () => {
      withController(({ controller, messenger }) => {
        mockPolymarketProvider.confirmClaim = jest.fn();
        controller.updateStateForTesting((state) => {
          state.claimablePositions = {
            [accountAddress]: [
              createMockPosition({
                status: PredictPositionStatus.WON,
                currentValue: 10,
              }),
            ],
          };
        });

        // An earlier claim's transaction already emitted its terminal event.
        const oldClaimMeta = {
          ...createPredictTransactionMeta({
            nestedType: TransactionType.predictClaim,
            status: TransactionStatus.confirmed,
          }),
          id: 'tx-old',
        };
        messenger.publish('TransactionController:transactionStatusUpdated', {
          transactionMeta: oldClaimMeta,
        } as unknown as { transactionMeta: TransactionMeta });

        // A newer claim is initiated for the same address.
        (
          controller as unknown as {
            pendingClaimAnalytics: Record<string, unknown>;
          }
        ).pendingClaimAnalytics = {
          [accountAddress.toLowerCase()]: {
            entryPoint: 'predict_market_details',
            transactionType: 'mm_predict_claim',
          },
        };
        (analytics.trackEvent as jest.Mock).mockClear();

        // A delayed/duplicate terminal update for the OLD transaction arrives.
        messenger.publish('TransactionController:transactionStatusUpdated', {
          transactionMeta: oldClaimMeta,
        } as unknown as { transactionMeta: TransactionMeta });

        // It must not emit anything (already emitted for tx-old) and must leave
        // the newer claim's stash intact.
        expect((analytics.trackEvent as jest.Mock).mock.calls).toHaveLength(0);

        // The newer claim's own terminal update still emits with its attribution.
        const newClaimMeta = {
          ...createPredictTransactionMeta({
            nestedType: TransactionType.predictClaim,
            status: TransactionStatus.confirmed,
          }),
          id: 'tx-new',
        };
        messenger.publish('TransactionController:transactionStatusUpdated', {
          transactionMeta: newClaimMeta,
        } as unknown as { transactionMeta: TransactionMeta });

        const succeeded = findPredictTradeEvent('succeeded');
        expect(succeeded).toBeDefined();
        expect(succeeded.properties.entry_point).toBe('predict_market_details');
      });
    });

    it('publishes event for predict withdraw transaction with failed status', () => {
      withController(({ messenger }) => {
        const transactionStatusChangedHandler = jest.fn();
        const transactionMeta = createPredictTransactionMeta({
          nestedType: TransactionType.predictWithdraw,
          status: TransactionStatus.failed,
        });

        messenger.subscribe(
          'PredictController:transactionStatusChanged',
          transactionStatusChangedHandler,
        );

        messenger.publish('TransactionController:transactionStatusUpdated', {
          transactionMeta,
        } as any);

        expect(transactionStatusChangedHandler).toHaveBeenCalledWith(
          expect.objectContaining({
            type: 'withdraw',
            status: 'failed',
            senderAddress: accountAddress,
            transactionId: 'tx-1',
          }),
        );
      });
    });

    it('tracks failed mm_predict_withdraw when withdraw transaction fails', () => {
      withController(({ messenger }) => {
        const transactionMeta = {
          ...createPredictTransactionMeta({
            nestedType: TransactionType.predictWithdraw,
            status: TransactionStatus.failed,
          }),
          error: { message: 'Withdraw reverted' },
        };
        (analytics.trackEvent as jest.Mock).mockClear();

        messenger.publish('TransactionController:transactionStatusUpdated', {
          transactionMeta,
        } as { transactionMeta: TransactionMeta });

        const event = (analytics.trackEvent as jest.Mock).mock.calls
          .map((call) => call[0])
          .find(
            (arg) =>
              arg?.properties?.transaction_type === 'mm_predict_withdraw' &&
              arg?.properties?.status === 'failed',
          );
        expect(event).toBeDefined();
        expect(event.properties.failure_reason).toBe('Withdraw reverted');
      });
    });

    it('sanitizes the mm_predict_withdraw failure_reason from the transaction error', () => {
      withController(({ messenger }) => {
        const transactionMeta = {
          ...createPredictTransactionMeta({
            nestedType: TransactionType.predictWithdraw,
            status: TransactionStatus.failed,
          }),
          error: {
            message: `Withdraw reverted for 0x${'0'.repeat(24)}${'1'.repeat(40)} at https://rpc.example.com/key`,
          },
        };
        (analytics.trackEvent as jest.Mock).mockClear();

        messenger.publish('TransactionController:transactionStatusUpdated', {
          transactionMeta,
        });

        const event = (analytics.trackEvent as jest.Mock).mock.calls
          .map((call) => call[0])
          .find(
            (arg) =>
              arg?.properties?.transaction_type === 'mm_predict_withdraw' &&
              arg?.properties?.status === 'failed',
          );
        expect(event.properties.failure_reason).toBe(
          'Withdraw reverted for [redacted] at [redacted]',
        );
      });
    });

    it('does not publish event for non-predict transactions', () => {
      withController(({ messenger }) => {
        const transactionStatusChangedHandler = jest.fn();
        const transactionMeta = createPredictTransactionMeta({
          nestedType: TransactionType.simpleSend,
          status: TransactionStatus.confirmed,
        });

        messenger.subscribe(
          'PredictController:transactionStatusChanged',
          transactionStatusChangedHandler,
        );

        messenger.publish('TransactionController:transactionStatusUpdated', {
          transactionMeta,
        } as any);

        expect(transactionStatusChangedHandler).not.toHaveBeenCalled();
      });
    });

    it('does not publish event for deposit with wrong batchId', () => {
      withController(({ controller, messenger }) => {
        const transactionStatusChangedHandler = jest.fn();
        const transactionMeta = createPredictTransactionMeta({
          nestedType: TransactionType.predictDeposit,
          status: TransactionStatus.confirmed,
          batchId: 'batch-not-pending',
        });

        messenger.subscribe(
          'PredictController:transactionStatusChanged',
          transactionStatusChangedHandler,
        );

        controller.updateStateForTesting((state) => {
          state.pendingDeposits = {
            [accountAddress]: 'batch-expected',
          };
        });

        messenger.publish('TransactionController:transactionStatusUpdated', {
          transactionMeta,
        } as any);

        expect(transactionStatusChangedHandler).not.toHaveBeenCalled();
      });
    });

    it('does not publish event when nested transactions are missing', () => {
      withController(({ messenger }) => {
        const transactionStatusChangedHandler = jest.fn();
        const transactionMeta = {
          ...createPredictTransactionMeta({
            nestedType: TransactionType.predictDeposit,
            status: TransactionStatus.approved,
          }),
          nestedTransactions: undefined,
        };

        messenger.subscribe(
          'PredictController:transactionStatusChanged',
          transactionStatusChangedHandler,
        );

        messenger.publish('TransactionController:transactionStatusUpdated', {
          transactionMeta,
        } as { transactionMeta: TransactionMeta });

        expect(transactionStatusChangedHandler).not.toHaveBeenCalled();
      });
    });

    it('does not publish event when transaction status cannot be mapped', () => {
      withController(({ controller, messenger }) => {
        const transactionStatusChangedHandler = jest.fn();
        const transactionMeta = createPredictTransactionMeta({
          nestedType: TransactionType.predictClaim,
          status: TransactionStatus.confirmed,
        });

        transactionMeta.status = 'unapproved' as TransactionStatus;

        messenger.subscribe(
          'PredictController:transactionStatusChanged',
          transactionStatusChangedHandler,
        );

        controller.updateStateForTesting((state) => {
          state.pendingClaims = {
            [accountAddress]: 'claim-batch-1',
          };
        });

        messenger.publish('TransactionController:transactionStatusUpdated', {
          transactionMeta,
        } as { transactionMeta: TransactionMeta });

        expect(transactionStatusChangedHandler).not.toHaveBeenCalled();
      });
    });

    it('does not publish event for deposit when no pending state exists', () => {
      withController(({ messenger }) => {
        const transactionStatusChangedHandler = jest.fn();
        const transactionMeta = createPredictTransactionMeta({
          nestedType: TransactionType.predictDeposit,
          status: TransactionStatus.approved,
          batchId: 'batch-1',
        });

        messenger.subscribe(
          'PredictController:transactionStatusChanged',
          transactionStatusChangedHandler,
        );

        messenger.publish('TransactionController:transactionStatusUpdated', {
          transactionMeta,
        } as { transactionMeta: TransactionMeta });

        expect(transactionStatusChangedHandler).not.toHaveBeenCalled();
      });
    });

    it('publishes event for pending deposit when sender address is missing', () => {
      withController(({ controller, messenger }) => {
        const transactionStatusChangedHandler = jest.fn();
        const fallbackAddress = '0xAbCdEfAbCdEfAbCdEfAbCdEfAbCdEfAbCdEfAbCd';
        const transactionMeta = {
          ...createPredictTransactionMeta({
            nestedType: TransactionType.predictDeposit,
            status: TransactionStatus.approved,
          }),
          txParams: {
            to: '0x0000000000000000000000000000000000000001',
            value: '0x0',
            data: '0x',
          },
        };

        jest
          .spyOn(
            controller as unknown as { getEvmAccountAddress: () => string },
            'getEvmAccountAddress',
          )
          .mockReturnValue(fallbackAddress);

        messenger.subscribe(
          'PredictController:transactionStatusChanged',
          transactionStatusChangedHandler,
        );

        controller.updateStateForTesting((state) => {
          state.pendingDeposits = {
            [accountAddress]: 'pending',
          };
        });

        messenger.publish('TransactionController:transactionStatusUpdated', {
          transactionMeta,
        } as { transactionMeta: TransactionMeta });

        expect(transactionStatusChangedHandler).toHaveBeenCalledWith(
          expect.objectContaining({
            type: 'deposit',
            status: 'approved',
            senderAddress: fallbackAddress.toLowerCase(),
          }),
        );
      });
    });

    it('tracks succeeded mm_predict_deposit when pending deposit confirms', () => {
      withController(({ controller, messenger }) => {
        const transactionMeta = {
          ...createPredictTransactionMeta({
            nestedType: TransactionType.predictDeposit,
            status: TransactionStatus.confirmed,
            batchId: 'batch-1',
          }),
          metamaskPay: {
            totalFiat: '105',
            bridgeFeeFiat: '3',
            networkFeeFiat: '2',
          },
        };

        controller.updateStateForTesting((state) => {
          state.pendingDeposits = {
            [accountAddress]: 'batch-1',
          };
        });
        (analytics.trackEvent as jest.Mock).mockClear();

        messenger.publish('TransactionController:transactionStatusUpdated', {
          transactionMeta,
        } as { transactionMeta: TransactionMeta });

        const event = (analytics.trackEvent as jest.Mock).mock.calls
          .map((call) => call[0])
          .find(
            (arg) =>
              arg?.properties?.transaction_type === 'mm_predict_deposit' &&
              arg?.properties?.status === 'succeeded',
          );
        expect(event).toBeDefined();
        expect(event.properties.entry_point).toBe('background');
        expect(event.sensitiveProperties.amount_usd).toBe(100);
      });
    });

    it('clears pending deposit when deposit transaction is rejected', () => {
      withController(({ controller, messenger }) => {
        const transactionMeta = createPredictTransactionMeta({
          nestedType: TransactionType.predictDeposit,
          status: TransactionStatus.rejected,
          batchId: 'batch-1',
        });

        controller.updateStateForTesting((state) => {
          state.pendingDeposits = {
            [accountAddress]: 'batch-1',
          };
        });

        messenger.publish('TransactionController:transactionStatusUpdated', {
          transactionMeta,
        } as { transactionMeta: TransactionMeta });

        expect(controller.state.pendingDeposits[accountAddress]).toBe(
          undefined,
        );
      });
    });

    it('resets activeOrder to PREVIEW when deposit-and-order transaction is rejected after switching back to balance', () => {
      withController(({ controller, messenger }) => {
        const transactionMeta = createPredictTransactionMeta({
          nestedType: TransactionType.predictDeposit,
          status: TransactionStatus.rejected,
          batchId: 'batch-1',
        });

        setActiveOrderForTest(controller, {
          transactionId: 'tx-1',
          state: ActiveOrderState.PREVIEW,
        });

        messenger.publish('TransactionController:transactionStatusUpdated', {
          transactionMeta: {
            ...transactionMeta,
            type: TransactionType.predictDepositAndOrder,
            nestedTransactions: [
              { type: TransactionType.predictDepositAndOrder },
            ],
          },
        } as { transactionMeta: TransactionMeta });

        expect(controller.state.activeBuyOrders[MOCK_ADDRESS]?.state).toBe(
          ActiveOrderState.PREVIEW,
        );
        expect(
          controller.state.activeBuyOrders[MOCK_ADDRESS]?.transactionId,
        ).toBeUndefined();
      });
    });

    it('resets activeOrder to PREVIEW and clears selectedPaymentToken when deposit-and-order transaction is rejected from preview while an external token is still selected', () => {
      withController(({ controller, messenger }) => {
        const transactionMeta = createPredictTransactionMeta({
          nestedType: TransactionType.predictDeposit,
          status: TransactionStatus.rejected,
          batchId: 'batch-1',
        });

        setActiveOrderForTest(controller, {
          transactionId: 'tx-1',
          state: ActiveOrderState.PREVIEW,
        });
        controller.setSelectedPaymentToken({
          address: '0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174',
          chainId: '0x89',
          symbol: 'USDC',
        });

        messenger.publish('TransactionController:transactionStatusUpdated', {
          transactionMeta: {
            ...transactionMeta,
            type: TransactionType.predictDepositAndOrder,
            nestedTransactions: [
              { type: TransactionType.predictDepositAndOrder },
            ],
          },
        } as { transactionMeta: TransactionMeta });

        expect(controller.state.activeBuyOrders[MOCK_ADDRESS]?.state).toBe(
          ActiveOrderState.PREVIEW,
        );
        expect(
          controller.state.activeBuyOrders[MOCK_ADDRESS]?.transactionId,
        ).toBeUndefined();
        expect(controller.state.selectedPaymentToken).toBeNull();
      });
    });

    it('resets activeOrder to PREVIEW when deposit-and-order transaction is rejected outside preview', () => {
      withController(({ controller, messenger }) => {
        const transactionMeta = createPredictTransactionMeta({
          nestedType: TransactionType.predictDeposit,
          status: TransactionStatus.rejected,
          batchId: 'batch-1',
        });

        setActiveOrderForTest(controller, {
          transactionId: 'tx-1',
          state: ActiveOrderState.PAY_WITH_ANY_TOKEN,
        });

        messenger.publish('TransactionController:transactionStatusUpdated', {
          transactionMeta: {
            ...transactionMeta,
            type: TransactionType.predictDepositAndOrder,
            nestedTransactions: [
              { type: TransactionType.predictDepositAndOrder },
            ],
          },
        } as { transactionMeta: TransactionMeta });

        expect(controller.state.activeBuyOrders[MOCK_ADDRESS]?.state).toBe(
          ActiveOrderState.PREVIEW,
        );
        expect(
          controller.state.activeBuyOrders[MOCK_ADDRESS]?.transactionId,
        ).toBeUndefined();
      });
    });

    it('tracks cancelled mm_predict_deposit when deposit-and-order is rejected', () => {
      withController(({ controller, messenger }) => {
        const transactionMeta = createPredictTransactionMeta({
          nestedType: TransactionType.predictDepositAndOrder,
          status: TransactionStatus.rejected,
          batchId: 'batch-1',
        });

        setActiveOrderForTest(controller, {
          transactionId: 'tx-1',
          state: ActiveOrderState.PAY_WITH_ANY_TOKEN,
        });
        (analytics.trackEvent as jest.Mock).mockClear();

        messenger.publish('TransactionController:transactionStatusUpdated', {
          transactionMeta,
        } as { transactionMeta: TransactionMeta });

        const event = (analytics.trackEvent as jest.Mock).mock.calls
          .map((call) => call[0])
          .find(
            (arg) =>
              arg?.properties?.transaction_type === 'mm_predict_deposit' &&
              arg?.properties?.status === 'cancelled',
          );
        expect(event).toBeDefined();
        expect(event.properties.failure_reason).toBeUndefined();
      });
    });

    it('clears pending claim when claim transaction is confirmed', () => {
      withController(({ controller, messenger }) => {
        // Arrange
        const transactionMeta = createPredictTransactionMeta({
          nestedType: TransactionType.predictClaim,
          status: TransactionStatus.confirmed,
          batchId: 'claim-batch-1',
        });

        controller.updateStateForTesting((state) => {
          state.pendingClaims = {
            [accountAddress]: 'claim-batch-1',
          };
        });

        // Act
        messenger.publish('TransactionController:transactionStatusUpdated', {
          transactionMeta,
        } as { transactionMeta: TransactionMeta });

        // Assert
        expect(controller.state.pendingClaims[accountAddress]).toBeUndefined();
      });
    });

    it('clears pending claim when claim transaction is failed', () => {
      withController(({ controller, messenger }) => {
        // Arrange
        const transactionMeta = createPredictTransactionMeta({
          nestedType: TransactionType.predictClaim,
          status: TransactionStatus.failed,
          batchId: 'claim-batch-1',
        });

        controller.updateStateForTesting((state) => {
          state.pendingClaims = {
            [accountAddress]: 'claim-batch-1',
          };
        });

        // Act
        messenger.publish('TransactionController:transactionStatusUpdated', {
          transactionMeta,
        } as { transactionMeta: TransactionMeta });

        // Assert
        expect(controller.state.pendingClaims[accountAddress]).toBeUndefined();
      });
    });

    it('refetches claimable positions on the retry after a failed claim', async () => {
      await withController(async ({ controller, messenger }) => {
        // Arrange: the API still lists a position an earlier batch redeemed.
        mockPolymarketProvider.getPositions = jest
          .fn()
          .mockResolvedValue([
            createMockPosition({ status: PredictPositionStatus.WON }),
          ]);
        mockPolymarketProvider.prepareClaim = jest.fn().mockResolvedValue({
          chainId: 1,
          transactions: [
            { params: { to: '0xclaim', data: '0xclaimdata', value: '0x0' } },
          ],
        });
        (addTransactionBatch as jest.Mock).mockResolvedValue({
          batchId: 'claim-batch-2',
        });
        messenger.publish('TransactionController:transactionStatusUpdated', {
          transactionMeta: createPredictTransactionMeta({
            nestedType: TransactionType.predictClaim,
            status: TransactionStatus.failed,
            batchId: 'claim-batch-1',
          }),
        });
        // Any refetch right after the failure writes the cache back.
        await controller.getPositions({ claimable: true });
        mockPolymarketProvider.getPositions.mockClear();

        // Act
        await controller.claimWithConfirmation({});

        // Assert: the retry reads positions itself instead of the snapshot.
        expect(mockPolymarketProvider.getPositions).toHaveBeenCalledTimes(1);
      });
    });

    it('clears pending claim when claim transaction is rejected', () => {
      withController(({ controller, messenger }) => {
        // Arrange
        const transactionMeta = createPredictTransactionMeta({
          nestedType: TransactionType.predictClaim,
          status: TransactionStatus.rejected,
          batchId: 'claim-batch-1',
        });

        controller.updateStateForTesting((state) => {
          state.pendingClaims = {
            [accountAddress]: 'claim-batch-1',
          };
        });

        // Act
        messenger.publish('TransactionController:transactionStatusUpdated', {
          transactionMeta,
        } as { transactionMeta: TransactionMeta });

        // Assert
        expect(controller.state.pendingClaims[accountAddress]).toBeUndefined();
      });
    });

    it('clears withdraw transaction when withdraw transaction is confirmed', () => {
      withController(({ controller, messenger }) => {
        const transactionMeta = createPredictTransactionMeta({
          nestedType: TransactionType.predictWithdraw,
          status: TransactionStatus.confirmed,
        });

        controller.updateStateForTesting((state) => {
          state.withdrawTransaction = {
            amount: 42,
            chainId: 137,
            transactionId: 'withdraw-1',
            status: PredictWithdrawStatus.PENDING,
            providerId: POLYMARKET_PROVIDER_ID,
            predictAddress: accountAddress,
          };
        });

        messenger.publish('TransactionController:transactionStatusUpdated', {
          transactionMeta,
        } as { transactionMeta: TransactionMeta });

        expect(controller.state.withdrawTransaction).toBeNull();
      });
    });

    it('keeps withdraw transaction when withdraw transaction is approved', () => {
      withController(({ controller, messenger }) => {
        const transactionMeta = createPredictTransactionMeta({
          nestedType: TransactionType.predictWithdraw,
          status: TransactionStatus.approved,
        });

        controller.updateStateForTesting((state) => {
          state.withdrawTransaction = {
            amount: 64,
            chainId: 137,
            transactionId: 'withdraw-2',
            status: PredictWithdrawStatus.PENDING,
            providerId: POLYMARKET_PROVIDER_ID,
            predictAddress: accountAddress,
          };
        });

        messenger.publish('TransactionController:transactionStatusUpdated', {
          transactionMeta,
        } as { transactionMeta: TransactionMeta });

        expect(controller.state.withdrawTransaction).toEqual(
          expect.objectContaining({
            transactionId: 'withdraw-2',
          }),
        );
      });
    });

    it('does not refresh balance when transaction status is approved', () => {
      withController(({ controller, messenger }) => {
        const transactionMeta = createPredictTransactionMeta({
          nestedType: TransactionType.predictClaim,
          status: TransactionStatus.approved,
        });

        const getBalanceSpy = jest
          .spyOn(controller, 'getBalance')
          .mockResolvedValue(0);

        messenger.publish('TransactionController:transactionStatusUpdated', {
          transactionMeta,
        } as { transactionMeta: TransactionMeta });

        expect(getBalanceSpy).not.toHaveBeenCalled();
      });
    });

    it('continues publishing when balance refresh rejects for confirmed transaction', () => {
      withController(({ controller, messenger }) => {
        const transactionStatusChangedHandler = jest.fn();
        const transactionMeta = createPredictTransactionMeta({
          nestedType: TransactionType.predictClaim,
          status: TransactionStatus.confirmed,
        });

        jest
          .spyOn(controller, 'getBalance')
          .mockRejectedValue(new Error('balance refresh failed'));

        messenger.subscribe(
          'PredictController:transactionStatusChanged',
          transactionStatusChangedHandler,
        );

        expect(() =>
          messenger.publish('TransactionController:transactionStatusUpdated', {
            transactionMeta,
          } as { transactionMeta: TransactionMeta }),
        ).not.toThrow();

        expect(transactionStatusChangedHandler).toHaveBeenCalledWith(
          expect.objectContaining({
            type: 'claim',
            status: 'confirmed',
          }),
        );
      });
    });

    it('publishes event even when side effects throw', () => {
      withController(({ controller, messenger }) => {
        const transactionStatusChangedHandler = jest.fn();
        const transactionMeta = createPredictTransactionMeta({
          nestedType: TransactionType.predictClaim,
          status: TransactionStatus.confirmed,
        });

        jest
          .spyOn(
            controller as unknown as {
              handleTransactionSideEffects: () => void;
            },
            'handleTransactionSideEffects',
          )
          .mockImplementation(() => {
            throw new Error('Side effects failed');
          });

        messenger.subscribe(
          'PredictController:transactionStatusChanged',
          transactionStatusChangedHandler,
        );

        expect(() =>
          messenger.publish('TransactionController:transactionStatusUpdated', {
            transactionMeta,
          } as any),
        ).not.toThrow();

        expect(transactionStatusChangedHandler).toHaveBeenCalledWith(
          expect.objectContaining({
            type: 'claim',
            status: 'confirmed',
            senderAddress: accountAddress,
            transactionId: 'tx-1',
          }),
        );
      });
    });

    it('returns undefined amount for deposit when metamaskPay values are not numeric', () => {
      withController(({ controller }) => {
        const getTransactionAmount = (
          controller as unknown as {
            getTransactionAmount: (args: {
              type: 'deposit' | 'claim' | 'withdraw';
              status: 'approved' | 'confirmed' | 'failed' | 'rejected';
              transactionMeta: TransactionMeta;
              address: string;
            }) => number | undefined;
          }
        ).getTransactionAmount.bind(controller);

        const amount = getTransactionAmount({
          type: 'deposit',
          status: 'confirmed',
          transactionMeta: {
            ...createPredictTransactionMeta({
              nestedType: TransactionType.predictDeposit,
              status: TransactionStatus.confirmed,
            }),
            metamaskPay: {
              totalFiat: '$abc',
              bridgeFeeFiat: '$1',
              networkFeeFiat: '$1',
            },
          },
          address: accountAddress,
        });

        expect(amount).toBeUndefined();
      });
    });

    it('returns undefined amount for confirmed withdraw when state and receiving are not numeric', () => {
      withController(({ controller }) => {
        const getTransactionAmount = (
          controller as unknown as {
            getTransactionAmount: (args: {
              type: 'deposit' | 'claim' | 'withdraw';
              status: 'approved' | 'confirmed' | 'failed' | 'rejected';
              transactionMeta: TransactionMeta;
              address: string;
            }) => number | undefined;
          }
        ).getTransactionAmount.bind(controller);

        controller.updateStateForTesting((state) => {
          state.withdrawTransaction = {
            amount: Number.NaN,
            chainId: 137,
            transactionId: 'tx-1',
            status: PredictWithdrawStatus.PENDING,
            providerId: POLYMARKET_PROVIDER_ID,
            predictAddress: accountAddress,
          };
        });

        const amount = getTransactionAmount({
          type: 'withdraw',
          status: 'confirmed',
          transactionMeta: {
            ...createPredictTransactionMeta({
              nestedType: TransactionType.predictWithdraw,
              status: TransactionStatus.confirmed,
            }),
            assetsFiatValues: {
              receiving: 'not-a-number',
            },
          },
          address: accountAddress,
        });

        expect(amount).toBeUndefined();
      });
    });

    it('returns zero amount when deposit fees exceed total amount', () => {
      withController(({ controller }) => {
        const getTransactionAmount = (
          controller as unknown as {
            getTransactionAmount: (args: {
              type: 'deposit' | 'claim' | 'withdraw';
              status: 'approved' | 'confirmed' | 'failed' | 'rejected';
              transactionMeta: TransactionMeta;
              address: string;
            }) => number | undefined;
          }
        ).getTransactionAmount.bind(controller);

        const amount = getTransactionAmount({
          type: 'deposit',
          status: 'confirmed',
          transactionMeta: {
            ...createPredictTransactionMeta({
              nestedType: TransactionType.predictDeposit,
              status: TransactionStatus.confirmed,
            }),
            metamaskPay: {
              totalFiat: 50,
              bridgeFeeFiat: 30,
              networkFeeFiat: 30,
            },
          },
          address: accountAddress,
        });

        expect(amount).toBe(0);
      });
    });

    it('returns receiving amount for confirmed withdraw when state amount is missing', () => {
      withController(({ controller }) => {
        const getTransactionAmount = (
          controller as unknown as {
            getTransactionAmount: (args: {
              type: 'deposit' | 'claim' | 'withdraw';
              status: 'approved' | 'confirmed' | 'failed' | 'rejected';
              transactionMeta: TransactionMeta;
              address: string;
            }) => number | undefined;
          }
        ).getTransactionAmount.bind(controller);

        controller.updateStateForTesting((state) => {
          state.withdrawTransaction = null;
        });

        const amount = getTransactionAmount({
          type: 'withdraw',
          status: 'confirmed',
          transactionMeta: {
            ...createPredictTransactionMeta({
              nestedType: TransactionType.predictWithdraw,
              status: TransactionStatus.confirmed,
            }),
            assetsFiatValues: {
              receiving: '77.25',
            },
          },
          address: accountAddress,
        });

        expect(amount).toBe(77.25);
      });
    });

    it('returns undefined amount for approved withdraw transaction', () => {
      withController(({ controller }) => {
        const getTransactionAmount = (
          controller as unknown as {
            getTransactionAmount: (args: {
              type: 'deposit' | 'claim' | 'withdraw';
              status: 'approved' | 'confirmed' | 'failed' | 'rejected';
              transactionMeta: TransactionMeta;
              address: string;
            }) => number | undefined;
          }
        ).getTransactionAmount.bind(controller);

        const amount = getTransactionAmount({
          type: 'withdraw',
          status: 'approved',
          transactionMeta: createPredictTransactionMeta({
            nestedType: TransactionType.predictWithdraw,
            status: TransactionStatus.approved,
          }),
          address: accountAddress,
        });

        expect(amount).toBeUndefined();
      });
    });

    it('maps transaction statuses to predict transaction event statuses', () => {
      withController(({ controller }) => {
        const mapStatus = (
          controller as any
        ).mapTransactionStatusToPredictTransactionEventStatus.bind(controller);

        expect(mapStatus(TransactionStatus.approved)).toBe('approved');
        expect(mapStatus(TransactionStatus.submitted)).toBeNull();
        expect(mapStatus(TransactionStatus.confirmed)).toBe('confirmed');
        expect(mapStatus(TransactionStatus.failed)).toBe('failed');
        expect(mapStatus(TransactionStatus.rejected)).toBe('rejected');
      });
    });

    it('maps transaction types to predict transaction event types', () => {
      withController(({ controller }) => {
        const mapType = (
          controller as any
        ).mapTransactionTypeToPredictTransactionEventType.bind(controller);

        expect(mapType(TransactionType.predictDeposit)).toBe('deposit');
        expect(mapType(TransactionType.predictClaim)).toBe('claim');
        expect(mapType(TransactionType.predictWithdraw)).toBe('withdraw');
        expect(mapType(TransactionType.swap)).toBeNull();
      });
    });
  });

  describe('getAccountState', () => {
    it('successfully retrieve account state', async () => {
      // Given a valid account state
      const mockAccountState = {
        address: '0xProxyAddress' as `0x${string}`,
        isDeployed: true,
        walletType: 'safe' as const,
        balance: 100.5,
      };

      mockPolymarketProvider.getAccountState.mockResolvedValue(
        mockAccountState,
      );

      await withController(async ({ controller }) => {
        // When calling getAccountState
        const result = await controller.getAccountState({});

        // Then it should return the account state
        expect(result).toEqual(mockAccountState);

        // And provider should be called with correct owner address
        expect(mockPolymarketProvider.getAccountState).toHaveBeenCalledWith({
          ownerAddress: '0x1234567890123456789012345678901234567890',
        });
      });
    });

    it('throws provider errors when account state lookup fails', async () => {
      mockPolymarketProvider.getAccountState.mockRejectedValue(
        new Error('account state unavailable'),
      );

      await withController(async ({ controller }) => {
        await expect(controller.getAccountState({})).rejects.toThrow(
          'account state unavailable',
        );
      });
    });
  });

  describe('getBalance', () => {
    it('get balance successfully with default address', async () => {
      // Given
      const mockBalance = 1000;
      mockPolymarketProvider.getBalance.mockResolvedValue(mockBalance);

      await withController(async ({ controller }) => {
        // When calling getBalance
        const result = await controller.getBalance({});

        // Then it should return the balance
        expect(result).toBe(mockBalance);

        // And provider should be called with default address
        expect(mockPolymarketProvider.getBalance).toHaveBeenCalledWith({
          address: '0x1234567890123456789012345678901234567890',
        });
      });
    });

    it('get balance successfully with custom address', async () => {
      // Given
      const mockBalance = 500;
      mockPolymarketProvider.getBalance.mockResolvedValue(mockBalance);

      await withController(async ({ controller }) => {
        // When calling getBalance with custom address
        const result = await controller.getBalance({
          address: '0x9876543210987654321098765432109876543210',
        });

        // Then it should return the balance
        expect(result).toBe(mockBalance);

        // And provider should be called with custom address
        expect(mockPolymarketProvider.getBalance).toHaveBeenCalledWith({
          address: '0x9876543210987654321098765432109876543210',
        });
      });
    });

    it('handle error when getBalance throws', async () => {
      // Given
      mockPolymarketProvider.getBalance.mockRejectedValue(
        new Error('Balance fetch failed'),
      );

      await withController(async ({ controller }) => {
        // When calling getBalance
        // Then it should throw an error
        await expect(controller.getBalance({})).rejects.toThrow(
          'Balance fetch failed',
        );
      });
    });
  });

  describe('previewOrder', () => {
    it('previews order successfully', async () => {
      const mockOrderPreview = createMockOrderPreview({
        marketId: 'market-1',
        outcomeId: 'outcome-1',
        outcomeTokenId: 'token-1',
        side: Side.BUY,
      });

      mockPolymarketProvider.previewOrder.mockResolvedValue(mockOrderPreview);

      await withController(async ({ controller }) => {
        const result = await controller.previewOrder({
          marketId: 'market-1',
          outcomeId: 'outcome-1',
          outcomeTokenId: 'token-1',
          side: Side.BUY,
          size: 100,
        });

        expect(result).toEqual(mockOrderPreview);
        expect(mockPolymarketProvider.previewOrder).toHaveBeenCalledWith(
          expect.objectContaining({
            marketId: 'market-1',
            outcomeId: 'outcome-1',
            outcomeTokenId: 'token-1',
            side: Side.BUY,
            size: 100,
            signer: expect.objectContaining({
              address: '0x1234567890123456789012345678901234567890',
              signTypedMessage: expect.any(Function),
              signPersonalMessage: expect.any(Function),
            }),
          }),
        );

        const signer = mockPolymarketProvider.previewOrder.mock.calls[0][0]
          .signer as {
          signTypedMessage: (
            params: unknown,
            version: unknown,
          ) => Promise<string>;
          signPersonalMessage: (params: unknown) => Promise<string>;
        };
        await signer.signTypedMessage({} as never, 'V4' as never);
        await signer.signPersonalMessage({} as never);
      });
    });

    it('passes the resolved membership fee policy to the provider', async () => {
      const previousFeeWaiverOverride =
        process.env.MM_PREDICT_SUBSCRIPTION_FEE_WAIVER_ENABLED;
      delete process.env.MM_PREDICT_SUBSCRIPTION_FEE_WAIVER_ENABLED;
      mockPolymarketProvider.previewOrder.mockResolvedValue(
        createMockOrderPreview({ side: Side.BUY }),
      );
      const getBenefits = jest
        .fn()
        .mockResolvedValue(ELIGIBLE_PREDICT_MEMBERSHIP_BENEFITS);

      try {
        await withController(
          async ({ controller }) => {
            await controller.previewOrder({
              marketId: 'market-1',
              outcomeId: 'outcome-1',
              outcomeTokenId: 'token-1',
              side: Side.BUY,
              size: 100,
            });

            expect(getBenefits).toHaveBeenCalledTimes(1);
            expect(getBenefits).toHaveBeenCalledWith({
              address: expect.any(String),
            });
            expect(mockPolymarketProvider.previewOrder).toHaveBeenCalledWith(
              expect.objectContaining({
                feePolicy: {
                  builderCode: 'predict-pro-builder',
                },
              }),
            );
          },
          {
            mocks: {
              getBenefits,
              getRemoteFeatureFlagState: jest
                .fn()
                .mockReturnValue(
                  REMOTE_FEATURE_FLAG_STATE_WITH_SUBSCRIPTION_FEE_WAIVER,
                ),
            },
          },
        );
      } finally {
        if (previousFeeWaiverOverride === undefined) {
          delete process.env.MM_PREDICT_SUBSCRIPTION_FEE_WAIVER_ENABLED;
        } else {
          process.env.MM_PREDICT_SUBSCRIPTION_FEE_WAIVER_ENABLED =
            previousFeeWaiverOverride;
        }
      }
    });

    it('skips the membership fee waiver when the remote flag is disabled', async () => {
      const previousFeeWaiverOverride =
        process.env.MM_PREDICT_SUBSCRIPTION_FEE_WAIVER_ENABLED;
      delete process.env.MM_PREDICT_SUBSCRIPTION_FEE_WAIVER_ENABLED;
      mockPolymarketProvider.previewOrder.mockResolvedValue(
        createMockOrderPreview({ side: Side.BUY }),
      );
      const getBenefits = jest
        .fn()
        .mockResolvedValue(ELIGIBLE_PREDICT_MEMBERSHIP_BENEFITS);

      try {
        await withController(
          async ({ controller }) => {
            await controller.previewOrder({
              marketId: 'market-1',
              outcomeId: 'outcome-1',
              outcomeTokenId: 'token-1',
              side: Side.BUY,
              size: 100,
            });

            expect(getBenefits).not.toHaveBeenCalled();
            expect(mockPolymarketProvider.previewOrder).toHaveBeenCalledWith(
              expect.not.objectContaining({
                feePolicy: expect.anything(),
              }),
            );
          },
          { mocks: { getBenefits } },
        );
      } finally {
        if (previousFeeWaiverOverride === undefined) {
          delete process.env.MM_PREDICT_SUBSCRIPTION_FEE_WAIVER_ENABLED;
        } else {
          process.env.MM_PREDICT_SUBSCRIPTION_FEE_WAIVER_ENABLED =
            previousFeeWaiverOverride;
        }
      }
    });

    it('applies the membership fee waiver when the env override is true and the remote flag is disabled', async () => {
      const previousFeeWaiverOverride =
        process.env.MM_PREDICT_SUBSCRIPTION_FEE_WAIVER_ENABLED;
      process.env.MM_PREDICT_SUBSCRIPTION_FEE_WAIVER_ENABLED = 'true';
      mockPolymarketProvider.previewOrder.mockResolvedValue(
        createMockOrderPreview({ side: Side.BUY }),
      );
      const getBenefits = jest
        .fn()
        .mockResolvedValue(ELIGIBLE_PREDICT_MEMBERSHIP_BENEFITS);

      try {
        await withController(
          async ({ controller }) => {
            await controller.previewOrder({
              marketId: 'market-1',
              outcomeId: 'outcome-1',
              outcomeTokenId: 'token-1',
              side: Side.BUY,
              size: 100,
            });

            expect(getBenefits).toHaveBeenCalledTimes(1);
            expect(mockPolymarketProvider.previewOrder).toHaveBeenCalledWith(
              expect.objectContaining({
                feePolicy: {
                  builderCode: 'predict-pro-builder',
                },
              }),
            );
          },
          { mocks: { getBenefits } },
        );
      } finally {
        if (previousFeeWaiverOverride === undefined) {
          delete process.env.MM_PREDICT_SUBSCRIPTION_FEE_WAIVER_ENABLED;
        } else {
          process.env.MM_PREDICT_SUBSCRIPTION_FEE_WAIVER_ENABLED =
            previousFeeWaiverOverride;
        }
      }
    });

    it('uses the standard fee when the signer address is not registered', async () => {
      const previousFeeWaiverOverride =
        process.env.MM_PREDICT_SUBSCRIPTION_FEE_WAIVER_ENABLED;
      process.env.MM_PREDICT_SUBSCRIPTION_FEE_WAIVER_ENABLED = 'true';
      mockPolymarketProvider.previewOrder.mockResolvedValue(
        createMockOrderPreview({ side: Side.BUY }),
      );
      const getBenefits = jest.fn().mockResolvedValue({
        ...ELIGIBLE_PREDICT_MEMBERSHIP_BENEFITS,
        addressRegistered: false,
      });

      try {
        await withController(
          async ({ controller }) => {
            await controller.previewOrder({
              marketId: 'market-1',
              outcomeId: 'outcome-1',
              outcomeTokenId: 'token-1',
              side: Side.BUY,
              size: 100,
            });

            expect(getBenefits).toHaveBeenCalledTimes(1);
            expect(mockPolymarketProvider.previewOrder).toHaveBeenCalledWith(
              expect.not.objectContaining({
                feePolicy: expect.anything(),
              }),
            );
          },
          { mocks: { getBenefits } },
        );
      } finally {
        if (previousFeeWaiverOverride === undefined) {
          delete process.env.MM_PREDICT_SUBSCRIPTION_FEE_WAIVER_ENABLED;
        } else {
          process.env.MM_PREDICT_SUBSCRIPTION_FEE_WAIVER_ENABLED =
            previousFeeWaiverOverride;
        }
      }
    });

    it('handles preview errors', async () => {
      mockPolymarketProvider.previewOrder.mockRejectedValue(
        new Error('Preview failed'),
      );

      await withController(async ({ controller }) => {
        await expect(
          controller.previewOrder({
            marketId: 'market-1',
            outcomeId: 'outcome-1',
            outcomeTokenId: 'token-1',
            side: Side.BUY,
            size: 100,
          }),
        ).rejects.toThrow('Preview failed');
      });
    });

    it('handles synchronous preview errors thrown by provider', async () => {
      mockPolymarketProvider.previewOrder.mockImplementation(() => {
        throw new Error('Preview failed synchronously');
      });

      await withController(async ({ controller }) => {
        await expect(
          controller.previewOrder({
            marketId: 'market-1',
            outcomeId: 'outcome-1',
            outcomeTokenId: 'token-1',
            side: Side.BUY,
            size: 100,
          }),
        ).rejects.toThrow('Preview failed synchronously');
      });
    });

    it('does not log edge blocks to Logger.error', async () => {
      const edgeError = new PolymarketEdgeBlockedError(451);
      mockPolymarketProvider.previewOrder.mockRejectedValue(edgeError);
      const loggerErrorSpy = jest
        .spyOn(Logger, 'error')
        .mockImplementation(() => undefined);

      try {
        await withController(async ({ controller }) => {
          await controller.refreshEligibility();
          loggerErrorSpy.mockClear();

          await expect(
            controller.previewOrder({
              marketId: 'market-1',
              outcomeId: 'outcome-1',
              outcomeTokenId: 'token-1',
              side: Side.BUY,
              size: 100,
            }),
          ).rejects.toBe(edgeError);

          expect(loggerErrorSpy).not.toHaveBeenCalled();
        });
      } finally {
        loggerErrorSpy.mockRestore();
      }
    });
  });

  describe('previewMaxBuyOrder', () => {
    it('previews the maximum buy with the current signer', async () => {
      const mockOrderPreview = createMockOrderPreview({ side: Side.BUY });
      mockPolymarketProvider.previewMaxBuyOrder.mockResolvedValue(
        mockOrderPreview,
      );

      await withController(async ({ controller }) => {
        const result = await controller.previewMaxBuyOrder({
          marketId: 'market-1',
          outcomeId: 'outcome-1',
          outcomeTokenId: 'token-1',
          availableBalance: 100,
        });

        expect(result).toEqual(mockOrderPreview);
        expect(mockPolymarketProvider.previewMaxBuyOrder).toHaveBeenCalledWith(
          expect.objectContaining({
            availableBalance: 100,
            signer: expect.objectContaining({
              address: '0x1234567890123456789012345678901234567890',
            }),
          }),
        );
      });
    });

    it('passes the resolved membership fee policy to the provider', async () => {
      const previousFeeWaiverOverride =
        process.env.MM_PREDICT_SUBSCRIPTION_FEE_WAIVER_ENABLED;
      delete process.env.MM_PREDICT_SUBSCRIPTION_FEE_WAIVER_ENABLED;
      mockPolymarketProvider.previewMaxBuyOrder.mockResolvedValue(
        createMockOrderPreview({ side: Side.BUY }),
      );
      const getBenefits = jest
        .fn()
        .mockResolvedValue(ELIGIBLE_PREDICT_MEMBERSHIP_BENEFITS);

      try {
        await withController(
          async ({ controller }) => {
            await controller.previewMaxBuyOrder({
              marketId: 'market-1',
              outcomeId: 'outcome-1',
              outcomeTokenId: 'token-1',
              availableBalance: 100,
            });

            expect(getBenefits).toHaveBeenCalledTimes(1);
            expect(
              mockPolymarketProvider.previewMaxBuyOrder,
            ).toHaveBeenCalledWith(
              expect.objectContaining({
                feePolicy: {
                  builderCode: 'predict-pro-builder',
                },
              }),
            );
          },
          {
            mocks: {
              getBenefits,
              getRemoteFeatureFlagState: jest
                .fn()
                .mockReturnValue(
                  REMOTE_FEATURE_FLAG_STATE_WITH_SUBSCRIPTION_FEE_WAIVER,
                ),
            },
          },
        );
      } finally {
        if (previousFeeWaiverOverride === undefined) {
          delete process.env.MM_PREDICT_SUBSCRIPTION_FEE_WAIVER_ENABLED;
        } else {
          process.env.MM_PREDICT_SUBSCRIPTION_FEE_WAIVER_ENABLED =
            previousFeeWaiverOverride;
        }
      }
    });

    it('does not log edge blocks to Logger.error', async () => {
      const edgeError = new PolymarketEdgeBlockedError(451);
      mockPolymarketProvider.previewMaxBuyOrder.mockRejectedValue(edgeError);
      const loggerErrorSpy = jest
        .spyOn(Logger, 'error')
        .mockImplementation(() => undefined);

      try {
        await withController(async ({ controller }) => {
          await controller.refreshEligibility();
          loggerErrorSpy.mockClear();

          await expect(
            controller.previewMaxBuyOrder({
              marketId: 'market-1',
              outcomeId: 'outcome-1',
              outcomeTokenId: 'token-1',
              availableBalance: 100,
            }),
          ).rejects.toBe(edgeError);

          expect(loggerErrorSpy).not.toHaveBeenCalled();
        });
      } finally {
        loggerErrorSpy.mockRestore();
      }
    });
  });

  describe('isWithdrawGasFeeTokenAvailable', () => {
    const ownerAddress = '0x1234567890123456789012345678901234567890';
    const simulation = {
      chainId: '0x89' as `0x${string}`,
      from: ownerAddress as `0x${string}`,
      to: '0x9999999999999999999999999999999999999999' as `0x${string}`,
      data: '0xpreValidatedWithdraw' as `0x${string}`,
    };

    it('returns true when pUSD is a gas fee token for the Safe withdraw call', async () => {
      mockPolymarketProvider.getWithdrawSimulation?.mockResolvedValue(
        simulation,
      );
      const getGasFeeTokens = jest
        .fn()
        .mockResolvedValue([
          { tokenAddress: MATIC_CONTRACTS_V2.collateral.toUpperCase() },
        ]);

      await withController(
        async ({ controller }) => {
          const result = await controller.isWithdrawGasFeeTokenAvailable({
            address: ownerAddress,
            amountRaw: '50000',
          });

          expect(result).toBe(true);
          expect(
            mockPolymarketProvider.getWithdrawSimulation,
          ).toHaveBeenCalledWith({
            amountRaw: 50000n,
            signer: expect.objectContaining({ address: ownerAddress }),
          });
          expect(getGasFeeTokens).toHaveBeenCalledWith(simulation);
        },
        { mocks: { getGasFeeTokens } },
      );
    });

    it('returns false when pUSD is not a gas fee token for the Safe withdraw call', async () => {
      mockPolymarketProvider.getWithdrawSimulation?.mockResolvedValue(
        simulation,
      );
      const getGasFeeTokens = jest.fn().mockResolvedValue([]);

      await withController(
        async ({ controller }) => {
          const result = await controller.isWithdrawGasFeeTokenAvailable({
            address: ownerAddress,
            amountRaw: '1000',
          });

          expect(result).toBe(false);
        },
        { mocks: { getGasFeeTokens } },
      );
    });

    it('returns true without quoting gas fee tokens when the withdraw needs no owner gas', async () => {
      mockPolymarketProvider.getWithdrawSimulation?.mockResolvedValue(
        undefined,
      );
      const getGasFeeTokens = jest.fn();

      await withController(
        async ({ controller }) => {
          const result = await controller.isWithdrawGasFeeTokenAvailable({
            address: ownerAddress,
            amountRaw: '50000',
          });

          expect(result).toBe(true);
          expect(getGasFeeTokens).not.toHaveBeenCalled();
        },
        { mocks: { getGasFeeTokens } },
      );
    });
  });

  describe('prepareWithdraw', () => {
    const mockWithdrawResponse = {
      chainId: '0x89' as `0x${string}`,
      transaction: {
        params: {
          to: '0xWithdrawAddress' as `0x${string}`,
          data: '0xwithdrawdata' as `0x${string}`,
        },
      },
      predictAddress: '0xPredictAddress' as `0x${string}`,
    };

    it('successfully prepare withdraw transaction', async () => {
      const mockBatchId = 'withdraw-batch-1';

      mockPolymarketProvider.prepareWithdraw.mockResolvedValue(
        mockWithdrawResponse,
      );
      (addTransactionBatch as jest.Mock).mockResolvedValue({
        batchId: mockBatchId,
      });

      await withController(async ({ controller }) => {
        const result = await controller.prepareWithdraw({});

        expect(result.success).toBe(true);
        expect(result.response).toBe(mockBatchId);
        expect(controller.state.withdrawTransaction).toEqual({
          chainId: 137,
          status: PredictWithdrawStatus.IDLE,
          providerId: POLYMARKET_PROVIDER_ID,
          predictAddress: '0xPredictAddress',
          transactionId: mockBatchId,
          amount: 0,
        });
        const event = (analytics.trackEvent as jest.Mock).mock.calls
          .map((call) => call[0])
          .find(
            (arg) =>
              arg?.properties?.transaction_type ===
                'mm_predict_transaction_submission' &&
              arg?.properties?.status === 'succeeded',
          );
        expect(event).toBeDefined();
      });
    });

    it('updates state with lastError when prepare withdraw fails', async () => {
      mockPolymarketProvider.prepareWithdraw.mockRejectedValue(
        new Error('Provider error'),
      );

      await withController(async ({ controller }) => {
        await expect(controller.prepareWithdraw({})).rejects.toThrow(
          'Provider error',
        );

        expect(controller.state.lastError).toBe('Provider error');
        expect(controller.state.lastUpdateTimestamp).toBeGreaterThan(0);
        expect(controller.state.withdrawTransaction).toBeNull();
        const event = (analytics.trackEvent as jest.Mock).mock.calls
          .map((call) => call[0])
          .find(
            (arg) =>
              arg?.properties?.transaction_type === 'mm_predict_withdraw' &&
              arg?.properties?.status === 'failed',
          );
        expect(event).toBeDefined();
        expect(event.properties.failure_reason).toBe('Provider error');
      });
    });

    it('logs error details when prepare withdraw fails', async () => {
      mockPolymarketProvider.prepareWithdraw.mockRejectedValue(
        new Error('Network error'),
      );

      await withController(async ({ controller }) => {
        await expect(controller.prepareWithdraw({})).rejects.toThrow(
          'Network error',
        );

        expect(DevLogger.log).toHaveBeenCalledWith(
          'PredictController: Prepare withdraw failed',
          expect.objectContaining({
            error: 'Network error',
            timestamp: expect.any(String),
          }),
        );
      });
    });

    it('call provider prepareWithdraw with correct signer', async () => {
      mockPolymarketProvider.prepareWithdraw.mockResolvedValue(
        mockWithdrawResponse,
      );
      (addTransactionBatch as jest.Mock).mockResolvedValue({
        batchId: 'batch-test',
      });

      await withController(async ({ controller }) => {
        await controller.prepareWithdraw({});

        expect(mockPolymarketProvider.prepareWithdraw).toHaveBeenCalledWith({
          signer: expect.objectContaining({
            address: '0x1234567890123456789012345678901234567890',
            signTypedMessage: expect.any(Function),
            signPersonalMessage: expect.any(Function),
          }),
        });
      });
    });

    it('call addTransactionBatch with correct parameters', async () => {
      mockPolymarketProvider.prepareWithdraw.mockResolvedValue(
        mockWithdrawResponse,
      );
      (addTransactionBatch as jest.Mock).mockResolvedValue({
        batchId: 'batch-tx',
      });

      await withController(async ({ controller }) => {
        await controller.prepareWithdraw({});

        expect(addTransactionBatch).toHaveBeenCalledWith(
          expect.objectContaining({
            from: '0x1234567890123456789012345678901234567890',
            origin: 'metamask',
            networkClientId: expect.any(String),
            disableHook: true,
            disableSequential: true,
            overwriteUpgrade: true,
            requireApproval: true,
            transactions: [mockWithdrawResponse.transaction],
          }),
        );
      });
    });

    it('sets gasFeeToken when account walletType is not deposit-wallet', async () => {
      mockPolymarketProvider.prepareWithdraw.mockResolvedValue(
        mockWithdrawResponse,
      );
      mockPolymarketProvider.getAccountState.mockResolvedValue({
        address: '0xProxyAddress' as `0x${string}`,
        isDeployed: true,
        walletType: 'safe' as const,
      });
      (addTransactionBatch as jest.Mock).mockResolvedValue({
        batchId: 'batch-safe',
      });

      await withController(async ({ controller }) => {
        await controller.prepareWithdraw({});

        expect(addTransactionBatch).toHaveBeenCalledWith(
          expect.objectContaining({
            gasFeeToken: MATIC_CONTRACTS_V2.collateral,
          }),
        );
      });
    });

    it('omits gasFeeToken when account walletType is deposit-wallet', async () => {
      mockPolymarketProvider.prepareWithdraw.mockResolvedValue(
        mockWithdrawResponse,
      );
      mockPolymarketProvider.getAccountState.mockResolvedValue({
        address: '0xDepositWalletAddress' as `0x${string}`,
        isDeployed: true,
        walletType: 'deposit-wallet' as const,
      });
      (addTransactionBatch as jest.Mock).mockResolvedValue({
        batchId: 'batch-deposit',
      });

      await withController(async ({ controller }) => {
        await controller.prepareWithdraw({});

        expect(addTransactionBatch).toHaveBeenCalledWith(
          expect.objectContaining({
            gasFeeToken: undefined,
          }),
        );
      });
    });

    it('update transaction ID when batch ID is returned', async () => {
      const mockBatchId = 'tx-batch-update';

      mockPolymarketProvider.prepareWithdraw.mockResolvedValue(
        mockWithdrawResponse,
      );
      (addTransactionBatch as jest.Mock).mockResolvedValue({
        batchId: mockBatchId,
      });

      await withController(async ({ controller }) => {
        await controller.prepareWithdraw({});

        expect(controller.state.withdrawTransaction?.transactionId).toBe(
          mockBatchId,
        );
      });
    });

    it('does not track withdraw failure when local bookkeeping fails after submission', async () => {
      mockPolymarketProvider.prepareWithdraw.mockResolvedValue(
        mockWithdrawResponse,
      );
      let batchSubmitted = false;
      (addTransactionBatch as jest.Mock).mockImplementation(async () => {
        batchSubmitted = true;
        return {
          batchId: 'batch-withdraw',
        };
      });

      await withController(async ({ controller }) => {
        const updateFailure = installOneTimeUpdateFailure({
          controller,
          errorMessage: 'state update failed after withdraw submission',
          shouldFail: () =>
            batchSubmitted &&
            (analytics.trackEvent as jest.Mock).mock.calls
              .map((call) => call[0])
              .some(
                (arg) =>
                  arg?.properties?.transaction_type ===
                    'mm_predict_transaction_submission' &&
                  arg?.properties?.status === 'succeeded',
              ),
        });

        try {
          (analytics.trackEvent as jest.Mock).mockClear();

          await expect(controller.prepareWithdraw({})).resolves.toEqual({
            success: true,
            response: 'batch-withdraw',
          });

          const submissionEvent = (analytics.trackEvent as jest.Mock).mock.calls
            .map((call) => call[0])
            .find(
              (arg) =>
                arg?.properties?.transaction_type ===
                  'mm_predict_transaction_submission' &&
                arg?.properties?.status === 'succeeded',
            );
          const withdrawFailureEvent = (
            analytics.trackEvent as jest.Mock
          ).mock.calls
            .map((call) => call[0])
            .find(
              (arg) =>
                arg?.properties?.transaction_type === 'mm_predict_withdraw' &&
                arg?.properties?.status === 'failed',
            );

          expect(updateFailure.didFail()).toBe(true);
          expect(submissionEvent).toBeDefined();
          expect(withdrawFailureEvent).toBeUndefined();
        } finally {
          updateFailure.restore();
        }
      });
    });

    it('returns error when addTransactionBatch fails', async () => {
      mockPolymarketProvider.prepareWithdraw.mockResolvedValue(
        mockWithdrawResponse,
      );
      (addTransactionBatch as jest.Mock).mockRejectedValue(
        new Error('Transaction batch submission failed'),
      );

      await withController(async ({ controller }) => {
        await expect(controller.prepareWithdraw({})).rejects.toThrow(
          'Transaction batch submission failed',
        );

        expect(controller.state.lastError).toBe(
          'Transaction batch submission failed',
        );
        const submissionEvent = (analytics.trackEvent as jest.Mock).mock.calls
          .map((call) => call[0])
          .find(
            (arg) =>
              arg?.properties?.transaction_type ===
                'mm_predict_transaction_submission' &&
              arg?.properties?.status === 'failed',
          );
        const withdrawEvent = (analytics.trackEvent as jest.Mock).mock.calls
          .map((call) => call[0])
          .find(
            (arg) =>
              arg?.properties?.transaction_type === 'mm_predict_withdraw' &&
              arg?.properties?.status === 'failed',
          );
        expect(submissionEvent).toBeDefined();
        expect(withdrawEvent).toBeDefined();
      });
    });

    it('store withdraw transaction state before creating batch', async () => {
      mockPolymarketProvider.prepareWithdraw.mockResolvedValue(
        mockWithdrawResponse,
      );
      (addTransactionBatch as jest.Mock).mockResolvedValue({
        batchId: 'batch-123',
      });

      await withController(async ({ controller }) => {
        expect(controller.state.withdrawTransaction).toBeNull();

        await controller.prepareWithdraw({});

        expect(controller.state.withdrawTransaction).toBeDefined();
        expect(controller.state.withdrawTransaction?.status).toBe(
          PredictWithdrawStatus.IDLE,
        );
        expect(controller.state.withdrawTransaction?.chainId).toBe(137);
      });
    });

    it('convert hex chainId to number in state', async () => {
      const customChainId = '0x1' as `0x${string}`;
      mockPolymarketProvider.prepareWithdraw.mockResolvedValue({
        ...mockWithdrawResponse,
        chainId: customChainId,
      });
      (addTransactionBatch as jest.Mock).mockResolvedValue({
        batchId: 'batch-chain',
      });

      await withController(async ({ controller }) => {
        await controller.prepareWithdraw({});

        expect(controller.state.withdrawTransaction?.chainId).toBe(1);
      });
    });

    it('return success when user denies transaction signature', async () => {
      await withController(async ({ controller }) => {
        mockPolymarketProvider.prepareWithdraw.mockRejectedValue(
          new Error('User denied transaction signature'),
        );

        const result = await controller.prepareWithdraw({});

        expect(result.success).toBe(true);
        expect(result.response).toBe('User cancelled transaction');
        const event = (analytics.trackEvent as jest.Mock).mock.calls
          .map((call) => call[0])
          .find(
            (arg) =>
              arg?.properties?.transaction_type === 'mm_predict_withdraw' &&
              arg?.properties?.status === 'cancelled',
          );
        expect(event).toBeDefined();
        expect(addTransactionBatch).not.toHaveBeenCalled();
      });
    });

    it('return success when user denial error is wrapped in message', async () => {
      await withController(async ({ controller }) => {
        (addTransactionBatch as jest.Mock).mockRejectedValue(
          new Error(
            'Transaction failed: User denied transaction signature - action cancelled',
          ),
        );
        mockPolymarketProvider.prepareWithdraw.mockResolvedValue(
          mockWithdrawResponse,
        );

        const result = await controller.prepareWithdraw({});

        expect(result.success).toBe(true);
        expect(result.response).toBe('User cancelled transaction');
        const cancelledEvents = (analytics.trackEvent as jest.Mock).mock.calls
          .map((call) => call[0])
          .filter((arg) => arg?.properties?.status === 'cancelled');
        expect(cancelledEvents).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              properties: expect.objectContaining({
                transaction_type: 'mm_predict_transaction_submission',
              }),
            }),
            expect.objectContaining({
              properties: expect.objectContaining({
                transaction_type: 'mm_predict_withdraw',
              }),
            }),
          ]),
        );
      });
    });

    it('not update state when user cancels transaction', async () => {
      await withController(async ({ controller }) => {
        mockPolymarketProvider.prepareWithdraw.mockRejectedValue(
          new Error('User denied transaction signature'),
        );

        await controller.prepareWithdraw({});

        expect(controller.state.lastError).toBeNull();
        expect(controller.state.withdrawTransaction).toBeNull();
      });
    });
  });

  describe('beforePublish', () => {
    it('delegates to provider deposit-wallet preflight', async () => {
      await withController(async ({ controller }) => {
        const transactionMeta = {
          id: 'tx-before-publish',
          txParams: {
            from: '0x1234567890123456789012345678901234567890',
          },
        } as TransactionMeta;

        const result = await controller.beforePublish({ transactionMeta });

        expect(result).toBe(true);
        expect(
          mockPolymarketProvider.beforePublishDepositWalletDeposit,
        ).toHaveBeenCalledWith({
          transactionMeta,
          getSigner: expect.any(Function),
        });
      });
    });
  });

  describe('publish', () => {
    const claimTransactionMeta = {
      id: 'tx-claim',
      batchId: 'batch-claim',
      txParams: {
        from: MOCK_ADDRESS,
        to: '0xTarget',
        data: '0xdata',
        value: '0x0',
      },
      nestedTransactions: [
        {
          id: 'nested-claim',
          type: TransactionType.predictClaim,
          data: '0xclaim' as `0x${string}`,
        },
      ],
    } as unknown as TransactionMeta;

    it('passes through by default', async () => {
      await withController(async ({ controller }) => {
        const result = await controller.publish({
          transactionMeta: {
            id: 'tx-1',
            txParams: {
              from: MOCK_ADDRESS,
            },
          } as TransactionMeta,
        });

        expect(result).toEqual({ transactionHash: undefined });
        expect(mockPolymarketProvider.publishClaim).not.toHaveBeenCalled();
      });
    });

    it('reports the claimed positions when the claim went out in several batches', async () => {
      mockPolymarketProvider.publishClaim?.mockResolvedValue({
        transactionHash:
          '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
        batchCount: 3,
      });

      await withController(async ({ controller, messenger }) => {
        controller.updateStateForTesting((state) => {
          state.pendingClaims[MOCK_ADDRESS.toUpperCase()] = 'batch-claim';
          state.claimablePositions[MOCK_ADDRESS.toUpperCase()] = [
            createMockPosition({
              claimable: true,
              currentValue: 75,
              status: PredictPositionStatus.WON,
            }),
          ];
        });

        await controller.publish({ transactionMeta: claimTransactionMeta });

        (analytics.trackEvent as jest.Mock).mockClear();
        messenger.publish('TransactionController:transactionStatusUpdated', {
          // The last payout receipt does not account for earlier batches.
          transactionMeta: {
            ...claimTransactionMeta,
            status: TransactionStatus.confirmed,
            txReceipt: { logs: [] },
          },
        });

        const event = (analytics.trackEvent as jest.Mock).mock.calls
          .map((call) => call[0])
          .find((arg) => arg?.properties?.status === 'succeeded');

        expect(event.sensitiveProperties.amount_usd).toBe(75);
      });
    });

    describe('settled loser cleanup after confirmation', () => {
      const winner = createMockPosition({
        id: 'winner',
        status: PredictPositionStatus.WON,
        currentValue: 75,
      });
      const sweptLoser = createMockPosition({
        id: 'swept',
        status: PredictPositionStatus.LOST,
        currentValue: 0,
      });
      const skippedLoser = { ...sweptLoser, id: 'skipped' };
      const losers = [sweptLoser, skippedLoser];
      const address = MOCK_ADDRESS.toUpperCase();
      const nextClaimTransactionMeta: TransactionMeta = {
        ...claimTransactionMeta,
        id: 'tx-next-claim',
        batchId: '0xbatchnextclaim',
      };

      async function prepareClaim(
        controller: PredictController,
        positions: PredictPosition[] = [winner, ...losers],
        batchId = claimTransactionMeta.batchId,
      ): Promise<void> {
        mockPolymarketProvider.prepareClaim.mockResolvedValue({
          chainId: 137,
          transactions: [{ params: { to: '0x1', data: '0x' } }],
          positions: [winner],
        });
        (addTransactionBatch as jest.Mock).mockResolvedValue({ batchId });
        controller.updateStateForTesting((state) => {
          state.claimablePositions[address] = positions;
        });
        await controller.claimWithConfirmation();
      }

      it('publishes and confirms the payout before the sweep resolves, then removes only swept IDs', async () => {
        const transactionHash = `0x${'bb'.repeat(32)}` as const;
        mockPolymarketProvider.publishClaim?.mockResolvedValue({
          transactionHash,
          batchCount: 2,
        });
        mockPolymarketProvider.confirmClaim = jest.fn();
        mockPolymarketProvider.getPositions
          .mockResolvedValueOnce(losers)
          .mockResolvedValueOnce([skippedLoser]);
        let finishSweep: (ids: string[]) => void = () => undefined;
        mockPolymarketProvider.sweepClaimLosers.mockReturnValue(
          new Promise((resolve) => {
            finishSweep = resolve;
          }),
        );

        await withController(async ({ controller, messenger }) => {
          await prepareClaim(controller);
          expect(controller.state.claimablePositions[address]).toEqual([
            winner,
          ]);
          const result = await controller.publish({
            transactionMeta: claimTransactionMeta,
          });
          expect(result).toEqual({ transactionHash });
          expect(mockPolymarketProvider.publishClaim).toHaveBeenCalledWith(
            expect.objectContaining({ positions: [winner] }),
          );
          expect(
            mockPolymarketProvider.sweepClaimLosers,
          ).not.toHaveBeenCalled();

          messenger.publish('TransactionController:transactionStatusUpdated', {
            transactionMeta: {
              ...claimTransactionMeta,
              status: TransactionStatus.confirmed,
            },
          });

          expect(mockPolymarketProvider.confirmClaim).toHaveBeenCalledWith(
            expect.objectContaining({ positions: [winner] }),
          );
          expect(mockPolymarketProvider.sweepClaimLosers).toHaveBeenCalledWith({
            positions: losers,
            signer: expect.objectContaining({ address: MOCK_ADDRESS }),
          });
          expect(controller.state.pendingClaims[MOCK_ADDRESS]).toBeUndefined();
          expect(analytics.trackEvent).toHaveBeenCalledWith(
            expect.objectContaining({
              properties: expect.objectContaining({ status: 'succeeded' }),
              sensitiveProperties: expect.objectContaining({ amount_usd: 75 }),
            }),
          );
          await new Promise((resolve) => setImmediate(resolve));
          expect(controller.state.claimablePositions[address]).toEqual(losers);

          finishSweep([sweptLoser.id]);
          await Promise.resolve();

          expect(controller.state.claimablePositions[address]).toEqual([
            skippedLoser,
          ]);
          expect(mockPolymarketProvider.getPositions).toHaveBeenCalledTimes(2);
        });
      });

      it('leaves the confirmed claim and refreshed positions alone when the sweep rejects', async () => {
        mockPolymarketProvider.getPositions.mockResolvedValue(losers);
        mockPolymarketProvider.sweepClaimLosers.mockRejectedValue(
          new Error('Sweep failed'),
        );

        await withController(async ({ controller, messenger }) => {
          await prepareClaim(controller);
          messenger.publish('TransactionController:transactionStatusUpdated', {
            transactionMeta: {
              ...claimTransactionMeta,
              status: TransactionStatus.confirmed,
            },
          });
          await new Promise((resolve) => setImmediate(resolve));

          expect(mockPolymarketProvider.sweepClaimLosers).toHaveBeenCalledTimes(
            1,
          );
          expect(controller.state.pendingClaims[MOCK_ADDRESS]).toBeUndefined();
          expect(controller.state.claimablePositions[address]).toEqual(losers);
          expect(mockPolymarketProvider.getPositions).toHaveBeenCalledTimes(1);
        });
      });

      it('queues losers from a claim that confirms during a sweep, deduped and minus swept IDs', async () => {
        let finishSweep: (ids: string[]) => void = () => undefined;
        mockPolymarketProvider.sweepClaimLosers.mockReturnValueOnce(
          new Promise((resolve) => {
            finishSweep = resolve;
          }),
        );

        await withController(async ({ controller, messenger }) => {
          await prepareClaim(controller);
          messenger.publish('TransactionController:transactionStatusUpdated', {
            transactionMeta: {
              ...claimTransactionMeta,
              status: TransactionStatus.confirmed,
            },
          });
          await new Promise((resolve) => setImmediate(resolve));

          await prepareClaim(
            controller,
            [winner, ...losers, sweptLoser, skippedLoser],
            nextClaimTransactionMeta.batchId,
          );
          messenger.publish('TransactionController:transactionStatusUpdated', {
            transactionMeta: {
              ...nextClaimTransactionMeta,
              status: TransactionStatus.confirmed,
            },
          });

          expect(mockPolymarketProvider.sweepClaimLosers).toHaveBeenCalledTimes(
            1,
          );
          expect(controller.state.pendingClaims[MOCK_ADDRESS]).toBeUndefined();
          finishSweep([sweptLoser.id]);
          await new Promise((resolve) => setImmediate(resolve));

          expect(mockPolymarketProvider.sweepClaimLosers).toHaveBeenCalledTimes(
            2,
          );
          expect(
            mockPolymarketProvider.sweepClaimLosers,
          ).toHaveBeenLastCalledWith({
            positions: [skippedLoser],
            signer: expect.objectContaining({ address: MOCK_ADDRESS }),
          });
        });
      });

      it.each([TransactionStatus.failed, TransactionStatus.rejected])(
        'does not sweep old losers after a claim is %s and the next claim has no losers',
        async (status) => {
          mockPolymarketProvider.getPositions.mockResolvedValue([winner]);

          await withController(async ({ controller, messenger }) => {
            await prepareClaim(controller);
            messenger.publish(
              'TransactionController:transactionStatusUpdated',
              {
                transactionMeta: { ...claimTransactionMeta, status },
              },
            );
            await new Promise((resolve) => setImmediate(resolve));

            await prepareClaim(
              controller,
              [winner],
              nextClaimTransactionMeta.batchId,
            );
            expect(controller.state.pendingClaims[MOCK_ADDRESS]).toBe(
              nextClaimTransactionMeta.batchId,
            );
            messenger.publish(
              'TransactionController:transactionStatusUpdated',
              {
                transactionMeta: {
                  ...nextClaimTransactionMeta,
                  status: TransactionStatus.confirmed,
                },
              },
            );

            expect(
              mockPolymarketProvider.sweepClaimLosers,
            ).not.toHaveBeenCalled();
          });
        },
      );
    });

    it('delegates pending claims to provider.publishClaim', async () => {
      mockPolymarketProvider.publishClaim?.mockResolvedValue({
        transactionHash:
          '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      });

      await withController(async ({ controller }) => {
        const claimablePositions = [createMockPosition({ claimable: true })];
        controller.updateStateForTesting((state) => {
          state.pendingClaims[MOCK_ADDRESS.toUpperCase()] = 'batch-claim';
          state.claimablePositions[MOCK_ADDRESS.toUpperCase()] =
            claimablePositions;
        });

        const result = await controller.publish({
          transactionMeta: claimTransactionMeta,
        });

        expect(result).toEqual({
          transactionHash:
            '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
        });
        expect(mockPolymarketProvider.publishClaim).toHaveBeenCalledWith({
          transactionMeta: claimTransactionMeta,
          signer: expect.objectContaining({ address: MOCK_ADDRESS }),
          positions: claimablePositions,
        });
        expect(
          (mockPolymarketProvider.publishClaim as jest.Mock).mock.calls[0][0]
            .positions,
        ).not.toBe(claimablePositions);
      });
    });

    it('throws on pending claim batch mismatch', async () => {
      await withController(async ({ controller }) => {
        controller.updateStateForTesting((state) => {
          state.pendingClaims[MOCK_ADDRESS] = 'different-batch';
          state.claimablePositions[MOCK_ADDRESS] = [
            createMockPosition({ claimable: true }),
          ];
        });

        await expect(
          controller.publish({ transactionMeta: claimTransactionMeta }),
        ).rejects.toThrow(
          'Pending claim batch does not match transaction batch',
        );
      });
    });
  });

  describe('beforeSign', () => {
    const ERC20_TRANSFER_CALL_DATA =
      '0xa9059cbb00000000000000000000000012345678901234567890123456789012345678900000000000000000000000000000000000000000000000000000000000011170' as const;

    const mockTransactionMeta = {
      id: 'tx-1',
      txParams: {
        from: '0x1234567890123456789012345678901234567890',
        to: '0xTarget',
        data: '0xdata',
        value: '0x0',
      },
      nestedTransactions: [
        {
          id: 'nested-1',
          type: 'predictWithdraw' as const,
          data: ERC20_TRANSFER_CALL_DATA,
        },
      ],
    };

    beforeEach(() => {
      mockPolymarketProvider.signWithdraw = jest.fn();
    });

    it('return undefined when no withdraw transaction in state', async () => {
      await withController(async ({ controller }) => {
        const result = await controller.beforeSign({
          transactionMeta: mockTransactionMeta as any,
        });

        expect(result).toBeUndefined();
      });
    });

    it('return undefined when transaction is not a withdraw transaction', async () => {
      await withController(async ({ controller }) => {
        controller.updateStateForTesting((state) => {
          state.withdrawTransaction = {
            chainId: 137,
            status: PredictWithdrawStatus.IDLE,
            providerId: POLYMARKET_PROVIDER_ID,
            predictAddress: '0xPredict' as `0x${string}`,
            transactionId: 'tx-1',
            amount: 0,
          };
        });

        const nonWithdrawTx = {
          ...mockTransactionMeta,
          nestedTransactions: [
            {
              id: 'nested-1',
              type: 'otherType' as const,
              data: '0xdata' as `0x${string}`,
            },
          ],
        };

        const result = await controller.beforeSign({
          transactionMeta: nonWithdrawTx as any,
        });

        expect(result).toBeUndefined();
      });
    });

    it('return undefined when transaction does not match active withdraw transaction id', async () => {
      await withController(async ({ controller }) => {
        controller.updateStateForTesting((state) => {
          state.withdrawTransaction = {
            chainId: 137,
            status: PredictWithdrawStatus.IDLE,
            providerId: POLYMARKET_PROVIDER_ID,
            predictAddress: '0xPredict' as `0x${string}`,
            transactionId: 'tx-1',
            amount: 0,
          };
        });

        const result = await controller.beforeSign({
          transactionMeta: {
            ...mockTransactionMeta,
            id: 'tx-2',
          } as any,
        });

        expect(result).toBeUndefined();
        expect(mockPolymarketProvider.signWithdraw).not.toHaveBeenCalled();
      });
    });

    it('return undefined when predict withdraw calldata is already signed safe execution data', async () => {
      await withController(async ({ controller }) => {
        controller.updateStateForTesting((state) => {
          state.withdrawTransaction = {
            chainId: 137,
            status: PredictWithdrawStatus.IDLE,
            providerId: POLYMARKET_PROVIDER_ID,
            predictAddress: '0xPredict' as `0x${string}`,
            transactionId: 'tx-1',
            amount: 0,
          };
        });

        const result = await controller.beforeSign({
          transactionMeta: {
            ...mockTransactionMeta,
            nestedTransactions: [
              {
                id: 'nested-1',
                type: 'predictWithdraw' as const,
                data: '0x6a76120200000000' as `0x${string}`,
              },
            ],
          } as any,
        });

        expect(result).toBeUndefined();
        expect(mockPolymarketProvider.signWithdraw).not.toHaveBeenCalled();
        expect(mockInvalidateQueries).not.toHaveBeenCalled();
      });
    });

    it('return undefined when provider does not support signWithdraw', async () => {
      await withController(async ({ controller }) => {
        controller.updateStateForTesting((state) => {
          state.withdrawTransaction = {
            chainId: 137,
            status: PredictWithdrawStatus.IDLE,
            providerId: POLYMARKET_PROVIDER_ID,
            predictAddress: '0xPredict' as `0x${string}`,
            transactionId: 'tx-1',
            amount: 0,
          };
        });

        delete (mockPolymarketProvider as any).signWithdraw;

        const result = await controller.beforeSign({
          transactionMeta: mockTransactionMeta as any,
        });

        expect(result).toBeUndefined();
      });
    });

    it('call prepareWithdrawConfirmation with correct parameters', async () => {
      mockPolymarketProvider.signWithdraw?.mockResolvedValue({
        callData: '0xnewdata' as `0x${string}`,
        amount: 100,
        walletType: 'safe',
      });

      await withController(async ({ controller }) => {
        controller.updateStateForTesting((state) => {
          state.withdrawTransaction = {
            chainId: 137,
            status: PredictWithdrawStatus.IDLE,
            providerId: POLYMARKET_PROVIDER_ID,
            predictAddress: '0xPredict' as `0x${string}`,
            transactionId: 'tx-1',
            amount: 0,
          };
        });

        await controller.beforeSign({
          transactionMeta: mockTransactionMeta as any,
        });

        expect(mockPolymarketProvider.signWithdraw).toHaveBeenCalledWith({
          callData: ERC20_TRANSFER_CALL_DATA,
          signer: expect.objectContaining({
            address: '0x1234567890123456789012345678901234567890',
            signTypedMessage: expect.any(Function),
            signPersonalMessage: expect.any(Function),
          }),
        });
      });
    });

    it('update withdraw transaction amount and status', async () => {
      mockPolymarketProvider.signWithdraw?.mockResolvedValue({
        callData: '0xnewdata' as `0x${string}`,
        amount: 250.5,
        walletType: 'safe',
      });

      await withController(async ({ controller }) => {
        controller.updateStateForTesting((state) => {
          state.withdrawTransaction = {
            chainId: 137,
            status: PredictWithdrawStatus.IDLE,
            providerId: POLYMARKET_PROVIDER_ID,
            predictAddress: '0xPredict' as `0x${string}`,
            transactionId: 'tx-1',
            amount: 0,
          };
        });

        await controller.beforeSign({
          transactionMeta: mockTransactionMeta as any,
        });

        expect(controller.state.withdrawTransaction?.amount).toBe(250.5);
        expect(controller.state.withdrawTransaction?.status).toBe(
          PredictWithdrawStatus.PENDING,
        );
      });
    });

    it('return updateTransaction function that modifies transaction data', async () => {
      mockPolymarketProvider.signWithdraw?.mockResolvedValue({
        callData: '0xmodifieddata' as `0x${string}`,
        amount: 100,
        walletType: 'safe',
      });

      await withController(async ({ controller }) => {
        controller.updateStateForTesting((state) => {
          state.withdrawTransaction = {
            chainId: 137,
            status: PredictWithdrawStatus.IDLE,
            providerId: POLYMARKET_PROVIDER_ID,
            predictAddress: '0xPredictAddress' as `0x${string}`,
            transactionId: 'tx-1',
            amount: 0,
          };
        });

        const result = await controller.beforeSign({
          transactionMeta: mockTransactionMeta as any,
        });

        expect(result).toBeDefined();
        expect(result?.updateTransaction).toBeDefined();

        const testTransaction: {
          txParams: {
            from: string;
            to: string;
            data: string;
            gas?: string;
            gasLimit?: string;
          };
          assetsFiatValues?: {
            receiving?: string;
            sending?: string;
          };
        } = {
          txParams: {
            from: '0xFrom',
            to: '0xOldTarget',
            data: '0xolddata',
            gas: '0x1111',
            gasLimit: '0x1111',
          },
        };

        result?.updateTransaction?.(testTransaction as any);

        expect(testTransaction.txParams.data).toBe('0xmodifieddata');
        expect(testTransaction.txParams.to).toBe('0xPredictAddress');
        expect(testTransaction.txParams.gas).toBe('0x5208');
        expect(testTransaction.txParams.gasLimit).toBe('0x5208');
        expect(testTransaction.assetsFiatValues).toEqual({
          receiving: '100',
        });
      });
    });

    it('leaves deposit-wallet transaction data unchanged for external signing', async () => {
      const estimateGas = jest.fn().mockResolvedValue({
        gas: '0x5208',
        simulationFails: undefined,
      });
      mockPolymarketProvider.signWithdraw?.mockResolvedValue({
        callData: ERC20_TRANSFER_CALL_DATA,
        amount: 0.07,
        walletType: 'deposit-wallet',
      });
      mockPolymarketProvider.getAccountState.mockResolvedValue({
        address: '0x2222222222222222222222222222222222222222' as `0x${string}`,
        isDeployed: true,
        walletType: 'deposit-wallet',
      });

      await withController(
        async ({ controller }) => {
          controller.updateStateForTesting((state) => {
            state.withdrawTransaction = {
              chainId: 137,
              status: PredictWithdrawStatus.IDLE,
              providerId: POLYMARKET_PROVIDER_ID,
              predictAddress:
                '0x2222222222222222222222222222222222222222' as `0x${string}`,
              transactionId: 'tx-1',
              amount: 0,
            };
          });
          const transaction = {
            ...mockTransactionMeta,
            txParams: { ...mockTransactionMeta.txParams },
          } as unknown as TransactionMeta;

          const result = await controller.beforeSign({
            transactionMeta: transaction,
          });
          result?.updateTransaction?.(transaction);

          expect(transaction.txParams).toEqual(mockTransactionMeta.txParams);
          expect(transaction.assetsFiatValues).toEqual({ receiving: '0.07' });
          expect(controller.state.withdrawTransaction).toEqual(
            expect.objectContaining({
              amount: 0.07,
              status: PredictWithdrawStatus.PENDING,
            }),
          );
          expect(mockInvalidateQueries).not.toHaveBeenCalled();
          expect(estimateGas).not.toHaveBeenCalled();
        },
        { mocks: { estimateGas } },
      );
    });

    it('throw error when prepareWithdrawConfirmation fails', async () => {
      mockPolymarketProvider.signWithdraw?.mockRejectedValue(
        new Error('Confirmation preparation failed'),
      );

      await withController(async ({ controller }) => {
        controller.updateStateForTesting((state) => {
          state.withdrawTransaction = {
            chainId: 137,
            status: PredictWithdrawStatus.IDLE,
            providerId: POLYMARKET_PROVIDER_ID,
            predictAddress: '0xPredict' as `0x${string}`,
            transactionId: 'tx-1',
            amount: 0,
          };
        });

        await expect(
          controller.beforeSign({
            transactionMeta: mockTransactionMeta as any,
          }),
        ).rejects.toThrow('Confirmation preparation failed');
      });
    });

    it('fails the withdraw before signing when gas estimation fails', async () => {
      mockPolymarketProvider.signWithdraw?.mockResolvedValue({
        callData: '0xnewdata' as `0x${string}`,
        amount: 100,
        walletType: 'safe',
      });

      await withController(
        async ({ controller }) => {
          controller.updateStateForTesting((state) => {
            state.withdrawTransaction = {
              chainId: 137,
              status: PredictWithdrawStatus.IDLE,
              providerId: POLYMARKET_PROVIDER_ID,
              predictAddress: '0xPredict' as `0x${string}`,
              transactionId: 'tx-1',
              amount: 0,
            };
          });
          await expect(
            controller.beforeSign({
              transactionMeta: mockTransactionMeta as any,
            }),
          ).rejects.toThrow('Gas estimation failed');
          expect(controller.state.withdrawTransaction?.status).toBe(
            PredictWithdrawStatus.ERROR,
          );
        },
        {
          mocks: {
            estimateGas: jest
              .fn()
              .mockRejectedValue(new Error('Gas estimation failed')),
          },
        },
      );
    });

    it('return undefined when nestedTransactions is undefined', async () => {
      await withController(async ({ controller }) => {
        controller.updateStateForTesting((state) => {
          state.withdrawTransaction = {
            chainId: 137,
            status: PredictWithdrawStatus.IDLE,
            providerId: POLYMARKET_PROVIDER_ID,
            predictAddress: '0xPredict' as `0x${string}`,
            transactionId: 'tx-1',
            amount: 0,
          };
        });

        const txWithoutNested = {
          ...mockTransactionMeta,
          nestedTransactions: undefined,
        };

        const result = await controller.beforeSign({
          transactionMeta: txWithoutNested as any,
        });

        expect(result).toBeUndefined();
      });
    });

    it('return undefined when nestedTransactions is empty array', async () => {
      await withController(async ({ controller }) => {
        controller.updateStateForTesting((state) => {
          state.withdrawTransaction = {
            chainId: 137,
            status: PredictWithdrawStatus.IDLE,
            providerId: POLYMARKET_PROVIDER_ID,
            predictAddress: '0xPredict' as `0x${string}`,
            transactionId: 'tx-1',
            amount: 0,
          };
        });

        const txWithEmptyNested = {
          ...mockTransactionMeta,
          nestedTransactions: [],
        };

        const result = await controller.beforeSign({
          transactionMeta: txWithEmptyNested as any,
        });

        expect(result).toBeUndefined();
      });
    });

    it('delegates pending claim beforeSign even when no withdraw state exists', async () => {
      const updateTransaction = jest.fn();
      mockPolymarketProvider.beforeSignClaim?.mockResolvedValue({
        updateTransaction,
      });

      await withController(async ({ controller }) => {
        const claimablePositions = [createMockPosition({ claimable: true })];
        controller.updateStateForTesting((state) => {
          state.pendingClaims[MOCK_ADDRESS] = 'batch-claim';
          state.claimablePositions[MOCK_ADDRESS] = claimablePositions;
        });

        const transactionMeta = {
          ...mockTransactionMeta,
          batchId: 'batch-claim',
          nestedTransactions: [
            {
              id: 'nested-claim',
              type: TransactionType.predictClaim,
              data: '0xclaim' as `0x${string}`,
            },
          ],
        } as unknown as TransactionMeta;

        const result = await controller.beforeSign({ transactionMeta });

        expect(result).toEqual({ updateTransaction });
        expect(mockPolymarketProvider.beforeSignClaim).toHaveBeenCalledWith({
          transactionMeta,
          signer: expect.objectContaining({ address: MOCK_ADDRESS }),
          positions: claimablePositions,
        });
        expect(
          (mockPolymarketProvider.beforeSignClaim as jest.Mock).mock.calls[0][0]
            .positions,
        ).not.toBe(claimablePositions);
      });
    });

    it('throws when pending claim has no claimable positions', async () => {
      await withController(async ({ controller }) => {
        controller.updateStateForTesting((state) => {
          state.pendingClaims[MOCK_ADDRESS] = 'batch-claim';
          state.claimablePositions[MOCK_ADDRESS] = [];
        });

        await expect(
          controller.beforeSign({
            transactionMeta: {
              ...mockTransactionMeta,
              batchId: 'batch-claim',
              nestedTransactions: [
                {
                  type: TransactionType.predictClaim,
                  data: '0xclaim' as `0x${string}`,
                },
              ],
            } as unknown as TransactionMeta,
          }),
        ).rejects.toThrow('No claimable positions found for pending claim');
      });
    });
  });

  describe('clearWithdrawTransaction', () => {
    it('clear withdraw transaction from state', () => {
      withController(({ controller }) => {
        controller.updateStateForTesting((state) => {
          state.withdrawTransaction = {
            chainId: 137,
            status: PredictWithdrawStatus.IDLE,
            providerId: POLYMARKET_PROVIDER_ID,
            predictAddress: '0xPredict' as `0x${string}`,
            transactionId: 'tx-123',
            amount: 100,
          };
        });

        expect(controller.state.withdrawTransaction).toEqual({
          chainId: 137,
          status: PredictWithdrawStatus.IDLE,
          providerId: POLYMARKET_PROVIDER_ID,
          predictAddress: '0xPredict',
          transactionId: 'tx-123',
          amount: 100,
        });

        controller.clearWithdrawTransaction();

        expect(controller.state.withdrawTransaction).toBeNull();
      });
    });

    it('handle clearing when withdraw transaction is already null', () => {
      withController(({ controller }) => {
        controller.updateStateForTesting((state) => {
          state.withdrawTransaction = null;
        });

        expect(() => controller.clearWithdrawTransaction()).not.toThrow();

        expect(controller.state.withdrawTransaction).toBeNull();
      });
    });

    it('clear withdraw transaction with pending status', () => {
      withController(({ controller }) => {
        controller.updateStateForTesting((state) => {
          state.withdrawTransaction = {
            chainId: 137,
            status: PredictWithdrawStatus.PENDING,
            providerId: POLYMARKET_PROVIDER_ID,
            predictAddress: '0xPredict' as `0x${string}`,
            transactionId: 'tx-456',
            amount: 500,
          };
        });

        controller.clearWithdrawTransaction();

        expect(controller.state.withdrawTransaction).toBeNull();
      });
    });

    it('clear withdraw transaction does not affect other state properties', () => {
      withController(({ controller }) => {
        controller.updateStateForTesting((state) => {
          state.withdrawTransaction = {
            chainId: 137,
            status: PredictWithdrawStatus.IDLE,
            providerId: POLYMARKET_PROVIDER_ID,
            predictAddress: '0xPredict' as `0x${string}`,
            transactionId: 'tx-789',
            amount: 200,
          };
          state.eligibility = {
            status: 'eligible',
            country: 'PT',
            eligible: true,
          };
          state.lastError = 'Some error';
        });

        const originalEligibility = controller.state.eligibility;
        const originalLastError = controller.state.lastError;

        controller.clearWithdrawTransaction();

        expect(controller.state.withdrawTransaction).toBeNull();
        expect(controller.state.eligibility).toEqual(originalEligibility);
        expect(controller.state.lastError).toBe(originalLastError);
      });
    });
  });

  describe('confirmClaim', () => {
    beforeEach(() => {
      jest.clearAllMocks();
    });

    it('clears the whole claimable positions list after confirmation', async () => {
      // Arrange
      await withController(async ({ controller }) => {
        const testAddress = '0x1234567890123456789012345678901234567890';
        const loser = createMockPosition({
          id: 'loser',
          status: PredictPositionStatus.LOST,
          currentValue: 0,
        });
        const mockPositions = [
          createMockPosition({
            id: 'position-1',
            status: PredictPositionStatus.WON,
            currentValue: 100,
            cashPnl: 50,
          }),
          createMockPosition({
            id: 'position-2',
            status: PredictPositionStatus.WON,
            currentValue: 200,
            cashPnl: 100,
          }),
          loser,
        ];

        // Set up state with claimable positions
        controller.updateStateForTesting((state) => {
          state.claimablePositions[testAddress] = mockPositions;
        });

        mockPolymarketProvider.confirmClaim = jest.fn();

        // Act
        controller.confirmClaim({ address: testAddress });

        // Assert
        expect(controller.state.claimablePositions[testAddress]).toEqual([]);
      });
    });

    it('calls provider confirmClaim with correct positions', async () => {
      // Arrange
      await withController(async ({ controller }) => {
        const testAddress = '0x1234567890123456789012345678901234567890';
        const mockPositions = [
          createMockPosition({
            id: 'position-1',
            status: PredictPositionStatus.WON,
            currentValue: 100,
            cashPnl: 50,
          }),
        ];

        controller.updateStateForTesting((state) => {
          state.claimablePositions[testAddress] = mockPositions;
        });

        mockPolymarketProvider.confirmClaim = jest.fn();

        // Act
        controller.confirmClaim({ address: testAddress });

        // Assert
        expect(mockPolymarketProvider.confirmClaim).toHaveBeenCalledWith({
          positions: mockPositions,
          signer: expect.objectContaining({
            address: testAddress,
          }),
        });
      });
    });

    it('returns early when no claimable positions exist', async () => {
      // Arrange
      await withController(async ({ controller }) => {
        const testAddress = '0x1234567890123456789012345678901234567890';

        controller.updateStateForTesting((state) => {
          state.claimablePositions[testAddress] = [];
        });

        mockPolymarketProvider.confirmClaim = jest.fn();

        // Act
        controller.confirmClaim({ address: testAddress });

        // Assert
        expect(mockPolymarketProvider.confirmClaim).not.toHaveBeenCalled();
      });
    });

    it('returns early when claimable positions undefined for address', async () => {
      // Arrange
      await withController(async ({ controller }) => {
        controller.updateStateForTesting((state) => {
          state.claimablePositions = {};
        });

        mockPolymarketProvider.confirmClaim = jest.fn();

        // Act
        controller.confirmClaim({
          address: '0x1234567890123456789012345678901234567890',
        });

        // Assert
        expect(mockPolymarketProvider.confirmClaim).not.toHaveBeenCalled();
      });
    });

    it('handles provider without confirmClaim method', async () => {
      // Arrange
      await withController(async ({ controller }) => {
        const testAddress = '0x1234567890123456789012345678901234567890';
        const mockPositions = [
          createMockPosition({
            id: 'position-1',
            status: PredictPositionStatus.WON,
            currentValue: 100,
            cashPnl: 50,
          }),
        ];

        controller.updateStateForTesting((state) => {
          state.claimablePositions[testAddress] = mockPositions;
        });

        // Remove confirmClaim method from provider
        delete (mockPolymarketProvider as { confirmClaim?: unknown })
          .confirmClaim;

        // Act
        controller.confirmClaim({ address: testAddress });

        // Assert - should not throw, state should still be cleared
        expect(controller.state.claimablePositions[testAddress]).toEqual([]);
      });
    });
  });

  describe('getPositions', () => {
    beforeEach(() => {
      jest.clearAllMocks();
    });

    it('defaults to polymarket provider when no providerId specified', async () => {
      // Arrange
      await withController(async ({ controller }) => {
        const mockPositions = [
          {
            id: 'position-1',
            marketId: 'market-1',
            status: PredictPositionStatus.OPEN,
            currentValue: 100,
            cashPnl: 0,
          },
        ];

        mockPolymarketProvider.getPositions = jest
          .fn()
          .mockResolvedValue(mockPositions);

        // Act
        const result = await controller.getPositions({
          address: '0x1234567890123456789012345678901234567890',
        });

        // Assert
        expect(result).toEqual(mockPositions);
        expect(mockPolymarketProvider.getPositions).toHaveBeenCalled();
      });
    });

    it('stores claimable positions keyed by address', async () => {
      // Arrange
      await withController(async ({ controller }) => {
        const testAddress = '0x1234567890123456789012345678901234567890';
        const mockClaimablePositions = [
          createMockPosition({
            id: 'position-1',
            status: PredictPositionStatus.WON,
            currentValue: 100,
            cashPnl: 50,
          }),
          createMockPosition({
            id: 'position-2',
            status: PredictPositionStatus.WON,
            currentValue: 200,
            cashPnl: 100,
          }),
        ];

        mockPolymarketProvider.getPositions = jest
          .fn()
          .mockResolvedValue(mockClaimablePositions);

        // Act
        await controller.getPositions({
          address: testAddress,
          claimable: true,
        });

        // Assert
        expect(controller.state.claimablePositions[testAddress]).toHaveLength(
          2,
        );
        expect(controller.state.claimablePositions[testAddress]).toEqual(
          mockClaimablePositions,
        );
      });
    });

    it('rejects getPositions after the portfolio deadline', async () => {
      jest.useFakeTimers();
      mockPolymarketProvider.getPositions.mockImplementation(
        () => new Promise<PredictPosition[]>(() => undefined),
      );

      try {
        const request = withController(({ controller }) =>
          controller.getPositions({ address: MOCK_ADDRESS }),
        );
        const settledRequest = request.catch((error: unknown) => error);

        await jest.advanceTimersByTimeAsync(
          PREDICT_PORTFOLIO_REQUEST_TIMEOUT_MS,
        );

        const error = await settledRequest;
        expect(error).toMatchObject({
          message: `Predict positions request timed out after ${PREDICT_PORTFOLIO_REQUEST_TIMEOUT_MS}ms`,
        });
      } finally {
        jest.useRealTimers();
      }
    });
  });

  describe('invalidateQueryCache', () => {
    beforeEach(() => {
      jest.useFakeTimers();
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it('calls NetworkController.findNetworkClientIdByChainId with hex chain ID', async () => {
      const mockFindNetworkClientIdByChainId = jest
        .fn()
        .mockReturnValue('polygon-mainnet');
      await withController(
        async ({ controller }) => {
          // Arrange
          const chainId = 137;

          // Act
          // eslint-disable-next-line dot-notation
          await controller['invalidateQueryCache'](chainId);

          // Assert
          expect(mockFindNetworkClientIdByChainId).toHaveBeenCalledWith('0x89');
        },
        {
          mocks: {
            findNetworkClientIdByChainId: mockFindNetworkClientIdByChainId,
          },
        },
      );
    });

    it('calls NetworkController.getNetworkClientById with network client ID', async () => {
      const mockGetNetworkClientById = jest
        .fn()
        .mockReturnValue(DEFAULT_NETWORK_CLIENT);
      await withController(
        async ({ controller }) => {
          // Arrange
          const chainId = 137;

          // Act
          // eslint-disable-next-line dot-notation
          await controller['invalidateQueryCache'](chainId);

          // Assert
          expect(mockGetNetworkClientById).toHaveBeenCalledWith(
            'polygon-mainnet',
          );
        },
        {
          mocks: {
            findNetworkClientIdByChainId: jest
              .fn()
              .mockReturnValue('polygon-mainnet'),
            getNetworkClientById: mockGetNetworkClientById,
          },
        },
      );
    });

    it('calls blockTracker.checkForLatestBlock to invalidate cache', async () => {
      const mockCheckForLatestBlock = jest.fn().mockResolvedValue(undefined);
      const mockGetNetworkClientById = jest.fn().mockReturnValue({
        blockTracker: {
          checkForLatestBlock: mockCheckForLatestBlock,
        },
      });

      await withController(
        async ({ controller }) => {
          // Arrange
          const chainId = 137;

          // Act
          // eslint-disable-next-line dot-notation
          await controller['invalidateQueryCache'](chainId);

          // Assert
          expect(mockCheckForLatestBlock).toHaveBeenCalledWith();
        },
        {
          mocks: {
            findNetworkClientIdByChainId: jest
              .fn()
              .mockReturnValue('polygon-mainnet'),
            getNetworkClientById: mockGetNetworkClientById,
          },
        },
      );
    });

    it('logs error when blockTracker.checkForLatestBlock fails', async () => {
      const mockError = new Error('Block tracker error');
      const mockCheckForLatestBlock = jest.fn().mockRejectedValue(mockError);
      const mockGetNetworkClientById = jest.fn().mockReturnValue({
        blockTracker: {
          checkForLatestBlock: mockCheckForLatestBlock,
        },
      });

      await withController(
        async ({ controller }) => {
          // Arrange
          const chainId = 137;

          // Act
          // eslint-disable-next-line dot-notation
          await controller['invalidateQueryCache'](chainId);

          // Assert
          expect(DevLogger.log).toHaveBeenCalledWith(
            'PredictController: Error invalidating query cache',
            expect.objectContaining({
              error: 'Block tracker error',
              timestamp: expect.any(String),
            }),
          );
        },
        {
          mocks: {
            findNetworkClientIdByChainId: jest
              .fn()
              .mockReturnValue('polygon-mainnet'),
            getNetworkClientById: mockGetNetworkClientById,
          },
        },
      );
    });

    it('continues execution when invalidation fails', async () => {
      const mockError = new Error('Block tracker error');
      const mockCheckForLatestBlock = jest.fn().mockRejectedValue(mockError);
      const mockGetNetworkClientById = jest.fn().mockReturnValue({
        blockTracker: {
          checkForLatestBlock: mockCheckForLatestBlock,
        },
      });

      await withController(
        async ({ controller }) => {
          // Arrange
          const chainId = 137;

          // Act & Assert - should not throw
          await expect(
            // eslint-disable-next-line dot-notation
            controller['invalidateQueryCache'](chainId),
          ).resolves.not.toThrow();
        },
        {
          mocks: {
            findNetworkClientIdByChainId: jest
              .fn()
              .mockReturnValue('polygon-mainnet'),
            getNetworkClientById: mockGetNetworkClientById,
          },
        },
      );
    });

    it('logs a block tracker deadline during cache invalidation', async () => {
      const mockCheckForLatestBlock = jest.fn(
        () => new Promise<void>(() => undefined),
      );
      const mockGetNetworkClientById = jest.fn().mockReturnValue({
        blockTracker: {
          checkForLatestBlock: mockCheckForLatestBlock,
        },
      });

      const invalidation = withController(
        ({ controller }) =>
          // eslint-disable-next-line dot-notation
          controller['invalidateQueryCache'](137),
        {
          mocks: {
            findNetworkClientIdByChainId: jest
              .fn()
              .mockReturnValue('polygon-mainnet'),
            getNetworkClientById: mockGetNetworkClientById,
          },
        },
      );

      jest.advanceTimersByTime(PREDICT_BLOCK_TRACKER_TIMEOUT_MS);

      await expect(invalidation).resolves.toBeUndefined();
      expect(DevLogger.log).toHaveBeenCalledWith(
        'PredictController: Error invalidating query cache',
        expect.objectContaining({
          error: `Block tracker update timed out after ${PREDICT_BLOCK_TRACKER_TIMEOUT_MS}ms`,
        }),
      );
    });

    it('does not report an iOS timeout to Sentry when cache invalidation fails', async () => {
      const networkError = new Error(
        nsurlErrorMessage(NSURL_ERROR_TIMED_OUT, TIMED_OUT_DESCRIPTION),
      );
      const mockCheckForLatestBlock = jest.fn().mockRejectedValue(networkError);
      const mockGetNetworkClientById = jest.fn().mockReturnValue({
        blockTracker: {
          checkForLatestBlock: mockCheckForLatestBlock,
        },
      });
      const errorSpy = jest
        .spyOn(Logger, 'error')
        .mockImplementation(() => undefined);

      try {
        await withController(
          async ({ controller }) => {
            await Promise.resolve();
            errorSpy.mockClear();

            await (
              controller as unknown as {
                invalidateQueryCache: (chainId: number) => Promise<void>;
              }
            ).invalidateQueryCache(137);

            expect(errorSpy).not.toHaveBeenCalled();
          },
          {
            mocks: {
              findNetworkClientIdByChainId: jest
                .fn()
                .mockReturnValue('polygon-mainnet'),
              getNetworkClientById: mockGetNetworkClientById,
            },
          },
        );
      } finally {
        errorSpy.mockRestore();
      }
    });
  });

  describe('placeOrder - optimistic balance updates', () => {
    beforeEach(() => {
      jest.useFakeTimers();
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it('decreases balance by spent amount for BUY orders', async () => {
      const preview = createMockOrderPreview({ side: Side.BUY });
      const mockResult = {
        success: true as const,
        response: {
          id: 'order-123',
          spentAmount: '100.50',
          receivedAmount: '200',
        },
      };
      mockPolymarketProvider.placeOrder.mockResolvedValue(mockResult);

      await withController(
        async ({ controller }) => {
          // Act
          await controller.placeOrder({
            preview,
          });

          // Assert
          const updatedBalance =
            controller.state.balances[
              '0x1234567890123456789012345678901234567890'
            ];
          expect(updatedBalance.balance).toBe(1000 - 100.5);
        },
        {
          state: {
            balances: {
              '0x1234567890123456789012345678901234567890':
                createMockPredictBalance({ balance: 1000 }),
            },
          },
        },
      );
    });

    it('holds optimistic balance for the settlement safety window for BUY orders', async () => {
      const preview = createMockOrderPreview({ side: Side.BUY });
      const mockResult = {
        success: true as const,
        response: {
          id: 'order-123',
          spentAmount: '50',
          receivedAmount: '100',
        },
      };
      mockPolymarketProvider.placeOrder.mockResolvedValue(mockResult);
      const now = Date.now();
      jest.setSystemTime(now);

      await withController(
        async ({ controller }) => {
          // Act
          await controller.placeOrder({
            preview,
          });

          // Assert
          const updatedBalance =
            controller.state.balances[
              '0x1234567890123456789012345678901234567890'
            ];
          expect(updatedBalance.validUntil).toBe(
            now + OPTIMISTIC_BALANCE_MAX_AGE_MS,
          );
        },
        {
          state: {
            balances: {
              '0x1234567890123456789012345678901234567890':
                createMockPredictBalance(),
            },
          },
        },
      );
    });

    it('increases balance by net proceeds for SELL orders', async () => {
      const preview = createMockOrderPreview({
        side: Side.SELL,
        fees: {
          metamaskFee: 2.865,
          providerFee: 0.955,
          marketFee: 1.2,
          totalFee: 3.82,
          totalFeePercentage: 4,
          collector: '0x100c7b833bbd604a77890783439bbb9d65e31de7',
        },
      });
      const mockResult = {
        success: true as const,
        response: {
          id: 'order-123',
          spentAmount: '100',
          receivedAmount: '95.50',
        },
      };
      mockPolymarketProvider.placeOrder.mockResolvedValue(mockResult);

      await withController(
        async ({ controller }) => {
          // Act
          await controller.placeOrder({
            preview,
          });

          // Assert
          const updatedBalance =
            controller.state.balances[
              '0x1234567890123456789012345678901234567890'
            ];
          expect(updatedBalance.balance).toBeCloseTo(590.48);
        },
        {
          state: {
            balances: {
              '0x1234567890123456789012345678901234567890':
                createMockPredictBalance({ balance: 500 }),
            },
          },
        },
      );
    });

    it('holds optimistic balance for the settlement safety window for SELL orders', async () => {
      const preview = createMockOrderPreview({ side: Side.SELL });
      const mockResult = {
        success: true as const,
        response: {
          id: 'order-123',
          spentAmount: '100',
          receivedAmount: '50',
        },
      };
      mockPolymarketProvider.placeOrder.mockResolvedValue(mockResult);
      const now = Date.now();
      jest.setSystemTime(now);

      await withController(
        async ({ controller }) => {
          // Act
          await controller.placeOrder({
            preview,
          });

          // Assert
          const updatedBalance =
            controller.state.balances[
              '0x1234567890123456789012345678901234567890'
            ];
          expect(updatedBalance.validUntil).toBe(
            now + OPTIMISTIC_BALANCE_MAX_AGE_MS,
          );
        },
        {
          state: {
            balances: {
              '0x1234567890123456789012345678901234567890':
                createMockPredictBalance(),
            },
          },
        },
      );
    });

    it('skips optimistic balance update when there is no cached balance baseline', async () => {
      const preview = createMockOrderPreview({ side: Side.BUY });
      const mockResult = {
        success: true as const,
        response: {
          id: 'order-123',
          spentAmount: '50',
          receivedAmount: '100',
        },
      };
      mockPolymarketProvider.placeOrder.mockResolvedValue(mockResult);

      await withController(async ({ controller }) => {
        // Act
        await controller.placeOrder({
          preview,
        });

        // Assert — no baseline means no optimistic entry; the next
        // getBalance call must fetch the real value from chain.
        expect(
          controller.state.balances[
            '0x1234567890123456789012345678901234567890'
          ],
        ).toBeUndefined();
      });
    });

    it('clamps optimistic BUY balance at zero when spend exceeds the cached baseline', async () => {
      const preview = createMockOrderPreview({ side: Side.BUY });
      const mockResult = {
        success: true as const,
        response: {
          id: 'order-123',
          spentAmount: '50',
          receivedAmount: '100',
        },
      };
      mockPolymarketProvider.placeOrder.mockResolvedValue(mockResult);

      await withController(
        async ({ controller }) => {
          // Act
          await controller.placeOrder({
            preview,
          });

          // Assert
          const updatedBalance =
            controller.state.balances[
              '0x1234567890123456789012345678901234567890'
            ];
          expect(updatedBalance.balance).toBe(0);
        },
        {
          state: {
            balances: {
              '0x1234567890123456789012345678901234567890':
                createMockPredictBalance({ balance: 40 }),
            },
          },
        },
      );
    });

    it.each(['', ' ', 'not-a-number', 'NaN', '0'])(
      'keeps previous finite balance when BUY spentAmount is %j',
      async (spentAmount) => {
        const preview = createMockOrderPreview({ side: Side.BUY });
        const mockResult = {
          success: true as const,
          response: {
            id: 'order-123',
            spentAmount,
            receivedAmount: '100',
          },
        };
        mockPolymarketProvider.placeOrder.mockResolvedValue(mockResult);
        const now = Date.now();
        jest.setSystemTime(now);
        const initialValidUntil = now + 500;

        await withController(
          async ({ controller }) => {
            await controller.placeOrder({
              preview,
            });

            const address = '0x1234567890123456789012345678901234567890';
            const updatedBalance = controller.state.balances[address];
            expect(updatedBalance).toEqual({
              balance: 1000,
              validUntil: initialValidUntil,
            });

            const balanceAfterOrder = await controller.getBalance({});
            expect(balanceAfterOrder).toBe(1000);
            expect(mockPolymarketProvider.getBalance).not.toHaveBeenCalled();
            expect(formatPrice(balanceAfterOrder)).toBe('$1,000');
            expect(
              formatPrice(
                selectPredictBalanceByAddress(
                  {
                    engine: {
                      backgroundState: { PredictController: controller.state },
                    },
                  } as any,
                  address,
                ),
              ),
            ).toBe('$1,000');
          },
          {
            state: {
              balances: {
                '0x1234567890123456789012345678901234567890':
                  createMockPredictBalance({
                    balance: 1000,
                    validUntil: initialValidUntil,
                  }),
              },
            },
          },
        );
      },
    );

    it('does not update balance when provider.placeOrder fails', async () => {
      const preview = createMockOrderPreview({ side: Side.BUY });
      mockPolymarketProvider.placeOrder.mockRejectedValue(
        new Error('Order failed'),
      );

      await withController(
        async ({ controller }) => {
          // Act
          await expect(
            controller.placeOrder({
              preview,
            }),
          ).rejects.toThrow('Order failed');

          // Assert - balance should remain unchanged
          const updatedBalance =
            controller.state.balances[
              '0x1234567890123456789012345678901234567890'
            ];
          expect(updatedBalance.balance).toBe(1000);
        },
        {
          state: {
            balances: {
              '0x1234567890123456789012345678901234567890':
                createMockPredictBalance({ balance: 1000 }),
            },
          },
        },
      );
    });

    it.each(['', ' ', 'not-a-number', 'NaN', '0'])(
      'keeps previous finite balance when SELL receivedAmount is %j',
      async (receivedAmount) => {
        const preview = createMockOrderPreview({ side: Side.SELL });
        const mockResult = {
          success: true as const,
          response: {
            id: 'order-123',
            spentAmount: '100',
            receivedAmount,
          },
        };
        mockPolymarketProvider.placeOrder.mockResolvedValue(mockResult);
        const now = Date.now();
        jest.setSystemTime(now);
        const initialValidUntil = now + 500;

        await withController(
          async ({ controller }) => {
            await controller.placeOrder({
              preview,
            });

            const address = '0x1234567890123456789012345678901234567890';
            const updatedBalance = controller.state.balances[address];
            expect(updatedBalance).toEqual({
              balance: 500,
              validUntil: initialValidUntil,
            });

            const balanceAfterOrder = await controller.getBalance({});
            expect(balanceAfterOrder).toBe(500);
            expect(mockPolymarketProvider.getBalance).not.toHaveBeenCalled();
            expect(formatPrice(balanceAfterOrder)).toBe('$500');
          },
          {
            state: {
              balances: {
                '0x1234567890123456789012345678901234567890':
                  createMockPredictBalance({
                    balance: 500,
                    validUntil: initialValidUntil,
                  }),
              },
            },
          },
        );
      },
    );

    it.each([
      {
        side: Side.BUY,
        fees: {
          metamaskFee: 0,
          providerFee: 0,
          totalFee: Number.NaN,
          totalFeePercentage: 0,
          collector: '0x100c7b833bbd604a77890783439bbb9d65e31de7' as const,
        },
      },
      {
        side: Side.BUY,
        fees: {
          metamaskFee: 0,
          providerFee: 0,
          totalFee: Number.POSITIVE_INFINITY,
          totalFeePercentage: 0,
          collector: '0x100c7b833bbd604a77890783439bbb9d65e31de7' as const,
        },
      },
      {
        side: Side.BUY,
        fees: {
          metamaskFee: 0,
          providerFee: 0,
          totalFee: Number.NEGATIVE_INFINITY,
          totalFeePercentage: 0,
          collector: '0x100c7b833bbd604a77890783439bbb9d65e31de7' as const,
        },
      },
      {
        side: Side.SELL,
        fees: {
          metamaskFee: 0,
          providerFee: 0,
          totalFee: Number.NaN,
          marketFee: 0,
          totalFeePercentage: 0,
          collector: '0x100c7b833bbd604a77890783439bbb9d65e31de7' as const,
        },
      },
      {
        side: Side.SELL,
        fees: {
          metamaskFee: 0,
          providerFee: 0,
          totalFee: 0,
          marketFee: Number.NaN,
          totalFeePercentage: 0,
          collector: '0x100c7b833bbd604a77890783439bbb9d65e31de7' as const,
        },
      },
      {
        side: Side.SELL,
        fees: {
          metamaskFee: 0,
          providerFee: 0,
          totalFee: Number.POSITIVE_INFINITY,
          marketFee: 0,
          totalFeePercentage: 0,
          collector: '0x100c7b833bbd604a77890783439bbb9d65e31de7' as const,
        },
      },
      {
        side: Side.SELL,
        fees: {
          metamaskFee: 0,
          providerFee: 0,
          totalFee: 0,
          marketFee: Number.NEGATIVE_INFINITY,
          totalFeePercentage: 0,
          collector: '0x100c7b833bbd604a77890783439bbb9d65e31de7' as const,
        },
      },
    ])(
      'skips optimistic balance update when fee operands produce non-finite balance ($side, $fees)',
      async ({ side, fees }) => {
        const preview = createMockOrderPreview({ side, fees });
        const mockResult = {
          success: true as const,
          response: {
            id: 'order-123',
            spentAmount: '50',
            receivedAmount: '50',
          },
        };
        mockPolymarketProvider.placeOrder.mockResolvedValue(mockResult);
        const now = Date.now();
        jest.setSystemTime(now);
        const initialValidUntil = now + 500;

        await withController(
          async ({ controller }) => {
            await controller.placeOrder({
              preview,
            });

            const address = '0x1234567890123456789012345678901234567890';
            expect(controller.state.balances[address]).toEqual({
              balance: 1000,
              validUntil: initialValidUntil,
            });
            const balanceAfterOrder = await controller.getBalance({});
            expect(balanceAfterOrder).toBe(1000);
            expect(formatPrice(balanceAfterOrder)).toBe('$1,000');
          },
          {
            state: {
              balances: {
                '0x1234567890123456789012345678901234567890':
                  createMockPredictBalance({
                    balance: 1000,
                    validUntil: initialValidUntil,
                  }),
              },
            },
          },
        );
      },
    );

    it.each([
      { side: Side.BUY, poisonedBalance: Number.NaN },
      { side: Side.BUY, poisonedBalance: Number.POSITIVE_INFINITY },
      { side: Side.SELL, poisonedBalance: Number.NaN },
      { side: Side.SELL, poisonedBalance: Number.POSITIVE_INFINITY },
    ])(
      'skips optimistic update when cached baseline balance is non-finite ($side, $poisonedBalance)',
      async ({ side, poisonedBalance }) => {
        const preview = createMockOrderPreview({ side });
        const mockResult = {
          success: true as const,
          response: {
            id: 'order-123',
            spentAmount: '50',
            receivedAmount: '100',
          },
        };
        mockPolymarketProvider.placeOrder.mockResolvedValue(mockResult);
        const now = Date.now();
        jest.setSystemTime(now);
        const initialValidUntil = now + 500;

        await withController(
          async ({ controller }) => {
            await controller.placeOrder({
              preview,
            });

            const updatedBalance =
              controller.state.balances[
                '0x1234567890123456789012345678901234567890'
              ];
            expect(updatedBalance.validUntil).toBe(initialValidUntil);
            expect(Object.is(updatedBalance.balance, poisonedBalance)).toBe(
              true,
            );
          },
          {
            state: {
              balances: {
                '0x1234567890123456789012345678901234567890':
                  createMockPredictBalance({
                    balance: poisonedBalance,
                    validUntil: initialValidUntil,
                  }),
              },
            },
          },
        );
      },
    );
  });

  describe('getBalance - caching behavior', () => {
    const mockTrace = jest.mocked(trace);
    const mockEndTrace = jest.mocked(endTrace);

    beforeEach(() => {
      jest.useFakeTimers();
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it('returns cached balance when validUntil is in future', async () => {
      const now = Date.now();
      jest.setSystemTime(now);

      await withController(
        async ({ controller }) => {
          // Act
          const result = await controller.getBalance({});

          // Assert
          expect(result).toBe(1500);
          expect(mockPolymarketProvider.getBalance).not.toHaveBeenCalled();
        },
        {
          state: {
            balances: {
              '0x1234567890123456789012345678901234567890':
                createMockPredictBalance({
                  balance: 1500,
                  validUntil: now + 500,
                }),
            },
          },
        },
      );
    });

    it('ends trace with cached balance metadata when cache entry is still valid', async () => {
      const now = Date.now();
      jest.setSystemTime(now);

      await withController(
        async ({ controller }) => {
          const result = await controller.getBalance({});

          expect(result).toBe(1500);
          expect(mockPolymarketProvider.getBalance).not.toHaveBeenCalled();
          expect(mockTrace).toHaveBeenCalledTimes(1);
          expect(mockEndTrace).toHaveBeenCalledWith(
            expect.objectContaining({
              id: `getBalance-${now}`,
              data: { success: true, cached: true },
            }),
          );
        },
        {
          state: {
            balances: {
              '0x1234567890123456789012345678901234567890':
                createMockPredictBalance({
                  balance: 1500,
                  validUntil: now + 500,
                }),
            },
          },
        },
      );
    });

    it('fetches fresh balance when cache expired', async () => {
      const now = Date.now();
      jest.setSystemTime(now);
      mockPolymarketProvider.getBalance.mockResolvedValue(2000);

      await withController(
        async ({ controller }) => {
          // Act
          const result = await controller.getBalance({});

          // Assert
          expect(result).toBe(2000);
          expect(mockPolymarketProvider.getBalance).toHaveBeenCalled();
        },
        {
          state: {
            balances: {
              '0x1234567890123456789012345678901234567890':
                createMockPredictBalance({
                  balance: 1500,
                  validUntil: now - 100,
                }),
            },
          },
        },
      );
    });

    it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
      'ignores non-finite cached balance (%s) and fetches a fresh balance',
      async (poisonedBalance) => {
        const now = Date.now();
        jest.setSystemTime(now);
        mockPolymarketProvider.getBalance.mockResolvedValue(2000);

        await withController(
          async ({ controller }) => {
            const result = await controller.getBalance({});

            expect(result).toBe(2000);
            expect(mockPolymarketProvider.getBalance).toHaveBeenCalledTimes(1);
            expect(
              controller.state.balances[
                '0x1234567890123456789012345678901234567890'
              ],
            ).toEqual({
              balance: 2000,
              validUntil: now + 1000,
            });
          },
          {
            state: {
              balances: {
                '0x1234567890123456789012345678901234567890':
                  createMockPredictBalance({
                    balance: poisonedBalance,
                    validUntil: now + 500,
                  }),
              },
            },
          },
        );
      },
    );

    it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
      'rejects and does not cache when provider.getBalance resolves non-finite (%s)',
      async (badBalance) => {
        const now = Date.now();
        jest.setSystemTime(now);
        mockPolymarketProvider.getBalance.mockResolvedValue(badBalance);
        const address = '0x1234567890123456789012345678901234567890';

        await withController(
          async ({ controller }) => {
            await expect(controller.getBalance({})).rejects.toThrow(
              `Invalid Predict balance returned by provider: ${badBalance}`,
            );

            expect(controller.state.balances[address]).toEqual({
              balance: 1500,
              validUntil: now - 100,
            });
            expect(
              formatPrice(
                selectPredictBalanceByAddress(
                  {
                    engine: {
                      backgroundState: { PredictController: controller.state },
                    },
                  } as any,
                  address,
                ),
              ),
            ).toBe('$1,500');
          },
          {
            state: {
              balances: {
                [address]: createMockPredictBalance({
                  balance: 1500,
                  validUntil: now - 100,
                }),
              },
            },
          },
        );

        await withController(async ({ controller }) => {
          await expect(controller.getBalance({})).rejects.toThrow(
            `Invalid Predict balance returned by provider: ${badBalance}`,
          );
          expect(controller.state.balances[address]).toBeUndefined();
        });
      },
    );

    it('fetches explicit address balance when no selected EVM account exists', async () => {
      const explicitAddress = '0x2222222222222222222222222222222222222222';
      mockPolymarketProvider.getBalance.mockResolvedValue(1000);

      await withController(
        async ({ controller }) => {
          // Act
          const result = await controller.getBalance({
            address: explicitAddress,
          });

          // Assert
          expect(result).toBe(1000);
          expect(mockPolymarketProvider.getBalance).toHaveBeenCalledWith({
            address: explicitAddress,
          });
          expect(controller.state.balances[explicitAddress].balance).toBe(1000);
        },
        {
          mocks: {
            getAccountsFromSelectedAccountGroup: jest.fn().mockReturnValue([]),
          },
        },
      );
    });

    it('fetches fresh balance when no cached balance exists', async () => {
      mockPolymarketProvider.getBalance.mockResolvedValue(1000);

      await withController(async ({ controller }) => {
        // Act
        const result = await controller.getBalance({});

        // Assert
        expect(result).toBe(1000);
        expect(mockPolymarketProvider.getBalance).toHaveBeenCalled();
      });
    });

    it('rejects getBalance after the portfolio deadline', async () => {
      mockPolymarketProvider.getBalance.mockImplementation(
        () => new Promise<number>(() => undefined),
      );
      const request = withController(({ controller }) =>
        controller.getBalance({}),
      );
      const settledRequest = request.catch((error: unknown) => error);

      await jest.advanceTimersByTimeAsync(PREDICT_PORTFOLIO_REQUEST_TIMEOUT_MS);

      const error = await settledRequest;
      expect(error).toMatchObject({
        message: `Predict balance request timed out after ${PREDICT_PORTFOLIO_REQUEST_TIMEOUT_MS}ms`,
      });
    });

    it('updates cache with validUntil 1 second in future after fetch', async () => {
      const now = Date.now();
      jest.setSystemTime(now);
      mockPolymarketProvider.getBalance.mockResolvedValue(2500);

      await withController(async ({ controller }) => {
        // Act
        await controller.getBalance({});

        // Assert
        const updatedBalance =
          controller.state.balances[
            '0x1234567890123456789012345678901234567890'
          ];
        expect(updatedBalance.balance).toBe(2500);
        expect(updatedBalance.validUntil).toBe(now + 1000);
      });
    });

    it('calls invalidateQueryCache before fetching fresh balance', async () => {
      const mockCheckForLatestBlock = jest.fn().mockResolvedValue(undefined);
      const mockGetNetworkClientById = jest.fn().mockReturnValue({
        blockTracker: {
          checkForLatestBlock: mockCheckForLatestBlock,
        },
      });
      mockPolymarketProvider.getBalance.mockResolvedValue(1000);

      await withController(
        async ({ controller }) => {
          // Act
          await controller.getBalance({});

          // Assert
          expect(mockCheckForLatestBlock).toHaveBeenCalled();
          expect(mockPolymarketProvider.getBalance).toHaveBeenCalled();
        },
        {
          mocks: {
            findNetworkClientIdByChainId: jest
              .fn()
              .mockReturnValue('polygon-mainnet'),
            getNetworkClientById: mockGetNetworkClientById,
          },
        },
      );
    });

    it('fetches balance when validUntil equals current time', async () => {
      const now = Date.now();
      jest.setSystemTime(now);
      mockPolymarketProvider.getBalance.mockResolvedValue(1800);

      await withController(
        async ({ controller }) => {
          // Act
          const result = await controller.getBalance({});

          // Assert
          expect(result).toBe(1800);
          expect(mockPolymarketProvider.getBalance).toHaveBeenCalled();
        },
        {
          state: {
            balances: {
              '0x1234567890123456789012345678901234567890':
                createMockPredictBalance({
                  balance: 1500,
                  validUntil: now,
                }),
            },
          },
        },
      );
    });

    it('caches balance per providerId and address combination', async () => {
      const now = Date.now();
      jest.setSystemTime(now);
      mockPolymarketProvider.getBalance.mockResolvedValue(3000);

      await withController(
        async ({ controller }) => {
          // Act - fetch for different address
          const result = await controller.getBalance({
            address: '0xdifferentaddress000000000000000000000000',
          });

          // Assert
          expect(result).toBe(3000);
          expect(mockPolymarketProvider.getBalance).toHaveBeenCalled();
          // Original cached balance should still exist
          expect(
            controller.state.balances[
              '0x1234567890123456789012345678901234567890'
            ].balance,
          ).toBe(1500);
        },
        {
          state: {
            balances: {
              '0x1234567890123456789012345678901234567890':
                createMockPredictBalance({
                  balance: 1500,
                  validUntil: now + 500,
                }),
            },
          },
        },
      );
    });
  });

  describe('WebSocket subscription methods', () => {
    describe('subscribeToGameUpdates', () => {
      it('delegates to provider and returns unsubscribe function', () => {
        withController(({ controller }) => {
          const mockUnsubscribe = jest.fn();
          const mockCallback = jest.fn();
          mockPolymarketProvider.subscribeToGameUpdates = jest
            .fn()
            .mockReturnValue(mockUnsubscribe);

          const unsubscribe = controller.subscribeToGameUpdates(
            'game123',
            mockCallback,
          );

          expect(
            mockPolymarketProvider.subscribeToGameUpdates,
          ).toHaveBeenCalledWith('game123', mockCallback);
          expect(unsubscribe).toBe(mockUnsubscribe);
        });
      });

      it('returns no-op function when provider lacks method', () => {
        withController(({ controller }) => {
          delete (
            mockPolymarketProvider as { subscribeToGameUpdates?: unknown }
          ).subscribeToGameUpdates;

          const unsubscribe = controller.subscribeToGameUpdates(
            'game123',
            jest.fn(),
          );

          expect(unsubscribe).toBeDefined();
          expect(unsubscribe()).toBeUndefined();
        });
      });

      it('returns no-op function for unknown provider', () => {
        withController(({ controller }) => {
          const unsubscribe = controller.subscribeToGameUpdates(
            'game123',
            jest.fn(),
          );

          expect(unsubscribe).toBeDefined();
          expect(unsubscribe()).toBeUndefined();
        });
      });
    });

    describe('subscribeToMarketPrices', () => {
      it('delegates to provider and returns unsubscribe function', () => {
        withController(({ controller }) => {
          const mockUnsubscribe = jest.fn();
          const mockCallback = jest.fn();
          mockPolymarketProvider.subscribeToMarketPrices = jest
            .fn()
            .mockReturnValue(mockUnsubscribe);

          const unsubscribe = controller.subscribeToMarketPrices(
            ['token1', 'token2'],
            mockCallback,
          );

          expect(
            mockPolymarketProvider.subscribeToMarketPrices,
          ).toHaveBeenCalledWith(['token1', 'token2'], mockCallback);
          expect(unsubscribe).toBe(mockUnsubscribe);
        });
      });

      it('returns no-op function when provider lacks method', () => {
        withController(({ controller }) => {
          delete (
            mockPolymarketProvider as { subscribeToMarketPrices?: unknown }
          ).subscribeToMarketPrices;

          const unsubscribe = controller.subscribeToMarketPrices(
            ['token1'],
            jest.fn(),
          );

          expect(unsubscribe).toBeDefined();
          expect(unsubscribe()).toBeUndefined();
        });
      });
    });

    describe('subscribeToOrderbook', () => {
      it('delegates to provider and returns unsubscribe function', () => {
        withController(({ controller }) => {
          const mockUnsubscribe = jest.fn();
          const mockCallback = jest.fn();
          mockPolymarketProvider.subscribeToOrderbook = jest
            .fn()
            .mockReturnValue(mockUnsubscribe);

          const unsubscribe = controller.subscribeToOrderbook(
            'token1',
            mockCallback,
          );

          expect(
            mockPolymarketProvider.subscribeToOrderbook,
          ).toHaveBeenCalledWith('token1', mockCallback);
          expect(unsubscribe).toBe(mockUnsubscribe);
        });
      });

      it('returns no-op function when provider lacks method', () => {
        withController(({ controller }) => {
          delete (mockPolymarketProvider as { subscribeToOrderbook?: unknown })
            .subscribeToOrderbook;

          const unsubscribe = controller.subscribeToOrderbook(
            'token1',
            jest.fn(),
          );

          expect(unsubscribe).toBeDefined();
          expect(unsubscribe()).toBeUndefined();
        });
      });
    });

    describe('subscribeToCryptoPrices', () => {
      it('delegates to provider and returns unsubscribe function', () => {
        withController(({ controller }) => {
          const mockUnsubscribe = jest.fn();
          const mockCallback = jest.fn();
          mockPolymarketProvider.subscribeToCryptoPrices = jest
            .fn()
            .mockReturnValue(mockUnsubscribe);

          const unsubscribe = controller.subscribeToCryptoPrices(
            ['btcusdt', 'ethusdt'],
            mockCallback,
          );

          expect(
            mockPolymarketProvider.subscribeToCryptoPrices,
          ).toHaveBeenCalledWith(['btcusdt', 'ethusdt'], mockCallback);
          expect(unsubscribe).toBe(mockUnsubscribe);
        });
      });

      it('returns no-op function when provider lacks method', () => {
        withController(({ controller }) => {
          delete (
            mockPolymarketProvider as { subscribeToCryptoPrices?: unknown }
          ).subscribeToCryptoPrices;

          const unsubscribe = controller.subscribeToCryptoPrices(
            ['btcusdt'],
            jest.fn(),
          );

          expect(unsubscribe).toBeDefined();
          expect(unsubscribe()).toBeUndefined();
        });
      });
    });

    describe('getConnectionStatus', () => {
      it('returns connection status from provider', () => {
        withController(({ controller }) => {
          mockPolymarketProvider.getConnectionStatus = jest
            .fn()
            .mockReturnValue({
              sportsConnected: true,
              marketConnected: false,
            });

          const status = controller.getConnectionStatus();

          expect(mockPolymarketProvider.getConnectionStatus).toHaveBeenCalled();
          expect(status).toEqual({
            sportsConnected: true,
            marketConnected: false,
          });
        });
      });

      it('returns disconnected status when provider lacks method', () => {
        withController(({ controller }) => {
          delete (mockPolymarketProvider as { getConnectionStatus?: unknown })
            .getConnectionStatus;

          const status = controller.getConnectionStatus();

          expect(status).toEqual({
            sportsConnected: false,
            marketConnected: false,
            rtdsConnected: false,
          });
        });
      });

      it('returns disconnected status for unknown provider', () => {
        withController(({ controller }) => {
          const status = controller.getConnectionStatus();

          expect(status).toEqual({
            sportsConnected: false,
            marketConnected: false,
            rtdsConnected: false,
          });
        });
      });
    });
  });

  describe('Analytics Tracking', () => {
    beforeEach(() => {
      jest.clearAllMocks();
    });

    it('calls analytics.trackEvent for trackPredictOrderEvent', async () => {
      await withController(async ({ controller }) => {
        await controller.trackPredictOrderEvent({
          status: 'succeeded',
          analyticsProperties: { marketId: 'test' },
        });
        expect(analytics.trackEvent).toHaveBeenCalledTimes(1);
      });
    });

    it('reconciles one start and one terminal event per attempt', async () => {
      await withController(async ({ controller }) => {
        const commonProperties = {
          amountUsd: 25,
          analyticsProperties: {
            marketId: 'market-1',
            transactionType: 'mm_predict_buy' as const,
          },
          attemptId: 'attempt-1',
          paymentMethod: 'predict_balance' as const,
        };

        await controller.trackPredictOrderEvent({
          ...commonProperties,
          status: 'attempt_started',
        });
        controller.trackPredictBuyTerminalEvent({
          ...commonProperties,
          status: 'succeeded',
        });
        controller.trackPredictBuyTerminalEvent({
          ...commonProperties,
          status: 'failed',
          failureStage: 'order',
          failureCategory: 'other',
        });

        const attemptEvents = (analytics.trackEvent as jest.Mock).mock.calls
          .map(([event]) => event)
          .filter(
            (event) =>
              event.name === 'Predict Trade Transaction' &&
              event.properties?.attempt_id === commonProperties.attemptId,
          );
        const startEvents = attemptEvents.filter(
          (event) => event.properties.status === 'attempt_started',
        );
        const terminalEvents = attemptEvents.filter((event) =>
          ['succeeded', 'failed', 'cancelled'].includes(
            event.properties.status,
          ),
        );

        expect(startEvents).toHaveLength(1);
        expect(terminalEvents).toHaveLength(1);
        expect(attemptEvents).toHaveLength(2);
      });
    });

    it('bounds retained terminal attempt IDs', async () => {
      await withController(async ({ controller }) => {
        const analyticsProperties = { marketId: 'market-1' };

        for (let index = 0; index <= 500; index += 1) {
          controller.trackPredictBuyTerminalEvent({
            status: 'failed',
            analyticsProperties,
            attemptId: `attempt-${index}`,
          });
        }
        controller.trackPredictBuyTerminalEvent({
          status: 'failed',
          analyticsProperties,
          attemptId: 'attempt-0',
        });

        expect(analytics.trackEvent).toHaveBeenCalledTimes(502);
      });
    });

    it('does not call analytics.trackEvent when analyticsProperties is missing for trackPredictOrderEvent', async () => {
      await withController(async ({ controller }) => {
        await controller.trackPredictOrderEvent({
          status: 'succeeded',
        });
        expect(analytics.trackEvent).not.toHaveBeenCalled();
      });
    });

    it('includes orderType in analytics properties when provided', async () => {
      await withController(async ({ controller }) => {
        await controller.trackPredictOrderEvent({
          status: 'submitted',
          analyticsProperties: { marketId: 'test' },
          orderType: 'FAK',
        });

        expect(analytics.trackEvent).toHaveBeenCalledWith(
          expect.objectContaining({
            properties: expect.objectContaining({
              order_type: 'FAK',
            }),
          }),
        );
      });
    });

    it('omits orderType from analytics properties when not provided', async () => {
      await withController(async ({ controller }) => {
        await controller.trackPredictOrderEvent({
          status: 'submitted',
          analyticsProperties: { marketId: 'test' },
        });

        const eventArg = (analytics.trackEvent as jest.Mock).mock.calls[0][0];
        expect(eventArg.properties).not.toHaveProperty('order_type');
      });
    });

    it('includes payment_token_address in analytics properties when paymentTokenAddress is provided', async () => {
      await withController(async ({ controller }) => {
        await controller.trackPredictOrderEvent({
          status: 'submitted',
          analyticsProperties: { marketId: 'test' },
          paymentTokenAddress: '0xtoken',
        });

        expect(analytics.trackEvent).toHaveBeenCalledWith(
          expect.objectContaining({
            properties: expect.objectContaining({
              payment_token_address: '0xtoken',
            }),
          }),
        );
      });
    });

    it('omits payment_token_address from analytics properties when not provided', async () => {
      await withController(async ({ controller }) => {
        await controller.trackPredictOrderEvent({
          status: 'submitted',
          analyticsProperties: { marketId: 'test' },
        });

        const eventArg = (analytics.trackEvent as jest.Mock).mock.calls[0][0];
        expect(eventArg.properties).not.toHaveProperty('payment_token_address');
      });
    });

    it('includes payment_token_symbol in analytics properties when paymentTokenSymbol is provided', async () => {
      await withController(async ({ controller }) => {
        await controller.trackPredictOrderEvent({
          status: 'submitted',
          analyticsProperties: { marketId: 'test' },
          paymentTokenSymbol: 'WBTC',
        });

        expect(analytics.trackEvent).toHaveBeenCalledWith(
          expect.objectContaining({
            properties: expect.objectContaining({
              payment_token_symbol: 'WBTC',
            }),
          }),
        );
      });
    });

    it('omits payment_token_symbol from analytics properties when not provided', async () => {
      await withController(async ({ controller }) => {
        await controller.trackPredictOrderEvent({
          status: 'submitted',
          analyticsProperties: { marketId: 'test' },
        });

        const eventArg = (analytics.trackEvent as jest.Mock).mock.calls[0][0];
        expect(eventArg.properties).not.toHaveProperty('payment_token_symbol');
      });
    });

    it('includes active_ab_tests in analytics properties when provided and non-empty', async () => {
      const abTests = [{ key: 'predict-pwat-experiment', value: 'treatment' }];

      await withController(async ({ controller }) => {
        await controller.trackPredictOrderEvent({
          status: 'initiated',
          analyticsProperties: { marketId: 'test' },
          activeAbTests: abTests,
        });

        expect(analytics.trackEvent).toHaveBeenCalledWith(
          expect.objectContaining({
            properties: expect.objectContaining({
              active_ab_tests: abTests,
            }),
          }),
        );
      });
    });

    it('omits active_ab_tests from analytics properties when empty array provided', async () => {
      await withController(async ({ controller }) => {
        await controller.trackPredictOrderEvent({
          status: 'initiated',
          analyticsProperties: { marketId: 'test' },
          activeAbTests: [],
        });

        const eventArg = (analytics.trackEvent as jest.Mock).mock.calls[0][0];
        expect(eventArg.properties).not.toHaveProperty('active_ab_tests');
      });
    });

    it('calls analytics.trackEvent for trackBetslipDismissed', () => {
      withController(({ controller }) => {
        controller.trackBetslipDismissed({
          analyticsProperties: { marketId: 'test' },
          dismissalMethod: 'back_button',
          hadEnteredAmount: false,
          timeOnScreenMs: 1000,
        });

        expect(analytics.trackEvent).toHaveBeenCalledTimes(1);
      });
    });

    it('does not call analytics.trackEvent for trackBetslipDismissed when analyticsProperties is missing', () => {
      withController(({ controller }) => {
        controller.trackBetslipDismissed({
          analyticsProperties: undefined,
          dismissalMethod: 'swipe',
          hadEnteredAmount: false,
          timeOnScreenMs: 500,
        });

        expect(analytics.trackEvent).not.toHaveBeenCalled();
      });
    });

    it('calls analytics.trackEvent for trackMarketDetailsOpened', () => {
      withController(({ controller }) => {
        controller.trackMarketDetailsOpened({
          marketId: 'test',
          marketTitle: 'test',
          entryPoint: 'test',
          marketDetailsViewed: 'test',
        });
        expect(analytics.trackEvent).toHaveBeenCalledTimes(2);
      });
    });

    it('calls analytics.trackEvent for trackPositionViewed', () => {
      withController(({ controller }) => {
        controller.trackPositionViewed({ openPositionsCount: 5 });
        expect(analytics.trackEvent).toHaveBeenCalledTimes(1);
      });
    });

    it('calls analytics.trackEvent for trackActivityViewed', () => {
      withController(({ controller }) => {
        controller.trackActivityViewed({ activityType: 'all' });
        expect(analytics.trackEvent).toHaveBeenCalledTimes(1);
      });
    });

    it('calls analytics.trackEvent for trackPortfolioPositionsButtonTapped', () => {
      withController(({ controller }) => {
        controller.trackPortfolioPositionsButtonTapped({
          entryPoint: PredictEventValues.ENTRY_POINT.HOMEPAGE_POSITIONS,
        });
        expect(analytics.trackEvent).toHaveBeenCalledTimes(1);
      });
    });

    it('calls analytics.trackEvent for trackPortfolioTransactionInitiated', () => {
      withController(({ controller }) => {
        controller.trackPortfolioTransactionInitiated({
          entryPoint: PredictEventValues.ENTRY_POINT.HOMEPAGE_BALANCE,
          transactionType:
            PredictEventValues.TRANSACTION_TYPE.MM_PREDICT_DEPOSIT,
        });
        expect(analytics.trackEvent).toHaveBeenCalledTimes(1);
      });
    });

    it('calls analytics.trackEvent for trackPositionsScreenViewed', () => {
      withController(({ controller }) => {
        controller.trackPositionsScreenViewed({
          entryPoint: PredictEventValues.ENTRY_POINT.HOMEPAGE_POSITIONS,
          openPositionsCount: 2,
          claimablePositionsCount: 1,
          hasClaimableWinnings: true,
        });
        expect(analytics.trackEvent).toHaveBeenCalledTimes(1);
      });
    });

    it('calls analytics.trackEvent for trackPositionsTabViewed', () => {
      withController(({ controller }) => {
        controller.trackPositionsTabViewed({
          predictFeedTab: PredictEventValues.PREDICT_FEED_TAB.HISTORY,
          openPositionsCount: 2,
          claimablePositionsCount: 1,
          hasClaimableWinnings: true,
        });
        expect(analytics.trackEvent).toHaveBeenCalledTimes(1);
      });
    });

    it('calls analytics.trackEvent for trackGeoBlockTriggered', () => {
      withController(({ controller }) => {
        controller.trackGeoBlockTriggered({
          attemptedAction: 'deposit',
        });
        expect(analytics.trackEvent).toHaveBeenCalledTimes(1);
      });
    });

    it('calls analytics.trackEvent for trackFeedViewed', () => {
      withController(({ controller }) => {
        controller.trackFeedViewed({
          sessionId: 'test',
          feedTab: 'test',
          predictScreen: 'predict_positions_screen',
          numPagesViewed: 1,
          sessionTime: 1000,
        });
        expect(analytics.trackEvent).toHaveBeenCalledTimes(2);
      });
    });

    it('calls analytics.trackEvent for trackBannerAction', () => {
      withController(({ controller }) => {
        controller.trackBannerAction({
          actionType: 'viewed',
          bannerType: 'predict_the_pitch',
        });
        expect(analytics.trackEvent).toHaveBeenCalledTimes(1);
      });
    });

    it('calls analytics.trackEvent for trackShareAction', () => {
      withController(({ controller }) => {
        controller.trackShareAction({ status: 'success' });
        expect(analytics.trackEvent).toHaveBeenCalledTimes(1);
      });
    });

    it('calls analytics.trackEvent for trackHomeViewed', () => {
      withController(({ controller }) => {
        controller.trackHomeViewed({ entryPoint: 'home_section' });
        expect(analytics.trackEvent).toHaveBeenCalledTimes(1);
      });
    });

    it('calls analytics.trackEvent for trackHomeSectionInteraction', () => {
      withController(({ controller }) => {
        controller.trackHomeSectionInteraction({
          sectionId: 'trending',
          actionType: 'viewed',
          entryPoint: 'home_section',
        });
        expect(analytics.trackEvent).toHaveBeenCalledTimes(1);
      });
    });

    it('calls analytics.trackEvent for trackFeedTabChanged', () => {
      withController(({ controller }) => {
        controller.trackFeedTabChanged({
          feedId: 'sports',
          tabId: 'tennis',
          entryPoint: 'home_section',
        });
        expect(analytics.trackEvent).toHaveBeenCalledTimes(1);
      });
    });

    it('calls analytics.trackEvent for trackFeedFilterChanged', () => {
      withController(({ controller }) => {
        controller.trackFeedFilterChanged({
          feedId: 'sports',
          tabId: 'tennis',
          filterId: 'live',
          isDynamicFilter: false,
        });
        expect(analytics.trackEvent).toHaveBeenCalledTimes(1);
      });
    });
  });

  describe('onPlaceOrderSuccess', () => {
    it('does not write activeBuyOrders under undefined when no EVM account is selected', () => {
      withController(
        ({ controller }) => {
          controller.onPlaceOrderSuccess();

          expect(controller.state.activeBuyOrders).not.toHaveProperty(
            'undefined',
          );
        },
        {
          mocks: {
            getAccountsFromSelectedAccountGroup: jest.fn().mockReturnValue([]),
          },
        },
      );
    });

    it('resets activeBuyOrder to PREVIEW and clears selectedPaymentToken', () => {
      withController(({ controller }) => {
        setActiveOrderForTest(controller, {
          state: ActiveOrderState.SUCCESS,
        });
        controller.setSelectedPaymentToken({
          address: '0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174',
          chainId: '0x89',
          symbol: 'USDC',
        });

        controller.onPlaceOrderSuccess();

        expect(controller.state.activeBuyOrders[MOCK_ADDRESS]).toEqual({
          state: ActiveOrderState.PREVIEW,
        });
        expect(controller.state.selectedPaymentToken).toBeNull();
      });
    });

    it('does not clear pendingOrderPreviews on success reset', () => {
      withController(({ controller }) => {
        (
          controller as unknown as {
            pendingOrderPreviews: {
              [transactionId: string]: {
                preview: OrderPreview;
                signerAddress: string;
              };
            };
          }
        ).pendingOrderPreviews['tx-123'] = {
          preview: createMockOrderPreview(),
          signerAddress: MOCK_ADDRESS,
        };

        controller.onPlaceOrderSuccess();

        expect(
          (
            controller as unknown as {
              pendingOrderPreviews: {
                [transactionId: string]: {
                  preview: OrderPreview;
                  signerAddress: string;
                };
              };
            }
          ).pendingOrderPreviews['tx-123'],
        ).toBeDefined();
      });
    });
  });

  describe('placeOrder with activeOrder', () => {
    it('transitions pay with any token orders to depositing', async () => {
      await withController(
        async ({ controller }) => {
          setActiveOrderForTest(controller, {
            state: ActiveOrderState.PAY_WITH_ANY_TOKEN,
          });

          const preview = createMockOrderPreview({ side: Side.BUY });

          const result = await controller.placeOrder({
            analyticsProperties: { marketId: 'market-1' },
            preview,
            transactionId: 'tx-deposit-1',
          });

          expect(result).toEqual({
            success: false,
            response: { status: 'deposit_in_progress' },
          });
          expect(controller.state.activeBuyOrders[MOCK_ADDRESS]).toEqual({
            state: ActiveOrderState.DEPOSITING,
            transactionId: 'tx-deposit-1',
          });
          expect(mockPolymarketProvider.placeOrder).not.toHaveBeenCalled();
        },
        {
          mocks: {
            getRemoteFeatureFlagState: jest
              .fn()
              .mockReturnValue(REMOTE_FEATURE_FLAG_STATE_WITH_PAY_ANY_TOKEN),
          },
        },
      );
    });

    it('publishes order depositing event when transitioning to depositing state', async () => {
      await withController(
        async ({ controller, messenger }) => {
          setActiveOrderForTest(controller, {
            state: ActiveOrderState.PAY_WITH_ANY_TOKEN,
          });

          const handler = jest.fn();
          messenger.subscribe(
            'PredictController:transactionStatusChanged',
            handler,
          );

          const preview = createMockOrderPreview({ side: Side.BUY });

          await controller.placeOrder({
            analyticsProperties: { marketId: 'market-1' },
            preview,
            transactionId: 'tx-deposit-1',
          });

          expect(handler).toHaveBeenCalledWith(
            expect.objectContaining({
              type: 'order',
              status: 'depositing',
              senderAddress: MOCK_ADDRESS,
              marketId: 'market-1',
            }),
          );
        },
        {
          mocks: {
            getRemoteFeatureFlagState: jest
              .fn()
              .mockReturnValue(REMOTE_FEATURE_FLAG_STATE_WITH_PAY_ANY_TOKEN),
          },
        },
      );
    });

    it('fires SWAP_INITIATED event with payment_token_address when placeOrder transitions to DEPOSITING', async () => {
      await withController(
        async ({ controller }) => {
          controller.setSelectedPaymentToken({
            address: '0xtoken',
            chainId: '0x89',
            symbol: 'MATIC',
          });

          setActiveOrderForTest(controller, {
            state: ActiveOrderState.PAY_WITH_ANY_TOKEN,
            transactionId: 'tx-200',
          });

          const preview = createMockOrderPreview({ side: Side.BUY });

          await controller.placeOrder({
            analyticsProperties: { marketId: 'market-1' },
            preview,
            transactionId: 'tx-200',
          });

          expect(controller.state.activeBuyOrders[MOCK_ADDRESS]?.state).toBe(
            ActiveOrderState.DEPOSITING,
          );

          expect(analytics.trackEvent).toHaveBeenCalledWith(
            expect.objectContaining({
              properties: expect.objectContaining({
                status: 'swap_initiated',
                payment_token_address: '0xtoken',
                payment_token_symbol: 'MATIC',
              }),
            }),
          );
        },
        {
          mocks: {
            getRemoteFeatureFlagState: jest
              .fn()
              .mockReturnValue(REMOTE_FEATURE_FLAG_STATE_WITH_PAY_ANY_TOKEN),
          },
        },
      );
    });

    it('emits swap_initiated with the PWAT attempt context', async () => {
      await withController(
        async ({ controller }) => {
          setActiveOrderForTest(controller, {
            state: ActiveOrderState.PAY_WITH_ANY_TOKEN,
            transactionId: 'tx-200',
          });
          const preview = createMockOrderPreview({ side: Side.BUY });

          await controller.placeOrder({
            analyticsProperties: {
              marketId: 'market-1',
              transactionType: 'mm_predict_buy',
            },
            preview,
            transactionId: 'tx-200',
            attempt: {
              attemptId: 'pwat-attempt',
              amountUsd: 30,
              paymentMethod: 'pay_with_any_token',
            },
          });

          expect(analytics.trackEvent).toHaveBeenCalledWith(
            expect.objectContaining({
              properties: expect.objectContaining({
                status: 'swap_initiated',
                attempt_id: 'pwat-attempt',
                payment_method: 'pay_with_any_token',
              }),
              sensitiveProperties: expect.objectContaining({
                amount_usd: 30,
              }),
            }),
          );
        },
        {
          mocks: {
            getRemoteFeatureFlagState: jest
              .fn()
              .mockReturnValue(REMOTE_FEATURE_FLAG_STATE_WITH_PAY_ANY_TOKEN),
          },
        },
      );
    });

    it('does not include payment_token_address in SUBMITTED event for balance flow', async () => {
      await withController(
        async ({ controller }) => {
          setActiveOrderForTest(controller, {
            state: ActiveOrderState.PREVIEW,
          });

          mockPolymarketProvider.placeOrder.mockResolvedValue({
            success: true,
            response: {
              id: 'order-1',
              spentAmount: '100',
              receivedAmount: '200',
            },
          });

          const preview = createMockOrderPreview({ side: Side.BUY });

          await controller.placeOrder({
            analyticsProperties: { marketId: 'market-1' },
            preview,
          });

          const calls = (analytics.trackEvent as jest.Mock).mock.calls;
          const submittedCall = calls.find(
            (call: unknown[]) =>
              (call[0] as { properties: { status: string } }).properties
                .status === 'submitted',
          );

          expect(submittedCall).toBeDefined();
          expect(
            (submittedCall[0] as { properties: Record<string, unknown> })
              .properties,
          ).not.toHaveProperty('payment_token_address');
        },
        {
          mocks: {
            getRemoteFeatureFlagState: jest
              .fn()
              .mockReturnValue(REMOTE_FEATURE_FLAG_STATE_WITH_PAY_ANY_TOKEN),
          },
        },
      );
    });

    it('stores paymentTokenAddress in activeBuyOrders when transitioning to DEPOSITING', async () => {
      await withController(
        async ({ controller }) => {
          controller.setSelectedPaymentToken({
            address: '0xpaymenttoken',
            chainId: '0x89',
            symbol: 'USDC',
          });

          setActiveOrderForTest(controller, {
            state: ActiveOrderState.PAY_WITH_ANY_TOKEN,
          });

          const preview = createMockOrderPreview({ side: Side.BUY });

          await controller.placeOrder({
            analyticsProperties: { marketId: 'market-1' },
            preview,
            transactionId: 'tx-deposit-1',
          });

          expect(
            controller.state.activeBuyOrders[MOCK_ADDRESS]?.paymentTokenAddress,
          ).toBe('0xpaymenttoken');
        },
        {
          mocks: {
            getRemoteFeatureFlagState: jest
              .fn()
              .mockReturnValue(REMOTE_FEATURE_FLAG_STATE_WITH_PAY_ANY_TOKEN),
          },
        },
      );
    });

    it('includes paymentTokenAddress in SUCCEEDED event for pay-with-any-token orders', async () => {
      const mockResult = {
        success: true as const,
        response: {
          id: 'order-123',
          spentAmount: '100',
          receivedAmount: '200',
        },
      };
      await withController(
        async ({ controller }) => {
          controller.setSelectedPaymentToken({
            address: '0xtoken',
            chainId: '0x89',
            symbol: 'MATIC',
          });

          setActiveOrderForTest(controller, {
            state: ActiveOrderState.PREVIEW,
          });
          mockPolymarketProvider.placeOrder.mockResolvedValue(mockResult);

          const preview = createMockOrderPreview({ side: Side.BUY });

          await controller.placeOrder({
            analyticsProperties: { marketId: 'market-1' },
            preview,
          });

          const calls = (analytics.trackEvent as jest.Mock).mock.calls;
          const succeededCall = calls.find(
            (call: unknown[]) =>
              (call[0] as { properties: { status: string } }).properties
                .status === 'succeeded',
          );

          expect(succeededCall).toBeDefined();
          expect(
            (succeededCall[0] as { properties: Record<string, unknown> })
              .properties,
          ).toMatchObject({
            payment_token_address: '0xtoken',
          });
        },
        {
          mocks: {
            getRemoteFeatureFlagState: jest
              .fn()
              .mockReturnValue(REMOTE_FEATURE_FLAG_STATE_WITH_PAY_ANY_TOKEN),
          },
        },
      );
    });

    it('includes paymentTokenAddress in FAILED event for pay-with-any-token orders', async () => {
      mockPolymarketProvider.placeOrder.mockRejectedValue(
        new Error('Order failed'),
      );
      await withController(
        async ({ controller }) => {
          controller.setSelectedPaymentToken({
            address: '0xtoken',
            chainId: '0x89',
            symbol: 'MATIC',
          });

          setActiveOrderForTest(controller, {
            state: ActiveOrderState.PREVIEW,
          });

          const preview = createMockOrderPreview({ side: Side.BUY });

          await expect(
            controller.placeOrder({
              analyticsProperties: { marketId: 'market-1' },
              preview,
            }),
          ).rejects.toThrow('Order failed');

          const calls = (analytics.trackEvent as jest.Mock).mock.calls;
          const failedCall = calls.find(
            (call: unknown[]) =>
              (call[0] as { properties: { status: string } }).properties
                .status === 'failed',
          );

          expect(failedCall).toBeDefined();
          expect(
            (failedCall[0] as { properties: Record<string, unknown> })
              .properties,
          ).toMatchObject({
            payment_token_address: '0xtoken',
          });
        },
        {
          mocks: {
            getRemoteFeatureFlagState: jest
              .fn()
              .mockReturnValue(REMOTE_FEATURE_FLAG_STATE_WITH_PAY_ANY_TOKEN),
          },
        },
      );
    });

    it('does not include paymentTokenAddress in SUCCEEDED event for balance flow', async () => {
      const mockResult = {
        success: true as const,
        response: {
          id: 'order-123',
          spentAmount: '100',
          receivedAmount: '200',
        },
      };
      await withController(
        async ({ controller }) => {
          setActiveOrderForTest(controller, {
            state: ActiveOrderState.PREVIEW,
          });
          mockPolymarketProvider.placeOrder.mockResolvedValue(mockResult);

          const preview = createMockOrderPreview({ side: Side.BUY });

          await controller.placeOrder({
            analyticsProperties: { marketId: 'market-1' },
            preview,
          });

          const calls = (analytics.trackEvent as jest.Mock).mock.calls;
          const succeededCall = calls.find(
            (call: unknown[]) =>
              (call[0] as { properties: { status: string } }).properties
                .status === 'succeeded',
          );

          expect(succeededCall).toBeDefined();
          expect(
            (succeededCall[0] as { properties: Record<string, unknown> })
              .properties,
          ).not.toHaveProperty('payment_token_address');
        },
        {
          mocks: {
            getRemoteFeatureFlagState: jest
              .fn()
              .mockReturnValue(REMOTE_FEATURE_FLAG_STATE_WITH_PAY_ANY_TOKEN),
          },
        },
      );
    });

    it('does not publish order depositing event when flag is disabled', async () => {
      const mockResult = {
        success: true as const,
        response: {
          id: 'order-123',
          spentAmount: '100',
          receivedAmount: '200',
        },
      };
      await withController(async ({ controller, messenger }) => {
        setActiveOrderForTest(controller, {
          state: ActiveOrderState.PAY_WITH_ANY_TOKEN,
        });
        mockPolymarketProvider.placeOrder.mockResolvedValue(mockResult);

        const handler = jest.fn();
        messenger.subscribe(
          'PredictController:transactionStatusChanged',
          handler,
        );

        const preview = createMockOrderPreview({ side: Side.BUY });

        await controller.placeOrder({
          analyticsProperties: { marketId: 'market-1' },
          preview,
          transactionId: 'tx-deposit-1',
        });

        expect(handler).not.toHaveBeenCalledWith(
          expect.objectContaining({
            type: 'order',
            status: 'depositing',
          }),
        );
      });
    });

    it('creates optimistic position from preview when transitioning to depositing', async () => {
      await withController(
        async ({ controller }) => {
          setActiveOrderForTest(controller, {
            state: ActiveOrderState.PAY_WITH_ANY_TOKEN,
          });

          const preview = createMockOrderPreview({ side: Side.BUY });

          await controller.placeOrder({
            analyticsProperties: { marketId: 'market-1' },
            preview,
            transactionId: 'tx-deposit-1',
          });

          expect(
            mockPolymarketProvider.createOptimisticPositionFromPreview,
          ).toHaveBeenCalledWith({
            address: MOCK_ADDRESS,
            preview,
          });
        },
        {
          mocks: {
            getRemoteFeatureFlagState: jest
              .fn()
              .mockReturnValue(REMOTE_FEATURE_FLAG_STATE_WITH_PAY_ANY_TOKEN),
          },
        },
      );
    });

    it('still publishes depositing event when optimistic position creation fails', async () => {
      await withController(
        async ({ controller, messenger }) => {
          setActiveOrderForTest(controller, {
            state: ActiveOrderState.PAY_WITH_ANY_TOKEN,
          });

          mockPolymarketProvider.createOptimisticPositionFromPreview.mockRejectedValue(
            new Error('Market details unavailable'),
          );

          const handler = jest.fn();
          messenger.subscribe(
            'PredictController:transactionStatusChanged',
            handler,
          );

          const preview = createMockOrderPreview({ side: Side.BUY });

          await controller.placeOrder({
            analyticsProperties: { marketId: 'market-1' },
            preview,
            transactionId: 'tx-deposit-1',
          });

          expect(handler).toHaveBeenCalledWith(
            expect.objectContaining({
              type: 'order',
              status: 'depositing',
            }),
          );
        },
        {
          mocks: {
            getRemoteFeatureFlagState: jest
              .fn()
              .mockReturnValue(REMOTE_FEATURE_FLAG_STATE_WITH_PAY_ANY_TOKEN),
          },
        },
      );
    });

    it('awaits optimistic position creation before publishing depositing event', async () => {
      await withController(
        async ({ controller, messenger }) => {
          setActiveOrderForTest(controller, {
            state: ActiveOrderState.PAY_WITH_ANY_TOKEN,
          });

          const callOrder: string[] = [];

          mockPolymarketProvider.createOptimisticPositionFromPreview.mockImplementation(
            () =>
              new Promise<void>((resolve) => {
                callOrder.push('optimistic');
                resolve();
              }),
          );

          messenger.subscribe(
            'PredictController:transactionStatusChanged',
            () => {
              callOrder.push('event');
            },
          );

          const preview = createMockOrderPreview({ side: Side.BUY });

          await controller.placeOrder({
            analyticsProperties: { marketId: 'market-1' },
            preview,
            transactionId: 'tx-deposit-1',
          });

          expect(callOrder).toEqual(['optimistic', 'event']);
        },
        {
          mocks: {
            getRemoteFeatureFlagState: jest
              .fn()
              .mockReturnValue(REMOTE_FEATURE_FLAG_STATE_WITH_PAY_ANY_TOKEN),
          },
        },
      );
    });

    it('clears optimistic position when buy order fails with flag enabled', async () => {
      mockPolymarketProvider.placeOrder.mockRejectedValue(
        new Error('Order failed'),
      );
      await withController(
        async ({ controller }) => {
          setActiveOrderForTest(controller, {
            state: ActiveOrderState.PREVIEW,
          });

          const preview = createMockOrderPreview({ side: Side.BUY });

          await expect(controller.placeOrder({ preview })).rejects.toThrow(
            'Order failed',
          );

          expect(
            mockPolymarketProvider.clearOptimisticPosition,
          ).toHaveBeenCalledWith(MOCK_ADDRESS, preview.outcomeTokenId);
        },
        {
          mocks: {
            getRemoteFeatureFlagState: jest
              .fn()
              .mockReturnValue(REMOTE_FEATURE_FLAG_STATE_WITH_PAY_ANY_TOKEN),
          },
        },
      );
    });

    it('sets activeOrder to success after provider order placement succeeds', async () => {
      const mockResult = {
        success: true as const,
        response: {
          id: 'order-123',
          spentAmount: '100',
          receivedAmount: '200',
        },
      };
      await withController(
        async ({ controller }) => {
          setActiveOrderForTest(controller, {
            state: ActiveOrderState.PREVIEW,
          });
          mockPolymarketProvider.placeOrder.mockResolvedValue(mockResult);

          const preview = createMockOrderPreview({ side: Side.BUY });

          await controller.placeOrder({ preview });

          expect(controller.state.activeBuyOrders[MOCK_ADDRESS]).toEqual({
            state: ActiveOrderState.SUCCESS,
          });
        },
        {
          mocks: {
            getRemoteFeatureFlagState: jest
              .fn()
              .mockReturnValue(REMOTE_FEATURE_FLAG_STATE_WITH_PAY_ANY_TOKEN),
          },
        },
      );
    });

    it('retries pay-with-any-token init after order placement fails with an active transactionId', async () => {
      await withController(
        async ({ controller }) => {
          setActiveOrderForTest(controller, {
            state: ActiveOrderState.DEPOSITING,
            transactionId: 'tx-1',
          });

          const retrySpy = jest
            .spyOn(controller, 'initPayWithAnyToken')
            .mockResolvedValue({
              success: true,
              response: {
                batchId: 'batch-2',
              },
            } as never);

          mockPolymarketProvider.placeOrder.mockRejectedValue(
            new Error('Order placement failed'),
          );

          const preview = createMockOrderPreview({ side: Side.BUY });

          await expect(controller.placeOrder({ preview })).rejects.toThrow(
            'Order placement failed',
          );

          expect(retrySpy).toHaveBeenCalledTimes(1);
          expect(
            controller.state.activeBuyOrders[MOCK_ADDRESS]?.transactionId,
          ).toBeUndefined();
          expect(controller.state.activeBuyOrders[MOCK_ADDRESS]?.state).toBe(
            ActiveOrderState.PREVIEW,
          );
          expect(controller.state.activeBuyOrders[MOCK_ADDRESS]?.error).toBe(
            'Order placement failed',
          );
        },
        {
          mocks: {
            getRemoteFeatureFlagState: jest
              .fn()
              .mockReturnValue(REMOTE_FEATURE_FLAG_STATE_WITH_PAY_ANY_TOKEN),
          },
        },
      );
    });

    it('passes explicit address to provider.placeOrder signer', async () => {
      const explicitAddress = '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';

      await withController(
        async ({ controller }) => {
          controller.updateStateForTesting((state) => {
            state.activeBuyOrders[explicitAddress] = {
              state: ActiveOrderState.PREVIEW,
            };
          });

          mockPolymarketProvider.placeOrder.mockResolvedValue({
            success: true,
            response: {
              id: 'order-explicit',
              spentAmount: '50',
              receivedAmount: '100',
            },
          });

          const preview = createMockOrderPreview({ side: Side.BUY });

          await controller.placeOrder({ preview, address: explicitAddress });

          expect(controller.state.activeBuyOrders[explicitAddress]?.state).toBe(
            ActiveOrderState.SUCCESS,
          );
          expect(mockPolymarketProvider.placeOrder).toHaveBeenCalledWith(
            expect.objectContaining({
              signer: expect.objectContaining({
                address: explicitAddress,
              }),
            }),
          );
        },
        {
          mocks: {
            getRemoteFeatureFlagState: jest
              .fn()
              .mockReturnValue(REMOTE_FEATURE_FLAG_STATE_WITH_PAY_ANY_TOKEN),
          },
        },
      );
    });

    it('retries initPayWithAnyToken after order placement fails', async () => {
      await withController(
        async ({ controller }) => {
          setActiveOrderForTest(controller, {
            state: ActiveOrderState.DEPOSITING,
            transactionId: 'tx-explicit',
          });

          const retrySpy = jest
            .spyOn(controller, 'initPayWithAnyToken')
            .mockResolvedValue({
              success: true,
              response: { batchId: 'batch-retry' },
            } as never);

          mockPolymarketProvider.placeOrder.mockRejectedValue(
            new Error('Order failed'),
          );

          const preview = createMockOrderPreview({ side: Side.BUY });

          await expect(controller.placeOrder({ preview })).rejects.toThrow(
            'Order failed',
          );

          expect(retrySpy).toHaveBeenCalledTimes(1);
        },
        {
          mocks: {
            getRemoteFeatureFlagState: jest
              .fn()
              .mockReturnValue(REMOTE_FEATURE_FLAG_STATE_WITH_PAY_ANY_TOKEN),
          },
        },
      );
    });

    it('updates activeBuyOrder to SUCCESS when background order completes for any buy order', async () => {
      const bgAddress = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
      await withController(
        async ({ controller }) => {
          controller.updateStateForTesting((state) => {
            state.activeBuyOrders[bgAddress] = {
              state: ActiveOrderState.PREVIEW,
            };
          });

          (
            controller as unknown as {
              pendingOrderPreviews: {
                [transactionId: string]: {
                  preview: OrderPreview;
                  signerAddress: string;
                  analyticsProperties?: { marketId?: string };
                };
              };
            }
          ).pendingOrderPreviews['tx-bg-1'] = {
            preview: createMockOrderPreview({ side: Side.BUY }),
            signerAddress: bgAddress,
          };

          mockPolymarketProvider.placeOrder.mockResolvedValue({
            success: true,
            response: {
              id: 'order-bg-1',
              spentAmount: '100',
              receivedAmount: '200',
            },
          });

          const preview = createMockOrderPreview({ side: Side.BUY });

          await controller.placeOrder({
            preview,
            address: bgAddress,
            transactionId: 'tx-bg-1',
          });

          expect(controller.state.activeBuyOrders[bgAddress]?.state).toBe(
            ActiveOrderState.SUCCESS,
          );
          expect(mockPolymarketProvider.placeOrder).toHaveBeenCalled();
          expect(
            (
              controller as unknown as {
                pendingOrderPreviews: {
                  [transactionId: string]: {
                    preview: OrderPreview;
                    signerAddress: string;
                  };
                };
              }
            ).pendingOrderPreviews['tx-bg-1'],
          ).toBeUndefined();
        },
        {
          mocks: {
            getRemoteFeatureFlagState: jest
              .fn()
              .mockReturnValue(REMOTE_FEATURE_FLAG_STATE_WITH_PAY_ANY_TOKEN),
          },
        },
      );
    });

    it('clears selectedPaymentToken when buy order fails with flag enabled', async () => {
      await withController(
        async ({ controller }) => {
          setActiveOrderForTest(controller, {
            state: ActiveOrderState.PREVIEW,
          });

          controller.setSelectedPaymentToken({
            address: '0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174',
            chainId: '0x89',
            symbol: 'USDC',
          });

          mockPolymarketProvider.placeOrder.mockRejectedValue(
            new Error('Order failed'),
          );

          const preview = createMockOrderPreview({ side: Side.BUY });

          await expect(
            controller.placeOrder({ preview, transactionId: 'tx-bg-1' }),
          ).rejects.toThrow('Order failed');

          expect(controller.state.selectedPaymentToken).toBeNull();
        },
        {
          mocks: {
            getRemoteFeatureFlagState: jest
              .fn()
              .mockReturnValue(REMOTE_FEATURE_FLAG_STATE_WITH_PAY_ANY_TOKEN),
          },
        },
      );
    });

    it('publishes confirmed event when background order succeeds for a different active order', async () => {
      await withController(
        async ({ controller, messenger }) => {
          setActiveOrderForTest(controller, {
            state: ActiveOrderState.PREVIEW,
          });

          (
            controller as unknown as {
              pendingOrderPreviews: {
                [transactionId: string]: {
                  preview: OrderPreview;
                  signerAddress: string;
                  analyticsProperties?: { marketId?: string };
                };
              };
            }
          ).pendingOrderPreviews['tx-bg-1'] = {
            preview: createMockOrderPreview({ side: Side.BUY }),
            signerAddress: '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
          };

          mockPolymarketProvider.placeOrder.mockResolvedValue({
            success: true,
            response: {
              id: 'order-bg-1',
              spentAmount: '100',
              receivedAmount: '200',
            },
          });

          const handler = jest.fn();
          messenger.subscribe(
            'PredictController:transactionStatusChanged',
            handler,
          );

          const preview = createMockOrderPreview({ side: Side.BUY });

          await controller.placeOrder({
            preview,
            address: '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
            transactionId: 'tx-bg-1',
          });

          expect(handler).toHaveBeenCalledWith(
            expect.objectContaining({
              type: 'order',
              status: 'confirmed',
            }),
          );
        },
        {
          mocks: {
            getRemoteFeatureFlagState: jest
              .fn()
              .mockReturnValue(REMOTE_FEATURE_FLAG_STATE_WITH_PAY_ANY_TOKEN),
          },
        },
      );
    });

    it('publishes failed event when background order fails for a different active order', async () => {
      await withController(
        async ({ controller, messenger }) => {
          setActiveOrderForTest(controller, {
            state: ActiveOrderState.PREVIEW,
          });

          mockPolymarketProvider.placeOrder.mockRejectedValue(
            new Error('Order failed'),
          );

          const handler = jest.fn();
          messenger.subscribe(
            'PredictController:transactionStatusChanged',
            handler,
          );

          const preview = createMockOrderPreview({ side: Side.BUY });

          await expect(
            controller.placeOrder({
              preview,
              transactionId: 'tx-bg-1',
            }),
          ).rejects.toThrow('Order failed');

          expect(handler).toHaveBeenCalledWith(
            expect.objectContaining({
              type: 'order',
              status: 'failed',
            }),
          );
        },
        {
          mocks: {
            getRemoteFeatureFlagState: jest
              .fn()
              .mockReturnValue(REMOTE_FEATURE_FLAG_STATE_WITH_PAY_ANY_TOKEN),
          },
        },
      );
    });

    it('skips PAY_WITH_ANY_TOKEN deposit branch and places order directly when transactionId has existing pending preview', async () => {
      const bgAddress = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
      await withController(
        async ({ controller }) => {
          controller.updateStateForTesting((state) => {
            state.activeBuyOrders[bgAddress] = {
              state: ActiveOrderState.PAY_WITH_ANY_TOKEN,
            };
          });

          (
            controller as unknown as {
              pendingOrderPreviews: {
                [transactionId: string]: {
                  preview: OrderPreview;
                  signerAddress: string;
                  analyticsProperties?: { marketId?: string };
                };
              };
            }
          ).pendingOrderPreviews['tx-bg-1'] = {
            preview: createMockOrderPreview({ side: Side.BUY }),
            signerAddress: bgAddress,
          };

          mockPolymarketProvider.placeOrder.mockResolvedValue({
            success: true,
            response: {
              id: 'order-bg-1',
              spentAmount: '100',
              receivedAmount: '200',
            },
          });

          const preview = createMockOrderPreview({ side: Side.BUY });

          await controller.placeOrder({
            preview,
            address: bgAddress,
            transactionId: 'tx-bg-1',
          });

          expect(controller.state.activeBuyOrders[bgAddress]?.state).toBe(
            ActiveOrderState.SUCCESS,
          );
          expect(mockPolymarketProvider.placeOrder).toHaveBeenCalled();
        },
        {
          mocks: {
            getRemoteFeatureFlagState: jest
              .fn()
              .mockReturnValue(REMOTE_FEATURE_FLAG_STATE_WITH_PAY_ANY_TOKEN),
          },
        },
      );
    });
  });

  describe('placeOrder with predictWithAnyToken flag disabled', () => {
    it('skips deposit flow and places order directly when activeOrder is PAY_WITH_ANY_TOKEN', async () => {
      const mockResult = {
        success: true as const,
        response: {
          id: 'order-direct',
          spentAmount: '100',
          receivedAmount: '200',
        },
      };

      await withController(async ({ controller }) => {
        mockPolymarketProvider.placeOrder.mockResolvedValue(mockResult);
        setActiveOrderForTest(controller, {
          state: ActiveOrderState.PAY_WITH_ANY_TOKEN,
        });

        const preview = createMockOrderPreview({ side: Side.BUY });

        const result = await controller.placeOrder({
          analyticsProperties: { marketId: 'market-1' },
          preview,
        });

        expect(result.success).toBe(true);
        expect(mockPolymarketProvider.placeOrder).toHaveBeenCalled();
        expect(controller.state.activeBuyOrders[MOCK_ADDRESS]?.state).not.toBe(
          ActiveOrderState.DEPOSITING,
        );
      });
    });

    it('does not update activeOrder to PLACING_ORDER for buy orders', async () => {
      const mockResult = {
        success: true as const,
        response: {
          id: 'order-123',
          spentAmount: '100',
          receivedAmount: '200',
        },
      };

      await withController(async ({ controller }) => {
        mockPolymarketProvider.placeOrder.mockResolvedValue(mockResult);

        const preview = createMockOrderPreview({ side: Side.BUY });

        await controller.placeOrder({ preview });

        expect(controller.state.activeBuyOrders[MOCK_ADDRESS]).toBeUndefined();
      });
    });

    it('does not update activeOrder to SUCCESS after successful order', async () => {
      const mockResult = {
        success: true as const,
        response: {
          id: 'order-123',
          spentAmount: '100',
          receivedAmount: '200',
        },
      };

      await withController(async ({ controller }) => {
        mockPolymarketProvider.placeOrder.mockResolvedValue(mockResult);
        setActiveOrderForTest(controller, {
          state: ActiveOrderState.PREVIEW,
        });

        const preview = createMockOrderPreview({ side: Side.BUY });

        await controller.placeOrder({ preview });

        expect(controller.state.activeBuyOrders[MOCK_ADDRESS]?.state).toBe(
          ActiveOrderState.PREVIEW,
        );
      });
    });

    it('does not update activeOrder to PREVIEW on error', async () => {
      await withController(async ({ controller }) => {
        mockPolymarketProvider.placeOrder.mockRejectedValue(
          new Error('Order failed'),
        );
        setActiveOrderForTest(controller, {
          state: ActiveOrderState.PLACING_ORDER,
        });

        const preview = createMockOrderPreview({ side: Side.BUY });

        await expect(controller.placeOrder({ preview })).rejects.toThrow(
          'Order failed',
        );

        expect(controller.state.activeBuyOrders[MOCK_ADDRESS]?.state).toBe(
          ActiveOrderState.PLACING_ORDER,
        );
        expect(controller.state.lastError).toBe('Order failed');
      });
    });

    it('does not retry initPayWithAnyToken on error with active batch', async () => {
      await withController(async ({ controller }) => {
        setActiveOrderForTest(controller, {
          state: ActiveOrderState.DEPOSITING,
          transactionId: 'batch-1',
        });

        const retrySpy = jest
          .spyOn(controller, 'initPayWithAnyToken')
          .mockResolvedValue({
            success: true,
            response: { batchId: 'batch-2' },
          } as never);

        mockPolymarketProvider.placeOrder.mockRejectedValue(
          new Error('Order failed'),
        );

        const preview = createMockOrderPreview({ side: Side.BUY });

        await expect(controller.placeOrder({ preview })).rejects.toThrow(
          'Order failed',
        );

        expect(retrySpy).not.toHaveBeenCalled();
        expect(
          controller.state.activeBuyOrders[MOCK_ADDRESS]?.transactionId,
        ).toBe('batch-1');
      });
    });
  });

  describe('handleTransactionSideEffects for depositAndOrder', () => {
    const accountAddress = '0x1234567890123456789012345678901234567890';

    const createPredictTransactionMeta = ({
      nestedType,
      status,
      batchId,
    }: {
      nestedType: TransactionType;
      status: TransactionStatus;
      batchId?: string;
    }) =>
      ({
        id: 'tx-1',
        status,
        batchId,
        txParams: {
          from: accountAddress,
          to: '0x0000000000000000000000000000000000000001',
          value: '0x0',
          data: '0x',
        },
        nestedTransactions: [
          {
            type: nestedType,
          },
        ],
      }) as any;

    it('places the order when depositAndOrder transaction is confirmed and preview exists', async () => {
      await withController(async ({ controller, messenger }) => {
        const preview = createMockOrderPreview();
        const placeOrderSpy = jest
          .spyOn(controller, 'placeOrder')
          .mockResolvedValue({
            success: true,
            response: {
              id: 'order-123',
              spentAmount: '100',
              receivedAmount: '200',
            },
          } as any);

        setActiveOrderForTest(controller, {
          state: ActiveOrderState.DEPOSITING,
          transactionId: 'tx-1',
        });
        (
          controller as unknown as {
            pendingOrderPreviews: {
              [transactionId: string]: {
                preview: OrderPreview;
                signerAddress: string;
                analyticsProperties?: { marketId?: string };
              };
            };
          }
        ).pendingOrderPreviews['tx-1'] = {
          preview,
          signerAddress: accountAddress,
          analyticsProperties: { marketId: 'market-1' },
        };

        const transactionMeta = createPredictTransactionMeta({
          nestedType: TransactionType.predictDeposit,
          status: TransactionStatus.confirmed,
        });

        messenger.publish('TransactionController:transactionStatusUpdated', {
          transactionMeta: {
            ...transactionMeta,
            type: TransactionType.predictDepositAndOrder,
            nestedTransactions: [
              { type: TransactionType.predictDepositAndOrder },
            ],
          },
        } as { transactionMeta: TransactionMeta });

        await Promise.resolve();
        await Promise.resolve();

        expect(placeOrderSpy).toHaveBeenCalledWith({
          analyticsProperties: { marketId: 'market-1' },
          preview,
          address: accountAddress,
          transactionId: 'tx-1',
        });
      });
    });

    it('waits for deposit-wallet balance allowance sync before placing depositAndOrder', async () => {
      await withController(async ({ controller, messenger }) => {
        const preview = createMockOrderPreview();
        const placeOrderSpy = jest
          .spyOn(controller, 'placeOrder')
          .mockResolvedValue({
            success: true,
            response: {
              id: 'order-123',
              spentAmount: '100',
              receivedAmount: '200',
            },
          } as any);
        let resolveSync: () => void = jest.fn();
        const syncPromise = new Promise<void>((resolve) => {
          resolveSync = resolve;
        });
        mockPolymarketProvider.syncDepositWalletBalanceAllowanceForDepositTransaction.mockReturnValueOnce(
          syncPromise,
        );

        setActiveOrderForTest(controller, {
          state: ActiveOrderState.DEPOSITING,
          transactionId: 'tx-1',
        });
        (
          controller as unknown as {
            pendingOrderPreviews: {
              [transactionId: string]: {
                preview: OrderPreview;
                signerAddress: string;
              };
            };
          }
        ).pendingOrderPreviews['tx-1'] = {
          preview,
          signerAddress: accountAddress,
        };

        messenger.publish('TransactionController:transactionStatusUpdated', {
          transactionMeta: {
            ...createPredictTransactionMeta({
              nestedType: TransactionType.predictDeposit,
              status: TransactionStatus.confirmed,
            }),
            type: TransactionType.predictDepositAndOrder,
            nestedTransactions: [
              { type: TransactionType.predictDepositAndOrder },
            ],
          },
        } as { transactionMeta: TransactionMeta });

        await Promise.resolve();

        expect(placeOrderSpy).not.toHaveBeenCalled();

        resolveSync();
        await Promise.resolve();
        await Promise.resolve();

        expect(placeOrderSpy).toHaveBeenCalledWith(
          expect.objectContaining({
            preview,
            address: accountAddress,
            transactionId: 'tx-1',
          }),
        );
      });
    });

    it('forwards activeAbTests to placeOrder when depositAndOrder is confirmed', async () => {
      await withController(async ({ controller, messenger }) => {
        const preview = createMockOrderPreview();
        const abTests = [
          { key: 'predict-pwat-experiment', value: 'treatment' },
        ];
        const placeOrderSpy = jest
          .spyOn(controller, 'placeOrder')
          .mockResolvedValue({
            success: true,
            response: { id: 'order-1', spentAmount: '1', receivedAmount: '2' },
          } as any);

        setActiveOrderForTest(controller, {
          state: ActiveOrderState.DEPOSITING,
          transactionId: 'tx-1',
        });
        (
          controller as unknown as {
            pendingOrderPreviews: Record<
              string,
              {
                preview: OrderPreview;
                signerAddress: string;
                analyticsProperties?: { marketId?: string };
                activeAbTests?: { key: string; value: string }[];
              }
            >;
          }
        ).pendingOrderPreviews['tx-1'] = {
          preview,
          signerAddress: accountAddress,
          analyticsProperties: { marketId: 'market-ab' },
          activeAbTests: abTests,
        };

        messenger.publish('TransactionController:transactionStatusUpdated', {
          transactionMeta: {
            ...createPredictTransactionMeta({
              nestedType: TransactionType.predictDeposit,
              status: TransactionStatus.confirmed,
            }),
            type: TransactionType.predictDepositAndOrder,
            nestedTransactions: [
              { type: TransactionType.predictDepositAndOrder },
            ],
          },
        } as { transactionMeta: TransactionMeta });

        await Promise.resolve();
        await Promise.resolve();

        expect(placeOrderSpy).toHaveBeenCalledWith(
          expect.objectContaining({ activeAbTests: abTests }),
        );
      });
    });

    it('fires swap_failed analytics event when depositAndOrder transaction fails', () => {
      withController(({ controller, messenger }) => {
        const trackSpy = jest.spyOn(controller, 'trackPredictOrderEvent');

        setActiveOrderForTest(controller, {
          state: ActiveOrderState.DEPOSITING,
          transactionId: 'tx-1',
        });
        jest
          .spyOn(controller, 'initPayWithAnyToken')
          .mockResolvedValue(undefined as never);

        (
          controller as unknown as {
            pendingOrderPreviews: Record<
              string,
              {
                preview: OrderPreview;
                signerAddress: string;
                analyticsProperties?: { marketId?: string };
              }
            >;
          }
        ).pendingOrderPreviews['tx-1'] = {
          preview: createMockOrderPreview(),
          signerAddress: accountAddress,
          analyticsProperties: { marketId: 'market-fail' },
        };

        messenger.publish('TransactionController:transactionStatusUpdated', {
          transactionMeta: {
            ...createPredictTransactionMeta({
              nestedType: TransactionType.predictDeposit,
              status: TransactionStatus.failed,
            }),
            type: TransactionType.predictDepositAndOrder,
            nestedTransactions: [
              { type: TransactionType.predictDepositAndOrder },
            ],
            error: { message: 'Swap reverted' },
          },
        } as { transactionMeta: TransactionMeta });

        expect(trackSpy).toHaveBeenCalledWith(
          expect.objectContaining({ status: 'swap_failed' }),
        );
      });
    });

    it('fires cancelled analytics event when depositAndOrder transaction is rejected', () => {
      withController(({ controller, messenger }) => {
        const trackSpy = jest.spyOn(controller, 'trackPredictOrderEvent');

        setActiveOrderForTest(controller, {
          state: ActiveOrderState.DEPOSITING,
          transactionId: 'tx-rej',
        });

        (
          controller as unknown as {
            pendingOrderPreviews: Record<
              string,
              {
                preview: OrderPreview;
                signerAddress: string;
                analyticsProperties?: { marketId?: string };
              }
            >;
          }
        ).pendingOrderPreviews['tx-rej'] = {
          preview: createMockOrderPreview(),
          signerAddress: accountAddress,
          analyticsProperties: { marketId: 'market-rej' },
        };

        messenger.publish('TransactionController:transactionStatusUpdated', {
          transactionMeta: {
            ...createPredictTransactionMeta({
              nestedType: TransactionType.predictDeposit,
              status: TransactionStatus.rejected,
            }),
            id: 'tx-rej',
            type: TransactionType.predictDepositAndOrder,
            nestedTransactions: [
              { type: TransactionType.predictDepositAndOrder },
            ],
          },
        } as { transactionMeta: TransactionMeta });

        expect(trackSpy).toHaveBeenCalledWith(
          expect.objectContaining({
            status: 'cancelled',
          }),
        );
      });
    });

    it('does not place order when depositAndOrder confirmed without stored pendingOrderPreview', () => {
      withController(({ controller, messenger }) => {
        const placeOrderSpy = jest.spyOn(controller, 'placeOrder');

        setActiveOrderForTest(controller, {
          state: ActiveOrderState.DEPOSITING,
          transactionId: 'tx-1',
        });

        const transactionMeta = createPredictTransactionMeta({
          nestedType: TransactionType.predictDeposit,
          status: TransactionStatus.confirmed,
        });

        messenger.publish('TransactionController:transactionStatusUpdated', {
          transactionMeta: {
            ...transactionMeta,
            type: TransactionType.predictDepositAndOrder,
            nestedTransactions: [
              { type: TransactionType.predictDepositAndOrder },
            ],
          },
        } as { transactionMeta: TransactionMeta });

        expect(placeOrderSpy).not.toHaveBeenCalled();
      });
    });

    it('returns activeBuyOrder to PAY_WITH_ANY_TOKEN and retries when depositAndOrder transaction fails', () => {
      withController(({ controller, messenger }) => {
        setActiveOrderForTest(controller, {
          state: ActiveOrderState.DEPOSITING,
          transactionId: 'tx-1',
        });

        const retrySpy = jest
          .spyOn(controller, 'initPayWithAnyToken')
          .mockResolvedValue(undefined as never);

        const transactionMeta = createPredictTransactionMeta({
          nestedType: TransactionType.predictDeposit,
          status: TransactionStatus.failed,
        });

        messenger.publish('TransactionController:transactionStatusUpdated', {
          transactionMeta: {
            ...transactionMeta,
            type: TransactionType.predictDepositAndOrder,
            nestedTransactions: [
              { type: TransactionType.predictDepositAndOrder },
            ],
            error: { message: 'Transaction reverted' },
          },
        } as { transactionMeta: TransactionMeta });

        expect(controller.state.activeBuyOrders[MOCK_ADDRESS]?.state).toBe(
          ActiveOrderState.PAY_WITH_ANY_TOKEN,
        );
        expect(retrySpy).toHaveBeenCalledTimes(1);
      });
    });

    it('retries when depositAndOrder transaction fails, even if the error message indicates user rejection', () => {
      withController(({ controller, messenger }) => {
        setActiveOrderForTest(controller, {
          state: ActiveOrderState.DEPOSITING,
          transactionId: 'tx-1',
        });
        controller.setSelectedPaymentToken({
          address: '0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174',
          chainId: '0x89',
          symbol: 'USDC',
        });

        const retrySpy = jest
          .spyOn(controller, 'initPayWithAnyToken')
          .mockResolvedValue({
            success: false,
            error: 'User rejected the request.',
          } as never);

        const transactionMeta = createPredictTransactionMeta({
          nestedType: TransactionType.predictDeposit,
          status: TransactionStatus.failed,
        });

        messenger.publish('TransactionController:transactionStatusUpdated', {
          transactionMeta: {
            ...transactionMeta,
            type: TransactionType.predictDepositAndOrder,
            nestedTransactions: [
              { type: TransactionType.predictDepositAndOrder },
            ],
            error: { message: 'User rejected the request.', code: 4001 },
          },
        } as { transactionMeta: TransactionMeta });

        expect(retrySpy).toHaveBeenCalledTimes(1);
        expect(controller.state.activeBuyOrders[MOCK_ADDRESS]?.state).toBe(
          ActiveOrderState.PAY_WITH_ANY_TOKEN,
        );
        expect(controller.state.activeBuyOrders[MOCK_ADDRESS]?.error).toBe(
          'User rejected the request.',
        );
      });
    });

    it('uses default error message when depositAndOrder fails without error message', () => {
      withController(({ controller, messenger }) => {
        setActiveOrderForTest(controller, {
          state: ActiveOrderState.DEPOSITING,
          transactionId: 'tx-1',
        });

        const retrySpy = jest
          .spyOn(controller, 'initPayWithAnyToken')
          .mockResolvedValue(undefined as never);

        const transactionMeta = createPredictTransactionMeta({
          nestedType: TransactionType.predictDeposit,
          status: TransactionStatus.failed,
        });

        messenger.publish('TransactionController:transactionStatusUpdated', {
          transactionMeta: {
            ...transactionMeta,
            type: TransactionType.predictDepositAndOrder,
            nestedTransactions: [
              { type: TransactionType.predictDepositAndOrder },
            ],
          },
        } as { transactionMeta: TransactionMeta });

        expect(
          controller.state.activeBuyOrders[MOCK_ADDRESS]?.error,
        ).toBeDefined();
        expect(retrySpy).toHaveBeenCalledTimes(1);
      });
    });

    it('clears optimistic position when depositAndOrder transaction fails', async () => {
      await withController(
        async ({ controller, messenger }) => {
          setActiveOrderForTest(controller, {
            state: ActiveOrderState.PAY_WITH_ANY_TOKEN,
          });

          const preview = createMockOrderPreview({
            side: Side.BUY,
            outcomeTokenId: 'token-abc',
          });

          await controller.placeOrder({
            analyticsProperties: { marketId: 'market-1' },
            preview,
            transactionId: 'tx-1',
          });

          jest
            .spyOn(controller, 'initPayWithAnyToken')
            .mockResolvedValue(undefined as never);

          mockPolymarketProvider.clearOptimisticPosition.mockClear();

          const transactionMeta = {
            id: 'tx-1',
            status: TransactionStatus.failed,
            txParams: {
              from: MOCK_ADDRESS,
              to: '0x0000000000000000000000000000000000000001',
              value: '0x0',
              data: '0x',
            },
            type: TransactionType.predictDepositAndOrder,
            nestedTransactions: [
              { type: TransactionType.predictDepositAndOrder },
            ],
            error: { message: 'Transaction reverted' },
          } as unknown as TransactionMeta;

          messenger.publish('TransactionController:transactionStatusUpdated', {
            transactionMeta,
          });

          expect(
            mockPolymarketProvider.clearOptimisticPosition,
          ).toHaveBeenCalledWith(MOCK_ADDRESS, 'token-abc');
        },
        {
          mocks: {
            getRemoteFeatureFlagState: jest
              .fn()
              .mockReturnValue(REMOTE_FEATURE_FLAG_STATE_WITH_PAY_ANY_TOKEN),
          },
        },
      );
    });

    it('publishes order failed event when depositAndOrder fails and there is no active buy order', () => {
      withController(({ controller, messenger }) => {
        const handler = jest.fn();
        messenger.subscribe(
          'PredictController:transactionStatusChanged',
          handler,
        );

        const transactionMeta = createPredictTransactionMeta({
          nestedType: TransactionType.predictDeposit,
          status: TransactionStatus.failed,
        });

        messenger.publish('TransactionController:transactionStatusUpdated', {
          transactionMeta: {
            ...transactionMeta,
            type: TransactionType.predictDepositAndOrder,
            nestedTransactions: [
              { type: TransactionType.predictDepositAndOrder },
            ],
            error: { message: 'Transaction reverted' },
          },
        } as { transactionMeta: TransactionMeta });

        expect(handler).toHaveBeenCalledWith(
          expect.objectContaining({
            type: 'order',
            status: 'failed',
          }),
        );
      });
    });

    it('publishes order failed event when depositAndOrder fails and there is an active buy order', () => {
      withController(({ controller, messenger }) => {
        setActiveOrderForTest(controller, {
          state: ActiveOrderState.DEPOSITING,
          transactionId: 'tx-active',
        });

        jest
          .spyOn(controller, 'initPayWithAnyToken')
          .mockResolvedValue(undefined as never);

        const handler = jest.fn();
        messenger.subscribe(
          'PredictController:transactionStatusChanged',
          handler,
        );

        const transactionMeta = createPredictTransactionMeta({
          nestedType: TransactionType.predictDeposit,
          status: TransactionStatus.failed,
        });

        messenger.publish('TransactionController:transactionStatusUpdated', {
          transactionMeta: {
            ...transactionMeta,
            type: TransactionType.predictDepositAndOrder,
            nestedTransactions: [
              { type: TransactionType.predictDepositAndOrder },
            ],
            error: { message: 'Transaction reverted' },
          },
        } as { transactionMeta: TransactionMeta });

        expect(handler).toHaveBeenCalledWith(
          expect.objectContaining({ type: 'order', status: 'failed' }),
        );
      });
    });

    it('fires SWAP_FAILED analytics event with paymentTokenAddress from active order when depositAndOrder fails', () => {
      withController(({ controller, messenger }) => {
        setActiveOrderForTest(controller, {
          state: ActiveOrderState.DEPOSITING,
          transactionId: 'tx-1',
          paymentTokenAddress: '0xpaytoken',
        });

        (
          controller as unknown as {
            pendingOrderPreviews: {
              [transactionId: string]: {
                preview: OrderPreview;
                signerAddress: string;
                analyticsProperties?: { marketId?: string };
              };
            };
          }
        ).pendingOrderPreviews['tx-1'] = {
          preview: createMockOrderPreview({ side: Side.BUY }),
          signerAddress: accountAddress,
          analyticsProperties: { marketId: 'market-1' },
        };

        jest
          .spyOn(controller, 'initPayWithAnyToken')
          .mockResolvedValue(undefined as never);

        const transactionMeta = createPredictTransactionMeta({
          nestedType: TransactionType.predictDeposit,
          status: TransactionStatus.failed,
        });

        messenger.publish('TransactionController:transactionStatusUpdated', {
          transactionMeta: {
            ...transactionMeta,
            type: TransactionType.predictDepositAndOrder,
            nestedTransactions: [
              { type: TransactionType.predictDepositAndOrder },
            ],
            error: { message: 'Deposit reverted' },
          },
        } as { transactionMeta: TransactionMeta });

        const calls = (analytics.trackEvent as jest.Mock).mock.calls;
        const swapFailedCall = calls.find(
          (call: unknown[]) =>
            (call[0] as { properties: { status: string } }).properties
              .status === 'swap_failed',
        );

        expect(swapFailedCall).toBeDefined();
        expect(
          (swapFailedCall[0] as { properties: Record<string, unknown> })
            .properties,
        ).toMatchObject({
          payment_token_address: '0xpaytoken',
        });
        expect(controller.state.activeBuyOrders[MOCK_ADDRESS]?.errorStage).toBe(
          'payment',
        );
        expect(controller.state.activeBuyOrders[MOCK_ADDRESS]?.error).toBe(
          'Deposit reverted',
        );
      });
    });

    it('fires FAILED analytics event when depositAndOrder fails with no active buy order', () => {
      withController(({ controller, messenger }) => {
        const trackSpy = jest.spyOn(controller, 'trackPredictOrderEvent');

        const transactionMeta = createPredictTransactionMeta({
          nestedType: TransactionType.predictDeposit,
          status: TransactionStatus.failed,
        });

        messenger.publish('TransactionController:transactionStatusUpdated', {
          transactionMeta: {
            ...transactionMeta,
            type: TransactionType.predictDepositAndOrder,
            nestedTransactions: [
              { type: TransactionType.predictDepositAndOrder },
            ],
            error: { message: 'Deposit reverted' },
          },
        } as { transactionMeta: TransactionMeta });

        expect(trackSpy).toHaveBeenCalledWith(
          expect.objectContaining({ status: 'failed' }),
        );
      });
    });

    it('does not update activeBuyOrder when deposit confirms for a different active order', async () => {
      await withController(async ({ controller, messenger }) => {
        setActiveOrderForTest(controller, {
          state: ActiveOrderState.PREVIEW,
        });

        const preview = createMockOrderPreview();
        (
          controller as unknown as {
            pendingOrderPreviews: {
              [transactionId: string]: {
                preview: OrderPreview;
                signerAddress: string;
                analyticsProperties?: { marketId?: string };
              };
            };
          }
        ).pendingOrderPreviews['tx-1'] = {
          preview,
          signerAddress: accountAddress,
          analyticsProperties: { marketId: 'market-1' },
        };

        const placeOrderSpy = jest
          .spyOn(controller, 'placeOrder')
          .mockResolvedValue({
            success: true,
            response: {
              id: 'order-bg',
              spentAmount: '100',
              receivedAmount: '200',
            },
          } as any);

        const transactionMeta = createPredictTransactionMeta({
          nestedType: TransactionType.predictDeposit,
          status: TransactionStatus.confirmed,
        });

        messenger.publish('TransactionController:transactionStatusUpdated', {
          transactionMeta: {
            ...transactionMeta,
            type: TransactionType.predictDepositAndOrder,
            nestedTransactions: [
              { type: TransactionType.predictDepositAndOrder },
            ],
          },
        } as { transactionMeta: TransactionMeta });

        await Promise.resolve();
        await Promise.resolve();

        expect(placeOrderSpy).toHaveBeenCalledWith({
          analyticsProperties: { marketId: 'market-1' },
          preview,
          address: accountAddress,
          transactionId: 'tx-1',
        });
        expect(controller.state.activeBuyOrders[MOCK_ADDRESS]?.state).toBe(
          ActiveOrderState.PREVIEW,
        );
      });
    });

    it('retries initPayWithAnyToken when deposit fails and activeBuyOrder exists', () => {
      withController(({ controller, messenger }) => {
        setActiveOrderForTest(controller, {
          state: ActiveOrderState.PREVIEW,
        });

        const retrySpy = jest
          .spyOn(controller, 'initPayWithAnyToken')
          .mockResolvedValue(undefined as never);

        const transactionMeta = createPredictTransactionMeta({
          nestedType: TransactionType.predictDeposit,
          status: TransactionStatus.failed,
        });

        messenger.publish('TransactionController:transactionStatusUpdated', {
          transactionMeta: {
            ...transactionMeta,
            type: TransactionType.predictDepositAndOrder,
            nestedTransactions: [
              { type: TransactionType.predictDepositAndOrder },
            ],
            error: { message: 'Transaction reverted' },
          },
        } as { transactionMeta: TransactionMeta });

        expect(retrySpy).toHaveBeenCalledTimes(1);
        expect(controller.state.activeBuyOrders[MOCK_ADDRESS]?.state).toBe(
          ActiveOrderState.PAY_WITH_ANY_TOKEN,
        );
      });
    });

    it('publishes failed event when deposit fails for a different active order', () => {
      withController(({ controller, messenger }) => {
        setActiveOrderForTest(controller, {
          state: ActiveOrderState.PREVIEW,
        });

        const handler = jest.fn();
        messenger.subscribe(
          'PredictController:transactionStatusChanged',
          handler,
        );

        const transactionMeta = createPredictTransactionMeta({
          nestedType: TransactionType.predictDeposit,
          status: TransactionStatus.failed,
        });

        messenger.publish('TransactionController:transactionStatusUpdated', {
          transactionMeta: {
            ...transactionMeta,
            type: TransactionType.predictDepositAndOrder,
            nestedTransactions: [
              { type: TransactionType.predictDepositAndOrder },
            ],
            error: { message: 'Transaction reverted' },
          },
        } as { transactionMeta: TransactionMeta });

        expect(handler).toHaveBeenCalledWith(
          expect.objectContaining({
            type: 'order',
            status: 'failed',
          }),
        );
      });
    });

    describe('when user switched accounts after initiating deposit', () => {
      const originalAddress = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
      const currentlySelectedAddress = MOCK_ADDRESS;
      const createSwitchedAccountTransactionMeta = ({
        nestedType,
        status,
        batchId,
      }: {
        nestedType: TransactionType;
        status: TransactionStatus;
        batchId?: string;
      }) =>
        ({
          id: 'tx-switched',
          status,
          batchId,
          txParams: {
            from: originalAddress,
            to: '0x0000000000000000000000000000000000000001',
            value: '0x0',
            data: '0x',
          },
          nestedTransactions: [
            {
              type: nestedType,
            },
          ],
        }) as any;

      it('forwards the transaction address to placeOrder when depositAndOrder confirms after account switch', async () => {
        await withController(async ({ controller, messenger }) => {
          const preview = createMockOrderPreview();
          const placeOrderSpy = jest
            .spyOn(controller, 'placeOrder')
            .mockResolvedValue({
              success: true,
              response: {
                id: 'order-456',
                spentAmount: '100',
                receivedAmount: '200',
              },
            } as any);

          controller.updateStateForTesting((state) => {
            state.activeBuyOrders[MOCK_ADDRESS] = {
              state: ActiveOrderState.DEPOSITING,
              transactionId: 'tx-switched',
            };
          });
          (
            controller as unknown as {
              pendingOrderPreviews: {
                [transactionId: string]: {
                  preview: OrderPreview;
                  signerAddress: string;
                  analyticsProperties?: { marketId?: string };
                };
              };
            }
          ).pendingOrderPreviews['tx-switched'] = {
            preview,
            signerAddress: originalAddress,
            analyticsProperties: { marketId: 'market-2' },
          };

          messenger.publish('TransactionController:transactionStatusUpdated', {
            transactionMeta: {
              ...createSwitchedAccountTransactionMeta({
                nestedType: TransactionType.predictDeposit,
                status: TransactionStatus.confirmed,
              }),
              type: TransactionType.predictDepositAndOrder,
              nestedTransactions: [
                { type: TransactionType.predictDepositAndOrder },
              ],
            },
          } as { transactionMeta: TransactionMeta });

          await Promise.resolve();
          await Promise.resolve();

          expect(placeOrderSpy).toHaveBeenCalledWith({
            analyticsProperties: { marketId: 'market-2' },
            preview,
            address: originalAddress,
            transactionId: 'tx-switched',
          });
        });
      });

      it('forwards the transaction address to initPayWithAnyToken when depositAndOrder fails after account switch', () => {
        withController(({ controller, messenger }) => {
          controller.updateStateForTesting((state) => {
            state.activeBuyOrders[originalAddress] = {
              state: ActiveOrderState.DEPOSITING,
              transactionId: 'tx-switched',
            };
          });

          const retrySpy = jest
            .spyOn(controller, 'initPayWithAnyToken')
            .mockResolvedValue(undefined as never);

          messenger.publish('TransactionController:transactionStatusUpdated', {
            transactionMeta: {
              ...createSwitchedAccountTransactionMeta({
                nestedType: TransactionType.predictDeposit,
                status: TransactionStatus.failed,
              }),
              type: TransactionType.predictDepositAndOrder,
              nestedTransactions: [
                { type: TransactionType.predictDepositAndOrder },
              ],
              error: { message: 'Transaction reverted' },
            },
          } as { transactionMeta: TransactionMeta });

          expect(retrySpy).toHaveBeenCalled();
          expect(controller.state.activeBuyOrders[originalAddress]?.state).toBe(
            ActiveOrderState.PAY_WITH_ANY_TOKEN,
          );
        });
      });
    });
  });

  describe('initPayWithAnyToken error branches', () => {
    it('returns a failed result when deposit preparation returns undefined', async () => {
      await withController(async ({ controller }) => {
        setActiveOrderForTest(controller, {
          state: ActiveOrderState.PREVIEW,
        });

        mockPolymarketProvider.prepareDeposit.mockResolvedValue(
          undefined as never,
        );

        await expect(controller.initPayWithAnyToken()).resolves.toEqual({
          success: false,
          error: 'Deposit preparation returned undefined',
        });
        expect(controller.state.activeBuyOrders[MOCK_ADDRESS]?.errorStage).toBe(
          'payment',
        );
        expect(controller.state.activeBuyOrders[MOCK_ADDRESS]?.error).toBe(
          'Deposit preparation returned undefined',
        );
      });
    });

    it('returns a failed result when deposit preparation returns empty transactions', async () => {
      await withController(async ({ controller }) => {
        setActiveOrderForTest(controller, {
          state: ActiveOrderState.PREVIEW,
        });

        mockPolymarketProvider.prepareDeposit.mockResolvedValue({
          transactions: [],
          chainId: '0x89',
        });

        await expect(controller.initPayWithAnyToken()).resolves.toEqual({
          success: false,
          error: 'No transactions returned from deposit preparation',
        });
      });
    });

    it('returns a failed result when deposit preparation returns no chainId', async () => {
      await withController(async ({ controller }) => {
        setActiveOrderForTest(controller, {
          state: ActiveOrderState.PREVIEW,
        });

        mockPolymarketProvider.prepareDeposit.mockResolvedValue({
          transactions: [
            {
              params: {
                to: '0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174' as `0x${string}`,
                data: '0xa9059cbb' as `0x${string}`,
              },
              type: TransactionType.predictDeposit,
            },
          ],
        } as never);

        await expect(controller.initPayWithAnyToken()).resolves.toEqual({
          success: false,
          error: 'Chain ID not provided by deposit preparation',
        });
      });
    });

    it('returns a failed result when network client is not found for chain ID', async () => {
      await withController(
        async ({ controller }) => {
          setActiveOrderForTest(controller, {
            state: ActiveOrderState.PREVIEW,
          });

          await expect(controller.initPayWithAnyToken()).resolves.toEqual({
            success: false,
            error: 'Network client not found for chain ID: 0x89',
          });
        },
        {
          mocks: {
            findNetworkClientIdByChainId: jest.fn().mockReturnValue(undefined),
          },
        },
      );
    });

    it('returns a failed result when transaction batch returns no batchId', async () => {
      await withController(async ({ controller }) => {
        setActiveOrderForTest(controller, {
          state: ActiveOrderState.PREVIEW,
        });

        (addTransactionBatch as jest.Mock).mockResolvedValue({});

        await expect(controller.initPayWithAnyToken()).resolves.toEqual({
          success: false,
          error: 'Failed to get batch ID from transaction submission',
        });
      });
    });
  });

  describe('getMarketSeries', () => {
    it('delegates the params to the provider', async () => {
      const params = {
        seriesId: '10684',
        endDateMin: '2026-04-06T00:00:00.000Z',
        endDateMax: '2026-04-07T00:00:00.000Z',
        limit: 10,
      };

      await withController(async ({ controller }) => {
        mockPolymarketProvider.getMarketSeries = jest
          .fn()
          .mockResolvedValue([]);

        await controller.getMarketSeries(params);

        expect(mockPolymarketProvider.getMarketSeries).toHaveBeenCalledWith(
          params,
        );
      });
    });

    it('returns the provider result', async () => {
      const params = {
        seriesId: '10684',
        endDateMin: '2026-04-06T00:00:00.000Z',
        endDateMax: '2026-04-07T00:00:00.000Z',
      };
      const mockMarkets = [
        {
          id: 'series-market-1',
          title: 'BTC Up or Down 5m',
          series: {
            id: '10684',
            slug: 'btc-up-or-down-5m',
            title: 'BTC Up or Down 5m',
            recurrence: '5m',
          },
        },
      ];

      await withController(async ({ controller }) => {
        mockPolymarketProvider.getMarketSeries = jest
          .fn()
          .mockResolvedValue(mockMarkets);

        const result = await controller.getMarketSeries(params);

        expect(result).toEqual(mockMarkets);
      });
    });
  });
});
