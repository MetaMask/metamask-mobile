/*
 * Perps integration-test harness.
 *
 * Owns the standard `jest.mock(...)` declarations for the perps I/O boundary
 * AND a `buildPerpsIntegrationHarness()` factory. Importing this module from
 * a test file triggers the mock side effects (jest hoists them to the top
 * of the test file at transform time).
 *
 * ─────────────────────────────────────────────────────────────────────────
 * REAL (runs production code paths):
 *   - HyperLiquidProvider — its order / close / validation logic, asset
 *     mapping, all in-memory state transitions
 *   - `buildPerpsFeeResolutionHarness` additionally runs PerpsController's
 *     real fee resolver and provider pricing path
 *   - `buildPerpsDepositHarness` additionally runs PerpsController's real
 *     deposit preparation up to the TransactionController messenger call
 *   - `buildPerpsPersistedStateHarness` additionally runs PerpsController's
 *     real startup migration for a caller-supplied persisted state
 *
 * MOCKED (the I/O boundary — never makes real network/SDK calls):
 *   - HyperLiquidClientService     — SDK clients, network mode
 *   - HyperLiquidWalletService     — keyring/wallet
 *   - HyperLiquidSubscriptionService — websocket subscriptions + caches
 *   - TradingReadinessCache        — module-level readiness cache
 *   - PerpsSigningCache            — module-level signing cache
 *   - PerpsStreamManager            — UI subscription orchestrator
 *   - hyperLiquidValidation utils  — basic-shape validators (separate file
 *     from the class method `validateOrder`, which IS real)
 * ─────────────────────────────────────────────────────────────────────────
 *
 * USAGE — see also tests/integration/AGENTS.md
 *
 *     import { buildPerpsIntegrationHarness }
 *       from '../../../../../tests/integration/harnesses/perps/perps';
 *
 *     describe('Perps reverse position', () => {
 *       it('reproduces ORDER_PRICE_REQUIRED', async () => {
 *         const { provider } = buildPerpsIntegrationHarness();
 *         const result = await provider.validateOrder({
 *           symbol: 'BTC', isBuy: false, size: '0.2', orderType: 'market',
 *         });
 *         expect(result.error).toBe(PERPS_ERROR_CODES.ORDER_PRICE_REQUIRED);
 *       });
 *     });
 */

jest.mock('@metamask/perps-controller/services/HyperLiquidClientService');
jest.mock('@metamask/perps-controller/services/HyperLiquidWalletService');
jest.mock('@metamask/perps-controller/services/HyperLiquidSubscriptionService');

interface MockReadinessCache {
  get: jest.Mock;
  set: jest.Mock;
  getBuilderFee: jest.Mock;
  setBuilderFee: jest.Mock;
  getReferral: jest.Mock;
  setReferral: jest.Mock;
  getWalletRegistered: jest.Mock;
  setWalletRegistered: jest.Mock;
  isInFlight: jest.Mock;
  setInFlight: jest.Mock;
  clearUnifiedAccount: jest.Mock;
  clearBuilderFee: jest.Mock;
  clearReferral: jest.Mock;
  clear: jest.Mock;
  clearAll: jest.Mock;
  getAll: jest.Mock;
  size: jest.Mock;
  debugState: jest.Mock;
}

function mockCreateReadinessCache(): MockReadinessCache {
  return {
    get: jest.fn(),
    set: jest.fn(),
    getBuilderFee: jest.fn(),
    setBuilderFee: jest.fn(),
    getReferral: jest.fn(),
    setReferral: jest.fn(),
    getWalletRegistered: jest.fn(),
    setWalletRegistered: jest.fn(),
    isInFlight: jest.fn(),
    setInFlight: jest.fn(),
    clearUnifiedAccount: jest.fn(),
    clearBuilderFee: jest.fn(),
    clearReferral: jest.fn(),
    clear: jest.fn(),
    clearAll: jest.fn(),
    getAll: jest.fn(() => new Map()),
    size: jest.fn(() => 0),
    debugState: jest.fn(() => '(empty)'),
  };
}

let mockTradingReadinessCache: MockReadinessCache;
let mockPerpsSigningCache: MockReadinessCache;
jest.mock('@metamask/perps-controller/services/TradingReadinessCache', () => {
  mockTradingReadinessCache = mockCreateReadinessCache();
  mockPerpsSigningCache = mockCreateReadinessCache();
  return {
    TradingReadinessCache: mockTradingReadinessCache,
    PerpsSigningCache: mockPerpsSigningCache,
  };
});
// PerpsStreamManager is NOT mocked — `HyperLiquidProvider` no longer imports
// `getStreamManagerInstance` directly (see HyperLiquidProvider.ts:170, "removed:
// use this.#deps.streamManager instead"). The streamManager dependency comes
// in via createMockInfrastructure() in the platform deps. Re-add this mock if
// a future change reintroduces a transitive import.
jest.mock('@metamask/perps-controller/utils/hyperLiquidValidation', () => ({
  validateOrderParams: jest.fn().mockReturnValue({ isValid: true }),
  validateWithdrawalParams: jest.fn().mockReturnValue({ isValid: true }),
  validateDepositParams: jest.fn().mockReturnValue({ isValid: true }),
  validateCoinExists: jest.fn().mockReturnValue({ isValid: true }),
  validateAssetSupport: jest.fn().mockReturnValue({ isValid: true }),
  validateBalance: jest.fn().mockReturnValue({ isValid: true }),
  getSupportedPaths: jest.fn().mockReturnValue([]),
  getBridgeInfo: jest.fn().mockReturnValue({
    chainId: 'eip155:42161',
    contractAddress: '0x1234567890123456789012345678901234567890',
  }),
  createErrorResult: jest.requireActual(
    '@metamask/perps-controller/utils/hyperLiquidValidation',
  ).createErrorResult,
}));

import {
  HyperLiquidProvider,
  PerpsController,
  type PerpsControllerState,
  type PerpsTradingFeeGrant,
  type PerpsPlatformDependencies,
} from '@metamask/perps-controller';
import { HyperLiquidClientService } from '@metamask/perps-controller/services/HyperLiquidClientService';
import { HyperLiquidWalletService } from '@metamask/perps-controller/services/HyperLiquidWalletService';
import { HyperLiquidSubscriptionService } from '@metamask/perps-controller/services/HyperLiquidSubscriptionService';
import {
  createMockInfrastructure,
  createMockMessenger,
} from '../../../../app/components/UI/Perps/__mocks__/serviceMocks';

const DEFAULT_CACHED_PRICES: Record<string, string> = {
  BTC: '50000',
  ETH: '3000',
};

const DEFAULT_ASSET_MAPPING: [string, number][] = [
  ['BTC', 0],
  ['ETH', 1],
];

const DEFAULT_USER_ADDRESS = '0x1234567890123456789012345678901234567890';

function resetMockReadinessCache(cache: MockReadinessCache) {
  cache.get.mockReturnValue(undefined);
  cache.getBuilderFee.mockReturnValue(undefined);
  cache.getReferral.mockReturnValue(undefined);
  cache.getWalletRegistered.mockReturnValue(undefined);
  cache.isInFlight.mockReturnValue(undefined);
  cache.setInFlight.mockReturnValue(jest.fn());
}

/**
 * Minimal SDK info-client mock — covers the methods the provider calls during
 * placeOrder / closePosition / market-data flows. Mirrors the shape used in
 * the perps controller package's provider tests. Tests that
 * need different responses can override via `mocks.infoClient.<method>.mockReturnValueOnce(...)`.
 */
function createMockInfoClient() {
  return {
    clearinghouseState: jest.fn().mockResolvedValue({
      marginSummary: { totalMarginUsed: '500', accountValue: '10500' },
      withdrawable: '9500',
      assetPositions: [],
      crossMarginSummary: { accountValue: '10000', totalMarginUsed: '5000' },
    }),
    spotClearinghouseState: jest.fn().mockResolvedValue({
      balances: [{ coin: 'USDC', hold: '1000', total: '10000' }],
    }),
    userAbstraction: jest.fn().mockResolvedValue('unifiedAccount'),
    userToMultiSigSigners: jest.fn().mockResolvedValue(null),
    meta: jest.fn().mockResolvedValue({
      universe: [
        { name: 'BTC', szDecimals: 3, maxLeverage: 50 },
        { name: 'ETH', szDecimals: 4, maxLeverage: 50 },
      ],
    }),
    metaAndAssetCtxs: jest.fn().mockResolvedValue([
      {
        universe: [
          { name: 'BTC', szDecimals: 3, maxLeverage: 50 },
          { name: 'ETH', szDecimals: 4, maxLeverage: 50 },
        ],
      },
      [
        {
          funding: '0.0001',
          openInterest: '1000',
          prevDayPx: '49000',
          dayNtlVlm: '1000000',
          markPx: '50000',
          midPx: '50000',
          oraclePx: '50000',
        },
        {
          funding: '0.0001',
          openInterest: '500',
          prevDayPx: '2900',
          dayNtlVlm: '500000',
          markPx: '3000',
          midPx: '3000',
          oraclePx: '3000',
        },
      ],
    ]),
    perpDexs: jest.fn().mockResolvedValue([null]),
    allMids: jest.fn().mockResolvedValue({ BTC: '50000', ETH: '3000' }),
    frontendOpenOrders: jest.fn().mockResolvedValue([]),
    twapHistory: jest.fn().mockResolvedValue([]),
    activeAssetData: jest
      .fn()
      .mockResolvedValue({ leverage: { type: 'isolated', value: 5 } }),
    l2Book: jest.fn().mockResolvedValue({
      levels: [
        [{ px: '49999', sz: '1', n: 1 }],
        [{ px: '50001', sz: '1', n: 1 }],
      ],
    }),
    // No signed identity is known until the test supplies its venue receipt.
    orderStatus: jest.fn().mockResolvedValue({ status: 'unknownOid' }),
    referral: jest.fn().mockResolvedValue({
      referrerState: { stage: 'ready', data: { code: 'MMCSI' } },
    }),
    maxBuilderFee: jest.fn().mockResolvedValue(1),
    userFees: jest.fn().mockResolvedValue({
      feeSchedule: {
        cross: '0.00030',
        add: '0.00010',
        spotCross: '0.00040',
        spotAdd: '0.00020',
      },
      dailyUserVlm: [],
    }),
    spotMeta: jest.fn().mockResolvedValue({ tokens: [], universe: [] }),
    historicalOrders: jest.fn().mockResolvedValue([]),
    userFills: jest.fn().mockResolvedValue([]),
    userFillsByTime: jest.fn().mockResolvedValue([]),
    userFunding: jest.fn().mockResolvedValue([]),
    userNonFundingLedgerUpdates: jest.fn().mockResolvedValue([]),
    portfolio: jest
      .fn()
      .mockResolvedValue([null, [null, { accountValueHistory: [] }]]),
  };
}

/**
 * Minimal SDK exchange-client mock — covers order placement/cancellation and
 * the readiness setup methods (approveBuilderFee, setReferrer, etc.). Default
 * .order() returns success with orderId 123. Tests that need failure responses
 * use `mocks.exchangeClient.order.mockResolvedValueOnce({ status: 'error', ... })`.
 */
function createMockExchangeClient() {
  return {
    order: jest.fn().mockResolvedValue({
      status: 'ok',
      response: { data: { statuses: [{ resting: { oid: 123 } }] } },
    }),
    twapOrder: jest.fn().mockResolvedValue({
      status: 'ok',
      response: { data: { status: { running: { twapId: 123 } } } },
    }),
    modify: jest.fn().mockResolvedValue({
      status: 'ok',
      response: { data: { statuses: [{ resting: { oid: '123' } }] } },
    }),
    cancel: jest.fn().mockResolvedValue({
      status: 'ok',
      response: { data: { statuses: ['success'] } },
    }),
    cancelByCloid: jest
      .fn()
      .mockImplementation(({ cancels }: { cancels: unknown[] }) =>
        Promise.resolve({
          status: 'ok',
          response: { data: { statuses: cancels.map(() => 'success') } },
        }),
      ),
    withdraw3: jest.fn().mockResolvedValue({ status: 'ok' }),
    updateLeverage: jest.fn().mockResolvedValue({ status: 'ok' }),
    approveBuilderFee: jest.fn().mockResolvedValue({ status: 'ok' }),
    setReferrer: jest.fn().mockResolvedValue({ status: 'ok' }),
    sendAsset: jest.fn().mockResolvedValue({ status: 'ok' }),
    agentSetAbstraction: jest.fn().mockResolvedValue({ status: 'ok' }),
    userSetAbstraction: jest.fn().mockResolvedValue({ status: 'ok' }),
  };
}

export interface PerpsIntegrationHarness {
  /** The real HyperLiquidProvider — exercise this directly. */
  provider: HyperLiquidProvider;
  /** Override a cached price mid-test. */
  setCachedPrice: (symbol: string, price: string) => void;
  /**
   * Put the harness into a "ready to trade" state — marks builder fee approval
   * + referrer set as already done in the readiness cache, so `placeOrder`
   * doesn't try to drive those flows during the test. Call this before the
   * Act phase of any test that exercises trading.
   */
  setupTradingReady: () => void;
  /** Mocked dependencies; override behaviour per-test as needed. */
  mocks: {
    client: jest.Mocked<HyperLiquidClientService>;
    wallet: jest.Mocked<HyperLiquidWalletService>;
    subscription: jest.Mocked<HyperLiquidSubscriptionService>;
    /** SDK info-client returned by `client.getInfoClient()`. */
    infoClient: ReturnType<typeof createMockInfoClient>;
    /** SDK exchange-client returned by `client.getExchangeClient()`. */
    exchangeClient: ReturnType<typeof createMockExchangeClient>;
    infrastructure: jest.Mocked<PerpsPlatformDependencies>;
  };
}

export interface PerpsHarnessOptions {
  isTestnet?: boolean;
  assetMapping?: [string, number][];
  cachedPrices?: Record<string, string>;
}

type PerpsRewardsDependencies = NonNullable<
  PerpsPlatformDependencies['rewards']
>;
type GetPerpsDiscountForAccount = NonNullable<
  PerpsRewardsDependencies['getPerpsDiscountForAccount']
>;
type GetPerpsTradingFeeGrant = NonNullable<
  PerpsRewardsDependencies['getPerpsTradingFeeGrant']
>;

export interface PerpsFeeResolutionHarness {
  controller: PerpsController;
  getPerpsTradingFeeGrant: jest.MockedFunction<GetPerpsTradingFeeGrant>;
}

export interface PerpsDepositHarness {
  controller: PerpsController;
  /** `TransactionController:addTransaction`; its confirmation never settles. */
  addTransaction: jest.Mock;
  /** `NetworkController:findNetworkClientIdByChainId`. */
  findNetworkClientIdByChainId: jest.Mock;
  /** The network client id `findNetworkClientIdByChainId` returns. */
  networkClientId: string;
}

export function buildPerpsIntegrationHarness(
  options: PerpsHarnessOptions = {},
): PerpsIntegrationHarness {
  const cachedPrices: Record<string, string> = {
    ...DEFAULT_CACHED_PRICES,
    ...(options.cachedPrices ?? {}),
  };

  const MockedTradingReadinessCache = mockTradingReadinessCache;
  const MockedPerpsSigningCache = mockPerpsSigningCache;
  resetMockReadinessCache(MockedTradingReadinessCache);
  resetMockReadinessCache(MockedPerpsSigningCache);

  const infoClient = createMockInfoClient();
  const exchangeClient = createMockExchangeClient();
  const infrastructure = createMockInfrastructure();

  const client = {
    initialize: jest.fn().mockResolvedValue(undefined),
    isInitialized: jest.fn().mockReturnValue(true),
    isTestnetMode: jest.fn().mockReturnValue(options.isTestnet ?? false),
    ensureInitialized: jest.fn().mockResolvedValue(undefined),
    getNetwork: jest
      .fn()
      .mockReturnValue(options.isTestnet ? 'testnet' : 'mainnet'),
    getInfoClient: jest.fn().mockReturnValue(infoClient),
    getExchangeClient: jest.fn((beforeDispatch?: () => Promise<void>) => {
      if (!beforeDispatch) {
        return exchangeClient;
      }
      // Run the fence before the mocked SDK call. Production runs it after
      // signing; this harness does not simulate that signing boundary.
      return new Proxy(exchangeClient, {
        get(target, property, receiver) {
          const value: unknown = Reflect.get(target, property, receiver);
          if (typeof value !== 'function') {
            return value;
          }
          return async (...args: unknown[]) => {
            await beforeDispatch();
            return Reflect.apply(value, target, args);
          };
        },
      });
    }),
    fetchHistoricalOrders: jest.fn().mockResolvedValue([]),
    disconnect: jest.fn().mockResolvedValue(undefined),
    toggleTestnet: jest.fn(),
    setTestnetMode: jest.fn(),
    ensureSubscriptionClient: jest.fn().mockResolvedValue(undefined),
    getSubscriptionClient: jest.fn(),
    setOnReconnectCallback: jest.fn(),
    setOnTerminateCallback: jest.fn(),
    getConnectionState: jest.fn().mockReturnValue('connected'),
  } as unknown as jest.Mocked<HyperLiquidClientService>;

  const wallet = {
    setTestnetMode: jest.fn(),
    getCurrentAccountId: jest
      .fn()
      .mockReturnValue(`eip155:42161:${DEFAULT_USER_ADDRESS}`),
    createWalletAdapter: jest.fn().mockReturnValue({
      request: jest.fn().mockResolvedValue([DEFAULT_USER_ADDRESS]),
    }),
    getUserAddress: jest.fn().mockReturnValue(DEFAULT_USER_ADDRESS),
    // The pre-dispatch fence refuses a write when this differs from the signer.
    getAccountStreamAddress: jest.fn().mockReturnValue(DEFAULT_USER_ADDRESS),
    getUserAddressWithDefault: jest
      .fn()
      .mockResolvedValue(DEFAULT_USER_ADDRESS),
    isMainAccountSignerReady: jest.fn().mockReturnValue(true),
    requiresSignatureConfirmation: jest.fn().mockReturnValue(false),
  } as unknown as jest.Mocked<HyperLiquidWalletService>;

  // Shared by every cached-position read on the mock subscription service so a
  // test only has to seed one mock.
  const getCachedPositions = jest.fn().mockReturnValue([]);

  const subscription = {
    subscribeToPrices: jest.fn().mockResolvedValue(jest.fn()),
    subscribeToPositions: jest.fn().mockReturnValue(jest.fn()),
    subscribeToOrderFills: jest.fn().mockReturnValue(jest.fn()),
    subscribeToOrders: jest.fn().mockReturnValue(jest.fn()),
    subscribeToAccount: jest.fn().mockReturnValue(jest.fn()),
    subscribeToOrderBook: jest.fn().mockReturnValue(jest.fn()),
    subscribeToTwapOrders: jest.fn().mockReturnValue(jest.fn()),
    subscribeToOICaps: jest.fn().mockReturnValue(jest.fn()),
    // The order form waits on this stream before it enables place order.
    // Both sides match the harness account's $10,000 spendable balance.
    subscribeToActiveAssetData: jest.fn(
      (
        params: Parameters<
          HyperLiquidSubscriptionService['subscribeToActiveAssetData']
        >[0],
      ) => {
        params.callback({
          user: DEFAULT_USER_ADDRESS,
          coin: params.symbol,
          leverage: { type: 'cross', value: 5 },
          maxTradeSzs: ['0', '10000'] as [string, string],
          availableToTrade: ['10000', '10000'] as [string, string],
          markPx: '50000',
        });
        return jest.fn();
      },
    ),
    clearAll: jest.fn(),
    restoreSubscriptions: jest.fn().mockResolvedValue(undefined),
    updateFeatureFlags: jest.fn().mockResolvedValue(undefined),
    isPositionsCacheInitialized: jest.fn().mockReturnValue(true),
    getCachedPositions,
    // v15+ reads positions per-DEX (single-symbol path) or across every DEX
    // (whole-list path). This harness models a single DEX, so both resolve to
    // the same cache.
    getCachedPositionsForDex: jest.fn(() => getCachedPositions()),
    getFreshPositionsForAllDexs: jest.fn(() => getCachedPositions()),
    isOrdersCacheInitialized: jest.fn().mockReturnValue(false),
    getCachedOrders: jest.fn().mockReturnValue([]),
    // `null` means no live stream for the wallet, so reads fall back to REST.
    getCachedOpenOrdersForDex: jest.fn().mockReturnValue(null),
    getCachedActiveTwapOrders: jest.fn().mockReturnValue(null),
    getCachedActiveAssetLeverage: jest.fn().mockReturnValue(null),
    // No live leverage frame, so the provider writes leverage before ordering.
    getLiveActiveAssetLeverage: jest.fn().mockReturnValue(null),
    hasPostSettlementActiveAssetLeverageConflict: jest
      .fn()
      .mockReturnValue(false),
    beginActiveAssetLeverageWrite: jest.fn().mockReturnValue(jest.fn()),
    // No ack context, so a resting order waits for the next orders snapshot.
    captureOrderAckContext: jest.fn().mockReturnValue(undefined),
    reconcileRestingOrderAck: jest.fn(),
    getFreshCrossMarginContext: jest.fn().mockReturnValue(null),
    getOrdersCacheIfInitialized: jest.fn().mockReturnValue(null),
    // `null` is the uninitialized-cache signal, not an empty result.
    getFillsCacheIfInitialized: jest.fn().mockReturnValue(null),
    getCachedAbstractionMode: jest.fn().mockReturnValue(null),
    getCachedPrice: jest.fn((symbol: string) => cachedPrices[symbol]),
    getLastAllMidsSnapshot: jest.fn().mockReturnValue(null),
    setDexMetaCache: jest.fn(),
    setDexAssetCtxsCache: jest.fn(),
    getDexAssetCtxsCache: jest.fn().mockReturnValue(undefined),
    setUserAbstractionMode: jest.fn(),
  } as unknown as jest.Mocked<HyperLiquidSubscriptionService>;

  (
    HyperLiquidClientService as jest.MockedClass<
      typeof HyperLiquidClientService
    >
  ).mockImplementation(() => client);
  (
    HyperLiquidWalletService as jest.MockedClass<
      typeof HyperLiquidWalletService
    >
  ).mockImplementation(() => wallet);
  (
    HyperLiquidSubscriptionService as jest.MockedClass<
      typeof HyperLiquidSubscriptionService
    >
  ).mockImplementation(() => subscription);

  const provider = new HyperLiquidProvider({
    isTestnet: options.isTestnet,
    initialAssetMapping: options.assetMapping ?? DEFAULT_ASSET_MAPPING,
    platformDependencies: infrastructure,
    messenger: createMockMessenger(),
  });

  const setCachedPrice = (symbol: string, price: string) => {
    cachedPrices[symbol] = price;
  };

  /**
   * Pre-populate the readiness cache so `placeOrder` doesn't drive the
   * builder-fee approval / referral-set flows during the test. Call from
   * the Arrange phase of any test that exercises trading.
   */
  const setupTradingReady = () => {
    MockedPerpsSigningCache.getBuilderFee.mockReturnValue({
      attempted: true,
      success: true,
    });
    MockedPerpsSigningCache.getReferral.mockReturnValue({
      attempted: true,
      success: true,
    });
    MockedTradingReadinessCache.get.mockReturnValue({
      attempted: true,
      enabled: true,
      timestamp: Date.now(),
    });
    MockedPerpsSigningCache.getWalletRegistered.mockReturnValue({
      known: true,
      registered: true,
    });
  };

  return {
    provider,
    setCachedPrice,
    setupTradingReady,
    mocks: {
      client,
      wallet,
      subscription,
      infoClient,
      exchangeClient,
      infrastructure,
    },
  };
}

function buildHarnessController(
  infrastructure: jest.Mocked<PerpsPlatformDependencies>,
  {
    isTestnet = false,
    messenger = createMockMessenger(),
  }: {
    isTestnet?: boolean;
    messenger?: ReturnType<typeof createMockMessenger>;
  } = {},
): PerpsController {
  return new PerpsController({
    messenger,
    state: {
      activeProvider: 'hyperliquid',
      isTestnet,
      isEligible: true,
    },
    infrastructure,
    deferEligibilityCheck: true,
  });
}

/**
 * Persisted state of a direct Hyperliquid session written before the
 * multi-provider migration ran.
 *
 * @param overrides - Fields the test needs on top of the direct session.
 * @returns Persisted controller state for buildPerpsPersistedStateHarness.
 */
export function buildDirectHyperliquidPersistedState(
  overrides: Partial<PerpsControllerState> = {},
): Partial<PerpsControllerState> {
  return {
    activeProvider: 'hyperliquid',
    hasMigratedToMultiProvider: false,
    ...overrides,
  };
}

/**
 * Builds a real PerpsController from persisted state so startup migrations
 * run against the installed Core package. I/O stays on the Shape A mocks.
 *
 * @param state - Persisted controller state, including pre-upgrade shapes
 * the current TypeScript state no longer describes.
 * @param options - Optionally supply a loaded multi-provider flag; by default it is unknown.
 * @returns The migrated controller.
 */
export function buildPerpsPersistedStateHarness(
  state: Partial<PerpsControllerState>,
  { multiProviderModeEnabled }: { multiProviderModeEnabled?: boolean } = {},
): { controller: PerpsController } {
  const { mocks } = buildPerpsIntegrationHarness({
    isTestnet: state.isTestnet,
  });
  const messenger = createMockMessenger();
  if (multiProviderModeEnabled !== undefined) {
    const defaultCall = messenger.call.getMockImplementation();
    messenger.call.mockImplementation(
      (...args): ReturnType<typeof messenger.call> => {
        if (args[0] === 'RemoteFeatureFlagController:getState') {
          return {
            cacheTimestamp: 0,
            remoteFeatureFlags: {
              perpsMultiProviderModeEnabled: {
                enabled: multiProviderModeEnabled,
                minimumVersion: '0.0.0',
              },
            },
          };
        }
        return defaultCall?.(...args);
      },
    );
    jest
      .spyOn(mocks.infrastructure.featureFlags, 'validateVersionGated')
      .mockImplementation((flag) => flag.enabled);
  }

  return {
    controller: new PerpsController({
      messenger,
      state,
      infrastructure: mocks.infrastructure,
      deferEligibilityCheck: true,
    }),
  };
}

/**
 * Builds a real PerpsController around the Shape A I/O mocks for live-stream
 * contracts that run controller → HyperLiquidProvider → subscription service.
 */
export function buildPerpsControllerHarness(): {
  controller: PerpsController;
  subscription: jest.Mocked<HyperLiquidSubscriptionService>;
  wallet: jest.Mocked<HyperLiquidWalletService>;
} {
  const { mocks } = buildPerpsIntegrationHarness();
  return {
    controller: buildHarnessController(mocks.infrastructure),
    subscription: mocks.subscription,
    wallet: mocks.wallet,
  };
}

/**
 * Builds a real PerpsController around the Shape A I/O mocks so fee previews
 * exercise Core's RewardsIntegrationService and provider fee calculation.
 */
export function buildPerpsFeeResolutionHarness(
  grant: PerpsTradingFeeGrant,
): PerpsFeeResolutionHarness {
  const { mocks } = buildPerpsIntegrationHarness();
  const rewards = mocks.infrastructure.rewards;
  const getPerpsDiscountForAccount = rewards?.getPerpsDiscountForAccount;
  const getPerpsTradingFeeGrant = rewards?.getPerpsTradingFeeGrant;
  if (!getPerpsDiscountForAccount || !getPerpsTradingFeeGrant) {
    throw new Error('Perps rewards infrastructure is required');
  }

  const mockGetPerpsDiscountForAccount =
    getPerpsDiscountForAccount as jest.MockedFunction<GetPerpsDiscountForAccount>;
  const mockGetPerpsTradingFeeGrant =
    getPerpsTradingFeeGrant as jest.MockedFunction<GetPerpsTradingFeeGrant>;
  mockGetPerpsDiscountForAccount.mockResolvedValue(null);
  mockGetPerpsTradingFeeGrant.mockResolvedValue(grant);

  return {
    controller: buildHarnessController(mocks.infrastructure),
    getPerpsTradingFeeGrant: mockGetPerpsTradingFeeGrant,
  };
}

/**
 * Builds a real PerpsController around the Shape A I/O mocks whose deposit
 * flow stops at mocked NetworkController and TransactionController messenger
 * calls, so tests observe the prepared transaction without submitting it.
 * Route validation stays stubbed by this module; restore `getSupportedPaths`
 * for real deposit routes.
 */
export function buildPerpsDepositHarness(
  options: Pick<PerpsHarnessOptions, 'isTestnet'> = {},
): PerpsDepositHarness {
  const { mocks } = buildPerpsIntegrationHarness(options);
  const networkClientId = 'deposit-network-client';
  const addTransaction = jest.fn().mockResolvedValue({
    result: new Promise(() => undefined),
    transactionMeta: { id: 'deposit-transaction' },
  });
  const findNetworkClientIdByChainId = jest
    .fn()
    .mockReturnValue(networkClientId);
  const messenger = createMockMessenger();
  const defaultCall = messenger.call.getMockImplementation();
  messenger.call.mockImplementation((...args) => {
    const [action, ...params] = args;
    if (action === 'TransactionController:addTransaction') {
      return addTransaction(...params);
    }
    if (action === 'NetworkController:findNetworkClientIdByChainId') {
      return findNetworkClientIdByChainId(...params);
    }
    return defaultCall?.(...args);
  });

  return {
    controller: buildHarnessController(mocks.infrastructure, {
      isTestnet: options.isTestnet,
      messenger,
    }),
    addTransaction,
    findNetworkClientIdByChainId,
    networkClientId,
  };
}
