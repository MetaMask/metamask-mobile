import { addBreadcrumb } from '@sentry/react-native';
import type { Hex } from '@metamask/utils';
import {
  CHAIN_IDS,
  TransactionType,
  type GasFeeToken,
  type TransactionMeta,
} from '@metamask/transaction-controller';
import { SignTypedDataVersion } from '@metamask/keyring-controller';
import { Interface, parseUnits } from 'ethers/lib/utils';
import predictLogger from '../../../../../util/Logger';
import { analytics } from '../../../../../util/analytics/analytics';
import { UserProfileProperty } from '../../../../../util/metrics/UserSettingsAnalyticsMetaData/UserProfileAnalyticsMetaData.types';
import {
  DEFAULT_FEE_COLLECTION_FLAG,
  DEFAULT_HIDDEN_MARKETS_FLAG,
  DEFAULT_PREDICT_HOME_CATEGORIES_FLAG,
  DEFAULT_PREDICT_SPORTS_FEED_FLAG,
  DEFAULT_WIMBLEDON_TAB_FLAG,
} from '../../constants/flags';
import { PREDICT_ERROR_CODES } from '../../constants/errors';
import type { GetPositionsParams, OrderPreview } from '../types';
import {
  PredictPositionStatus,
  PredictPriceHistoryInterval,
  Side,
  type PredictActivity,
  type PredictPosition,
} from '../../types';
import type { PredictFeatureFlags } from '../../types/flags';
import {
  ACCOUNT_STATE_CACHE_TTL_MS,
  ACCOUNT_STATE_NOT_DEPLOYED_CACHE_TTL_MS,
  normalizeFillAmount,
  PolymarketProvider,
} from './PolymarketProvider';
import { OrderType, SignatureType } from './types';
import {
  isPolymarketEdgeBlocked,
  markPolymarketEdgeBlocked,
  PolymarketEdgeBlockedError,
  resetPolymarketEdgeBlockedForTesting,
} from './edgeBlock';
import {
  batchDepositWalletClaimCalls,
  CLAIM_MAX_CALLS_PER_BATCH,
  CLAIM_MAX_ROUTER_CALLS_PER_BATCH,
  DepositWalletTransactionWaitTimeoutError,
  executeDepositWalletBatch,
  getDepositWalletRelayerTransactionId,
  requestDepositWalletCreate,
  resolveDepositWalletAddress,
  syncDepositWalletCollateralBalanceAllowance,
  syncDepositWalletPositionBalanceAllowance,
  toDepositWalletCalls,
  waitForDepositWalletDeployed,
  waitForDepositWalletTransaction,
} from './depositWallet';
import {
  DEFAULT_CLOB_BASE_URL,
  MATIC_CONTRACTS_V2,
  MATIC_POSITIONS_PROTOCOL_CONTRACTS,
  POLYMARKET_PROVIDER_ID,
  USDC_E_ADDRESS,
} from './constants';
import { OperationType } from './safe/types';
import {
  computeProxyAddress,
  createPermit2FeeAuthorization,
  getDeployProxyWalletTransaction,
  getSafeTransferAmount,
  getSafeTransferAmountRaw,
} from './safe/utils';
import {
  createApiKey,
  encodeErc20Transfer,
  fetchCarouselFromPolymarketApi,
  fetchChildEventsFromGammaApi,
  fetchEventsFromPolymarketApi,
  fetchMarketsFromPolymarketApi,
  fetchRelatedTagsFromPolymarketApi,
  getBalance,
  getL2Headers,
  getMarketDetailsFromGammaApi,
  getOrderBook,
  getRawBalance,
  parsePolymarketActivity,
  parsePolymarketEvents,
  parsePolymarketPositions,
  previewMaxBuyOrder,
  previewOrder,
  searchEventsFromPolymarketApi,
} from './utils';
import { POLYMARKET_V2_PROTOCOL } from './protocol/definitions';
import {
  fetchClobOrderStatus,
  submitProtocolClobOrder,
} from './protocol/transport';
import {
  PolymarketRequestCancelledError,
  PolymarketRequestTimeoutError,
} from './fetchWithTimeout';
import {
  buildClaimTransaction,
  planDepositWalletClaim,
} from './preflight/claim';
import { inspectMissingRequirements } from './preflight/inspectMissingRequirements';
import { buildDepositMaintenanceTransaction } from './preflight/deposit';
import type { SignedSafeExecution } from './preflight/core';
import { planDepositWalletPreflight } from './preflight/depositWallet';
import { buildLegacySafeMigrationSweepTransaction } from './preflight/legacySafeMigration';
import { buildTradeAllowancesTx } from './preflight/trade';
import {
  buildUnsignedWithdrawTransaction,
  buildWithdrawTransaction,
} from './preflight/withdraw';
import {
  generateTransferData,
  isSmartContractAddress,
} from '../../../../../util/transactions';

jest.mock('../../../../../core/SDKConnect/utils/DevLogger', () => ({
  DevLogger: { log: jest.fn() },
}));

jest.mock('../../../../../util/Logger', () => ({
  __esModule: true,
  default: { error: jest.fn(), log: jest.fn() },
}));

jest.mock('../../../../../util/analytics/analytics', () => ({
  analytics: {
    identify: jest.fn(),
    trackEvent: jest.fn(),
    isEnabled: jest.fn(() => true),
  },
}));

jest.mock('../../../../../util/transactions', () => ({
  generateTransferData: jest.fn(),
  isSmartContractAddress: jest.fn(),
}));

jest.mock('./safe/utils', () => ({
  computeProxyAddress: jest.fn(),
  createPermit2FeeAuthorization: jest.fn(),
  getDeployProxyWalletTransaction: jest.fn(),
  getSafeTransferAmount: jest.fn(),
  getSafeTransferAmountRaw: jest.fn(),
}));

jest.mock('./utils', () => {
  const actual = jest.requireActual('./utils');

  return {
    ...actual,
    createApiKey: jest.fn(),
    encodeErc20Transfer: jest.fn(),
    fetchCarouselFromPolymarketApi: jest.fn(),
    fetchChildEventsFromGammaApi: jest.fn(),
    fetchEventsFromPolymarketApi: jest.fn(),
    fetchMarketsFromPolymarketApi: jest.fn(),
    fetchRelatedTagsFromPolymarketApi: jest.fn(),
    searchEventsFromPolymarketApi: jest.fn(),
    getBalance: jest.fn(),
    getL2Headers: jest.fn(),
    getOrderBook: jest.fn(),
    getRawBalance: jest.fn(),
    getMarketDetailsFromGammaApi: jest.fn(),
    getPolymarketEndpoints: jest.fn(() => ({
      DATA_API_ENDPOINT: 'https://data-api.polymarket.com',
      GAMMA_API_ENDPOINT: 'https://gamma-api.polymarket.com',
      CLOB_ENDPOINT: 'https://clob.polymarket.com',
      CLOB_RELAYER: 'https://predict.api.cx.metamask.io',
      GEOBLOCK_API_ENDPOINT: 'https://polymarket.com/api/geoblock',
      CRYPTO_PRICE_ENDPOINT: 'https://polymarket.com/api/crypto/crypto-price',
      CRYPTO_PRICE_HISTORY_ENDPOINT:
        'https://polymarket.com/api/crypto/price-history',
    })),
    parsePolymarketActivity: jest.fn(),
    parsePolymarketEvents: jest.fn(),
    parsePolymarketPositions: jest.fn(),
    previewMaxBuyOrder: jest.fn(),
    previewOrder: jest.fn(),
  };
});

const mockWebSocketManagerInstance = {
  subscribeToGame: jest.fn(),
  subscribeToMarketPrices: jest.fn(),
  subscribeToOrderbook: jest.fn(),
  subscribeToCryptoPrices: jest.fn(),
  useCryptoFeed: jest.fn(),
  updateCryptoFeedCredentials: jest.fn(),
  seedOrderbookSnapshot: jest.fn(),
  getConnectionStatus: jest.fn(() => ({
    sportsConnected: false,
    marketConnected: false,
    rtdsConnected: false,
    gameSubscriptionCount: 0,
    priceSubscriptionCount: 0,
    cryptoPriceSubscriptionCount: 0,
    orderbookSubscriptionCount: 0,
  })),
};

jest.mock('./WebSocketManager', () => ({
  WebSocketManager: {
    getInstance: jest.fn(() => mockWebSocketManagerInstance),
  },
}));

jest.mock('./protocol/transport', () => {
  const actual = jest.requireActual('./protocol/transport');

  return {
    ...actual,
    fetchClobOrderStatus: jest.fn(),
    submitProtocolClobOrder: jest.fn(),
  };
});

jest.mock('./depositWallet', () => {
  const actual = jest.requireActual('./depositWallet');

  return {
    ...actual,
    executeDepositWalletBatch: jest.fn(),
    getDepositWalletRelayerTransactionId: jest.fn(),
    requestDepositWalletCreate: jest.fn(),
    resolveDepositWalletAddress: jest.fn(),
    syncDepositWalletCollateralBalanceAllowance: jest.fn(),
    syncDepositWalletPositionBalanceAllowance: jest.fn(),
    toDepositWalletCalls: jest.fn(),
    waitForDepositWalletDeployed: jest.fn(),
    waitForDepositWalletTransaction: jest.fn(),
  };
});

jest.mock('./preflight/claim', () => ({
  ...jest.requireActual('./preflight/claim'),
  buildClaimTransaction: jest.fn(),
  planDepositWalletClaim: jest.fn(),
}));

jest.mock('./preflight/inspectMissingRequirements', () => ({
  inspectMissingRequirements: jest.fn(),
}));

jest.mock('./preflight/deposit', () => ({
  buildDepositMaintenanceTransaction: jest.fn(),
}));

jest.mock('./preflight/depositWallet', () => ({
  planDepositWalletPreflight: jest.fn(),
}));

jest.mock('./preflight/legacySafeMigration', () => ({
  buildLegacySafeMigrationSweepTransaction: jest.fn(),
}));

jest.mock('./preflight/trade', () => ({
  buildTradeAllowancesTx: jest.fn(),
}));

jest.mock('./preflight/withdraw', () => ({
  buildUnsignedWithdrawTransaction: jest.fn(),
  buildWithdrawTransaction: jest.fn(),
}));

const mockAnalyticsIdentify = jest.mocked(analytics.identify);
const mockAnalyticsTrackEvent = jest.mocked(analytics.trackEvent);
const mockComputeProxyAddress = jest.mocked(computeProxyAddress);
const mockCreateApiKey = jest.mocked(createApiKey);
const mockExecuteDepositWalletBatch = jest.mocked(executeDepositWalletBatch);
const mockGetDepositWalletRelayerTransactionId = jest.mocked(
  getDepositWalletRelayerTransactionId,
);
const mockCreatePermit2FeeAuthorization = jest.mocked(
  createPermit2FeeAuthorization,
);
const mockEncodeErc20Transfer = jest.mocked(encodeErc20Transfer);
const mockGenerateTransferData = jest.mocked(generateTransferData);
const mockFetchEventsFromPolymarketApi = jest.mocked(
  fetchEventsFromPolymarketApi,
);
const mockFetchCarouselFromPolymarketApi = jest.mocked(
  fetchCarouselFromPolymarketApi,
);
const mockFetchChildEventsFromGammaApi = jest.mocked(
  fetchChildEventsFromGammaApi,
);
const mockFetchMarketsFromPolymarketApi = jest.mocked(
  fetchMarketsFromPolymarketApi,
);
const mockFetchRelatedTagsFromPolymarketApi = jest.mocked(
  fetchRelatedTagsFromPolymarketApi,
);
const mockSearchEventsFromPolymarketApi = jest.mocked(
  searchEventsFromPolymarketApi,
);
const mockGetBalance = jest.mocked(getBalance);
const mockGetDeployProxyWalletTransaction = jest.mocked(
  getDeployProxyWalletTransaction,
);
const mockGetL2Headers = jest.mocked(getL2Headers);
const mockGetMarketDetailsFromGammaApi = jest.mocked(
  getMarketDetailsFromGammaApi,
);
const mockGetOrderBook = jest.mocked(getOrderBook);
const mockGetRawBalance = jest.mocked(getRawBalance);
const mockGetSafeTransferAmount = jest.mocked(getSafeTransferAmount);
const mockGetSafeTransferAmountRaw = jest.mocked(getSafeTransferAmountRaw);
const mockIsSmartContractAddress = jest.mocked(isSmartContractAddress);
const mockParsePolymarketActivity = jest.mocked(parsePolymarketActivity);
const mockParsePolymarketEvents = jest.mocked(parsePolymarketEvents);
const mockParsePolymarketPositions = jest.mocked(parsePolymarketPositions);
const mockPreviewOrder = jest.mocked(previewOrder);
const mockPreviewMaxBuyOrder = jest.mocked(previewMaxBuyOrder);
const mockResolveDepositWalletAddress = jest.mocked(
  resolveDepositWalletAddress,
);
const mockFetchClobOrderStatus = jest.mocked(fetchClobOrderStatus);
const mockSubmitProtocolClobOrder = jest.mocked(submitProtocolClobOrder);
const mockBuildClaimTransaction = jest.mocked(buildClaimTransaction);
const mockPlanDepositWalletClaim = jest.mocked(planDepositWalletClaim);
const mockBuildDepositMaintenanceTransaction = jest.mocked(
  buildDepositMaintenanceTransaction,
);
const mockPlanDepositWalletPreflight = jest.mocked(planDepositWalletPreflight);
const mockSyncDepositWalletPositionBalanceAllowance = jest.mocked(
  syncDepositWalletPositionBalanceAllowance,
);
const mockBuildLegacySafeMigrationSweepTransaction = jest.mocked(
  buildLegacySafeMigrationSweepTransaction,
);
const mockRequestDepositWalletCreate = jest.mocked(requestDepositWalletCreate);
const mockSyncDepositWalletCollateralBalanceAllowance = jest.mocked(
  syncDepositWalletCollateralBalanceAllowance,
);
const mockToDepositWalletCalls = jest.mocked(toDepositWalletCalls);
const mockWaitForDepositWalletDeployed = jest.mocked(
  waitForDepositWalletDeployed,
);
const mockWaitForDepositWalletTransaction = jest.mocked(
  waitForDepositWalletTransaction,
);
const mockBuildTradeAllowancesTx = jest.mocked(buildTradeAllowancesTx);
// The trade-protocol matchers for the shared preflight planners: the CTF
// path routes with key 'v2', the positions path with key 'positions'.
const ctfTradeProtocol = expect.objectContaining({ key: 'v2' });
const positionsTradeProtocol = expect.objectContaining({ key: 'positions' });
const mockBuildWithdrawTransaction = jest.mocked(buildWithdrawTransaction);
const mockBuildUnsignedWithdrawTransaction = jest.mocked(
  buildUnsignedWithdrawTransaction,
);

const depositWalletAddress = '0x2222222222222222222222222222222222222222';
const legacySafeAddress = '0x9999999999999999999999999999999999999999';
const signer = {
  address: '0x1111111111111111111111111111111111111111',
  signPersonalMessage: jest.fn(),
  signTypedMessage: jest.fn(),
};

const erc20Interface = new Interface([
  'function transfer(address to, uint256 value)',
]);

function createDepositTransactionMeta({
  recipient,
  tokenAddress = MATIC_CONTRACTS_V2.collateral,
  type = TransactionType.predictDeposit,
}: {
  recipient: string;
  tokenAddress?: string;
  type?: TransactionType;
}): TransactionMeta {
  return {
    id: 'tx-1',
    txParams: {
      from: signer.address,
      to: tokenAddress,
      value: '0x0',
      data: '0x',
    },
    nestedTransactions: [
      {
        type,
        to: tokenAddress,
        data: erc20Interface.encodeFunctionData('transfer', [recipient, 0]),
      },
    ],
  } as TransactionMeta;
}

function createClaimPosition(
  overrides: Partial<PredictPosition> = {},
): PredictPosition {
  return {
    id: 'position-1',
    providerId: POLYMARKET_PROVIDER_ID,
    marketId: 'market-1',
    outcomeId:
      '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    outcome: 'Yes',
    outcomeTokenId: 'token-1',
    currentValue: 1,
    title: 'Market',
    icon: '',
    amount: 1,
    price: 1,
    status: PredictPositionStatus.WON,
    size: 1,
    outcomeIndex: 0,
    percentPnl: 0,
    cashPnl: 0,
    claimable: true,
    initialValue: 1,
    avgPrice: 1,
    endDate: new Date(0).toISOString(),
    negRisk: false,
    ...overrides,
  };
}

async function flushPromises(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

const basePreview: OrderPreview = {
  marketId: 'market-1',
  outcomeId:
    '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
  outcomeTokenId: '123',
  timestamp: 1,
  side: Side.BUY,
  sharePrice: 0.5,
  maxAmountSpent: 10,
  minAmountReceived: 19,
  slippage: 0.03,
  tickSize: 0.01,
  minOrderSize: 1,
  negRisk: false,
  feeRateBps: '99',
};

const defaultFeatureFlags: PredictFeatureFlags = {
  feeCollection: DEFAULT_FEE_COLLECTION_FLAG,
  liveSportsLeagues: [],
  extendedSportsMarketsLeagues: [],
  enabledSportsMarketTypes: [],
  nonRegTimeSportsMarketTypes: [],
  marketHighlightsFlag: {
    enabled: false,
    highlights: [],
    minimumVersion: '7.64.0',
  },
  hiddenMarketsFlag: DEFAULT_HIDDEN_MARKETS_FLAG,
  fakOrdersEnabled: false,
  predictWithAnyTokenEnabled: false,
  predictUpDownEnabled: false,
  predictPortfolioEnabled: false,
  predictHomeRedesignEnabled: false,
  predictSportCardLivePricesEnabled: true,
  isMembershipFeeWaiverEnabled: false,
  disablePolymarketV2Markets: false,
  predictSportsFeed: DEFAULT_PREDICT_SPORTS_FEED_FLAG,
  predictHomeCategories: DEFAULT_PREDICT_HOME_CATEGORIES_FLAG,
  predictWimbledonTab: DEFAULT_WIMBLEDON_TAB_FLAG,
};

// Byte-exact error.message from Sentry event 21edcb35 (NSURLErrorCannotConnectToHost).
const NSURL_CANNOT_CONNECT_ERROR_MESSAGE = `Error Domain=NSURLErrorDomain Code=-1004 "Could not connect to the server." UserInfo={_kCFStreamErrorCodeKey=61, NSUnderlyingError=0x11e72e040 {Error Domain=kCFErrorDomainCFNetwork Code=-1004 "(null)" UserInfo={_NSURLErrorNWPathKey=satisfied (Path is satisfied), interface: en0[802.11], ipv4, dns, uses wifi, LQM: good, _kCFStreamErrorCodeKey=61, _kCFStreamErrorDomainKey=1}}, _NSURLErrorFailingURLSessionTaskErrorKey=LocalDataTask <23A04505-0604-4F83-ACC2-2F19E3D09182>.<445>, _NSURLErrorRelatedURLSessionTaskErrorKey=(
    "LocalDataTask <23A04505-0604-4F83-ACC2-2F19E3D09182>.<445>"
), NSLocalizedDescription=Could not connect to the server., NSErrorFailingURLStringKey=**, NSErrorFailingURLKey=**, _kCFStreamErrorDomainKey=1}
`;

const NSURL_ERROR_NETWORK_CONNECTION_LOST = -1005;
const NSURL_NETWORK_CONNECTION_LOST_DESCRIPTION =
  'The network connection was lost.';

function nsurlErrorMessage(code: number, description: string): string {
  return NSURL_CANNOT_CONNECT_ERROR_MESSAGE.replaceAll(
    'Code=-1004',
    `Code=${code}`,
  ).replaceAll('Could not connect to the server.', description);
}

function createProvider(
  featureFlags?: Partial<PredictFeatureFlags>,
  getSelectedAddress: () => string | undefined = () => undefined,
) {
  return new PolymarketProvider({
    getFeatureFlags: () => ({ ...defaultFeatureFlags, ...featureFlags }),
    getSelectedAddress,
  });
}

afterEach(() => {
  resetPolymarketEdgeBlockedForTesting();
});

describe('PolymarketProvider', () => {
  const originalBuilderCode = process.env.MM_PREDICT_BUILDER_CODE;

  describe('markets', () => {
    it('returns keyset market result from feed events', async () => {
      const provider = createProvider();
      const events = [{ id: 'event-1' }];
      const markets = [{ id: 'market-1', outcomes: [{ id: 'outcome-1' }] }];

      mockFetchEventsFromPolymarketApi.mockResolvedValue({
        events: events as never,
        category: 'trending',
        nextCursor: 'next-cursor',
      });
      mockParsePolymarketEvents.mockReturnValue(markets as never);

      await expect(
        provider.getMarkets({ category: 'trending' }),
      ).resolves.toEqual({
        markets,
        nextCursor: 'next-cursor',
      });
      expect(mockFetchEventsFromPolymarketApi).toHaveBeenCalledWith({
        category: 'trending',
      });
      expect(mockSearchEventsFromPolymarketApi).not.toHaveBeenCalled();
    });

    it('does not fetch child events when listing markets', async () => {
      const provider = createProvider({
        liveSportsLeagues: ['nba'],
        extendedSportsMarketsLeagues: ['nba'],
        enabledSportsMarketTypes: ['moneyline', 'spreads', 'totals'],
      });
      const parentEvent = {
        id: 'parent-event',
        slug: 'nba-nyk-sas-2026-06-13',
        tags: [{ id: 'games', label: 'Games', slug: 'games' }],
        markets: [{ id: 'moneyline-market', sportsMarketType: 'moneyline' }],
      };
      const markets = [{ id: 'market-1', outcomes: [{ id: 'outcome-1' }] }];

      mockFetchEventsFromPolymarketApi.mockResolvedValue({
        events: [parentEvent],
        category: 'trending',
        nextCursor: null,
      } as never);
      mockParsePolymarketEvents.mockReturnValue(markets as never);

      await expect(
        provider.getMarkets({ category: 'trending' }),
      ).resolves.toEqual({
        markets,
        nextCursor: null,
      });
      expect(mockFetchChildEventsFromGammaApi).not.toHaveBeenCalled();
      expect(mockParsePolymarketEvents).toHaveBeenCalledWith(
        [parentEvent],
        expect.any(Object),
      );
    });

    it('merges child events into parent market details for extended sports leagues', async () => {
      const provider = createProvider({
        liveSportsLeagues: ['nba'],
        extendedSportsMarketsLeagues: ['nba'],
        enabledSportsMarketTypes: ['moneyline', 'spreads', 'totals'],
      });
      const parentEvent = {
        id: '567958',
        slug: 'nba-nyk-sas-2026-06-13',
        tags: [{ id: 'games', label: 'Games', slug: 'games' }],
        teams: [
          { abbreviation: 'nyk', league: 'nba' },
          { abbreviation: 'sas', league: 'nba' },
        ],
        markets: [
          { id: 'moneyline', active: true, sportsMarketType: 'moneyline' },
        ],
      };
      const childEvent = {
        id: 'child-event',
        parentEventId: parentEvent.id,
        markets: [{ id: 'props', active: true, sportsMarketType: 'points' }],
      };
      const parsedMarket = { id: parentEvent.id, outcomes: [] };

      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        json: async () => [],
      });
      mockGetMarketDetailsFromGammaApi.mockResolvedValueOnce(
        parentEvent as never,
      );
      mockFetchChildEventsFromGammaApi.mockResolvedValueOnce([
        parentEvent,
        childEvent,
      ] as never);
      mockParsePolymarketEvents.mockReturnValueOnce([parsedMarket] as never);

      const result = await provider.getMarketDetails({
        marketId: parentEvent.id,
      });

      expect(mockFetchChildEventsFromGammaApi).toHaveBeenCalledWith({
        parentEventId: parentEvent.id,
      });
      expect(result).toEqual({
        ...parsedMarket,
        childMarketIds: [parentEvent.id, childEvent.id],
      });
    });

    it('keeps directly opened child events with ungroupable active markets', async () => {
      const provider = createProvider({
        liveSportsLeagues: ['elc'],
        extendedSportsMarketsLeagues: ['elc'],
        enabledSportsMarketTypes: ['moneyline', 'spreads', 'totals'],
      });
      const childEvent = {
        id: 'child-event',
        parentEventId: 'parent-event',
        slug: 'elc-hul-mid-2026-05-23-more-markets',
        tags: [{ id: 'games', label: 'Games', slug: 'games' }],
        teams: [
          { abbreviation: 'hul', league: 'elc' },
          { abbreviation: 'mid', league: 'elc' },
        ],
        markets: [
          { active: true, sportsMarketType: 'spreads' },
          { active: true, sportsMarketType: 'total_corners' },
        ],
      };
      const parsedMarket = { id: 'child-market', outcomes: [] };

      mockGetMarketDetailsFromGammaApi.mockResolvedValueOnce(
        childEvent as never,
      );
      mockParsePolymarketEvents.mockReturnValueOnce([parsedMarket] as never);

      const result = await provider.getMarketDetails({
        marketId: childEvent.id,
      });

      expect(result).toEqual(parsedMarket);
      expect(mockFetchChildEventsFromGammaApi).not.toHaveBeenCalled();
      expect(mockParsePolymarketEvents).toHaveBeenCalledWith(
        [childEvent],
        expect.any(Object),
      );
    });

    it('resolves directly opened child events when every active market is groupable', async () => {
      const provider = createProvider({
        liveSportsLeagues: ['elc'],
        extendedSportsMarketsLeagues: ['elc'],
        enabledSportsMarketTypes: ['moneyline', 'spreads', 'totals'],
      });
      const childEvent = {
        id: 'child-event',
        parentEventId: 'parent-event',
        slug: 'elc-hul-mid-2026-05-23-more-markets',
        tags: [{ id: 'games', label: 'Games', slug: 'games' }],
        teams: [
          { abbreviation: 'hul', league: 'elc' },
          { abbreviation: 'mid', league: 'elc' },
        ],
        markets: [
          { active: true, sportsMarketType: 'spreads' },
          { active: false, sportsMarketType: 'total_corners' },
        ],
      };
      const parsedMarket = { id: 'child-market', outcomes: [] };

      mockGetMarketDetailsFromGammaApi.mockResolvedValueOnce(
        childEvent as never,
      );
      mockFetchChildEventsFromGammaApi.mockRejectedValueOnce(
        new Error('Parent fetch failed'),
      );
      mockParsePolymarketEvents.mockReturnValueOnce([parsedMarket] as never);

      const result = await provider.getMarketDetails({
        marketId: childEvent.id,
      });

      expect(result).toEqual(parsedMarket);
      expect(mockFetchChildEventsFromGammaApi).toHaveBeenCalledWith({
        parentEventId: childEvent.parentEventId,
      });
    });

    it('resolves NFL child events when player props are enabled', async () => {
      const provider = createProvider({
        liveSportsLeagues: ['nfl'],
        extendedSportsMarketsLeagues: ['nfl'],
        enabledSportsMarketTypes: [
          'moneyline',
          'spreads',
          'totals',
          'anytime_touchdowns',
        ],
      });
      const parentEvent = {
        id: 'parent-event',
        slug: 'nfl-ne-den-2026-09-10',
        tags: [
          { id: 'games', label: 'Games', slug: 'games' },
          { id: 'nfl', label: 'NFL', slug: 'nfl' },
        ],
        teams: [
          { abbreviation: 'ne', league: 'nfl' },
          { abbreviation: 'den', league: 'nfl' },
        ],
        markets: [{ active: true, sportsMarketType: 'moneyline' }],
      };
      const childEvent = {
        id: 'child-event',
        parentEventId: parentEvent.id,
        slug: 'nfl-ne-den-2026-09-10-player-props',
        tags: parentEvent.tags,
        teams: parentEvent.teams,
        markets: [{ active: true, sportsMarketType: 'anytime_touchdowns' }],
      };
      const parsedMarket = { id: 'nfl-market', outcomes: [] };

      mockGetMarketDetailsFromGammaApi.mockResolvedValueOnce(
        childEvent as never,
      );
      mockFetchChildEventsFromGammaApi.mockResolvedValueOnce([
        parentEvent,
        childEvent,
      ] as never);
      mockParsePolymarketEvents.mockReturnValueOnce([parsedMarket] as never);

      const result = await provider.getMarketDetails({
        marketId: childEvent.id,
      });

      expect(mockFetchChildEventsFromGammaApi).toHaveBeenCalledWith({
        parentEventId: parentEvent.id,
      });
      expect(result).toEqual({
        ...parsedMarket,
        childMarketIds: [parentEvent.id, childEvent.id],
      });
    });

    it('lists markets from keyset events with normalized shape', async () => {
      const provider = createProvider();
      const events = [{ id: 'event-1' }];
      const markets = [{ id: 'market-1', outcomes: [{ id: 'outcome-1' }] }];

      mockFetchMarketsFromPolymarketApi.mockResolvedValue({
        events: events as never,
        nextCursor: 'next-cursor',
      });
      mockParsePolymarketEvents.mockReturnValue(markets as never);

      await expect(
        provider.listMarkets({ order: 'liquidity' }),
      ).resolves.toEqual({
        markets,
        nextCursor: 'next-cursor',
      });
      expect(mockFetchMarketsFromPolymarketApi).toHaveBeenCalledWith({
        order: 'liquidity',
      });
      expect(mockFetchChildEventsFromGammaApi).not.toHaveBeenCalled();
    });

    it('propagates list market failures to the query error state', async () => {
      const provider = createProvider();
      mockFetchMarketsFromPolymarketApi.mockRejectedValue(new Error('Failed'));

      await expect(provider.listMarkets({})).rejects.toThrow('Failed');
    });

    it('does not log edge blocks to Logger.error in listMarkets', async () => {
      const Logger = jest.requireMock('../../../../../util/Logger').default;
      (Logger.error as jest.Mock).mockClear();
      const edgeError = new PolymarketEdgeBlockedError(451);
      mockFetchMarketsFromPolymarketApi.mockRejectedValue(edgeError);

      await expect(createProvider().listMarkets({})).rejects.toBe(edgeError);
      expect(Logger.error).not.toHaveBeenCalled();
    });

    it('lists filter options from related tags, defaulting the slug to "all"', async () => {
      const provider = createProvider();
      mockFetchRelatedTagsFromPolymarketApi.mockResolvedValue([
        { id: '1', label: 'NBA', slug: 'nba' },
        { id: '2', label: 'Politics', slug: 'politics' },
      ]);

      await expect(
        provider.listFilterOptions({ source: 'hot-tags' }),
      ).resolves.toEqual([
        {
          id: 'nba',
          label: 'NBA',
          source: 'hot-tags',
          params: { tagSlugs: ['nba'], order: 'volume24hr', status: 'open' },
        },
        {
          id: 'politics',
          label: 'Politics',
          source: 'hot-tags',
          params: {
            tagSlugs: ['politics'],
            order: 'volume24hr',
            status: 'open',
          },
        },
      ]);
      expect(mockFetchRelatedTagsFromPolymarketApi).toHaveBeenCalledWith('all');
    });

    it('uses a feed-specific base tag slug when provided', async () => {
      const provider = createProvider();
      mockFetchRelatedTagsFromPolymarketApi.mockResolvedValue([]);

      await provider.listFilterOptions({
        source: 'hot-tags',
        baseTagSlug: 'politics',
      });

      expect(mockFetchRelatedTagsFromPolymarketApi).toHaveBeenCalledWith(
        'politics',
      );
    });

    it('returns an empty list when no related tags are returned', async () => {
      const provider = createProvider();
      mockFetchRelatedTagsFromPolymarketApi.mockResolvedValue([]);

      await expect(
        provider.listFilterOptions({ source: 'hot-tags' }),
      ).resolves.toEqual([]);
    });

    it('returns an empty list (best-effort) when fetching related tags throws', async () => {
      const provider = createProvider();
      mockFetchRelatedTagsFromPolymarketApi.mockRejectedValue(
        new Error('network down'),
      );

      await expect(
        provider.listFilterOptions({ source: 'hot-tags' }),
      ).resolves.toEqual([]);
    });

    it('does not log edge blocks to Logger.error in listFilterOptions', async () => {
      const Logger = jest.requireMock('../../../../../util/Logger').default;
      (Logger.error as jest.Mock).mockClear();
      mockFetchRelatedTagsFromPolymarketApi.mockRejectedValue(
        new PolymarketEdgeBlockedError(451),
      );

      await expect(
        createProvider().listFilterOptions({ source: 'hot-tags' }),
      ).resolves.toEqual([]);
      expect(Logger.error).not.toHaveBeenCalled();
    });

    it('searches markets through public-search events and filters empty outcomes', async () => {
      const provider = createProvider();
      const events = [{ id: 'event-1' }];
      const markets = [
        { id: 'market-1', outcomes: [{ id: 'outcome-1' }] },
        { id: 'market-2', outcomes: [] },
      ];

      mockSearchEventsFromPolymarketApi.mockResolvedValue({
        events,
        totalResults: 1,
      } as never);
      mockParsePolymarketEvents.mockReturnValue(markets as never);

      await expect(provider.searchMarkets({ q: ' bitcoin ' })).resolves.toEqual(
        { markets: [markets[0]], totalResults: 1 },
      );
      expect(mockSearchEventsFromPolymarketApi).toHaveBeenCalledWith({
        q: 'bitcoin',
      });
      expect(mockFetchEventsFromPolymarketApi).not.toHaveBeenCalled();
    });

    it('returns empty search results without fetching for whitespace query', async () => {
      const provider = createProvider();

      await expect(provider.searchMarkets({ q: '   ' })).resolves.toEqual({
        markets: [],
        totalResults: 0,
      });
      expect(mockSearchEventsFromPolymarketApi).not.toHaveBeenCalled();
    });

    it('does not log edge blocks to Logger.error in searchMarkets', async () => {
      const Logger = jest.requireMock('../../../../../util/Logger').default;
      (Logger.error as jest.Mock).mockClear();
      const edgeError = new PolymarketEdgeBlockedError(451);
      mockSearchEventsFromPolymarketApi.mockRejectedValue(edgeError);

      await expect(
        createProvider().searchMarkets({ q: 'bitcoin' }),
      ).rejects.toBe(edgeError);
      expect(Logger.error).not.toHaveBeenCalled();
    });

    it('propagates feed failures to the query error state', async () => {
      const provider = createProvider();
      mockFetchEventsFromPolymarketApi.mockRejectedValue(new Error('Failed'));

      await expect(
        provider.getMarkets({ category: 'trending' }),
      ).rejects.toThrow('Failed');
    });

    it('does not report expected market request timeouts to Sentry', async () => {
      const Logger = jest.requireMock('../../../../../util/Logger').default;
      const timeoutError = new PolymarketRequestTimeoutError(
        new Error('The operation was aborted'),
      );
      mockFetchEventsFromPolymarketApi.mockRejectedValue(timeoutError);

      await expect(
        createProvider().getMarkets({ category: 'trending' }),
      ).rejects.toBe(timeoutError);

      expect(Logger.error).not.toHaveBeenCalled();
      expect(Logger.log).toHaveBeenCalledWith(
        'Predict markets request ended by expected timeout/cancellation:',
        timeoutError.message,
        expect.any(Object),
      );
    });

    it('reports unowned native market aborts to Sentry', async () => {
      const Logger = jest.requireMock('../../../../../util/Logger').default;
      const abortError = new Error('The operation was aborted');
      abortError.name = 'AbortError';
      mockFetchEventsFromPolymarketApi.mockRejectedValue(abortError);

      await expect(
        createProvider().getMarkets({ category: 'trending' }),
      ).rejects.toBe(abortError);

      expect(Logger.error).toHaveBeenCalledWith(abortError, expect.any(Object));
    });

    it('rethrows an iOS cannot-connect failure without reporting it to Sentry', async () => {
      const Logger = jest.requireMock('../../../../../util/Logger').default;
      const networkError = new Error(NSURL_CANNOT_CONNECT_ERROR_MESSAGE);
      mockFetchEventsFromPolymarketApi.mockRejectedValue(networkError);

      await expect(
        createProvider().getMarkets({ category: 'trending' }),
      ).rejects.toBe(networkError);

      expect(Logger.error).not.toHaveBeenCalled();
      expect(addBreadcrumb).toHaveBeenCalledWith({
        category: 'predict.network',
        level: 'warning',
        message: 'getMarkets network failure -1004',
        data: {
          source: 'PolymarketProvider',
          method: 'getMarkets',
          code: '-1004',
        },
      });
      expect(Logger.log).not.toHaveBeenCalled();
    });

    it('prefers team-to-advance outcomes for World Cup carousel markets', async () => {
      const provider = createProvider();
      const moneylineOutcome = {
        id: 'moneyline',
        sportsMarketType: 'moneyline',
      };
      const teamToAdvanceOutcome = {
        id: 'team-to-advance',
        sportsMarketType: 'soccer_team_to_advance',
      };
      const markets = [
        {
          id: 'market-1',
          status: 'open',
          game: { league: 'fifwc' },
          outcomes: [moneylineOutcome, teamToAdvanceOutcome],
        },
      ];

      mockFetchCarouselFromPolymarketApi.mockResolvedValue([
        { event: { id: 'event-1', ended: false } },
      ] as never);
      mockParsePolymarketEvents.mockReturnValue(markets as never);

      await expect(provider.getCarouselMarkets()).resolves.toEqual([
        {
          ...markets[0],
          outcomes: [teamToAdvanceOutcome],
        },
      ]);
    });

    it('fetches market series from keyset endpoint', async () => {
      const provider = createProvider();
      const events = [{ id: 'event-1' }];
      const markets = [{ id: 'market-1', outcomes: [{ id: 'outcome-1' }] }];
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        json: jest.fn().mockResolvedValue({ events, next_cursor: null }),
      });
      mockParsePolymarketEvents.mockReturnValue(markets as never);

      await expect(
        provider.getMarketSeries({
          seriesId: 'series-1',
          endDateMin: '2026-01-01',
          endDateMax: '2026-12-31',
        }),
      ).resolves.toEqual(markets);

      const [url] = (global.fetch as jest.Mock).mock.calls[0];
      expect(url).toContain('https://gamma-api.polymarket.com/events/keyset?');
      expect(url).toContain('series_id=series-1');
    });

    it('propagates market series failures to the query error state', async () => {
      const provider = createProvider();
      global.fetch = jest.fn().mockRejectedValue(new Error('Network error'));

      await expect(
        provider.getMarketSeries({
          seriesId: 'series-1',
          endDateMin: '2026-01-01',
          endDateMax: '2026-12-31',
        }),
      ).rejects.toThrow('Network error');
    });

    it('does not log edge blocks to Logger.error in getMarketSeries or getCarouselMarkets', async () => {
      const Logger = jest.requireMock('../../../../../util/Logger').default;
      (Logger.error as jest.Mock).mockClear();
      const edgeError = new PolymarketEdgeBlockedError(451);
      mockFetchCarouselFromPolymarketApi.mockRejectedValue(edgeError);
      global.fetch = jest.fn().mockRejectedValue(edgeError);

      await expect(createProvider().getCarouselMarkets()).resolves.toEqual([]);
      await expect(
        createProvider().getMarketSeries({
          seriesId: 'series-1',
          endDateMin: '2026-01-01',
          endDateMax: '2026-12-31',
        }),
      ).rejects.toBe(edgeError);

      expect(Logger.error).not.toHaveBeenCalled();
    });
  });

  describe('Protocol V2 markets kill switch', () => {
    const events = [{ id: 'event-1', markets: [] }];
    const markets = [
      { id: 'market-1', status: 'open', outcomes: [{ id: 'outcome-1' }] },
    ];

    beforeEach(() => {
      jest.clearAllMocks();
      mockParsePolymarketEvents.mockReturnValue(markets as never);
    });

    it.each([false, true])(
      'passes hideV2Markets=%s to the category feed',
      async (disablePolymarketV2Markets) => {
        mockFetchEventsFromPolymarketApi.mockResolvedValue({
          events,
          category: 'trending',
          nextCursor: null,
        } as never);

        await createProvider({ disablePolymarketV2Markets }).getMarkets({
          category: 'trending',
        });

        expect(mockParsePolymarketEvents).toHaveBeenCalledWith(
          events,
          expect.objectContaining({
            hideV2Markets: disablePolymarketV2Markets,
          }),
        );
      },
    );

    it.each([false, true])(
      'passes hideV2Markets=%s to search',
      async (disablePolymarketV2Markets) => {
        mockSearchEventsFromPolymarketApi.mockResolvedValue({
          events,
          totalResults: 1,
        } as never);

        await createProvider({ disablePolymarketV2Markets }).searchMarkets({
          q: 'bitcoin',
        });

        expect(mockParsePolymarketEvents).toHaveBeenCalledWith(
          events,
          expect.objectContaining({
            hideV2Markets: disablePolymarketV2Markets,
          }),
        );
      },
    );

    it.each([false, true])(
      'passes hideV2Markets=%s to the carousel',
      async (disablePolymarketV2Markets) => {
        mockFetchCarouselFromPolymarketApi.mockResolvedValue([
          { event: events[0] },
        ] as never);

        await createProvider({
          disablePolymarketV2Markets,
        }).getCarouselMarkets();

        expect(mockParsePolymarketEvents).toHaveBeenCalledWith(
          events,
          expect.objectContaining({
            hideV2Markets: disablePolymarketV2Markets,
          }),
        );
      },
    );

    it.each([false, true])(
      'passes hideV2Markets=%s to market series',
      async (disablePolymarketV2Markets) => {
        global.fetch = jest.fn().mockResolvedValue({
          ok: true,
          json: jest.fn().mockResolvedValue({ events, next_cursor: null }),
        });

        await createProvider({ disablePolymarketV2Markets }).getMarketSeries({
          seriesId: 'series-1',
          endDateMin: '2026-01-01',
          endDateMax: '2026-12-31',
        });

        expect(mockParsePolymarketEvents).toHaveBeenCalledWith(
          events,
          expect.objectContaining({
            hideV2Markets: disablePolymarketV2Markets,
          }),
        );
      },
    );

    it.each([false, true])(
      'passes hideV2Markets=%s to highlighted markets',
      async (disablePolymarketV2Markets) => {
        mockGetMarketDetailsFromGammaApi.mockResolvedValue(events[0] as never);

        await createProvider({ disablePolymarketV2Markets }).getMarketsByIds([
          'event-1',
        ]);

        expect(mockParsePolymarketEvents).toHaveBeenCalledWith(
          events,
          expect.objectContaining({
            hideV2Markets: disablePolymarketV2Markets,
          }),
        );
      },
    );

    it('drops a highlighted market that is hidden because every market is v2', async () => {
      mockGetMarketDetailsFromGammaApi.mockResolvedValue(events[0] as never);
      mockParsePolymarketEvents.mockReturnValue([]);

      await expect(
        createProvider({
          disablePolymarketV2Markets: true,
        }).getMarketsByIds(['event-1']),
      ).resolves.toEqual([]);
    });

    it('never hides v2 markets in market details', async () => {
      mockGetMarketDetailsFromGammaApi.mockResolvedValue(events[0] as never);

      await expect(
        createProvider({
          disablePolymarketV2Markets: true,
        }).getMarketDetails({ marketId: 'event-1' }),
      ).resolves.toEqual(markets[0]);

      expect(mockParsePolymarketEvents).toHaveBeenCalledWith(
        events,
        expect.objectContaining({ hideV2Markets: false }),
      );
    });
  });

  describe('getPrices', () => {
    it('maps Polymarket SELL to the ask (entry.buy) and BUY to the bid (entry.sell)', async () => {
      const provider = createProvider();
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        json: jest
          .fn()
          .mockResolvedValue({ 'tok-1': { BUY: '0.34', SELL: '0.92' } }),
      });

      const result = await provider.getPrices({
        queries: [
          { marketId: 'm-1', outcomeId: 'o-1', outcomeTokenId: 'tok-1' },
        ],
      });

      // entry.buy = best ask (price to buy), entry.sell = best bid (price to sell)
      expect(result.results[0].entry).toEqual({ buy: 0.92, sell: 0.34 });
    });

    it('defaults missing price data to zero on both sides', async () => {
      const provider = createProvider();
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        json: jest.fn().mockResolvedValue({}),
      });

      const result = await provider.getPrices({
        queries: [
          { marketId: 'm-1', outcomeId: 'o-1', outcomeTokenId: 'tok-1' },
        ],
      });

      expect(result.results[0].entry).toEqual({ buy: 0, sell: 0 });
    });

    it('coerces malformed (non-numeric) prices to zero instead of NaN', async () => {
      const provider = createProvider();
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        json: jest.fn().mockResolvedValue({
          'tok-1': { BUY: 'not-a-number', SELL: '0.92' },
        }),
      });

      const result = await provider.getPrices({
        queries: [
          { marketId: 'm-1', outcomeId: 'o-1', outcomeTokenId: 'tok-1' },
        ],
      });

      // Valid ask is kept; malformed bid falls back to 0 (never NaN).
      expect(result.results[0].entry.buy).toBe(0.92);
      expect(result.results[0].entry.sell).toBe(0);
      expect(Number.isNaN(result.results[0].entry.sell)).toBe(false);
    });

    it('throws when queries are empty', async () => {
      const provider = createProvider();
      await expect(provider.getPrices({ queries: [] })).rejects.toThrow(
        'queries parameter is required and must not be empty',
      );
    });

    it('returns empty results for an iOS connection-lost failure without reporting it to Sentry', async () => {
      const Logger = jest.requireMock('../../../../../util/Logger').default;
      const networkError = new Error(
        nsurlErrorMessage(
          NSURL_ERROR_NETWORK_CONNECTION_LOST,
          NSURL_NETWORK_CONNECTION_LOST_DESCRIPTION,
        ),
      );
      global.fetch = jest.fn().mockRejectedValue(networkError);
      const provider = createProvider();

      const result = await provider.getPrices({
        queries: [
          { marketId: 'm-1', outcomeId: 'o-1', outcomeTokenId: 'tok-1' },
        ],
      });

      expect(result).toEqual({
        providerId: provider.providerId,
        results: [],
      });
      expect(Logger.error).not.toHaveBeenCalled();
      expect(addBreadcrumb).toHaveBeenCalledWith({
        category: 'predict.network',
        level: 'warning',
        message: 'getPrices network failure -1005',
        data: {
          source: 'PolymarketProvider',
          method: 'getPrices',
          code: '-1005',
        },
      });
      expect(Logger.log).not.toHaveBeenCalled();
    });

    it('reports an HTTP 500 price failure to Sentry', async () => {
      const Logger = jest.requireMock('../../../../../util/Logger').default;
      Logger.error.mockClear();
      Logger.log.mockClear();
      jest.mocked(addBreadcrumb).mockClear();
      global.fetch = jest.fn().mockResolvedValue({
        ok: false,
        status: 500,
        text: jest.fn().mockResolvedValue('context deadline exceeded'),
      });
      const provider = createProvider();

      const result = await provider.getPrices({
        queries: [
          { marketId: 'm-1', outcomeId: 'o-1', outcomeTokenId: 'tok-1' },
        ],
      });

      expect(result).toEqual({
        providerId: provider.providerId,
        results: [],
      });
      expect(Logger.error).toHaveBeenCalled();
      expect(addBreadcrumb).not.toHaveBeenCalled();
    });
  });

  describe('getCryptoTargetPrice', () => {
    it('requests the matching TWAP price for TWAP markets', async () => {
      const provider = createProvider();
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        json: jest.fn().mockResolvedValue({ openPrice: 64544.60401529397 }),
      });

      const result = await provider.getCryptoTargetPrice({
        symbol: 'BTC',
        eventStartTime: '2026-08-18T22:30:00Z',
        variant: 'fiveminute',
        endDate: '2026-08-18T22:35:00Z',
        twapWindowSeconds: 60,
      });

      expect(result).toBe(64544.60401529397);
      expect(global.fetch).toHaveBeenCalledTimes(1);
      const [url] = (global.fetch as jest.Mock).mock.calls[0];
      expect(url).toContain('twapEnabled=true');
      expect(url).toContain('twapLookbackSeconds=60');
    });

    it('omits TWAP parameters for spot-price markets', async () => {
      const provider = createProvider();
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        json: jest.fn().mockResolvedValue({ openPrice: 64551.57 }),
      });

      await provider.getCryptoTargetPrice({
        symbol: 'BTC',
        eventStartTime: '2026-08-18T22:30:00Z',
        variant: 'fiveminute',
        endDate: '2026-08-18T22:35:00Z',
      });

      const [url] = (global.fetch as jest.Mock).mock.calls[0];
      expect(url).not.toContain('twapEnabled');
      expect(url).not.toContain('twapLookbackSeconds');
    });

    it('requests a 60 second lookback for a 30 second market', async () => {
      const provider = createProvider();
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        json: jest.fn().mockResolvedValue({ openPrice: 64000 }),
      });

      await provider.getCryptoTargetPrice({
        symbol: 'BTC',
        eventStartTime: '2026-08-18T22:30:00Z',
        variant: 'fiveminute',
        endDate: '2026-08-18T22:35:00Z',
        twapWindowSeconds: 30,
      });

      const [url] = (global.fetch as jest.Mock).mock.calls[0];
      expect(url).toContain('twapLookbackSeconds=60');
    });

    it.each([
      ['hourly', 60, 'onehour'],
      ['daily', 60, 'oneday'],
      ['hourly', undefined, 'hourly'],
      ['daily', undefined, 'daily'],
      ['fourhour', 60, 'fourhour'],
      ['fifteen', 60, 'fifteen'],
    ] as const)(
      'sends variant %s with TWAP window %s as %s',
      async (variant, twapWindowSeconds, expectedVariant) => {
        const provider = createProvider();
        global.fetch = jest.fn().mockResolvedValue({
          ok: true,
          json: jest.fn().mockResolvedValue({ openPrice: 64483.11 }),
        });

        await provider.getCryptoTargetPrice({
          symbol: 'BTC',
          eventStartTime: '2026-11-17T08:00:00Z',
          variant,
          endDate: '2026-11-17T09:00:00Z',
          twapWindowSeconds,
        });

        const [url] = (global.fetch as jest.Mock).mock.calls[0];
        const sent = new URL(url).searchParams;
        expect(sent.get('variant')).toBe(expectedVariant);
        expect(sent.get('twapLookbackSeconds')).toBe(
          twapWindowSeconds === undefined ? null : '60',
        );
      },
    );
  });

  beforeAll(() => {
    process.env.MM_PREDICT_BUILDER_CODE =
      '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
  });

  afterAll(() => {
    if (originalBuilderCode === undefined) {
      delete process.env.MM_PREDICT_BUILDER_CODE;
      return;
    }

    process.env.MM_PREDICT_BUILDER_CODE = originalBuilderCode;
  });

  beforeEach(() => {
    jest.clearAllMocks();
    mockComputeProxyAddress.mockReturnValue(legacySafeAddress);
    mockResolveDepositWalletAddress.mockResolvedValue(depositWalletAddress);
    mockCreateApiKey.mockResolvedValue({
      apiKey: 'api-key',
      secret: 'secret',
      passphrase: 'passphrase',
    });
    mockGetL2Headers.mockResolvedValue({
      POLY_ADDRESS: signer.address,
      POLY_SIGNATURE: 'sig',
      POLY_TIMESTAMP: '1',
      POLY_API_KEY: 'api-key',
      POLY_PASSPHRASE: 'passphrase',
    });
    mockParsePolymarketPositions.mockResolvedValue([]);
    mockSubmitProtocolClobOrder.mockResolvedValue({
      success: true,
      response: {
        success: true,
        orderID: 'order-1',
        makingAmount: '10',
        takingAmount: '19',
      },
    });
    mockPreviewOrder.mockResolvedValue(basePreview);
    mockPreviewMaxBuyOrder.mockResolvedValue(basePreview);
    mockBuildTradeAllowancesTx.mockImplementation(async ({ tradeProtocol }) =>
      tradeProtocol?.key === 'positions'
        ? {
            to: '0x8888888888888888888888888888888888888888',
            data: '0xpositionsAllowances',
          }
        : {
            to: '0x9999999999999999999999999999999999999999',
            data: '0xallowances',
          },
    );
    mockSyncDepositWalletPositionBalanceAllowance.mockResolvedValue(undefined);
    mockGenerateTransferData.mockReturnValue('0xtransferData');
    mockIsSmartContractAddress.mockResolvedValue(true);
    mockGetDeployProxyWalletTransaction.mockResolvedValue({
      params: { to: '0xFactory', data: '0xdeploy' },
      type: TransactionType.contractInteraction,
    });
    mockBuildClaimTransaction.mockResolvedValue({
      params: {
        to: legacySafeAddress as `0x${string}`,
        data: '0xsignedClaim' as `0x${string}`,
      },
      type: TransactionType.predictClaim,
    });
    mockPlanDepositWalletClaim.mockResolvedValue([
      {
        target: POLYMARKET_V2_PROTOCOL.claim.standardTarget,
        value: '0',
        data: '0xclaim',
      },
    ]);
    mockBuildDepositMaintenanceTransaction.mockResolvedValue(undefined);
    mockBuildLegacySafeMigrationSweepTransaction.mockResolvedValue(undefined);
    mockGetDepositWalletRelayerTransactionId.mockImplementation(
      (response) => response.transactionID ?? response.id,
    );
    mockRequestDepositWalletCreate.mockResolvedValue({
      transactionID: 'create-1',
    });
    mockPlanDepositWalletPreflight.mockResolvedValue({
      missingRequirements: [],
      transactions: [],
    });
    mockToDepositWalletCalls.mockImplementation((transactions) =>
      transactions.map((transaction) => ({
        target: transaction.to,
        value: transaction.value,
        data: transaction.data,
      })),
    );
    mockExecuteDepositWalletBatch.mockResolvedValue({
      transactionID: 'batch-1',
    });
    mockWaitForDepositWalletDeployed.mockResolvedValue(undefined);
    mockWaitForDepositWalletTransaction.mockResolvedValue(
      '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    );
    mockSyncDepositWalletCollateralBalanceAllowance.mockResolvedValue(
      undefined,
    );
    mockEncodeErc20Transfer.mockReturnValue('0xtransfer');
    mockGetRawBalance.mockResolvedValue(0n);
    mockGetSafeTransferAmount.mockReturnValue(1);
    mockGetSafeTransferAmountRaw.mockReturnValue(1_000_000n);
    mockBuildWithdrawTransaction.mockResolvedValue({
      params: {
        to: '0x9999999999999999999999999999999999999999',
        data: '0xsignedWithdraw',
      },
      type: TransactionType.predictWithdraw,
    });
    mockBuildUnsignedWithdrawTransaction.mockResolvedValue({
      to: '0x9999999999999999999999999999999999999999',
      data: '0xpreValidatedWithdraw',
    });
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: jest.fn().mockResolvedValue({ data: [{}] }),
    });
    signer.signTypedMessage.mockResolvedValue('0xsigned-order');
  });

  describe('isEligible', () => {
    const mockJson = (payload: unknown, ok = true, status = 200) => {
      global.fetch = jest.fn().mockResolvedValue({
        ok,
        status,
        json: jest.fn().mockResolvedValue(payload),
      });
    };

    it('returns eligible for a complete unblocked response', async () => {
      mockJson({ blocked: false, country: 'PT' });

      await expect(createProvider().isEligible()).resolves.toEqual({
        isEligible: true,
        country: 'PT',
      });
    });

    it('clears a live edge block when geoblock returns a valid 2xx response', async () => {
      markPolymarketEdgeBlocked();
      expect(isPolymarketEdgeBlocked()).toBe(true);
      mockJson({ blocked: false, country: 'PT' });

      await expect(createProvider().isEligible()).resolves.toEqual({
        isEligible: true,
        country: 'PT',
      });
      expect(isPolymarketEdgeBlocked()).toBe(false);
    });

    it('returns ineligible for a complete blocked response', async () => {
      mockJson({ blocked: true, country: 'DE' });

      await expect(createProvider().isEligible()).resolves.toEqual({
        isEligible: false,
        country: 'DE',
      });
    });

    it('throws when country is missing', async () => {
      mockJson({ blocked: false });

      await expect(createProvider().isEligible()).rejects.toThrow(
        'incomplete response',
      );
    });

    it('throws when blocked is missing', async () => {
      mockJson({ country: 'PT' });

      await expect(createProvider().isEligible()).rejects.toThrow(
        'incomplete response',
      );
    });

    it('throws when the payload is malformed JSON', async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: jest.fn().mockRejectedValue(new Error('Unexpected token')),
      });

      await expect(createProvider().isEligible()).rejects.toThrow(
        'malformed JSON',
      );
    });

    it('throws when the response is not 2xx', async () => {
      mockJson({ blocked: false, country: 'PT' }, false, 500);

      await expect(createProvider().isEligible()).rejects.toThrow('status 500');
    });

    it('propagates a request timeout', async () => {
      const timeoutError = new PolymarketRequestTimeoutError(
        new Error('The operation was aborted'),
      );
      global.fetch = jest.fn().mockRejectedValue(timeoutError);

      await expect(createProvider().isEligible()).rejects.toBe(timeoutError);
    });

    it('propagates a network failure without reporting it', async () => {
      const Logger = jest.requireMock('../../../../../util/Logger').default;
      const networkError = new TypeError('Network request failed');
      global.fetch = jest.fn().mockRejectedValue(networkError);

      await expect(createProvider().isEligible()).rejects.toBe(networkError);
      expect(Logger.error).not.toHaveBeenCalled();
      expect(Logger.log).not.toHaveBeenCalled();
    });

    it('propagates expected cancellation without reporting it as a Sentry error', async () => {
      const Logger = jest.requireMock('../../../../../util/Logger').default;
      const cancellationError = new PolymarketRequestCancelledError(
        new Error('The operation was aborted'),
      );
      global.fetch = jest.fn().mockRejectedValue(cancellationError);

      await expect(createProvider().isEligible()).rejects.toBe(
        cancellationError,
      );
      expect(Logger.error).not.toHaveBeenCalled();
      expect(Logger.log).not.toHaveBeenCalled();
    });
  });

  it('exposes the Polymarket provider id', () => {
    expect(createProvider().providerId).toBe(POLYMARKET_PROVIDER_ID);
  });

  it('routes to deposit wallet when legacy Safe is not deployed', async () => {
    mockIsSmartContractAddress
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true);

    const accountState = await createProvider().getAccountState({
      ownerAddress: signer.address,
    });

    expect(accountState).toEqual({
      address: depositWalletAddress,
      isDeployed: true,
      walletType: 'deposit-wallet',
    });
    expect(mockResolveDepositWalletAddress).toHaveBeenCalledWith({
      ownerAddress: signer.address,
    });
    expect(global.fetch).not.toHaveBeenCalled();
    expect(mockIsSmartContractAddress).toHaveBeenNthCalledWith(
      1,
      legacySafeAddress,
      '0x89',
    );
    expect(mockIsSmartContractAddress).toHaveBeenNthCalledWith(
      2,
      depositWalletAddress,
      '0x89',
    );
  });

  it('keeps legacy Safe users only when raw Activity API has activity', async () => {
    const accountState = await createProvider().getAccountState({
      ownerAddress: signer.address,
    });

    expect(accountState).toEqual({
      address: legacySafeAddress,
      isDeployed: true,
      walletType: 'safe',
    });
    expect(global.fetch).toHaveBeenCalledWith(
      `https://data-api.polymarket.com/v2/activity?user=${legacySafeAddress}&limit=1`,
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    expect(mockResolveDepositWalletAddress).not.toHaveBeenCalled();
  });

  it('routes deployed legacy Safe with empty raw activity to deposit wallet', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: jest.fn().mockResolvedValue({ data: [] }),
    });
    mockIsSmartContractAddress
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false);

    const accountState = await createProvider().getAccountState({
      ownerAddress: signer.address,
    });

    expect(accountState).toEqual({
      address: depositWalletAddress,
      isDeployed: false,
      walletType: 'deposit-wallet',
    });
    expect(mockResolveDepositWalletAddress).toHaveBeenCalledWith({
      ownerAddress: signer.address,
    });
  });

  it('keeps funded legacy Safe users when raw activity is empty', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: jest.fn().mockResolvedValue({ data: [] }),
    });
    mockGetRawBalance.mockImplementation(async ({ tokenAddress }) =>
      tokenAddress === USDC_E_ADDRESS ? 100_000_000n : 0n,
    );
    mockIsSmartContractAddress
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false);

    const accountState = await createProvider().getAccountState({
      ownerAddress: signer.address,
    });

    expect(accountState).toEqual({
      address: legacySafeAddress,
      isDeployed: true,
      walletType: 'safe',
    });
    expect(mockResolveDepositWalletAddress).toHaveBeenCalledWith({
      ownerAddress: signer.address,
    });
  });

  it('fails closed when raw Activity API fails for a deployed legacy Safe', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      json: jest.fn(),
    });

    await expect(
      createProvider().getAccountState({ ownerAddress: signer.address }),
    ).rejects.toThrow('Failed to fetch Polymarket activity');
  });

  it('serves cached account state within the TTL without refetching', async () => {
    const provider = createProvider();

    const first = await provider.getAccountState({
      ownerAddress: signer.address,
    });
    const second = await provider.getAccountState({
      ownerAddress: signer.address,
    });

    expect(second).toEqual(first);
    expect(mockIsSmartContractAddress).toHaveBeenCalledTimes(1);
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it('re-fetches account state once the deployed-wallet TTL expires', async () => {
    const provider = createProvider();
    const start = 1_700_000_000_000;
    // The global test setup replaces Date.now with a jest.fn — reassign (and
    // restore) rather than spyOn, since mockRestore would wipe the global mock.
    const originalDateNow = Date.now;
    Date.now = jest.fn(() => start);

    try {
      await provider.getAccountState({ ownerAddress: signer.address });

      Date.now = jest.fn(() => start + ACCOUNT_STATE_CACHE_TTL_MS + 1);
      await provider.getAccountState({ ownerAddress: signer.address });

      expect(mockIsSmartContractAddress).toHaveBeenCalledTimes(2);
      expect(global.fetch).toHaveBeenCalledTimes(2);
    } finally {
      Date.now = originalDateNow;
    }
  });

  it('expires not-deployed account states on the shorter TTL', async () => {
    mockIsSmartContractAddress.mockResolvedValue(false);
    const provider = createProvider();
    const start = 1_700_000_000_000;
    const originalDateNow = Date.now;
    Date.now = jest.fn(() => start);

    try {
      const accountState = await provider.getAccountState({
        ownerAddress: signer.address,
      });
      expect(accountState.isDeployed).toBe(false);
      expect(mockResolveDepositWalletAddress).toHaveBeenCalledTimes(1);

      // Still cached within the not-deployed TTL.
      Date.now = jest.fn(
        () => start + ACCOUNT_STATE_NOT_DEPLOYED_CACHE_TTL_MS - 1,
      );
      await provider.getAccountState({ ownerAddress: signer.address });
      expect(mockResolveDepositWalletAddress).toHaveBeenCalledTimes(1);

      // Expired past the not-deployed TTL — must refetch.
      Date.now = jest.fn(
        () => start + ACCOUNT_STATE_NOT_DEPLOYED_CACHE_TTL_MS + 1,
      );
      await provider.getAccountState({ ownerAddress: signer.address });
      expect(mockResolveDepositWalletAddress).toHaveBeenCalledTimes(2);
    } finally {
      Date.now = originalDateNow;
    }
  });

  describe('getActivity', () => {
    const rawActivity = [
      {
        type: 'TRADE',
        side: 'BUY',
        size: 20,
        price: 0.5,
        usdc_size: 10,
        timestamp: 1700000000,
        transaction_hash: '0xabc',
        condition_id: '0xcondition',
        outcome_index: 0,
        title: 'Market',
        outcome: 'Yes',
        icon: 'icon.png',
        slug: 'market-slug',
        event_slug: 'event-slug',
      },
    ];
    const mappedActivity = [
      {
        type: 'TRADE',
        side: 'BUY',
        size: 20,
        price: 0.5,
        usdcSize: 10,
        timestamp: 1700000000,
        transactionHash: '0xabc',
        conditionId: '0xcondition',
        outcomeIndex: 0,
        title: 'Market',
        outcome: 'Yes',
        icon: 'icon.png',
        slug: 'market-slug',
        eventSlug: 'event-slug',
      },
    ];
    const parsedActivity: PredictActivity[] = [
      {
        id: 'activity-1',
        providerId: POLYMARKET_PROVIDER_ID,
        entry: { type: 'claimWinnings', timestamp: 1, amount: 10 },
        title: 'Activity',
      },
    ];

    const mockLegacySafeAccountStateFetch = () => ({
      ok: true,
      json: jest.fn().mockResolvedValue({ data: [{}] }),
    });

    const mockActivityFetch = (body: unknown, ok = true) => ({
      ok,
      json: jest.fn().mockResolvedValue(body),
    });

    beforeEach(() => {
      mockParsePolymarketActivity.mockReturnValue(parsedActivity);
    });

    it('requests v2 activity with supplied limit and cursor', async () => {
      global.fetch = jest
        .fn()
        .mockResolvedValueOnce(mockLegacySafeAccountStateFetch())
        .mockResolvedValueOnce(
          mockActivityFetch({
            data: rawActivity,
            pagination: { next_cursor: 'cursor-next' },
          }),
        );

      await expect(
        createProvider().getActivity({
          address: signer.address,
          limit: 10,
          cursor: 'cursor-abc',
        }),
      ).resolves.toEqual({
        activities: parsedActivity,
        nextCursor: 'cursor-next',
      });

      expect(global.fetch).toHaveBeenLastCalledWith(
        `https://data-api.polymarket.com/v2/activity?user=${legacySafeAddress}&limit=10&cursor=cursor-abc`,
        {
          method: 'GET',
          headers: {
            'Content-Type': 'application/json',
          },
          signal: expect.any(AbortSignal),
        },
      );
      expect(mockParsePolymarketActivity).toHaveBeenCalledWith(mappedActivity);
    });

    it('defaults activity pagination to the first 20 items', async () => {
      global.fetch = jest
        .fn()
        .mockResolvedValueOnce(mockLegacySafeAccountStateFetch())
        .mockResolvedValueOnce(
          mockActivityFetch({
            data: rawActivity,
            pagination: { next_cursor: null },
          }),
        );

      await expect(
        createProvider().getActivity({ address: signer.address }),
      ).resolves.toEqual({
        activities: parsedActivity,
        nextCursor: undefined,
      });

      expect(global.fetch).toHaveBeenLastCalledWith(
        `https://data-api.polymarket.com/v2/activity?user=${legacySafeAddress}&limit=20`,
        expect.any(Object),
      );
    });

    it('filters lost redeems (REDEEM rows with zero payout) client-side', async () => {
      global.fetch = jest
        .fn()
        .mockResolvedValueOnce(mockLegacySafeAccountStateFetch())
        .mockResolvedValueOnce(
          mockActivityFetch({
            data: [
              ...rawActivity,
              { ...rawActivity[0], type: 'REDEEM', usdc_size: 0 },
              { ...rawActivity[0], type: 'REDEEM', usdc_size: 25 },
            ],
            pagination: { next_cursor: null },
          }),
        );

      await expect(
        createProvider().getActivity({ address: signer.address }),
      ).resolves.toEqual({
        activities: parsedActivity,
        nextCursor: undefined,
      });

      expect(mockParsePolymarketActivity).toHaveBeenCalledWith([
        ...mappedActivity,
        { ...mappedActivity[0], type: 'REDEEM', usdcSize: 25 },
      ]);
    });

    it('follows the cursor when a page filters to only lost redeems', async () => {
      // First page is entirely lost redeems: it maps to an empty activities
      // list but its envelope still carries a next_cursor, so the provider
      // must hop to the next page itself.
      mockParsePolymarketActivity
        .mockReturnValueOnce([])
        .mockReturnValueOnce(parsedActivity);

      global.fetch = jest
        .fn()
        .mockResolvedValueOnce(mockLegacySafeAccountStateFetch())
        .mockResolvedValueOnce(
          mockActivityFetch({
            data: [{ ...rawActivity[0], type: 'REDEEM', usdc_size: 0 }],
            pagination: { next_cursor: 'cursor-1' },
          }),
        )
        .mockResolvedValueOnce(
          mockActivityFetch({
            data: rawActivity,
            pagination: { next_cursor: 'cursor-2' },
          }),
        );

      await expect(
        createProvider().getActivity({ address: signer.address }),
      ).resolves.toEqual({
        activities: parsedActivity,
        // Cursor of the LAST fetched page, so the UI continues from there.
        nextCursor: 'cursor-2',
      });

      expect(mockParsePolymarketActivity).toHaveBeenNthCalledWith(1, []);
      expect(mockParsePolymarketActivity).toHaveBeenNthCalledWith(
        2,
        mappedActivity,
      );
      expect(global.fetch).toHaveBeenLastCalledWith(
        `https://data-api.polymarket.com/v2/activity?user=${legacySafeAddress}&limit=20&cursor=cursor-1`,
        expect.any(Object),
      );
    });

    it('returns an empty page with no cursor when paging is exhausted after empty hops', async () => {
      mockParsePolymarketActivity.mockReturnValue([]);

      global.fetch = jest
        .fn()
        .mockResolvedValueOnce(mockLegacySafeAccountStateFetch())
        .mockResolvedValueOnce(
          mockActivityFetch({
            data: [{ ...rawActivity[0], type: 'REDEEM', usdc_size: 0 }],
            pagination: { next_cursor: 'cursor-1' },
          }),
        )
        .mockResolvedValueOnce(
          mockActivityFetch({
            data: [],
            pagination: { next_cursor: null },
          }),
        );

      await expect(
        createProvider().getActivity({ address: signer.address }),
      ).resolves.toEqual({
        activities: [],
        nextCursor: undefined,
      });

      // Exactly two activity fetches: the initial page plus one hop; the null
      // cursor on the second page ends paging instead of hopping again.
      expect(global.fetch).toHaveBeenCalledTimes(3);
    });

    it('stops hopping after the empty-page hop cap', async () => {
      mockParsePolymarketActivity.mockReturnValue([]);

      const emptyRedeemPage = (nextCursor: string) => ({
        data: [{ ...rawActivity[0], type: 'REDEEM', usdc_size: 0 }],
        pagination: { next_cursor: nextCursor },
      });

      const mockFetch = jest.fn();
      global.fetch = mockFetch;
      mockFetch.mockResolvedValueOnce(mockLegacySafeAccountStateFetch());
      // Initial page + 5 hops, each returning only lost redeems with another
      // cursor. The 6th response is never requested because the cap is hit.
      for (let hop = 1; hop <= 6; hop += 1) {
        mockFetch.mockResolvedValueOnce(
          mockActivityFetch(emptyRedeemPage(`cursor-${hop}`)),
        );
      }

      await expect(
        createProvider().getActivity({ address: signer.address }),
      ).resolves.toEqual({
        activities: [],
        nextCursor: 'cursor-6',
      });

      // 1 account-state fetch + 1 initial activity page + 5 hops (the capped
      // maximum). A 7th activity page is never requested.
      expect(mockFetch).toHaveBeenCalledTimes(7);
      expect(mockFetch).toHaveBeenLastCalledWith(
        `https://data-api.polymarket.com/v2/activity?user=${legacySafeAddress}&limit=20&cursor=cursor-5`,
        expect.any(Object),
      );
    });

    it('throws when the activity request is not ok', async () => {
      global.fetch = jest
        .fn()
        .mockResolvedValueOnce(mockLegacySafeAccountStateFetch())
        .mockResolvedValueOnce(mockActivityFetch([], false));

      await expect(
        createProvider().getActivity({ address: signer.address }),
      ).rejects.toThrow('Failed to get activity');
    });

    it('throws when the activity response is not the v2 envelope', async () => {
      global.fetch = jest
        .fn()
        .mockResolvedValueOnce(mockLegacySafeAccountStateFetch())
        .mockResolvedValueOnce(mockActivityFetch(rawActivity));

      await expect(
        createProvider().getActivity({ address: signer.address }),
      ).rejects.toThrow('Invalid activity response');
      expect(mockParsePolymarketActivity).not.toHaveBeenCalled();
    });

    it('throws when the activity request fails', async () => {
      global.fetch = jest
        .fn()
        .mockResolvedValueOnce(mockLegacySafeAccountStateFetch())
        .mockRejectedValueOnce(new Error('Network failed'));

      await expect(
        createProvider().getActivity({ address: signer.address }),
      ).rejects.toThrow('Network failed');
    });

    it('does not log edge blocks to Logger.error in getActivity', async () => {
      const Logger = jest.requireMock('../../../../../util/Logger').default;
      (Logger.error as jest.Mock).mockClear();
      const edgeError = new PolymarketEdgeBlockedError(451);
      global.fetch = jest
        .fn()
        .mockResolvedValueOnce(mockLegacySafeAccountStateFetch())
        .mockRejectedValueOnce(edgeError);

      await expect(
        createProvider().getActivity({ address: signer.address }),
      ).rejects.toBe(edgeError);
      expect(Logger.error).not.toHaveBeenCalled();
    });
  });

  // Raw Gamma event fixtures for the version cache: a v1 market carries no
  // version field and exposes CTF token ids; a v2 market carries version
  // 'v2' and exposes PositionManager token ids.
  const v1MarketEvent = {
    id: 'market-1',
    markets: [{ clobTokenIds: '["123","456"]' }],
  };
  const v2MarketEvent = {
    id: 'market-1',
    markets: [{ version: 'v2', positionIds: ['123', '456'] }],
  };

  // Builds a preview the way production does: the version cache is warm
  // from market fetches — here the Gamma event fixture stands in for them —
  // so placeOrder later routes from the cache without fetching.
  const previewWithWarmVersionCache = async (
    provider: PolymarketProvider,
    event: { id: string; markets: unknown[] },
  ) => {
    mockGetMarketDetailsFromGammaApi.mockResolvedValue(event as never);
    return provider.previewOrder({ ...basePreview, size: 10, signer });
  };

  it('previews orders through canonical CLOB v2 with zero fee-rate bps', async () => {
    mockGetMarketDetailsFromGammaApi.mockResolvedValue(v1MarketEvent as never);
    const provider = createProvider();

    const preview = await provider.previewOrder({
      ...basePreview,
      size: 10,
      signer,
    });

    expect(preview.feeRateBps).toBe('0');
    expect(mockPreviewOrder).toHaveBeenCalledWith(
      expect.objectContaining({ feeCollection: DEFAULT_FEE_COLLECTION_FLAG }),
    );
  });

  it('resolves a sell market version from Gamma when building the preview', async () => {
    const provider = createProvider();

    const preview = await previewWithWarmVersionCache(provider, v2MarketEvent);

    expect(mockGetMarketDetailsFromGammaApi).toHaveBeenCalledWith({
      marketId: 'market-1',
    });
  });

  it('fails the sell preview when the Gamma version lookup fails', async () => {
    mockGetMarketDetailsFromGammaApi.mockRejectedValue(new Error('Gamma down'));
    const provider = createProvider();

    await expect(
      provider.previewOrder({
        ...basePreview,
        size: 10,
        side: Side.SELL,
        signer,
      }),
    ).rejects.toThrow('Gamma down');
  });

  it('previews the maximum fully fillable buy through the provider', async () => {
    mockGetMarketDetailsFromGammaApi.mockResolvedValue(v1MarketEvent as never);
    const provider = createProvider();

    const preview = await provider.previewMaxBuyOrder({
      marketId: 'market-1',
      outcomeId: 'outcome-1',
      outcomeTokenId: 'token-1',
      availableBalance: 100,
      signer,
    });

    expect(preview).toEqual(
      expect.objectContaining({
        maxAmountSpent: basePreview.maxAmountSpent,
        feeRateBps: '0',
        outcomeVersion: 'v1',
      }),
    );
    expect(mockPreviewMaxBuyOrder).toHaveBeenCalledWith(
      expect.objectContaining({
        availableBalance: 100,
        feeCollection: DEFAULT_FEE_COLLECTION_FLAG,
      }),
    );
  });

  it('submits orders through the protocol CLOB v2 relayer path', async () => {
    const provider = createProvider();

    const preview = await previewWithWarmVersionCache(provider, v1MarketEvent);

    const result = await provider.placeOrder({
      signer,
      preview,
    });

    expect(result.success).toBe(true);
    expect(mockCreateApiKey).toHaveBeenCalledWith({ address: signer.address });
    expect(signer.signTypedMessage).toHaveBeenCalledWith(
      expect.any(Object),
      SignTypedDataVersion.V4,
    );
    expect(mockGetL2Headers).toHaveBeenCalledWith(
      expect.objectContaining({ address: signer.address }),
    );
    expect(mockSubmitProtocolClobOrder).toHaveBeenCalledWith(
      expect.objectContaining({
        protocol: expect.objectContaining({
          key: 'v2',
          transport: expect.objectContaining({
            clobBaseUrl: DEFAULT_CLOB_BASE_URL,
            clobVersionHeader: '2',
          }),
        }),
        clobOrder: expect.objectContaining({
          order: expect.objectContaining({
            maker: legacySafeAddress,
            signer: signer.address,
            signatureType: SignatureType.POLY_GNOSIS_SAFE,
          }),
        }),
        allowancesTx: {
          to: '0x9999999999999999999999999999999999999999',
          data: '0xallowances',
        },
      }),
    );
  });

  describe('normalizeFillAmount', () => {
    it.each([
      { input: '25.5', expected: '25.5' },
      { input: ' 25.5 ', expected: '25.5' },
      { input: '0', expected: '0' },
      { input: '', expected: '0' },
      { input: ' ', expected: '0' },
      { input: '\t\n', expected: '0' },
      { input: 'NaN', expected: '0' },
      { input: 'abc', expected: '0' },
      { input: '$5.00', expected: '0' },
      { input: '1e400', expected: '0' },
      { input: 'Infinity', expected: '0' },
      { input: undefined, expected: '0' },
      { input: null, expected: '0' },
      { input: 5, expected: '0' },
      { input: {}, expected: '0' },
    ])('normalizes %j to $expected', ({ input, expected }) => {
      expect(normalizeFillAmount(input)).toBe(expected);
    });
  });

  it.each([
    { label: 'empty string', makingAmount: '', takingAmount: '' },
    { label: 'whitespace', makingAmount: ' ', takingAmount: '   ' },
    {
      label: 'undefined',
      makingAmount: undefined,
      takingAmount: undefined,
    },
    {
      label: 'non-string numeric',
      makingAmount: 5 as unknown as string,
      takingAmount: 10 as unknown as string,
    },
  ])(
    'normalizes $label makingAmount and takingAmount to 0 and skips optimistic position',
    async ({ makingAmount, takingAmount }) => {
      const provider = createProvider();
      const preview = await previewWithWarmVersionCache(
        provider,
        v1MarketEvent,
      );

      (global.fetch as jest.Mock).mockResolvedValue({
        ok: true,
        headers: new Headers(),
        json: jest.fn().mockResolvedValue({ data: [{}] }),
        text: jest.fn().mockResolvedValue(JSON.stringify({ data: [] })),
      });

      mockSubmitProtocolClobOrder.mockResolvedValueOnce({
        success: true,
        response: {
          success: true,
          orderID: 'order-empty-amounts',
          status: 'matched',
          makingAmount,
          takingAmount,
        },
      });

      const result = await provider.placeOrder({
        signer,
        preview,
      });

      expect(result).toEqual({
        success: true,
        response: {
          id: 'order-empty-amounts',
          spentAmount: '0',
          receivedAmount: '0',
          txHashes: undefined,
        },
      });
      expect(mockFetchClobOrderStatus).not.toHaveBeenCalled();

      const positions = await provider.getPositions({
        address: signer.address,
      });
      expect(positions).toEqual([]);
    },
  );

  describe('orders accepted without a known fill', () => {
    const ORDER_FILL_POLL_WINDOW_MS = 8_000;

    const respondWithInsert = (
      response: Partial<{ status: string; orderID: string }>,
    ) =>
      mockSubmitProtocolClobOrder.mockResolvedValueOnce({
        success: true,
        response: {
          success: true,
          orderID: 'order-pending',
          makingAmount: '0',
          takingAmount: '0',
          ...response,
        },
      });

    const placeOrderAndAdvance = async (
      provider: PolymarketProvider,
      preview: OrderPreview,
    ) => {
      const orderPromise = provider.placeOrder({ signer, preview });
      await jest.advanceTimersByTimeAsync(ORDER_FILL_POLL_WINDOW_MS);
      return orderPromise;
    };

    beforeEach(() => {
      jest.useFakeTimers();
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it('reports a delayed order that ends without a fill as not filled', async () => {
      const provider = createProvider();
      const preview = await previewWithWarmVersionCache(
        provider,
        v1MarketEvent,
      );
      respondWithInsert({ status: 'delayed' });
      mockFetchClobOrderStatus
        .mockRejectedValueOnce(new Error('network'))
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ status: 'LIVE', size_matched: '0' })
        .mockResolvedValueOnce({ status: 'CANCELED', size_matched: '0' });

      const result = await placeOrderAndAdvance(provider, preview);

      expect(result).toEqual({
        success: false,
        error: PREDICT_ERROR_CODES.BUY_ORDER_NOT_FULLY_FILLED,
      });
      expect(mockFetchClobOrderStatus).toHaveBeenCalledTimes(4);
      expect(mockFetchClobOrderStatus).toHaveBeenCalledWith(
        expect.objectContaining({
          clobBaseUrl: DEFAULT_CLOB_BASE_URL,
          orderId: 'order-pending',
        }),
      );
      expect(mockGetL2Headers).toHaveBeenCalledWith(
        expect.objectContaining({
          l2HeaderArgs: {
            method: 'GET',
            requestPath: '/data/order/order-pending',
          },
        }),
      );
    });

    it('reports the fill of a delayed order that matched', async () => {
      const provider = createProvider();
      const preview = await previewWithWarmVersionCache(
        provider,
        v1MarketEvent,
      );
      respondWithInsert({ status: 'delayed' });
      mockFetchClobOrderStatus.mockResolvedValueOnce({
        status: 'MATCHED',
        size_matched: '50',
        price: '0.4',
      });

      const result = await placeOrderAndAdvance(provider, {
        ...preview,
        maxAmountSpent: 100,
      });

      expect(result).toEqual({
        success: true,
        response: {
          id: 'order-pending',
          spentAmount: '20',
          receivedAmount: '50',
          txHashes: undefined,
        },
      });
      expect(mockFetchClobOrderStatus).toHaveBeenCalledTimes(1);
    });

    it('caps the spent amount of a delayed buy at the amount the user authorized', async () => {
      const provider = createProvider();
      const preview = await previewWithWarmVersionCache(
        provider,
        v1MarketEvent,
      );
      respondWithInsert({ status: 'delayed' });
      // The stored price is the limit. 1000 shares × 0.5 = 500 exceeds the
      // $460 the user authorized, so the spend must be capped at 460.
      mockFetchClobOrderStatus.mockResolvedValueOnce({
        status: 'MATCHED',
        size_matched: '1000',
        price: '0.5',
      });

      const result = await placeOrderAndAdvance(provider, {
        ...preview,
        maxAmountSpent: 460,
      });

      expect(result).toEqual({
        success: true,
        response: {
          id: 'order-pending',
          spentAmount: '460',
          receivedAmount: '1000',
          txHashes: undefined,
        },
      });
    });

    it('reads each order status with a per-request timeout', async () => {
      const provider = createProvider();
      const preview = await previewWithWarmVersionCache(
        provider,
        v1MarketEvent,
      );
      respondWithInsert({ status: 'delayed' });
      mockFetchClobOrderStatus.mockResolvedValueOnce({
        status: 'CANCELED',
        size_matched: '0',
      });

      await placeOrderAndAdvance(provider, preview);

      expect(mockFetchClobOrderStatus).toHaveBeenCalledWith(
        expect.objectContaining({ timeoutMs: 3000 }),
      );
    });

    it('stops polling at the overall deadline when reads are slow', async () => {
      const provider = createProvider();
      const preview = await previewWithWarmVersionCache(
        provider,
        v1MarketEvent,
      );
      respondWithInsert({ status: 'delayed' });
      mockFetchClobOrderStatus.mockImplementation(
        async () =>
          new Promise((resolve) =>
            setTimeout(
              () => resolve({ status: 'LIVE', size_matched: '0' }),
              5_000,
            ),
          ),
      );

      const orderPromise = provider.placeOrder({ signer, preview });
      await jest.advanceTimersByTimeAsync(30_000);
      const result = await orderPromise;

      expect(result.success).toBe(true);
      expect(mockFetchClobOrderStatus).toHaveBeenCalledTimes(2);
    });

    it('reports the partial fill of a canceled FAK order', async () => {
      const provider = createProvider();
      const preview = await previewWithWarmVersionCache(
        provider,
        v1MarketEvent,
      );
      respondWithInsert({ status: 'unmatched' });
      mockFetchClobOrderStatus.mockResolvedValueOnce({
        status: 'CANCELED',
        size_matched: '30',
        price: '0.4',
      });

      const result = await placeOrderAndAdvance(provider, {
        ...preview,
        maxAmountSpent: 100,
      });

      expect(result).toEqual({
        success: true,
        response: {
          id: 'order-pending',
          spentAmount: '12',
          receivedAmount: '30',
          txHashes: undefined,
        },
      });
    });

    it('reports the fill of a delayed sell as shares spent and collateral received', async () => {
      const provider = createProvider();
      const preview = await previewWithWarmVersionCache(
        provider,
        v1MarketEvent,
      );
      respondWithInsert({ status: 'delayed' });
      mockFetchClobOrderStatus.mockResolvedValueOnce({
        status: 'MATCHED',
        size_matched: '3',
        price: '0.1',
      });

      const result = await placeOrderAndAdvance(provider, {
        ...preview,
        side: Side.SELL,
      });

      expect(result).toEqual({
        success: true,
        response: {
          id: 'order-pending',
          spentAmount: '3',
          receivedAmount: '0.3',
          txHashes: undefined,
        },
      });
    });

    it.each([
      {
        label: 'a matched order without a matched size',
        order: { status: 'MATCHED' },
      },
      {
        label: 'a matched order with a zero matched size',
        order: { status: 'MATCHED', size_matched: '0', price: '0.4' },
      },
      {
        label: 'a filled order without a price',
        order: { status: 'CANCELED', size_matched: '30' },
      },
    ])('keeps the order settling for $label', async ({ order }) => {
      const provider = createProvider();
      const preview = await previewWithWarmVersionCache(
        provider,
        v1MarketEvent,
      );
      respondWithInsert({ status: 'delayed' });
      mockFetchClobOrderStatus.mockResolvedValueOnce(order);

      const result = await placeOrderAndAdvance(provider, preview);

      expect(result).toEqual({
        success: true,
        response: {
          id: 'order-pending',
          spentAmount: '0',
          receivedAmount: '0',
          txHashes: undefined,
        },
      });
      expect(mockFetchClobOrderStatus).toHaveBeenCalledTimes(1);
    });

    it('confirms the fill when the insert response has no status and no fill', async () => {
      const provider = createProvider();
      const preview = await previewWithWarmVersionCache(
        provider,
        v1MarketEvent,
      );
      respondWithInsert({});
      mockFetchClobOrderStatus.mockResolvedValueOnce({
        status: 'CANCELED',
        size_matched: '0',
      });

      const result = await placeOrderAndAdvance(provider, preview);

      expect(result).toEqual({
        success: false,
        error: PREDICT_ERROR_CODES.BUY_ORDER_NOT_FULLY_FILLED,
      });
    });

    it('keeps the order settling when the fill is still unknown after polling', async () => {
      const provider = createProvider();
      const preview = await previewWithWarmVersionCache(
        provider,
        v1MarketEvent,
      );
      respondWithInsert({ status: 'delayed' });
      mockFetchClobOrderStatus.mockResolvedValue({
        status: 'LIVE',
        size_matched: '0',
      });

      const result = await placeOrderAndAdvance(provider, preview);

      expect(result).toEqual({
        success: true,
        response: {
          id: 'order-pending',
          spentAmount: '0',
          receivedAmount: '0',
          txHashes: undefined,
        },
      });
      expect(mockFetchClobOrderStatus).toHaveBeenCalledTimes(8);
      expect(provider.isPositionsSettling(signer.address)).toBe(true);
    });
  });

  it('includes the membership builder code in the signed CLOB order', async () => {
    const membershipBuilderCode =
      '0x4444444444444444444444444444444444444444444444444444444444444444';
    const provider = createProvider();

    const preview = await previewWithWarmVersionCache(provider, v1MarketEvent);

    const result = await provider.placeOrder({
      signer,
      preview: {
        ...preview,
        feePolicy: {
          builderCode: membershipBuilderCode,
        },
      },
    });

    expect(result.success).toBe(true);
    expect(signer.signTypedMessage).toHaveBeenCalledWith(
      {
        from: signer.address,
        data: expect.objectContaining({
          primaryType: 'Order',
          message: expect.objectContaining({
            builder: membershipBuilderCode,
          }),
        }),
      },
      SignTypedDataVersion.V4,
    );
    expect(mockSubmitProtocolClobOrder).toHaveBeenCalledWith(
      expect.objectContaining({
        clobOrder: expect.objectContaining({
          order: expect.objectContaining({
            builder: membershipBuilderCode,
          }),
        }),
      }),
    );
  });

  it('routes v2 market buys through the positions protocol path', async () => {
    const provider = createProvider();
    const preview = await previewWithWarmVersionCache(provider, v2MarketEvent);

    const result = await provider.placeOrder({ signer, preview });

    expect(result.success).toBe(true);
    // The two calls are the preview's version lookup (a cache miss on the
    // first preview) and the optimistic position update's market fetch —
    // the order route itself reads the cache and never fetches.
    expect(mockGetMarketDetailsFromGammaApi).toHaveBeenCalledTimes(2);
    expect(mockBuildTradeAllowancesTx).toHaveBeenCalledTimes(1);
    expect(mockBuildTradeAllowancesTx).toHaveBeenCalledWith(
      expect.objectContaining({
        safeAddress: legacySafeAddress,
        tradeProtocol: positionsTradeProtocol,
      }),
    );
    expect(mockSubmitProtocolClobOrder).toHaveBeenCalledWith(
      expect.objectContaining({
        protocol: expect.objectContaining({ key: 'positions' }),
        allowancesTx: {
          to: '0x8888888888888888888888888888888888888888',
          data: '0xpositionsAllowances',
        },
      }),
    );
  });

  it('includes the membership builder code in the signed positions order', async () => {
    const membershipBuilderCode =
      '0x4444444444444444444444444444444444444444444444444444444444444444';
    const provider = createProvider();
    const preview = await previewWithWarmVersionCache(provider, v2MarketEvent);

    const result = await provider.placeOrder({
      signer,
      preview: {
        ...preview,
        feePolicy: {
          builderCode: membershipBuilderCode,
        },
      },
    });

    expect(result.success).toBe(true);
    expect(signer.signTypedMessage).toHaveBeenCalledWith(
      {
        from: signer.address,
        data: expect.objectContaining({
          primaryType: 'Order',
          message: expect.objectContaining({
            builder: membershipBuilderCode,
          }),
        }),
      },
      SignTypedDataVersion.V4,
    );
    expect(mockSubmitProtocolClobOrder).toHaveBeenCalledWith(
      expect.objectContaining({
        protocol: expect.objectContaining({ key: 'positions' }),
        clobOrder: expect.objectContaining({
          order: expect.objectContaining({
            builder: membershipBuilderCode,
          }),
        }),
      }),
    );
  });

  it('routes v1 market buys through the CTF path without fetching Gamma at order time', async () => {
    const provider = createProvider();
    const preview = await previewWithWarmVersionCache(provider, v1MarketEvent);

    const result = await provider.placeOrder({ signer, preview });

    expect(result.success).toBe(true);
    // The two calls are the preview's version lookup (a cache miss on the
    // first preview) and the optimistic position update's market fetch —
    // a third call would mean the route fetched, which it never does.
    expect(mockGetMarketDetailsFromGammaApi).toHaveBeenCalledTimes(2);
    expect(mockBuildTradeAllowancesTx).toHaveBeenCalledTimes(1);
    expect(mockBuildTradeAllowancesTx).toHaveBeenCalledWith(
      expect.objectContaining({
        safeAddress: legacySafeAddress,
        tradeProtocol: ctfTradeProtocol,
      }),
    );
  });

  it('routes sells through the positions path when the event market is v2', async () => {
    const provider = createProvider();
    const preview = await previewWithWarmVersionCache(provider, v2MarketEvent);

    const result = await provider.placeOrder({ signer, preview });

    expect(result.success).toBe(true);
    expect(mockBuildTradeAllowancesTx).toHaveBeenCalledTimes(1);
    expect(mockBuildTradeAllowancesTx).toHaveBeenCalledWith(
      expect.objectContaining({
        safeAddress: legacySafeAddress,
        tradeProtocol: positionsTradeProtocol,
      }),
    );
  });

  it('routes sells through the CTF path when the event market is v1', async () => {
    const provider = createProvider();
    const preview = await previewWithWarmVersionCache(provider, v1MarketEvent);

    const result = await provider.placeOrder({ signer, preview });

    expect(result.success).toBe(true);
    expect(mockBuildTradeAllowancesTx).toHaveBeenCalledTimes(1);
    expect(mockBuildTradeAllowancesTx).toHaveBeenCalledWith(
      expect.objectContaining({
        safeAddress: legacySafeAddress,
        tradeProtocol: ctfTradeProtocol,
      }),
    );
  });

  it('resolves the sell market version from Gamma once per market', async () => {
    const provider = createProvider();

    const preview = await previewWithWarmVersionCache(provider, v2MarketEvent);
    const callsAfterFirstPreview =
      mockGetMarketDetailsFromGammaApi.mock.calls.length;

    await provider.previewOrder({
      ...preview,
      size: 10,
      side: Side.SELL,
      signer,
    });

    // The second preview hits the version cache — no second fetch.
    expect(mockGetMarketDetailsFromGammaApi.mock.calls.length).toBe(
      callsAfterFirstPreview,
    );
  });

  it('retries the version resolution when the Gamma lookup fails', async () => {
    mockGetMarketDetailsFromGammaApi.mockRejectedValue(new Error('Gamma down'));
    const provider = createProvider();

    await expect(
      provider.previewOrder({ ...basePreview, size: 10, signer }),
    ).rejects.toThrow('Gamma down');
    const callsAfterFirstPreview =
      mockGetMarketDetailsFromGammaApi.mock.calls.length;

    await expect(
      provider.previewOrder({ ...basePreview, size: 10, signer }),
    ).rejects.toThrow('Gamma down');

    // A failed lookup is not pinned for the session — the next preview
    // fetches again.
    expect(mockGetMarketDetailsFromGammaApi.mock.calls.length).toBeGreaterThan(
      callsAfterFirstPreview,
    );
  });

  it('answers a sell preview from the cache warmed by a buy on the same market', async () => {
    const provider = createProvider();

    const preview = await previewWithWarmVersionCache(provider, v2MarketEvent);
    const callsAfterBuy = mockGetMarketDetailsFromGammaApi.mock.calls.length;

    await provider.previewOrder({
      ...preview,
      size: 10,
      side: Side.SELL,
      signer,
    });

    // The buy preview warmed the cache, so the sell resolves its version
    // without fetching Gamma at all.
    expect(mockGetMarketDetailsFromGammaApi.mock.calls.length).toBe(
      callsAfterBuy,
    );
  });

  it('populates the version cache when markets are parsed', async () => {
    mockGetMarketDetailsFromGammaApi.mockResolvedValue(v2MarketEvent as never);
    mockParsePolymarketEvents.mockReturnValue([{ id: 'market-1' }] as never);
    const provider = createProvider();

    await provider.getMarketDetails({ marketId: 'market-1' });
    const callsAfterDetailsFetch =
      mockGetMarketDetailsFromGammaApi.mock.calls.length;

    await provider.previewOrder({
      ...basePreview,
      size: 10,
      side: Side.SELL,
      signer,
    });

    // The market detail fetch already cached the token's version — the
    // sell preview resolves it without fetching.
    expect(mockGetMarketDetailsFromGammaApi.mock.calls.length).toBe(
      callsAfterDetailsFetch,
    );
  });

  it('routes sells through the positions path when the matching event market is v2 among v1 siblings', async () => {
    const provider = createProvider();
    const preview = await previewWithWarmVersionCache(provider, {
      id: 'market-1',
      markets: [
        { clobTokenIds: '["777","778"]' },
        { version: 'v2', positionIds: ['123', '456'] },
      ],
    });

    const result = await provider.placeOrder({ signer, preview });

    expect(result.success).toBe(true);
    expect(mockBuildTradeAllowancesTx).toHaveBeenCalledTimes(1);
    expect(mockBuildTradeAllowancesTx).toHaveBeenCalledWith(
      expect.objectContaining({
        safeAddress: legacySafeAddress,
        tradeProtocol: positionsTradeProtocol,
      }),
    );
  });

  it('routes sells through the CTF path when the matching event market is v1 among v2 siblings', async () => {
    const provider = createProvider();
    const preview = await previewWithWarmVersionCache(provider, {
      id: 'market-1',
      markets: [
        { version: 'v2', positionIds: ['777', '778'] },
        { clobTokenIds: '["123","456"]' },
      ],
    });

    const result = await provider.placeOrder({ signer, preview });

    expect(result.success).toBe(true);
    expect(mockBuildTradeAllowancesTx).toHaveBeenCalledTimes(1);
    expect(mockBuildTradeAllowancesTx).toHaveBeenCalledWith(
      expect.objectContaining({
        safeAddress: legacySafeAddress,
        tradeProtocol: ctfTradeProtocol,
      }),
    );
  });

  it('skips markets with malformed token ids when warming the version cache', async () => {
    const provider = createProvider();
    const preview = await previewWithWarmVersionCache(provider, {
      id: 'market-1',
      markets: [
        { clobTokenIds: 'not-json' },
        { version: 'v2', positionIds: '{"oops":true}' },
        { clobTokenIds: '["123","456"]' },
      ],
    });

    const result = await provider.placeOrder({ signer, preview });

    // The malformed markets are skipped, not fatal — the good market still
    // caches its version and the sell routes through the CTF path.
    expect(result.success).toBe(true);
    expect(mockBuildTradeAllowancesTx).toHaveBeenCalledWith(
      expect.objectContaining({ safeAddress: legacySafeAddress }),
    );
  });

  it('falls back to the CTF path when no event market matches the sell outcome', async () => {
    const provider = createProvider();
    const preview = await previewWithWarmVersionCache(provider, {
      id: 'market-1',
      markets: [{ version: 'v2', positionIds: ['777', '778'] }],
    });

    const result = await provider.placeOrder({ signer, preview });

    // A token the fetched event does not describe is unknown — the CTF
    // path, same as a market whose payload omits the version.
    expect(result.success).toBe(true);
    expect(mockBuildTradeAllowancesTx).toHaveBeenCalledTimes(1);
    expect(mockBuildTradeAllowancesTx).toHaveBeenCalledWith(
      expect.objectContaining({
        safeAddress: legacySafeAddress,
        tradeProtocol: ctfTradeProtocol,
      }),
    );
  });

  it.each([
    ['v1', v1MarketEvent],
    ['v2', v2MarketEvent],
  ])(
    'stamps the %s market version on the order preview',
    async (version, event) => {
      const provider = createProvider();

      const preview = await previewWithWarmVersionCache(provider, event);

      expect(preview.outcomeVersion).toBe(version);
    },
  );

  it('routes a max-buy preview through the positions path on a cold version cache', async () => {
    mockGetMarketDetailsFromGammaApi.mockResolvedValue(v2MarketEvent as never);
    const provider = createProvider();

    const preview = await provider.previewMaxBuyOrder({
      marketId: 'market-1',
      outcomeId: 'outcome-1',
      outcomeTokenId: '123',
      availableBalance: 100,
      signer,
    });
    const result = await provider.placeOrder({
      signer,
      preview: preview as OrderPreview,
    });

    expect(preview?.outcomeVersion).toBe('v2');
    expect(result.success).toBe(true);
    expect(mockSubmitProtocolClobOrder).toHaveBeenCalledWith(
      expect.objectContaining({
        protocol: positionsTradeProtocol,
      }),
    );
  });

  it('routes from the preview version, not the version cache', async () => {
    const provider = createProvider();
    await previewWithWarmVersionCache(provider, v1MarketEvent);

    const result = await provider.placeOrder({
      signer,
      preview: { ...basePreview, outcomeVersion: 'v2' },
    });

    expect(result.success).toBe(true);
    expect(mockSubmitProtocolClobOrder).toHaveBeenCalledWith(
      expect.objectContaining({
        protocol: positionsTradeProtocol,
      }),
    );
  });

  it('fails an order whose preview carries no market version', async () => {
    const provider = createProvider();

    const result = await provider.placeOrder({ signer, preview: basePreview });

    // Every provider preview carries its version — a preview without one is
    // a programming error, and a loud failure beats silently routing an
    // unknown version down the CTF path.
    expect(result.success).toBe(false);
    expect(result.error).toContain('No market version on the preview');
    expect(mockSubmitProtocolClobOrder).not.toHaveBeenCalled();
  });

  it('authorizes v2 fees on pUSD through the positions path', async () => {
    mockCreatePermit2FeeAuthorization.mockResolvedValue({
      type: 'safe-permit2',
      authorization: {
        permit: {
          permitted: { token: MATIC_CONTRACTS_V2.collateral, amount: '100000' },
          nonce: '1',
          deadline: '2',
        },
        spender: '0x2222222222222222222222222222222222222222',
        signature: '0xsig',
      },
    });

    const provider = createProvider({
      feeCollection: {
        ...DEFAULT_FEE_COLLECTION_FLAG,
        permit2Enabled: true,
        executors: ['0x2222222222222222222222222222222222222222'],
      },
    });

    const preview = await previewWithWarmVersionCache(provider, v2MarketEvent);

    await provider.placeOrder({
      signer,
      preview: {
        ...preview,
        fees: {
          metamaskFee: 0.05,
          providerFee: 0.05,
          totalFee: 0.1,
          totalFeePercentage: 1,
          collector: '0x3333333333333333333333333333333333333333',
          executors: ['0x2222222222222222222222222222222222222222'],
          permit2Enabled: true,
        },
      },
    });

    expect(mockCreatePermit2FeeAuthorization).toHaveBeenCalledWith(
      expect.objectContaining({
        tokenAddress: MATIC_CONTRACTS_V2.collateral,
      }),
    );
    expect(mockBuildTradeAllowancesTx).not.toHaveBeenCalledWith(
      expect.objectContaining({ tradeProtocol: ctfTradeProtocol }),
    );
  });

  it('passes the legacy Safe migration sweep as allowancesTx for deposit-wallet v2 orders', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: jest.fn().mockResolvedValue({ data: [] }),
    });
    mockIsSmartContractAddress
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(true);
    const sweepTransaction: SignedSafeExecution = {
      params: {
        to: legacySafeAddress as `0x${string}`,
        data: '0xsweep' as `0x${string}`,
      },
      type: TransactionType.contractInteraction,
    };
    mockBuildLegacySafeMigrationSweepTransaction.mockResolvedValue(
      sweepTransaction,
    );

    const provider = createProvider();

    const preview = await previewWithWarmVersionCache(provider, v2MarketEvent);

    const result = await provider.placeOrder({
      signer,
      preview,
    });

    expect(result.success).toBe(true);
    // The sweep keeps the CTF-anchored tokens even on the positions path.
    expect(mockBuildLegacySafeMigrationSweepTransaction).toHaveBeenCalledWith({
      signer,
      legacySafeAddress,
      depositWalletAddress,
      protocol: expect.objectContaining({ key: 'v2' }),
    });
    expect(mockSubmitProtocolClobOrder).toHaveBeenCalledWith(
      expect.objectContaining({
        protocol: expect.objectContaining({ key: 'positions' }),
        allowancesTx: sweepTransaction.params,
      }),
    );
  });

  it('fails a v2 order when the positions allowances transaction cannot be built', async () => {
    mockBuildTradeAllowancesTx.mockRejectedValueOnce(
      new Error('allowance build failed'),
    );

    const provider = createProvider();

    const preview = await previewWithWarmVersionCache(provider, v2MarketEvent);

    const result = await provider.placeOrder({
      signer,
      preview,
    });

    expect(result.success).toBe(false);
    expect(result.error).toBe('Failed to prepare positions trade preflight');
  });

  it('fails a v1 order when the CTF allowances transaction cannot be built', async () => {
    mockBuildTradeAllowancesTx.mockRejectedValueOnce(
      new Error('allowance build failed'),
    );

    const provider = createProvider();

    const preview = await previewWithWarmVersionCache(provider, v1MarketEvent);

    const result = await provider.placeOrder({
      signer,
      preview,
    });

    expect(result.success).toBe(false);
    expect(result.error).toBe('Failed to prepare v2 trade preflight');
    expect(mockBuildTradeAllowancesTx).toHaveBeenCalledTimes(1);
    expect(mockBuildTradeAllowancesTx).toHaveBeenCalledWith(
      expect.objectContaining({ tradeProtocol: ctfTradeProtocol }),
    );
    expect(mockSubmitProtocolClobOrder).not.toHaveBeenCalled();
  });

  it('builds v1 Safe trade allowances with the CTF protocol', async () => {
    const provider = createProvider();

    const preview = await previewWithWarmVersionCache(provider, v1MarketEvent);

    await provider.placeOrder({
      signer,
      preview: { ...preview, side: Side.SELL },
    });

    expect(mockBuildTradeAllowancesTx).toHaveBeenCalledWith({
      signer,
      safeAddress: legacySafeAddress,
      protocol: expect.objectContaining({ key: 'v2' }),
      tradeProtocol: ctfTradeProtocol,
      safeUsdceBalance: expect.any(BigInt),
    });
    expect(mockSubmitProtocolClobOrder).toHaveBeenCalledWith(
      expect.objectContaining({
        protocol: expect.objectContaining({ key: 'v2' }),
        clobOrder: expect.objectContaining({
          order: expect.objectContaining({
            side: Side.SELL,
            signatureType: SignatureType.POLY_GNOSIS_SAFE,
          }),
        }),
      }),
    );
  });

  it('skips the balance sync for deposit-wallet v1 sells when the wallet setup is unchanged', async () => {
    mockIsSmartContractAddress
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(true);
    mockPlanDepositWalletPreflight.mockResolvedValue({
      missingRequirements: [],
      transactions: [],
    });

    const provider = createProvider();

    const preview = await previewWithWarmVersionCache(provider, v1MarketEvent);

    const result = await provider.placeOrder({
      signer,
      preview: { ...preview, side: Side.SELL },
    });

    expect(result.success).toBe(true);
    expect(mockPlanDepositWalletPreflight).toHaveBeenCalledWith({
      walletAddress: depositWalletAddress,
      protocol: ctfTradeProtocol,
    });
    expect(
      mockSyncDepositWalletCollateralBalanceAllowance,
    ).not.toHaveBeenCalled();
    expect(
      mockSyncDepositWalletPositionBalanceAllowance,
    ).not.toHaveBeenCalled();
    expect(mockSubmitProtocolClobOrder).toHaveBeenCalledWith(
      expect.objectContaining({
        protocol: expect.objectContaining({ key: 'v2' }),
      }),
    );
  });

  it.each([
    ['v1', v1MarketEvent],
    ['v2', v2MarketEvent],
  ])(
    'maps relayer rejections to Predict error codes for %s orders',
    async (_version, event) => {
      const provider = createProvider();
      const preview = await previewWithWarmVersionCache(provider, event);

      mockSubmitProtocolClobOrder.mockResolvedValueOnce({
        success: false,
        error: "order couldn't be fully filled",
      } as never);
      const buyResult = await provider.placeOrder({
        signer,
        preview,
      });

      mockSubmitProtocolClobOrder.mockResolvedValueOnce({
        success: false,
        error: "order couldn't be fully filled",
      } as never);
      const sellResult = await provider.placeOrder({
        signer,
        preview: { ...preview, side: Side.SELL },
      });

      mockSubmitProtocolClobOrder.mockResolvedValueOnce({
        success: false,
        error: 'not available in your region',
      } as never);
      const regionResult = await provider.placeOrder({
        signer,
        preview,
      });

      expect(buyResult.error).toBe(
        PREDICT_ERROR_CODES.BUY_ORDER_NOT_FULLY_FILLED,
      );
      expect(sellResult.error).toBe(
        PREDICT_ERROR_CODES.SELL_ORDER_NOT_FULLY_FILLED,
      );
      expect(regionResult.error).toBe(PREDICT_ERROR_CODES.NOT_ELIGIBLE);
    },
  );

  it('submits deposit-wallet orders with POLY_1271 payload and no Safe trade preflight fields', async () => {
    const innerSignature = `0x${'11'.repeat(65)}`;
    signer.signTypedMessage.mockResolvedValueOnce(innerSignature);
    mockIsSmartContractAddress
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true);

    const provider = createProvider({
      fakOrdersEnabled: true,
      feeCollection: {
        ...DEFAULT_FEE_COLLECTION_FLAG,
        permit2Enabled: true,
        executors: ['0x4444444444444444444444444444444444444444'],
      },
    });

    const preview = await previewWithWarmVersionCache(provider, v1MarketEvent);

    const result = await provider.placeOrder({
      signer,
      preview: {
        ...preview,
        fees: {
          metamaskFee: 0.05,
          providerFee: 0.05,
          totalFee: 0.1,
          totalFeePercentage: 1,
          collector: '0x3333333333333333333333333333333333333333',
          executors: ['0x4444444444444444444444444444444444444444'],
          permit2Enabled: true,
        },
      },
    });

    expect(result.success).toBe(true);
    expect(mockCreateApiKey).toHaveBeenCalledWith({ address: signer.address });
    expect(mockBuildTradeAllowancesTx).not.toHaveBeenCalled();
    expect(mockCreatePermit2FeeAuthorization).not.toHaveBeenCalled();
    expect(mockGetL2Headers).toHaveBeenCalledWith(
      expect.objectContaining({ address: signer.address }),
    );
    expect(signer.signTypedMessage).toHaveBeenCalledWith(
      {
        from: signer.address,
        data: expect.objectContaining({
          primaryType: 'TypedDataSign',
          message: expect.objectContaining({
            verifyingContract: depositWalletAddress,
          }),
        }),
      },
      SignTypedDataVersion.V4,
    );
    expect(mockSubmitProtocolClobOrder).toHaveBeenCalledWith(
      expect.objectContaining({
        clobOrder: expect.objectContaining({
          orderType: OrderType.FAK,
          order: expect.objectContaining({
            maker: depositWalletAddress,
            signer: depositWalletAddress,
            signatureType: SignatureType.POLY_1271,
            signature: expect.stringMatching(/^0x11+/u),
          }),
        }),
        feeAuthorization: undefined,
        executor: undefined,
        allowancesTx: undefined,
      }),
    );
  });

  it('runs deposit-wallet setup before submitting deposit-wallet orders', async () => {
    const repairTransaction = {
      to: '0x4444444444444444444444444444444444444444',
      data: '0xrepair',
      operation: OperationType.Call,
      value: '0',
    };
    mockIsSmartContractAddress
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(false);
    mockPlanDepositWalletPreflight.mockResolvedValue({
      missingRequirements: [
        {
          type: 'erc20-allowance',
          tokenAddress: repairTransaction.to,
          spender: '0x5555555555555555555555555555555555555555',
        },
      ],
      transactions: [repairTransaction],
    });

    const provider = createProvider();

    const preview = await previewWithWarmVersionCache(provider, v1MarketEvent);

    const result = await provider.placeOrder({
      signer,
      preview,
    });

    expect(result.success).toBe(true);
    expect(mockRequestDepositWalletCreate).toHaveBeenCalledWith({
      ownerAddress: signer.address,
    });
    expect(mockExecuteDepositWalletBatch).toHaveBeenCalledWith({
      signer,
      walletAddress: depositWalletAddress,
      calls: [
        {
          target: repairTransaction.to,
          data: repairTransaction.data,
          value: repairTransaction.value,
        },
      ],
    });
    expect(
      mockSyncDepositWalletCollateralBalanceAllowance,
    ).toHaveBeenCalledWith({
      protocol: expect.objectContaining({ key: 'v2' }),
      signerAddress: signer.address,
      apiKey: expect.objectContaining({ apiKey: 'api-key' }),
    });
    expect(
      mockExecuteDepositWalletBatch.mock.invocationCallOrder[0],
    ).toBeLessThan(mockSubmitProtocolClobOrder.mock.invocationCallOrder[0]);
  });

  it('syncs the CONDITIONAL-V2 position balance for deposit-wallet v2 sells', async () => {
    const repairTransaction = {
      to: '0x4444444444444444444444444444444444444444',
      data: '0xrepair',
      operation: OperationType.Call,
      value: '0',
    };
    mockIsSmartContractAddress.mockResolvedValue(false);
    mockPlanDepositWalletPreflight.mockResolvedValue({
      missingRequirements: [
        {
          type: 'erc20-allowance',
          tokenAddress: repairTransaction.to,
          spender: '0x5555555555555555555555555555555555555555',
        },
      ],
      transactions: [repairTransaction],
    });

    const provider = createProvider();

    const preview = await previewWithWarmVersionCache(provider, v2MarketEvent);

    const result = await provider.placeOrder({
      signer,
      preview: { ...preview, side: Side.SELL },
    });

    expect(result.success).toBe(true);
    expect(mockPlanDepositWalletPreflight).toHaveBeenCalledWith({
      walletAddress: depositWalletAddress,
      protocol: positionsTradeProtocol,
    });
    expect(mockSyncDepositWalletPositionBalanceAllowance).toHaveBeenCalledWith({
      protocol: expect.objectContaining({ key: 'positions' }),
      signerAddress: signer.address,
      apiKey: expect.objectContaining({ apiKey: 'api-key' }),
      tokenId: '123',
    });
    expect(
      mockSyncDepositWalletCollateralBalanceAllowance,
    ).not.toHaveBeenCalled();
  });

  it('keeps the collateral sync for deposit-wallet v2 buys', async () => {
    mockIsSmartContractAddress.mockResolvedValue(false);

    const provider = createProvider();

    const preview = await previewWithWarmVersionCache(provider, v2MarketEvent);

    const result = await provider.placeOrder({
      signer,
      preview,
    });

    expect(result.success).toBe(true);
    expect(
      mockSyncDepositWalletPositionBalanceAllowance,
    ).not.toHaveBeenCalled();
    expect(
      mockSyncDepositWalletCollateralBalanceAllowance,
    ).toHaveBeenCalledWith({
      protocol: expect.objectContaining({ key: 'v2' }),
      signerAddress: signer.address,
      apiKey: expect.objectContaining({ apiKey: 'api-key' }),
    });
  });

  it('syncs the position balance for v2 sells even when the wallet setup is unchanged', async () => {
    // The deposit wallet is already deployed and the positions preflight
    // plans no repair transactions, so the wallet setup did not change — a
    // sell still needs the CONDITIONAL-V2 position balance refreshed before
    // the relayer accepts the order.
    mockIsSmartContractAddress
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(true);
    mockPlanDepositWalletPreflight.mockResolvedValue({
      missingRequirements: [],
      transactions: [],
    });

    const provider = createProvider();

    const preview = await previewWithWarmVersionCache(provider, v2MarketEvent);

    const result = await provider.placeOrder({
      signer,
      preview: { ...preview, side: Side.SELL },
    });

    expect(result.success).toBe(true);
    expect(mockPlanDepositWalletPreflight).toHaveBeenCalledWith({
      walletAddress: depositWalletAddress,
      protocol: positionsTradeProtocol,
    });
    expect(mockSyncDepositWalletPositionBalanceAllowance).toHaveBeenCalledWith({
      protocol: expect.objectContaining({ key: 'positions' }),
      signerAddress: signer.address,
      apiKey: expect.objectContaining({ apiKey: 'api-key' }),
      tokenId: '123',
    });
    expect(
      mockSyncDepositWalletCollateralBalanceAllowance,
    ).not.toHaveBeenCalled();
    expect(mockSubmitProtocolClobOrder).toHaveBeenCalledWith(
      expect.objectContaining({
        protocol: expect.objectContaining({ key: 'positions' }),
      }),
    );
  });

  it('passes legacy Safe migration sweep as allowancesTx for deposit-wallet orders', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: jest.fn().mockResolvedValue({ data: [] }),
    });
    mockIsSmartContractAddress
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(true);
    const sweepTransaction: SignedSafeExecution = {
      params: {
        to: legacySafeAddress as `0x${string}`,
        data: '0xsweep' as `0x${string}`,
      },
      type: TransactionType.contractInteraction,
    };
    mockBuildLegacySafeMigrationSweepTransaction.mockResolvedValue(
      sweepTransaction,
    );

    const provider = createProvider();

    const preview = await previewWithWarmVersionCache(provider, v1MarketEvent);

    const result = await provider.placeOrder({
      signer,
      preview,
    });

    expect(result.success).toBe(true);
    expect(mockBuildLegacySafeMigrationSweepTransaction).toHaveBeenCalledWith({
      signer,
      legacySafeAddress,
      depositWalletAddress,
      protocol: expect.objectContaining({ key: 'v2' }),
    });
    expect(mockSubmitProtocolClobOrder).toHaveBeenCalledWith(
      expect.objectContaining({
        clobOrder: expect.objectContaining({
          order: expect.objectContaining({
            maker: depositWalletAddress,
            signer: depositWalletAddress,
            signatureType: SignatureType.POLY_1271,
          }),
        }),
        allowancesTx: sweepTransaction.params,
      }),
    );
  });

  it('uses pUSD Permit2 fee authorization when fees are present', async () => {
    mockCreatePermit2FeeAuthorization.mockResolvedValue({
      type: 'safe-permit2',
      authorization: {
        permit: {
          permitted: { token: MATIC_CONTRACTS_V2.collateral, amount: '100000' },
          nonce: '1',
          deadline: '2',
        },
        spender: '0x2222222222222222222222222222222222222222',
        signature: '0xsig',
      },
    });

    const provider = createProvider({
      feeCollection: {
        ...DEFAULT_FEE_COLLECTION_FLAG,
        permit2Enabled: true,
        executors: ['0x2222222222222222222222222222222222222222'],
      },
    });

    const preview = await previewWithWarmVersionCache(provider, v1MarketEvent);

    await provider.placeOrder({
      signer,
      preview: {
        ...preview,
        fees: {
          metamaskFee: 0.05,
          providerFee: 0.05,
          totalFee: 0.1,
          totalFeePercentage: 1,
          collector: '0x3333333333333333333333333333333333333333',
          executors: ['0x2222222222222222222222222222222222222222'],
          permit2Enabled: true,
        },
      },
    });

    expect(mockCreatePermit2FeeAuthorization).toHaveBeenCalledWith(
      expect.objectContaining({
        safeAddress: '0x9999999999999999999999999999999999999999',
        tokenAddress: MATIC_CONTRACTS_V2.collateral,
      }),
    );
  });

  it('authorizes the remaining provider fee with pUSD Permit2 for membership orders', async () => {
    const providerFee = 0.05;
    const feeAuthorization = {
      type: 'safe-permit2' as const,
      authorization: {
        permit: {
          permitted: { token: MATIC_CONTRACTS_V2.collateral, amount: '50000' },
          nonce: '1',
          deadline: '2',
        },
        spender: '0x2222222222222222222222222222222222222222',
        signature: '0xsig',
      },
    };
    mockCreatePermit2FeeAuthorization.mockResolvedValue(feeAuthorization);

    const provider = createProvider({
      feeCollection: {
        ...DEFAULT_FEE_COLLECTION_FLAG,
        permit2Enabled: true,
        executors: ['0x2222222222222222222222222222222222222222'],
      },
    });

    const preview = await previewWithWarmVersionCache(provider, v1MarketEvent);

    await provider.placeOrder({
      signer,
      preview: {
        ...preview,
        fees: {
          metamaskFee: 0,
          providerFee,
          totalFee: providerFee,
          totalFeePercentage: 0.5,
          collector: '0x3333333333333333333333333333333333333333',
          executors: ['0x2222222222222222222222222222222222222222'],
          permit2Enabled: true,
        },
        feePolicy: {
          builderCode:
            '0x4444444444444444444444444444444444444444444444444444444444444444',
        },
      },
    });

    expect(mockCreatePermit2FeeAuthorization).toHaveBeenCalledWith(
      expect.objectContaining({
        safeAddress: '0x9999999999999999999999999999999999999999',
        tokenAddress: MATIC_CONTRACTS_V2.collateral,
        amount: BigInt(parseUnits(providerFee.toString(), 6).toString()),
        spender: '0x2222222222222222222222222222222222222222',
      }),
    );
    expect(mockSubmitProtocolClobOrder).toHaveBeenCalledWith(
      expect.objectContaining({
        feeAuthorization,
        executor: '0x2222222222222222222222222222222222222222',
      }),
    );
  });

  it('prepares pUSD deposits and optional legacy sweep maintenance', async () => {
    mockBuildDepositMaintenanceTransaction.mockResolvedValue({
      params: {
        to: '0x9999999999999999999999999999999999999999',
        data: '0xmaintenance',
      },
      type: TransactionType.contractInteraction,
    });

    const result = await createProvider().prepareDeposit({ signer });

    expect(result.chainId).toBe(CHAIN_IDS.POLYGON);
    expect(mockGetDeployProxyWalletTransaction).not.toHaveBeenCalled();
    expect(result.transactions).toEqual([
      {
        params: {
          to: MATIC_CONTRACTS_V2.collateral,
          data: '0xtransferData',
        },
        type: TransactionType.predictDeposit,
      },
      expect.objectContaining({
        params: {
          to: '0x9999999999999999999999999999999999999999',
          data: '0xmaintenance',
        },
      }),
    ]);
  });

  it('prepares deposit-wallet deposits with optional legacy Safe sweep first', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: jest.fn().mockResolvedValue({ data: [] }),
    });
    mockIsSmartContractAddress
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true);
    const sweepTransaction: SignedSafeExecution = {
      params: {
        to: legacySafeAddress,
        data: '0xsweep',
      },
      type: TransactionType.contractInteraction,
    };
    mockBuildLegacySafeMigrationSweepTransaction.mockResolvedValue(
      sweepTransaction,
    );

    const result = await createProvider().prepareDeposit({ signer });

    expect(result.chainId).toBe(CHAIN_IDS.POLYGON);
    expect(mockBuildLegacySafeMigrationSweepTransaction).toHaveBeenCalledWith({
      signer,
      legacySafeAddress,
      depositWalletAddress,
      protocol: expect.objectContaining({ key: 'v2' }),
    });
    expect(result.transactions).toEqual([
      sweepTransaction,
      {
        params: {
          to: MATIC_CONTRACTS_V2.collateral,
          data: '0xtransferData',
        },
        type: TransactionType.predictDeposit,
      },
    ]);
    expect(mockRequestDepositWalletCreate).not.toHaveBeenCalled();
    expect(mockPlanDepositWalletPreflight).not.toHaveBeenCalled();
  });

  it('reads displayed Predict balance from pUSD plus legacy USDC.e', async () => {
    mockGetBalance.mockResolvedValue(12.5);
    mockGetRawBalance.mockResolvedValue(2_500_000n);

    const balance = await createProvider().getBalance({
      address: signer.address,
    });

    expect(balance).toBe(15);
    expect(mockGetBalance).toHaveBeenCalledTimes(1);
    expect(mockGetBalance).toHaveBeenCalledWith({
      address: '0x9999999999999999999999999999999999999999',
      tokenAddress: MATIC_CONTRACTS_V2.collateral,
    });
    expect(mockGetRawBalance).toHaveBeenCalledWith({
      address: '0x9999999999999999999999999999999999999999',
      tokenAddress: USDC_E_ADDRESS,
    });
  });

  it('still reads the balance when Polymarket answers 451 on the activity probe without caching deposit-wallet', async () => {
    // A blocked region (HTTP 451) must not hide funds, and must not pin
    // getAccountState to the deposit-wallet fallback if the block later clears.
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 451,
        headers: { get: () => null },
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ data: [{ id: 'activity-1' }] }),
      });
    global.fetch = fetchMock;
    mockIsSmartContractAddress.mockResolvedValue(true);
    mockGetRawBalance.mockResolvedValue(3_000_000n);
    const provider = createProvider();

    await expect(
      provider.getBalance({ address: signer.address }),
    ).resolves.toBeGreaterThan(0);

    resetPolymarketEdgeBlockedForTesting();
    await expect(
      provider.getAccountState({ ownerAddress: signer.address }),
    ).resolves.toMatchObject({ walletType: 'safe' });
  });

  it('throws from getAccountState when the activity probe times out instead of falling through to deposit-wallet', async () => {
    global.fetch = jest
      .fn()
      .mockRejectedValue(
        new PolymarketRequestTimeoutError(new Error('timeout')),
      );
    mockIsSmartContractAddress.mockResolvedValue(true);

    await expect(
      createProvider().getAccountState({ ownerAddress: signer.address }),
    ).rejects.toThrow('Polymarket request timed out');
  });

  it('surfaces the edge block from a positions read', async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: false,
      status: 451,
      headers: { get: () => null },
    });
    global.fetch = fetchMock;
    mockIsSmartContractAddress.mockResolvedValue(true);

    await expect(
      createProvider().getPositions({ address: signer.address }),
    ).rejects.toMatchObject({ name: 'PolymarketEdgeBlockedError' });
  });

  it('caches zero legacy USDC.e balances in memory', async () => {
    mockGetBalance.mockResolvedValue(12.5);
    mockGetRawBalance.mockResolvedValue(0n);
    const provider = createProvider();

    await provider.getBalance({ address: signer.address });
    await provider.getBalance({ address: signer.address });

    expect(mockGetBalance).toHaveBeenCalledTimes(2);
    expect(mockGetRawBalance).toHaveBeenCalledTimes(1);
  });

  it('reads deposit-wallet collateral while checking whether the legacy Safe exists', async () => {
    mockIsSmartContractAddress
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true);
    const provider = createProvider();
    await provider.getAccountState({ ownerAddress: signer.address });
    mockIsSmartContractAddress.mockClear();
    mockGetRawBalance.mockClear();

    let resolveDeployment: (deployed: boolean) => void = () => undefined;
    let resolveDepositBalance: (balance: bigint) => void = () => undefined;
    mockIsSmartContractAddress.mockReturnValue(
      new Promise((resolve) => {
        resolveDeployment = resolve;
      }),
    );
    mockGetRawBalance.mockReturnValue(
      new Promise((resolve) => {
        resolveDepositBalance = resolve;
      }),
    );

    const pendingBalance = provider.getBalance({ address: signer.address });
    await flushPromises();

    expect(mockGetRawBalance).toHaveBeenCalledTimes(1);
    expect(mockGetRawBalance).toHaveBeenCalledWith({
      address: depositWalletAddress,
      tokenAddress: MATIC_CONTRACTS_V2.collateral,
    });
    expect(mockIsSmartContractAddress).toHaveBeenCalledTimes(1);
    expect(mockIsSmartContractAddress).toHaveBeenCalledWith(
      legacySafeAddress,
      '0x89',
    );

    resolveDeployment(false);
    resolveDepositBalance(1_500_000n);

    await expect(pendingBalance).resolves.toBe(1.5);
    expect(mockGetRawBalance).toHaveBeenCalledTimes(1);
  });

  it('adds deployed legacy Safe collateral to the deposit-wallet balance', async () => {
    mockIsSmartContractAddress
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(false);
    const provider = createProvider();
    await provider.getAccountState({ ownerAddress: signer.address });

    mockIsSmartContractAddress.mockResolvedValue(true);
    mockGetRawBalance.mockImplementation(async ({ address, tokenAddress }) => {
      if (address === depositWalletAddress) {
        return 1_000_000n;
      }
      if (tokenAddress === USDC_E_ADDRESS) {
        return 3_000_000n;
      }
      return 2_000_000n;
    });

    const balance = await provider.getBalance({ address: signer.address });

    expect(balance).toBe(6);
    expect(mockGetRawBalance).toHaveBeenCalledWith({
      address: depositWalletAddress,
      tokenAddress: MATIC_CONTRACTS_V2.collateral,
    });
    expect(mockGetRawBalance).toHaveBeenCalledWith({
      address: legacySafeAddress,
      tokenAddress: MATIC_CONTRACTS_V2.collateral,
    });
    expect(mockGetRawBalance).toHaveBeenCalledWith({
      address: legacySafeAddress,
      tokenAddress: USDC_E_ADDRESS,
    });
  });

  it('runs deposit-wallet beforePublish deployment and allowance preflight', async () => {
    const provider = createProvider();
    const repairTransaction = {
      to: '0x4444444444444444444444444444444444444444',
      data: '0xrepair',
      operation: OperationType.Call,
      value: '0',
    };
    mockIsSmartContractAddress.mockResolvedValueOnce(false);
    mockPlanDepositWalletPreflight.mockResolvedValue({
      missingRequirements: [
        {
          type: 'erc20-allowance',
          tokenAddress: repairTransaction.to,
          spender: '0x5555555555555555555555555555555555555555',
        },
      ],
      transactions: [repairTransaction],
    });

    const result = await provider.beforePublishDepositWalletDeposit({
      transactionMeta: createDepositTransactionMeta({
        recipient: depositWalletAddress,
      }),
      getSigner: () => signer,
    });

    expect(result).toBe(true);
    expect(mockResolveDepositWalletAddress).toHaveBeenCalledWith({
      ownerAddress: signer.address,
    });
    expect(mockRequestDepositWalletCreate).toHaveBeenCalledWith({
      ownerAddress: signer.address,
    });
    expect(mockWaitForDepositWalletTransaction).toHaveBeenNthCalledWith(1, {
      transactionID: 'create-1',
      requireCompletion: true,
    });
    expect(mockWaitForDepositWalletDeployed).toHaveBeenCalledTimes(1);
    expect(mockWaitForDepositWalletDeployed).toHaveBeenCalledWith({
      walletAddress: depositWalletAddress,
    });
    expect(mockAnalyticsIdentify).toHaveBeenCalledWith({
      [UserProfileProperty.CREATED_POLYMARKET_ACCOUNT_VIA_MM]: true,
    });
    const walletCreationEvent = mockAnalyticsTrackEvent.mock.calls
      .map((call) => call[0])
      .find(
        (event) =>
          event?.properties?.transaction_type ===
            'mm_predict_wallet_creation' &&
          event?.properties?.status === 'succeeded',
      );
    expect(walletCreationEvent).toBeDefined();
    expect(walletCreationEvent?.properties?.entry_point).toBe('background');
    expect(walletCreationEvent?.properties).toMatchObject({
      venue: 'polymarket',
      predict_implementation: 'legacy',
    });
    expect(
      mockSyncDepositWalletCollateralBalanceAllowance,
    ).not.toHaveBeenCalled();
    expect(mockPlanDepositWalletPreflight).toHaveBeenCalledWith({
      walletAddress: depositWalletAddress,
      protocol: expect.objectContaining({ key: 'v2' }),
    });
    expect(mockExecuteDepositWalletBatch).toHaveBeenCalledWith({
      signer,
      walletAddress: depositWalletAddress,
      calls: [
        {
          target: repairTransaction.to,
          value: repairTransaction.value,
          data: repairTransaction.data,
        },
      ],
    });
    expect(mockWaitForDepositWalletTransaction).toHaveBeenNthCalledWith(2, {
      transactionID: 'batch-1',
      requireCompletion: true,
    });
  });

  it('tracks failed wallet creation when the relayer create request fails', async () => {
    const provider = createProvider();
    mockIsSmartContractAddress.mockResolvedValueOnce(false);
    mockRequestDepositWalletCreate.mockRejectedValueOnce(
      new Error('relayer unavailable'),
    );

    await expect(
      provider.beforePublishDepositWalletDeposit({
        transactionMeta: createDepositTransactionMeta({
          recipient: depositWalletAddress,
        }),
        getSigner: () => signer,
      }),
    ).rejects.toThrow('relayer unavailable');

    const walletCreationEvent = mockAnalyticsTrackEvent.mock.calls
      .map((call) => call[0])
      .find(
        (event) =>
          event?.properties?.transaction_type ===
            'mm_predict_wallet_creation' &&
          event?.properties?.status === 'failed',
      );
    expect(walletCreationEvent).toBeDefined();
    expect(walletCreationEvent?.properties?.failure_reason).toBe(
      'relayer unavailable',
    );
  });

  it('does not track failed wallet creation when waiting fails after the relayer accepted', async () => {
    const provider = createProvider();
    mockIsSmartContractAddress.mockResolvedValueOnce(false);
    // The relayer accepted the create request, but local polling failed
    // afterwards — the wallet may still have been created remotely.
    mockWaitForDepositWalletTransaction.mockRejectedValueOnce(
      new Error('polling timed out'),
    );

    await expect(
      provider.beforePublishDepositWalletDeposit({
        transactionMeta: createDepositTransactionMeta({
          recipient: depositWalletAddress,
        }),
        getSigner: () => signer,
      }),
    ).rejects.toThrow('polling timed out');

    const walletCreationEvents = mockAnalyticsTrackEvent.mock.calls
      .map((call) => call[0])
      .filter(
        (event) =>
          event?.properties?.transaction_type === 'mm_predict_wallet_creation',
      );
    expect(walletCreationEvents).toHaveLength(1);
    expect(walletCreationEvents[0]?.properties?.status).toBe('succeeded');
  });

  it('waits for WALLET-CREATE polling before submitting allowance batch', async () => {
    const provider = createProvider();
    const repairTransaction = {
      to: '0x4444444444444444444444444444444444444444',
      data: '0xrepair',
      operation: OperationType.Call,
      value: '0',
    };
    let resolveCreateWait: () => void = jest.fn();
    const createWaitPromise = new Promise<`0x${string}`>((resolve) => {
      resolveCreateWait = () =>
        resolve(
          '0xcccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc',
        );
    });
    mockIsSmartContractAddress.mockResolvedValueOnce(false);
    mockPlanDepositWalletPreflight.mockResolvedValue({
      missingRequirements: [
        {
          type: 'erc20-allowance',
          tokenAddress: repairTransaction.to,
          spender: '0x5555555555555555555555555555555555555555',
        },
      ],
      transactions: [repairTransaction],
    });
    mockWaitForDepositWalletTransaction
      .mockImplementationOnce(() => createWaitPromise)
      .mockResolvedValueOnce(
        '0xdddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd',
      );

    const publishPromise = provider.beforePublishDepositWalletDeposit({
      transactionMeta: createDepositTransactionMeta({
        recipient: depositWalletAddress,
      }),
      getSigner: () => signer,
    });

    await flushPromises();

    expect(mockRequestDepositWalletCreate).toHaveBeenCalled();
    expect(mockWaitForDepositWalletDeployed).not.toHaveBeenCalled();
    expect(mockExecuteDepositWalletBatch).not.toHaveBeenCalled();

    resolveCreateWait();
    await publishPromise;

    expect(mockWaitForDepositWalletDeployed).toHaveBeenCalledWith({
      walletAddress: depositWalletAddress,
    });
    expect(mockExecuteDepositWalletBatch).toHaveBeenCalled();
    const deployedCallOrder =
      mockWaitForDepositWalletDeployed.mock.invocationCallOrder[0] ?? 0;
    const executeCallOrder =
      mockExecuteDepositWalletBatch.mock.invocationCallOrder[0] ?? 0;
    expect(deployedCallOrder).toBeLessThan(executeCallOrder);
  });

  it('does not run deposit-wallet beforePublish for Safe deposits', async () => {
    const result = await createProvider().beforePublishDepositWalletDeposit({
      transactionMeta: createDepositTransactionMeta({
        recipient: legacySafeAddress,
      }),
      getSigner: () => signer,
    });

    expect(result).toBe(true);
    expect(mockRequestDepositWalletCreate).not.toHaveBeenCalled();
    expect(mockPlanDepositWalletPreflight).not.toHaveBeenCalled();
  });

  describe('prepareClaim', () => {
    const gammaConditionId =
      '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';

    it('passes resolved gamma market versions into the claim build', async () => {
      mockGetMarketDetailsFromGammaApi.mockResolvedValueOnce({
        markets: [
          {
            conditionId: gammaConditionId,
            version: 'v2',
          },
        ],
      } as never);
      const provider = createProvider();

      const result = await provider.prepareClaim({
        positions: [createClaimPosition()],
        signer,
      });

      expect(mockGetMarketDetailsFromGammaApi).toHaveBeenCalledWith({
        marketId: 'market-1',
      });
      expect(mockBuildClaimTransaction).toHaveBeenCalledWith(
        expect.objectContaining({
          marketVersions: { [gammaConditionId]: 'v2' },
        }),
      );
      expect(result.marketVersions).toEqual({ [gammaConditionId]: 'v2' });
    });

    it('keeps the CTF claim when the gamma market has no v2 version', async () => {
      mockGetMarketDetailsFromGammaApi.mockResolvedValueOnce({
        markets: [
          {
            conditionId: gammaConditionId,
          },
        ],
      } as never);
      const provider = createProvider();

      await provider.prepareClaim({
        positions: [createClaimPosition()],
        signer,
      });

      expect(mockBuildClaimTransaction).toHaveBeenCalledWith(
        expect.objectContaining({
          marketVersions: { [gammaConditionId]: undefined },
        }),
      );
    });

    it('keeps the CTF claim when the gamma lookup fails', async () => {
      mockGetMarketDetailsFromGammaApi.mockRejectedValueOnce(
        new Error('gamma unavailable'),
      );
      const provider = createProvider();

      const result = await provider.prepareClaim({
        positions: [createClaimPosition()],
        signer,
      });

      expect(mockBuildClaimTransaction).toHaveBeenCalledWith(
        expect.objectContaining({
          marketVersions: { [gammaConditionId]: undefined },
        }),
      );
      expect(result.marketVersions).toEqual({ [gammaConditionId]: undefined });
    });

    it('plans and returns only payable positions', async () => {
      mockGetMarketDetailsFromGammaApi.mockResolvedValue({
        markets: [],
      } as never);
      const winner = createClaimPosition({
        id: 'winner',
        outcomeId: gammaConditionId,
        status: PredictPositionStatus.WON,
      });
      const loser = createClaimPosition({
        id: 'loser',
        outcomeId:
          '0xcccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc',
        status: PredictPositionStatus.LOST,
      });

      const result = await createProvider().prepareClaim({
        positions: [loser, winner],
        signer,
      });

      expect(mockBuildClaimTransaction).toHaveBeenCalledWith(
        expect.objectContaining({ positions: [winner] }),
      );
      expect(result.positions).toEqual([winner]);
    });

    it('rejects a claim made only of settled losers', async () => {
      await expect(
        createProvider().prepareClaim({
          positions: [
            createClaimPosition({ status: PredictPositionStatus.LOST }),
          ],
          signer,
        }),
      ).rejects.toThrow('No payable positions provided for claim');

      expect(mockBuildClaimTransaction).not.toHaveBeenCalled();
    });

    describe('Protocol V2 markets kill switch', () => {
      const v1ConditionId = gammaConditionId;
      const v2ConditionId =
        '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
      const v1Position = createClaimPosition({
        id: 'v1-position',
        outcomeId: v1ConditionId,
        status: PredictPositionStatus.WON,
      });
      const v2Position = createClaimPosition({
        id: 'v2-position',
        outcomeId: v2ConditionId,
        status: PredictPositionStatus.WON,
      });

      beforeEach(() => {
        jest.clearAllMocks();
        mockGetMarketDetailsFromGammaApi.mockResolvedValue({
          markets: [
            { conditionId: v1ConditionId, version: 'v1' },
            { conditionId: v2ConditionId, version: 'v2' },
          ],
        } as never);
      });

      it('claims only the CTF positions of a mixed batch when the kill switch is on', async () => {
        const result = await createProvider({
          disablePolymarketV2Markets: true,
        }).prepareClaim({ positions: [v1Position, v2Position], signer });

        expect(mockBuildClaimTransaction).toHaveBeenCalledWith(
          expect.objectContaining({ positions: [v1Position] }),
        );
        expect(result.positions).toEqual([v1Position]);
        expect(result.marketVersions).toEqual({
          [v1ConditionId]: undefined,
          [v2ConditionId]: 'v2',
        });
      });

      it('throws MARKET_UNAVAILABLE when every position is v2 and the kill switch is on', async () => {
        await expect(
          createProvider({ disablePolymarketV2Markets: true }).prepareClaim({
            positions: [v2Position],
            signer,
          }),
        ).rejects.toThrow(PREDICT_ERROR_CODES.MARKET_UNAVAILABLE);
        expect(mockBuildClaimTransaction).not.toHaveBeenCalled();
      });

      it('throws MARKET_UNAVAILABLE when only losing CTF positions are left after skipping v2', async () => {
        const lostV1Position = {
          ...v1Position,
          status: PredictPositionStatus.LOST,
        };

        await expect(
          createProvider({ disablePolymarketV2Markets: true }).prepareClaim({
            positions: [lostV1Position, v2Position],
            signer,
          }),
        ).rejects.toThrow(PREDICT_ERROR_CODES.MARKET_UNAVAILABLE);
        expect(mockBuildClaimTransaction).not.toHaveBeenCalled();
      });

      it('claims a CTF-only batch unchanged when the kill switch is on', async () => {
        const positions = [v1Position];

        const result = await createProvider({
          disablePolymarketV2Markets: true,
        }).prepareClaim({ positions, signer });

        expect(mockBuildClaimTransaction).toHaveBeenCalledWith(
          expect.objectContaining({ positions }),
        );
        expect(result.positions).toEqual(positions);
      });

      it('claims every position of a mixed batch when the kill switch is off', async () => {
        const positions = [v1Position, v2Position];

        const result = await createProvider({
          disablePolymarketV2Markets: false,
        }).prepareClaim({ positions, signer });

        expect(mockBuildClaimTransaction).toHaveBeenCalledWith(
          expect.objectContaining({
            positions,
            marketVersions: {
              [v1ConditionId]: undefined,
              [v2ConditionId]: 'v2',
            },
          }),
        );
        expect(result.positions).toEqual(positions);
      });
    });
  });

  it('marks deposit-wallet claim transactions as externally signed before signing', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: jest.fn().mockResolvedValue({ data: [] }),
    });
    mockIsSmartContractAddress
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(true);
    const provider = createProvider();
    const transactionMeta = {
      id: 'claim-tx',
      txParams: {
        from: signer.address,
        nonce: '0x1',
      },
    } as TransactionMeta;

    const result = await provider.beforeSignClaim({
      transactionMeta,
      signer,
      positions: [createClaimPosition()],
    });

    expect(result?.updateTransaction).toBeDefined();

    result?.updateTransaction?.(transactionMeta);
    expect(transactionMeta.isExternalSign).toBe(true);
    expect(transactionMeta.isGasFeeTokenIgnoredIfBalance).toBe(false);
    expect(transactionMeta.selectedGasFeeToken).toBeUndefined();
    expect(transactionMeta.txParams.nonce).toBeUndefined();
  });

  it('passes through Safe claims before signing when gas fee tokens are pending', async () => {
    const result = await createProvider().beforeSignClaim({
      transactionMeta: {
        id: 'claim-tx',
        txParams: { from: signer.address },
        selectedGasFeeToken: MATIC_CONTRACTS_V2.collateral,
        isGasFeeTokenIgnoredIfBalance: true,
      } as TransactionMeta,
      signer,
      positions: [createClaimPosition()],
    });

    expect(result).toBeUndefined();
  });

  it('passes through Safe claims when the selected gas fee token is missing from gasFeeTokens', async () => {
    const result = await createProvider().beforeSignClaim({
      transactionMeta: {
        id: 'claim-tx',
        txParams: { from: signer.address },
        selectedGasFeeToken: MATIC_CONTRACTS_V2.collateral,
        isGasFeeTokenIgnoredIfBalance: true,
        gasFeeTokens: [] as GasFeeToken[],
      } as TransactionMeta,
      signer,
      positions: [createClaimPosition()],
    });

    expect(result).toBeUndefined();
  });

  it('passes through Safe claims when gasFeeTokens does not include the selected token', async () => {
    const result = await createProvider().beforeSignClaim({
      transactionMeta: {
        id: 'claim-tx',
        txParams: { from: signer.address },
        selectedGasFeeToken: MATIC_CONTRACTS_V2.collateral,
        isGasFeeTokenIgnoredIfBalance: true,
        gasFeeTokens: [
          {
            tokenAddress: '0x1111111111111111111111111111111111111111',
          },
        ] as unknown as GasFeeToken[],
      } as TransactionMeta,
      signer,
      positions: [createClaimPosition()],
    });

    expect(result).toBeUndefined();
  });

  it('passes through Safe claim publishing', async () => {
    const result = await createProvider().publishClaim({
      transactionMeta: {
        id: 'claim-tx',
        isExternalSign: true,
        txParams: { from: signer.address },
      } as TransactionMeta,
      signer,
      positions: [createClaimPosition()],
    });

    expect(result).toEqual({ transactionHash: undefined });
    expect(mockPlanDepositWalletClaim).not.toHaveBeenCalled();
    expect(mockExecuteDepositWalletBatch).not.toHaveBeenCalled();
  });

  it('publishes deposit-wallet claims through the relayer batch and returns once a hash is available', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: jest.fn().mockResolvedValue({ data: [] }),
    });
    mockIsSmartContractAddress
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(true);
    mockWaitForDepositWalletTransaction.mockResolvedValue(
      '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee',
    );

    const positions = [createClaimPosition()];
    mockGetMarketDetailsFromGammaApi.mockResolvedValueOnce({
      markets: [
        {
          conditionId: positions[0].outcomeId,
          version: 'v2',
        },
      ],
    } as never);

    const result = await createProvider().publishClaim({
      transactionMeta: {
        id: 'claim-tx',
        isExternalSign: true,
        txParams: { from: signer.address },
      } as TransactionMeta,
      signer,
      positions,
    });

    expect(mockPlanDepositWalletClaim).toHaveBeenCalledWith({
      positions,
      walletAddress: depositWalletAddress,
      protocol: expect.objectContaining({ key: 'v2' }),
      marketVersions: { [positions[0].outcomeId]: 'v2' },
    });
    expect(mockPlanDepositWalletClaim).toHaveBeenCalledTimes(1);
    expect(mockExecuteDepositWalletBatch).toHaveBeenCalledWith({
      signer,
      walletAddress: depositWalletAddress,
      calls: [
        {
          target: POLYMARKET_V2_PROTOCOL.claim.standardTarget,
          value: '0',
          data: '0xclaim',
        },
      ],
    });
    expect(mockWaitForDepositWalletTransaction).toHaveBeenCalledWith({
      transactionID: 'batch-1',
      // A single batch needs a hash, not a confirmation.
      requireCompletion: false,
    });
    expect(result).toEqual({
      transactionHash:
        '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee',
      batchCount: 1,
    });
  });

  it('submits a large deposit-wallet claim as sequential relayer batches', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: jest.fn().mockResolvedValue({ data: [] }),
    });
    mockGetMarketDetailsFromGammaApi.mockResolvedValue({
      markets: [],
    } as never);
    const batchHashes = [
      '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
      '0xcccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc',
      '0xdddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd',
    ];
    mockExecuteDepositWalletBatch.mockImplementation(async () => {
      const index = mockExecuteDepositWalletBatch.mock.calls.length - 1;
      return { transactionID: `batch-${index}` };
    });
    mockWaitForDepositWalletTransaction.mockImplementation(async () => {
      const index = mockWaitForDepositWalletTransaction.mock.calls.length - 1;
      return batchHashes[index] as never;
    });

    // A claim makes one redeem call per position, so a long-lived account
    // builds more calls than the relayer accepts in a single request.
    const totalCalls = 3 * CLAIM_MAX_CALLS_PER_BATCH + 8;
    const calls = Array.from({ length: totalCalls }, (_unused, index) => ({
      target: POLYMARKET_V2_PROTOCOL.claim.standardTarget,
      value: '0',
      data: `0xclaim${index}`,
    }));
    mockPlanDepositWalletClaim.mockResolvedValue(calls);

    const positions = Array.from({ length: totalCalls }, (_unused, index) =>
      createClaimPosition({ id: `position-${index}` }),
    );

    const result = await createProvider().publishClaim({
      transactionMeta: {
        id: 'claim-tx',
        isExternalSign: true,
        txParams: { from: signer.address },
      } as TransactionMeta,
      signer,
      positions,
    });

    const batchSizes = mockExecuteDepositWalletBatch.mock.calls.map(
      (call) => call[0].calls.length,
    );
    // Every batch stays inside Polymarket's 128-call ceiling.
    expect(batchSizes).toEqual([
      CLAIM_MAX_CALLS_PER_BATCH,
      CLAIM_MAX_CALLS_PER_BATCH,
      CLAIM_MAX_CALLS_PER_BATCH,
      8,
    ]);
    expect(
      mockExecuteDepositWalletBatch.mock.calls.flatMap((call) => call[0].calls),
    ).toEqual(calls);

    // Each batch signs a fresh relayer nonce and the next one may depend on
    // this batch's approvals, so every batch but the last waits for
    // STATE_CONFIRMED.
    expect(
      mockWaitForDepositWalletTransaction.mock.calls.map((call) => call[0]),
    ).toEqual([
      expect.objectContaining({
        transactionID: 'batch-0',
        requireCompletion: true,
      }),
      expect.objectContaining({
        transactionID: 'batch-1',
        requireCompletion: true,
      }),
      expect.objectContaining({
        transactionID: 'batch-2',
        requireCompletion: true,
      }),
      expect.objectContaining({
        transactionID: 'batch-3',
        requireCompletion: false,
      }),
    ]);

    expect(result).toEqual({
      transactionHash: batchHashes[3],
      batchCount: 4,
    });
    expect(mockPlanDepositWalletClaim).toHaveBeenCalledTimes(1);
  });

  it('splits a claim that exceeds the Router call cap into relayer batches', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: jest.fn().mockResolvedValue({ data: [] }),
    });
    mockGetMarketDetailsFromGammaApi.mockResolvedValue({
      markets: [],
    } as never);
    const batchHashes = [
      '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
    ];
    mockExecuteDepositWalletBatch.mockImplementation(async () => {
      const index = mockExecuteDepositWalletBatch.mock.calls.length - 1;
      return { transactionID: `batch-${index}` };
    });
    mockWaitForDepositWalletTransaction.mockImplementation(async () => {
      const index = mockWaitForDepositWalletTransaction.mock.calls.length - 1;
      return batchHashes[index] as never;
    });

    const ctfCalls = Array.from({ length: 18 }, (_unused, index) => ({
      target: POLYMARKET_V2_PROTOCOL.claim.standardTarget,
      value: '0',
      data: `0xctf${index}`,
    }));
    const routerCalls = Array.from(
      { length: CLAIM_MAX_ROUTER_CALLS_PER_BATCH + 4 },
      (_unused, index) => ({
        target: MATIC_POSITIONS_PROTOCOL_CONTRACTS.router,
        value: '0',
        data: `0xrouter${index}`,
      }),
    );
    const calls = [...ctfCalls, ...routerCalls];
    mockPlanDepositWalletClaim.mockResolvedValue(calls);

    const result = await createProvider().publishClaim({
      transactionMeta: {
        id: 'claim-tx',
        isExternalSign: true,
        txParams: { from: signer.address },
      } as TransactionMeta,
      signer,
      positions: [createClaimPosition()],
    });

    const submittedBatches = mockExecuteDepositWalletBatch.mock.calls.map(
      (call) => call[0].calls,
    );
    expect(submittedBatches).toEqual([
      [...ctfCalls, ...routerCalls.slice(0, CLAIM_MAX_ROUTER_CALLS_PER_BATCH)],
      routerCalls.slice(CLAIM_MAX_ROUTER_CALLS_PER_BATCH),
    ]);
    expect(
      mockWaitForDepositWalletTransaction.mock.calls.map((call) => call[0]),
    ).toEqual([
      expect.objectContaining({
        transactionID: 'batch-0',
        requireCompletion: true,
      }),
      expect.objectContaining({
        transactionID: 'batch-1',
        requireCompletion: false,
      }),
    ]);
    expect(result).toEqual({
      transactionHash: batchHashes[1],
      batchCount: 2,
    });
  });

  describe('sweepClaimLosers', () => {
    const losers = Array.from({ length: 41 }, (_, index) =>
      createClaimPosition({
        id: `loser-${index}`,
        outcomeId: `0x${(index + 1).toString(16).padStart(62, '0')}`,
        outcomeTokenId: `${index + 1}`,
        status: PredictPositionStatus.LOST,
        currentValue: 0,
      }),
    );
    const sweepHash =
      '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';

    beforeEach(() => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        json: jest.fn().mockResolvedValue({ data: [] }),
      });
      mockGetMarketDetailsFromGammaApi.mockResolvedValue({
        markets: losers.map(({ outcomeId }) => ({
          conditionId: outcomeId,
          version: 'v2',
        })),
      } as never);
      const claimPlanner =
        jest.requireActual<typeof import('./preflight/claim')>(
          './preflight/claim',
        );
      const depositWallet =
        jest.requireActual<typeof import('./depositWallet')>('./depositWallet');
      jest.mocked(inspectMissingRequirements).mockResolvedValue([]);
      mockToDepositWalletCalls.mockImplementation(
        depositWallet.toDepositWalletCalls,
      );
      mockPlanDepositWalletClaim.mockImplementation(
        claimPlanner.planDepositWalletClaim,
      );
      mockExecuteDepositWalletBatch.mockImplementation(async () => ({
        transactionID: `batch-${mockExecuteDepositWalletBatch.mock.calls.length - 1}`,
      }));
      mockWaitForDepositWalletTransaction.mockResolvedValue(sweepHash);
    });

    it('hides confirmed losers from claimable reads while the API still lists them', async () => {
      const provider = createProvider();
      const positions = losers.slice(0, CLAIM_MAX_ROUTER_CALLS_PER_BATCH + 1);
      const page = JSON.stringify({
        data: positions.map((position) => ({
          token_id: position.outcomeTokenId,
          condition_id: position.outcomeId,
          event_id: position.marketId,
          current_size: position.size,
          redeemable: true,
        })),
      });
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        json: jest.fn().mockResolvedValue({ data: [] }),
        text: jest.fn().mockResolvedValue(page),
      });
      const { parsePolymarketPositions: parsePositions } =
        jest.requireActual<typeof import('./utils')>('./utils');
      mockParsePolymarketPositions
        .mockImplementationOnce(parsePositions)
        .mockImplementationOnce(parsePositions);
      mockWaitForDepositWalletTransaction
        .mockResolvedValueOnce(sweepHash)
        .mockRejectedValueOnce(
          new DepositWalletTransactionWaitTimeoutError('batch-1'),
        );
      const params = { address: signer.address, claimable: true };
      const before = await provider.getPositions(params);

      await provider.sweepClaimLosers({ positions, signer });
      const after = await provider.getPositions(params);

      expect(before.map(({ outcomeTokenId }) => outcomeTokenId)).toEqual(
        positions.map(({ outcomeTokenId }) => outcomeTokenId),
      );
      expect(after.map(({ outcomeTokenId }) => outcomeTokenId)).toEqual([
        positions[CLAIM_MAX_ROUTER_CALLS_PER_BATCH].outcomeTokenId,
      ]);
    });

    it('plans and submits only one sweep for concurrent calls from the same signer', async () => {
      const provider = createProvider();
      const address = '0xabcdef0123456789abcdef0123456789abcdef01';
      const positions = [losers[0]];

      const results = await Promise.all([
        provider.sweepClaimLosers({
          positions,
          signer: { ...signer, address },
        }),
        provider.sweepClaimLosers({
          positions,
          signer: { ...signer, address: `0x${address.slice(2).toUpperCase()}` },
        }),
      ]);

      expect(results).toEqual([[losers[0].id], []]);
      expect(mockPlanDepositWalletClaim).toHaveBeenCalledTimes(1);
      expect(mockExecuteDepositWalletBatch).toHaveBeenCalledTimes(1);
    });

    it('maps confirmed batches to the right losers after approvals and mixed redeems', async () => {
      const ctfLosers = Array.from({ length: 45 }, (_, index) =>
        createClaimPosition({
          id: `ctf-${index}`,
          outcomeId: `0x${(index + 100).toString(16).padStart(64, '0')}`,
          status: PredictPositionStatus.LOST,
          negRisk: index % 2 === 1,
          currentValue: 0,
        }),
      );
      const { positionManager, router } = MATIC_POSITIONS_PROTOCOL_CONTRACTS;
      jest.mocked(inspectMissingRequirements).mockResolvedValueOnce([
        {
          type: 'erc1155-operator',
          tokenAddress: positionManager,
          operator: router,
        },
      ]);
      mockWaitForDepositWalletTransaction
        .mockResolvedValueOnce(sweepHash)
        .mockResolvedValueOnce(sweepHash)
        .mockRejectedValueOnce(new Error('Third batch failed'));

      const result = await createProvider().sweepClaimLosers({
        positions: [...losers, createClaimPosition(), ...ctfLosers],
        signer,
      });

      const submittedCalls = mockExecuteDepositWalletBatch.mock.calls.map(
        ([{ calls }]) => calls,
      );
      expect(submittedCalls.map((calls) => calls.length)).toEqual([
        CLAIM_MAX_CALLS_PER_BATCH,
        CLAIM_MAX_ROUTER_CALLS_PER_BATCH,
        3,
      ]);
      expect(
        submittedCalls[0].slice(0, 3).map(({ target }) => target.toLowerCase()),
      ).toEqual([
        positionManager.toLowerCase(),
        POLYMARKET_V2_PROTOCOL.claim.standardTarget.toLowerCase(),
        POLYMARKET_V2_PROTOCOL.claim.negRiskTarget.toLowerCase(),
      ]);
      const confirmedPositions = [...ctfLosers, ...losers.slice(0, 38)];
      const confirmedRedeems = submittedCalls.slice(0, 2).flat().slice(1);
      expect(confirmedRedeems).toHaveLength(confirmedPositions.length);
      confirmedRedeems.forEach(({ data }, index) => {
        expect(data).toContain(confirmedPositions[index].outcomeId.slice(2));
      });
      expect(result).toEqual(confirmedPositions.map(({ id }) => id));
      expect(predictLogger.error).toHaveBeenCalledWith(
        expect.any(Error),
        expect.objectContaining({
          context: expect.objectContaining({
            data: expect.objectContaining({ failedBatchIndex: 2 }),
          }),
        }),
      );
    });

    it('returns confirmed progress without throwing when a sweep batch times out', async () => {
      const error = new DepositWalletTransactionWaitTimeoutError('batch-1');
      mockWaitForDepositWalletTransaction
        .mockResolvedValueOnce(sweepHash)
        .mockRejectedValueOnce(error);

      const result = await createProvider().sweepClaimLosers({
        positions: losers,
        signer,
      });

      expect(result).toEqual(
        losers.slice(0, CLAIM_MAX_ROUTER_CALLS_PER_BATCH).map(({ id }) => id),
      );
      expect(mockExecuteDepositWalletBatch).toHaveBeenCalledTimes(2);
      expect(predictLogger.error).not.toHaveBeenCalled();
      expect(predictLogger.log).toHaveBeenCalledWith(
        error.message,
        expect.objectContaining({
          context: expect.objectContaining({
            data: expect.objectContaining({
              method: 'sweepClaimLosers',
              operation: 'deposit_wallet_claim_loser_sweep',
              failedBatchIndex: 1,
            }),
          }),
        }),
      );
    });

    it('shares the 60s budget across sweep batches and submits no more after expiry', async () => {
      jest.useFakeTimers();
      try {
        const start = Date.now();
        mockWaitForDepositWalletTransaction.mockImplementation(
          async ({ transactionID }) => {
            if (transactionID === 'batch-0') {
              jest.setSystemTime(start + 25_000);
            }
            if (transactionID === 'batch-1') {
              jest.setSystemTime(start + 60_000);
            }
            return sweepHash;
          },
        );

        const result = await createProvider().sweepClaimLosers({
          positions: losers,
          signer,
        });

        expect(mockWaitForDepositWalletTransaction).toHaveBeenLastCalledWith({
          transactionID: 'batch-1',
          requireCompletion: true,
          deadlineMs: start + 60_000,
          maxPolls: 35,
        });
        expect(mockExecuteDepositWalletBatch).toHaveBeenCalledTimes(2);
        expect(result).toEqual(losers.slice(0, 40).map(({ id }) => id));
      } finally {
        jest.useRealTimers();
      }
    });

    it('does not submit a batch with less than the confirmation budget left', async () => {
      jest.useFakeTimers();
      try {
        jest
          .mocked(inspectMissingRequirements)
          .mockImplementationOnce(async () => {
            jest.setSystemTime(Date.now() + 59_900);
            return [];
          });

        const result = await createProvider().sweepClaimLosers({
          positions: losers,
          signer,
        });

        expect(mockExecuteDepositWalletBatch).not.toHaveBeenCalled();
        expect(result).toEqual([]);
      } finally {
        jest.useRealTimers();
      }
    });

    it('leaves hidden V2 losers out of the sweep', async () => {
      const ctfLoser = {
        ...losers[0],
        outcomeId: createClaimPosition().outcomeId,
        id: 'ctf',
      };

      const result = await createProvider({
        disablePolymarketV2Markets: true,
      }).sweepClaimLosers({ positions: [losers[0], ctfLoser], signer });

      expect(result).toEqual([ctfLoser.id]);
      expect(mockPlanDepositWalletClaim).toHaveBeenCalledWith(
        expect.objectContaining({ positions: [ctfLoser] }),
      );
    });

    it('does not plan a sweep for a Safe account', async () => {
      const provider = createProvider();
      jest.spyOn(provider, 'getAccountState').mockResolvedValue({
        walletType: 'safe',
        address: depositWalletAddress,
        isDeployed: true,
      });

      const result = await provider.sweepClaimLosers({
        positions: losers,
        signer,
      });

      expect(result).toEqual([]);
      expect(mockPlanDepositWalletClaim).not.toHaveBeenCalled();
    });

    it('does not look up the wallet when there are no losers', async () => {
      const provider = createProvider();
      const getAccountState = jest.spyOn(provider, 'getAccountState');

      const result = await provider.sweepClaimLosers({
        positions: [createClaimPosition()],
        signer,
      });

      expect(result).toEqual([]);
      expect(getAccountState).not.toHaveBeenCalled();
    });
  });

  it('keeps planned V2 redeems within the Router cap for binary and neg-risk positions', async () => {
    const claimPlanner =
      jest.requireActual<typeof import('./preflight/claim')>(
        './preflight/claim',
      );
    const depositWallet =
      jest.requireActual<typeof import('./depositWallet')>('./depositWallet');
    mockToDepositWalletCalls.mockImplementationOnce(
      depositWallet.toDepositWalletCalls,
    );
    jest.mocked(inspectMissingRequirements).mockResolvedValueOnce([]);
    const positions = Array.from(
      { length: CLAIM_MAX_ROUTER_CALLS_PER_BATCH + 1 },
      (_unused, index) =>
        createClaimPosition({
          id: `position-${index}`,
          outcomeId: `0x${(index + 1).toString(16).padStart(62, '0')}`,
          outcomeIndex: index % 2,
          negRisk: index % 2 === 1,
        }),
    );
    const marketVersions = Object.fromEntries(
      positions.map((position) => [position.outcomeId, 'v2']),
    );

    const calls = await claimPlanner.planDepositWalletClaim({
      positions,
      walletAddress: depositWalletAddress,
      marketVersions,
    });
    const batches = batchDepositWalletClaimCalls(calls);

    const router = MATIC_POSITIONS_PROTOCOL_CONTRACTS.router.toLowerCase();
    const routerCounts = batches.map(
      (batch) =>
        batch.filter(({ target }) => target.toLowerCase() === router).length,
    );
    expect(routerCounts).toEqual([CLAIM_MAX_ROUTER_CALLS_PER_BATCH, 1]);
    expect(batches.flat()).toEqual(calls);
  });

  it('waits for each claim batch to confirm before submitting the next one', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: jest.fn().mockResolvedValue({ data: [] }),
    });
    mockGetMarketDetailsFromGammaApi.mockResolvedValue({
      markets: [],
    } as never);

    let resolveFirstBatch: (hash: Hex) => void = () => undefined;
    const firstBatchConfirmed = new Promise<Hex>((resolve) => {
      resolveFirstBatch = resolve;
    });
    mockExecuteDepositWalletBatch
      .mockResolvedValueOnce({ transactionID: 'batch-0' })
      .mockResolvedValueOnce({ transactionID: 'batch-1' });
    const secondBatchHash: Hex =
      '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
    mockWaitForDepositWalletTransaction
      .mockReturnValueOnce(firstBatchConfirmed)
      .mockResolvedValueOnce(secondBatchHash);

    mockPlanDepositWalletClaim.mockResolvedValue(
      Array.from(
        { length: CLAIM_MAX_CALLS_PER_BATCH + 1 },
        (_unused, index) => ({
          target: POLYMARKET_V2_PROTOCOL.claim.standardTarget,
          value: '0',
          data: `0xclaim${index}`,
        }),
      ),
    );

    const publish = createProvider().publishClaim({
      transactionMeta: {
        id: 'claim-tx',
        isExternalSign: true,
        txParams: { from: signer.address },
      } as TransactionMeta,
      signer,
      positions: [createClaimPosition()],
    });

    // Let the publish chain reach the first batch and settle there.
    for (let tick = 0; tick < 10; tick++) {
      await new Promise((resolve) => setImmediate(resolve));
    }
    expect(mockExecuteDepositWalletBatch).toHaveBeenCalledTimes(1);

    const firstBatchHash: Hex =
      '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
    resolveFirstBatch(firstBatchHash);
    await publish;

    expect(mockExecuteDepositWalletBatch).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['submission rejection', new Error('submit rejected'), false, 0],
    [
      'relayer failure',
      new Error('relayer transaction STATE_FAILED'),
      false,
      1,
    ],
    [
      'confirmation timeout',
      new DepositWalletTransactionWaitTimeoutError('batch-1'),
      true,
      1,
    ],
  ] as const)(
    'reports claim batch progress and stops on %s',
    async (_name, error, batchWaitTimedOut, confirmedBatchCount) => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        json: jest.fn().mockResolvedValue({ data: [] }),
      });
      mockGetMarketDetailsFromGammaApi.mockResolvedValue({
        markets: [],
      } as never);
      const confirmedBatchHash: Hex =
        '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
      if (confirmedBatchCount === 0) {
        mockExecuteDepositWalletBatch.mockRejectedValueOnce(error);
      } else {
        mockWaitForDepositWalletTransaction
          .mockResolvedValueOnce(confirmedBatchHash)
          .mockRejectedValueOnce(error);
      }

      mockPlanDepositWalletClaim.mockResolvedValue(
        Array.from(
          { length: 2 * CLAIM_MAX_CALLS_PER_BATCH + 2 },
          (_unused, index) => ({
            target: POLYMARKET_V2_PROTOCOL.claim.standardTarget,
            value: '0',
            data: `0xclaim${index}`,
          }),
        ),
      );

      await expect(
        createProvider().publishClaim({
          transactionMeta: {
            id: 'claim-tx',
            isExternalSign: true,
            txParams: { from: signer.address },
          } as TransactionMeta,
          signer,
          positions: [createClaimPosition()],
        }),
      ).rejects.toBe(error);

      expect(mockExecuteDepositWalletBatch).toHaveBeenCalledTimes(
        confirmedBatchCount + 1,
      );
      expect(predictLogger.error).toHaveBeenCalledWith(
        error,
        expect.objectContaining({
          context: expect.objectContaining({
            data: expect.objectContaining({
              method: 'publishClaim',
              batchCount: 3,
              positionCount: 1,
              confirmedBatchCount,
              failedBatchIndex: confirmedBatchCount,
              batchWaitTimedOut,
            }),
          }),
        }),
      );
    },
  );

  it('requires external-sign metadata before publishing deposit-wallet claims', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: jest.fn().mockResolvedValue({ data: [] }),
    });
    mockIsSmartContractAddress
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(true);

    await expect(
      createProvider().publishClaim({
        transactionMeta: {
          id: 'claim-tx',
          txParams: { from: signer.address },
        } as TransactionMeta,
        signer,
        positions: [createClaimPosition()],
      }),
    ).rejects.toThrow(
      'Deposit wallet claim publish requires external-sign transaction',
    );
  });

  it('syncs deposit-wallet CLOB balance allowance after confirmed claims', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: jest.fn().mockResolvedValue({ data: [] }),
    });
    mockIsSmartContractAddress
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(true);

    createProvider().confirmClaim({
      positions: [createClaimPosition()],
      signer,
    });
    await flushPromises();

    expect(
      mockSyncDepositWalletCollateralBalanceAllowance,
    ).toHaveBeenCalledWith({
      protocol: expect.objectContaining({ key: 'v2' }),
      signerAddress: signer.address,
      apiKey: {
        apiKey: 'api-key',
        secret: 'secret',
        passphrase: 'passphrase',
      },
    });
  });

  it('does not sync claim balance allowance for Safe users', async () => {
    createProvider().confirmClaim({
      positions: [createClaimPosition()],
      signer,
    });
    await flushPromises();

    expect(
      mockSyncDepositWalletCollateralBalanceAllowance,
    ).not.toHaveBeenCalled();
  });

  it('syncs deposit-wallet CLOB balance allowance after matching deposits', async () => {
    await createProvider().syncDepositWalletBalanceAllowanceForDepositTransaction(
      {
        transactionMeta: createDepositTransactionMeta({
          recipient: depositWalletAddress,
        }),
        signerAddress: signer.address,
      },
    );

    expect(
      mockSyncDepositWalletCollateralBalanceAllowance,
    ).toHaveBeenCalledWith({
      protocol: expect.objectContaining({ key: 'v2' }),
      signerAddress: signer.address,
      apiKey: {
        apiKey: 'api-key',
        secret: 'secret',
        passphrase: 'passphrase',
      },
    });
  });

  it('skips CLOB sync for Safe deposits', async () => {
    await createProvider().syncDepositWalletBalanceAllowanceForDepositTransaction(
      {
        transactionMeta: createDepositTransactionMeta({
          recipient: legacySafeAddress,
        }),
        signerAddress: signer.address,
      },
    );

    expect(
      mockSyncDepositWalletCollateralBalanceAllowance,
    ).not.toHaveBeenCalled();
  });

  it('prepares editable pUSD withdraw transfers', async () => {
    const result = await createProvider().prepareWithdraw({ signer });

    expect(result.predictAddress).toBe(
      '0x9999999999999999999999999999999999999999',
    );
    expect(result.transaction).toEqual(
      expect.objectContaining({
        params: expect.objectContaining({
          to: MATIC_CONTRACTS_V2.collateral,
          data: '0xtransfer',
        }),
        type: TransactionType.predictWithdraw,
      }),
    );
  });

  it('signs pUSD Safe withdraw executions', async () => {
    const result = await createProvider().signWithdraw?.({
      signer,
      callData: '0xtransfer',
    });

    expect(mockBuildWithdrawTransaction).toHaveBeenCalledWith(
      expect.objectContaining({
        signer,
        safeAddress: '0x9999999999999999999999999999999999999999',
        requestedAmountRaw: 1_000_000n,
        protocol: expect.objectContaining({ key: 'v2' }),
      }),
    );
    expect(result).toEqual({
      callData: '0xsignedWithdraw',
      amount: 1,
      walletType: 'safe',
    });
  });

  it('leaves deposit-wallet withdrawals for external signing', async () => {
    mockIsSmartContractAddress
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true);
    const provider = createProvider();
    await provider.prepareWithdraw({ signer });

    const result = await provider.signWithdraw?.({
      signer,
      callData: '0xtransfer',
    });

    expect(mockBuildWithdrawTransaction).not.toHaveBeenCalled();
    expect(result).toEqual({
      callData: '0xtransfer',
      amount: 1,
      walletType: 'deposit-wallet',
    });
  });

  it('builds the Safe withdraw simulation call with the requested amount', async () => {
    const result = await createProvider().getWithdrawSimulation({
      signer,
      amountRaw: 2_000_000n,
    });

    expect(mockBuildUnsignedWithdrawTransaction).toHaveBeenCalledWith(
      expect.objectContaining({
        signer,
        safeAddress: '0x9999999999999999999999999999999999999999',
        requestedAmountRaw: 2_000_000n,
        protocol: expect.objectContaining({ key: 'v2' }),
        safeLegacyUsdceBalance: 0n,
      }),
    );
    expect(result).toEqual({
      chainId: CHAIN_IDS.POLYGON,
      from: signer.address,
      to: '0x9999999999999999999999999999999999999999',
      data: '0xpreValidatedWithdraw',
    });
  });

  it('returns no withdraw simulation for deposit wallets', async () => {
    mockIsSmartContractAddress
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true);

    const result = await createProvider().getWithdrawSimulation({
      signer,
      amountRaw: 2_000_000n,
    });

    expect(mockBuildUnsignedWithdrawTransaction).not.toHaveBeenCalled();
    expect(result).toBeUndefined();
  });

  it('gets spot crypto price history from the current Polymarket price history API', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: jest.fn().mockResolvedValue([
        { timestamp: 999000, value: 9 },
        { timestamp: 1000000, value: 10 },
        { timestamp: 1060000, value: 11 },
        { timestamp: 'invalid', value: 12 },
      ]),
    });

    const result = await createProvider().getCryptoPriceHistory({
      symbol: ' btc ',
      eventStartTime: '1000',
      variant: 'hourly',
      endDate: '1120',
    });

    expect(global.fetch).toHaveBeenCalledWith(
      'https://polymarket.com/api/crypto/price-history?symbol=BTC&eventStartTime=1000&variant=hourly&endDate=1120',
      expect.objectContaining({
        method: 'GET',
        signal: expect.any(AbortSignal),
      }),
    );
    expect(result).toEqual([
      { timestamp: 999000, value: 9 },
      { timestamp: 1000000, value: 10 },
      { timestamp: 1060000, value: 11 },
    ]);
  });

  it('gets TWAP price history from the current Polymarket price history API', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: jest.fn().mockResolvedValue([
        { timestamp: 1787158800000, value: 68449.07681200188 },
        { timestamp: 1787158805000, value: 68450.56902128145 },
        { timestamp: 'invalid', value: 68455 },
      ]),
    });
    const params = {
      symbol: ' btc ',
      eventStartTime: '2026-08-19T17:00:00Z',
      variant: 'fiveminute',
      endDate: '2026-08-19T17:05:00Z',
      twapWindowSeconds: 60 as const,
    };

    const result = await createProvider().getCryptoPriceHistory(params);

    expect(global.fetch).toHaveBeenCalledWith(
      'https://polymarket.com/api/crypto/price-history?symbol=BTC&eventStartTime=2026-08-19T17%3A00%3A00Z&variant=fiveminute&endDate=2026-08-19T17%3A05%3A00Z&twapEnabled=true&twapLookbackSeconds=60',
      expect.objectContaining({
        method: 'GET',
        signal: expect.any(AbortSignal),
      }),
    );
    expect(result).toEqual([
      { timestamp: 1787158800000, value: 68449.07681200188 },
      { timestamp: 1787158805000, value: 68450.56902128145 },
    ]);
  });

  it.each(['fiveminute', 'fifteen', 'hourly', 'fourhour', 'daily'])(
    'forwards the %s variant to the current price history API',
    async (variant) => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        json: jest.fn().mockResolvedValue([]),
      });

      const provider = createProvider();
      const eventStartTime = '1970-01-01T00:00:00.000Z';

      await provider.getCryptoPriceHistory({
        symbol: 'BTC',
        eventStartTime,
        variant,
      });

      expect(global.fetch).toHaveBeenCalledWith(
        `https://polymarket.com/api/crypto/price-history?symbol=BTC&eventStartTime=1970-01-01T00%3A00%3A00.000Z&variant=${variant}`,
        expect.objectContaining({
          method: 'GET',
          signal: expect.any(AbortSignal),
        }),
      );
    },
  );

  it.each([
    ['hourly', 60, 'onehour'],
    ['daily', 60, 'oneday'],
    ['hourly', undefined, 'hourly'],
    ['daily', undefined, 'daily'],
    ['fourhour', 60, 'fourhour'],
    ['fifteen', 60, 'fifteen'],
  ] as const)(
    'requests price history for variant %s with TWAP window %s as %s',
    async (variant, twapWindowSeconds, expectedVariant) => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        json: jest.fn().mockResolvedValue([]),
      });

      await createProvider().getCryptoPriceHistory({
        symbol: 'BTC',
        eventStartTime: '2026-11-17T08:00:00Z',
        variant,
        endDate: '2026-11-17T09:00:00Z',
        twapWindowSeconds,
      });

      const [url] = (global.fetch as jest.Mock).mock.calls[0];
      const sent = new URL(url).searchParams;
      expect(sent.get('variant')).toBe(expectedVariant);
      expect(sent.get('twapLookbackSeconds')).toBe(
        twapWindowSeconds === undefined ? null : '60',
      );
    },
  );

  it('logs the variant it sent when TWAP price history fails', async () => {
    const Logger = jest.requireMock('../../../../../util/Logger').default;
    (Logger.error as jest.Mock).mockClear();
    const unexpectedError = new Error('Unexpected parsing failure');
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: jest.fn().mockRejectedValue(unexpectedError),
    });

    await expect(
      createProvider().getCryptoPriceHistory({
        symbol: 'BTC',
        eventStartTime: '2026-11-17T08:00:00Z',
        variant: 'hourly',
        twapWindowSeconds: 60,
      }),
    ).rejects.toThrow('Unexpected parsing failure');

    expect(Logger.error).toHaveBeenCalledWith(
      unexpectedError,
      expect.objectContaining({
        context: expect.objectContaining({
          data: expect.objectContaining({ variant: 'onehour' }),
        }),
      }),
    );
  });

  it('rethrows crypto price history errors after logging', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      json: jest.fn(),
    });

    await expect(
      createProvider().getCryptoPriceHistory({
        symbol: 'BTC',
        eventStartTime: '2025-01-01T00:00:00Z',
        variant: 'hourly',
      }),
    ).rejects.toThrow('Failed to get crypto price history');
  });

  it('downgrades transient network failures to a breadcrumb instead of a Sentry error', async () => {
    const Logger = jest.requireMock('../../../../../util/Logger').default;
    (Logger.error as jest.Mock).mockClear();
    (Logger.log as jest.Mock).mockClear();
    global.fetch = jest
      .fn()
      .mockRejectedValue(new TypeError('Network request failed'));

    await expect(
      createProvider().getCryptoPriceHistory({
        symbol: 'BTC',
        eventStartTime: '2025-01-01T00:00:00Z',
        variant: 'hourly',
      }),
    ).rejects.toThrow('Network request failed');

    expect(Logger.error).not.toHaveBeenCalled();
    expect(Logger.log).toHaveBeenCalledWith(
      'Predict crypto price history fetch failed (transient network/availability):',
      'Network request failed',
      expect.any(Object),
    );
  });

  it('still reports unexpected (non-network) crypto price history errors to Sentry', async () => {
    const Logger = jest.requireMock('../../../../../util/Logger').default;
    (Logger.error as jest.Mock).mockClear();
    (Logger.log as jest.Mock).mockClear();
    const unexpectedError = new Error('Unexpected parsing failure');
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: jest.fn().mockRejectedValue(unexpectedError),
    });

    await expect(
      createProvider().getCryptoPriceHistory({
        symbol: 'BTC',
        eventStartTime: '2025-01-01T00:00:00Z',
        variant: 'hourly',
      }),
    ).rejects.toThrow('Unexpected parsing failure');

    expect(Logger.error).toHaveBeenCalledWith(
      unexpectedError,
      expect.any(Object),
    );
  });

  it('does not log edge blocks to Logger.error in getCryptoPriceHistory', async () => {
    const Logger = jest.requireMock('../../../../../util/Logger').default;
    (Logger.error as jest.Mock).mockClear();
    const edgeError = new PolymarketEdgeBlockedError(451);
    global.fetch = jest.fn().mockRejectedValue(edgeError);

    await expect(
      createProvider().getCryptoPriceHistory({
        symbol: 'BTC',
        eventStartTime: '2025-01-01T00:00:00Z',
        variant: 'hourly',
      }),
    ).rejects.toBe(edgeError);

    expect(Logger.error).not.toHaveBeenCalled();
  });

  describe('getPriceHistory (Data API v2)', () => {
    const PRICES_HISTORY_URL =
      'https://data-api.polymarket.com/v2/prices-history';

    const createPriceHistoryPage = (
      data: unknown[],
      nextCursor: string | null = null,
    ) => ({
      ok: true,
      status: 200,
      headers: new Headers(),
      json: jest.fn().mockResolvedValue({
        data,
        pagination: {
          limit: 10000,
          offset: 0,
          has_more: nextCursor !== null,
          next_cursor: nextCursor,
        },
      }),
    });

    const createErrorResponse = (
      status: number,
      headers: Record<string, string> = {},
    ) => ({
      ok: false,
      status,
      headers: new Headers(headers),
      json: jest.fn().mockResolvedValue({
        error: 'error',
        code: 'invalid_request',
      }),
    });

    const getRequestedUrl = (callIndex = 0): URL =>
      new URL((global.fetch as jest.Mock).mock.calls[callIndex][0]);

    let Logger: { error: jest.Mock; log: jest.Mock };

    beforeEach(() => {
      Logger = jest.requireMock('../../../../../util/Logger').default;
      Logger.error.mockClear();
    });

    it('requests the Data API v2 route with token_id, interval and bucket_seconds', async () => {
      global.fetch = jest.fn().mockResolvedValue(createPriceHistoryPage([]));

      await createProvider().getPriceHistory({
        marketId: 'token-123',
        interval: PredictPriceHistoryInterval.ONE_HOUR,
        fidelity: 5,
      });

      expect(global.fetch).toHaveBeenCalledTimes(1);
      const url = getRequestedUrl();
      expect(`${url.origin}${url.pathname}`).toBe(PRICES_HISTORY_URL);
      expect(Object.fromEntries(url.searchParams)).toEqual({
        token_id: 'token-123',
        interval: '1h',
        bucket_seconds: '300',
      });
    });

    it('never calls the deprecated CLOB prices-history route', async () => {
      global.fetch = jest.fn().mockResolvedValue(createPriceHistoryPage([]));

      await createProvider().getPriceHistory({
        marketId: 'token-123',
        interval: PredictPriceHistoryInterval.ONE_DAY,
        fidelity: 60,
      });

      expect(
        String((global.fetch as jest.Mock).mock.calls[0][0]),
      ).not.toContain('clob.polymarket.com');
    });

    it.each([
      [PredictPriceHistoryInterval.ONE_HOUR, 5, '300'],
      [PredictPriceHistoryInterval.SIX_HOUR, 15, '900'],
      [PredictPriceHistoryInterval.ONE_DAY, 60, '3600'],
      [PredictPriceHistoryInterval.ONE_WEEK, 240, '14400'],
      [PredictPriceHistoryInterval.ONE_MONTH, 720, '43200'],
      [PredictPriceHistoryInterval.MAX, 1440, '86400'],
    ])(
      'converts %s fidelity %i minutes to bucket_seconds %s',
      async (interval, fidelity, bucketSeconds) => {
        global.fetch = jest.fn().mockResolvedValue(createPriceHistoryPage([]));

        await createProvider().getPriceHistory({
          marketId: 'token-123',
          interval,
          fidelity,
        });

        expect(getRequestedUrl().searchParams.get('interval')).toBe(interval);
        expect(getRequestedUrl().searchParams.get('bucket_seconds')).toBe(
          bucketSeconds,
        );
      },
    );

    it.each([
      [0.5, '60'],
      [2880, '86400'],
    ])(
      'clamps fidelity %d minutes to bucket_seconds %s',
      async (fidelity, bucketSeconds) => {
        global.fetch = jest.fn().mockResolvedValue(createPriceHistoryPage([]));

        await createProvider().getPriceHistory({
          marketId: 'token-123',
          interval: PredictPriceHistoryInterval.ONE_DAY,
          fidelity,
        });

        expect(getRequestedUrl().searchParams.get('bucket_seconds')).toBe(
          bucketSeconds,
        );
      },
    );

    it('omits bucket_seconds when no fidelity is given', async () => {
      global.fetch = jest.fn().mockResolvedValue(createPriceHistoryPage([]));

      await createProvider().getPriceHistory({
        marketId: 'token-123',
        interval: PredictPriceHistoryInterval.ONE_DAY,
      });

      expect(getRequestedUrl().searchParams.has('bucket_seconds')).toBe(false);
    });

    it('sends start/end instead of interval for an explicit window', async () => {
      global.fetch = jest.fn().mockResolvedValue(createPriceHistoryPage([]));

      await createProvider().getPriceHistory({
        marketId: 'token-123',
        interval: PredictPriceHistoryInterval.ONE_HOUR,
        startTs: 1_700_000_000,
        endTs: 1_700_010_800,
      });

      expect(Object.fromEntries(getRequestedUrl().searchParams)).toEqual({
        token_id: 'token-123',
        start: '1700000000',
        end: '1700010800',
      });
    });

    it('falls back to interval when only one end of the window is set', async () => {
      global.fetch = jest.fn().mockResolvedValue(createPriceHistoryPage([]));

      await createProvider().getPriceHistory({
        marketId: 'token-123',
        interval: PredictPriceHistoryInterval.ONE_HOUR,
        startTs: 1_700_000_000,
      });

      const params = getRequestedUrl().searchParams;
      expect(params.get('interval')).toBe('1h');
      expect(params.has('start')).toBe(false);
    });

    it('returns an empty series without a request when no window is given', async () => {
      global.fetch = jest.fn();

      const result = await createProvider().getPriceHistory({
        marketId: 'token-123',
        fidelity: 2,
      });

      expect(result).toEqual([]);
      expect(global.fetch).not.toHaveBeenCalled();
    });

    it('throws when marketId is missing', async () => {
      await expect(
        createProvider().getPriceHistory({ marketId: '' }),
      ).rejects.toThrow('marketId parameter is required');
    });

    it('maps data points to timestamp and price, dropping malformed rows', async () => {
      global.fetch = jest
        .fn()
        .mockResolvedValue(
          createPriceHistoryPage([
            { timestamp: 1_700_000_000, price: 0.42, resolution_seconds: 300 },
            { timestamp: 1_700_000_300, price: 0.45, resolution_seconds: 300 },
            { timestamp: '1700000600', price: 0.5, resolution_seconds: 300 },
            { timestamp: 1_700_000_900, price: null, resolution_seconds: 300 },
            null,
            { timestamp: 1_700_000_973, price: 0.47, resolution_seconds: 0 },
          ]),
        );

      const result = await createProvider().getPriceHistory({
        marketId: 'token-123',
        interval: PredictPriceHistoryInterval.ONE_HOUR,
        fidelity: 5,
      });

      expect(result).toEqual([
        { timestamp: 1_700_000_000, price: 0.42 },
        { timestamp: 1_700_000_300, price: 0.45 },
        { timestamp: 1_700_000_973, price: 0.47 },
      ]);
    });

    it('returns an empty series when the response has no data array', async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        headers: new Headers(),
        json: jest.fn().mockResolvedValue({ history: [{ t: 1, p: 0.5 }] }),
      });

      const result = await createProvider().getPriceHistory({
        marketId: 'token-123',
        interval: PredictPriceHistoryInterval.ONE_HOUR,
      });

      expect(result).toEqual([]);
    });

    it('follows next_cursor with the original query until it is null', async () => {
      global.fetch = jest
        .fn()
        .mockResolvedValueOnce(
          createPriceHistoryPage(
            [{ timestamp: 100, price: 0.1, resolution_seconds: 43200 }],
            'cursor-2',
          ),
        )
        .mockResolvedValueOnce(
          createPriceHistoryPage([
            { timestamp: 200, price: 0.2, resolution_seconds: 0 },
          ]),
        );

      const result = await createProvider().getPriceHistory({
        marketId: 'token-123',
        interval: PredictPriceHistoryInterval.MAX,
        fidelity: 1440,
      });

      expect(global.fetch).toHaveBeenCalledTimes(2);
      expect(getRequestedUrl(0).searchParams.has('cursor')).toBe(false);
      expect(Object.fromEntries(getRequestedUrl(1).searchParams)).toEqual({
        token_id: 'token-123',
        interval: 'max',
        bucket_seconds: '86400',
        cursor: 'cursor-2',
      });
      expect(result).toEqual([
        { timestamp: 100, price: 0.1 },
        { timestamp: 200, price: 0.2 },
      ]);
    });

    it('stops following cursors after the page cap', async () => {
      global.fetch = jest
        .fn()
        .mockImplementation(() =>
          Promise.resolve(
            createPriceHistoryPage(
              [{ timestamp: 100, price: 0.1, resolution_seconds: 60 }],
              'cursor-next',
            ),
          ),
        );

      const result = await createProvider().getPriceHistory({
        marketId: 'token-123',
        interval: PredictPriceHistoryInterval.MAX,
      });

      expect(global.fetch).toHaveBeenCalledTimes(5);
      expect(result).toHaveLength(5);
    });

    it('returns an empty series on 429 without retrying, logging status and Retry-After', async () => {
      global.fetch = jest
        .fn()
        .mockResolvedValue(createErrorResponse(429, { 'Retry-After': '30' }));

      const result = await createProvider().getPriceHistory({
        marketId: 'token-123',
        interval: PredictPriceHistoryInterval.ONE_DAY,
        fidelity: 60,
      });

      expect(result).toEqual([]);
      expect(global.fetch).toHaveBeenCalledTimes(1);
      expect(Logger.error).toHaveBeenCalledWith(
        expect.objectContaining({
          message: 'Failed to get price history (HTTP 429)',
        }),
        expect.objectContaining({
          context: expect.objectContaining({
            data: expect.objectContaining({
              method: 'getPriceHistory',
              marketId: 'token-123',
              status: 429,
              retryAfter: '30',
            }),
          }),
        }),
      );
    });

    it('stops the cursor walk and discards partial pages on 503', async () => {
      global.fetch = jest
        .fn()
        .mockResolvedValueOnce(
          createPriceHistoryPage(
            [{ timestamp: 100, price: 0.1, resolution_seconds: 43200 }],
            'cursor-2',
          ),
        )
        .mockResolvedValueOnce(
          createErrorResponse(503, { 'Retry-After': '5' }),
        );

      const result = await createProvider().getPriceHistory({
        marketId: 'token-123',
        interval: PredictPriceHistoryInterval.MAX,
      });

      expect(result).toEqual([]);
      expect(global.fetch).toHaveBeenCalledTimes(2);
      expect(Logger.error).toHaveBeenCalledWith(
        expect.objectContaining({
          message: 'Failed to get price history (HTTP 503)',
        }),
        expect.objectContaining({
          context: expect.objectContaining({
            data: expect.objectContaining({ status: 503, retryAfter: '5' }),
          }),
        }),
      );
    });

    it('returns an empty series on 400 and logs a null Retry-After', async () => {
      global.fetch = jest.fn().mockResolvedValue(createErrorResponse(400));

      const result = await createProvider().getPriceHistory({
        marketId: 'token-123',
        startTs: 1_700_000_000,
        endTs: 1_702_000_000,
      });

      expect(result).toEqual([]);
      expect(Logger.error).toHaveBeenCalledWith(
        expect.objectContaining({
          message: 'Failed to get price history (HTTP 400)',
        }),
        expect.objectContaining({
          context: expect.objectContaining({
            data: expect.objectContaining({ status: 400, retryAfter: null }),
          }),
        }),
      );
    });

    it('returns an empty series when the request fails', async () => {
      const networkError = new Error('Network request failed');
      global.fetch = jest.fn().mockRejectedValue(networkError);

      const result = await createProvider().getPriceHistory({
        marketId: 'token-123',
        interval: PredictPriceHistoryInterval.ONE_HOUR,
      });

      expect(result).toEqual([]);
      expect(Logger.error).toHaveBeenCalledWith(
        networkError,
        expect.objectContaining({
          context: expect.objectContaining({
            data: expect.not.objectContaining({ status: expect.anything() }),
          }),
        }),
      );
    });

    it('does not log edge blocks to Logger.error in getPriceHistory', async () => {
      global.fetch = jest.fn().mockResolvedValue(createErrorResponse(451));

      const result = await createProvider().getPriceHistory({
        marketId: 'token-123',
        interval: PredictPriceHistoryInterval.ONE_HOUR,
      });

      expect(result).toEqual([]);
      expect(Logger.error).not.toHaveBeenCalled();
    });
  });

  describe('getPositions (Data API v2)', () => {
    const createPositionRow = (overrides: Record<string, unknown> = {}) => ({
      condition_id: '0xcondition',
      event_id: 'event-1',
      icon: 'icon.png',
      title: 'Market',
      slug: 'market-slug',
      current_size: 20,
      outcome: 'Yes',
      outcome_index: 0,
      unrealized_pnl: 5,
      current_price: 0.75,
      current_value: 15,
      entry_cost_usdc: 10,
      avg_price: 0.5,
      redeemable: false,
      negative_risk: false,
      realized_pnl: 0,
      end_date: '2026-12-31',
      token_id: 'token-1',
      ...overrides,
    });

    const mappedPositionRow = {
      conditionId: '0xcondition',
      eventId: 'event-1',
      icon: 'icon.png',
      title: 'Market',
      slug: 'market-slug',
      eventSlug: undefined,
      size: 20,
      outcome: 'Yes',
      outcomeIndex: 0,
      cashPnl: 5,
      curPrice: 0.75,
      currentValue: 15,
      percentPnl: 50,
      initialValue: 10,
      avgPrice: 0.5,
      redeemable: false,
      negativeRisk: false,
      realizedPnl: 0,
      endDate: '2026-12-31',
      asset: 'token-1',
    };

    const mockActivityCheck = () =>
      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: true,
        json: jest.fn().mockResolvedValue({ data: [{}] }),
      });

    const mockPositionsPage = (
      rows: unknown[],
      nextCursor: string | null = null,
    ) => {
      const body = JSON.stringify({
        data: rows,
        pagination: { next_cursor: nextCursor },
      });
      return (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: true,
        text: jest.fn().mockResolvedValue(body),
        json: jest.fn().mockResolvedValue(JSON.parse(body)),
      });
    };

    it('reads open positions from the v2 route with envelope + CURRENT_VALUE sort', async () => {
      mockActivityCheck();
      mockPositionsPage([createPositionRow()]);

      await createProvider().getPositions({ address: signer.address });

      expect(global.fetch).toHaveBeenLastCalledWith(
        `https://data-api.polymarket.com/v2/positions?limit=100&user=${legacySafeAddress}&sortBy=CURRENT_VALUE`,
        expect.objectContaining({ method: 'GET' }),
      );
      expect(mockParsePolymarketPositions).toHaveBeenCalledWith(
        expect.objectContaining({
          positions: [mappedPositionRow],
        }),
      );
    });

    it('maps claimable reads to both settled statuses (winners and lost)', async () => {
      mockActivityCheck();
      mockPositionsPage([]);
      mockPositionsPage([]);

      await createProvider().getPositions({
        address: signer.address,
        claimable: true,
      });

      const positionCalls = (global.fetch as jest.Mock).mock.calls.filter(
        ([url]) => (url as string).includes('/v2/positions'),
      );
      expect(positionCalls).toHaveLength(2);
      expect(positionCalls[0][0]).toBe(
        `https://data-api.polymarket.com/v2/positions?limit=100&user=${legacySafeAddress}&sortBy=CURRENT_VALUE&status=REDEEMABLE`,
      );
      expect(positionCalls[1][0]).toBe(
        `https://data-api.polymarket.com/v2/positions?limit=100&user=${legacySafeAddress}&sortBy=CURRENT_VALUE&status=REDEEMABLE_LOST`,
      );
    });

    it('dedupes tokens that surface in both claimable walks', async () => {
      mockActivityCheck();
      mockPositionsPage([createPositionRow()]);
      mockPositionsPage([createPositionRow()]);

      await createProvider().getPositions({
        address: signer.address,
        claimable: true,
      });

      expect(mockParsePolymarketPositions).toHaveBeenCalledWith(
        expect.objectContaining({
          positions: [mappedPositionRow],
        }),
      );
    });

    describe('settled-loss signal', () => {
      const partialPayoutRow = createPositionRow({
        condition_id: '0xpartial',
        token_id: 'token-partial',
        redeemable: true,
        current_price: 0.64,
        current_value: 6.4,
        entry_cost_usdc: 8.8,
        unrealized_pnl: -2.4,
      });
      const lostRow = createPositionRow({
        condition_id: '0xlost',
        token_id: 'token-lost',
        redeemable: true,
        current_price: 0,
        current_value: 0,
        entry_cost_usdc: 10,
        unrealized_pnl: -10,
      });

      const positionsBody = (rows: unknown[], nextCursor: string | null) =>
        JSON.stringify({ data: rows, pagination: { next_cursor: nextCursor } });

      // Rows are keyed by `status` and filtered by the `condition` query, like
      // the Data API. `walletLostNextCursor` keeps every wallet-wide
      // REDEEMABLE_LOST page pointing at another page, so that walk hits the
      // page cap.
      const routePositions = (
        rowsByStatus: Record<string, Record<string, unknown>[]>,
        { failLost = false, walletLostNextCursor = null as string | null } = {},
      ) => {
        (global.fetch as jest.Mock).mockImplementation(async (url: string) => {
          if (!url.includes('/v2/positions')) {
            return {
              ok: true,
              json: jest.fn().mockResolvedValue({ data: [{}] }),
            };
          }
          const params = new URL(url).searchParams;
          const status = params.get('status') ?? 'DEFAULT';
          const condition = params.get('condition');
          if (status === 'REDEEMABLE_LOST' && failLost) {
            throw new Error('network down');
          }
          const rows = (rowsByStatus[status] ?? []).filter(
            (row) => !condition || row.condition_id === condition,
          );
          const body = positionsBody(
            rows,
            status === 'REDEEMABLE_LOST' && !condition
              ? walletLostNextCursor
              : null,
          );
          return {
            ok: true,
            text: jest.fn().mockResolvedValue(body),
          };
        });
      };

      const parsedSettledLoss = () =>
        Object.fromEntries(
          (
            mockParsePolymarketPositions.mock.calls.at(-1)?.[0].positions ?? []
          ).map((position) => [position.asset, position.settledLoss]),
        );

      const lostCalls = () =>
        (global.fetch as jest.Mock).mock.calls.filter(([url]) =>
          (url as string).includes('status=REDEEMABLE_LOST'),
        );

      const lostCallConditions = () =>
        lostCalls().map(([url]) =>
          new URL(url as string).searchParams.get('condition'),
        );

      it('tags claimable rows from the REDEEMABLE_LOST walk and confirms the rest', async () => {
        routePositions({
          REDEEMABLE: [partialPayoutRow, lostRow],
          REDEEMABLE_LOST: [lostRow],
        });

        await createProvider().getPositions({
          address: signer.address,
          claimable: true,
        });

        expect(lostCallConditions()).toEqual([null]);
        expect(parsedSettledLoss()).toEqual({
          'token-partial': false,
          'token-lost': true,
        });
      });

      it('checks candidates by condition when the claimable REDEEMABLE_LOST walk is page-capped', async () => {
        routePositions(
          {
            REDEEMABLE: [partialPayoutRow, lostRow],
            REDEEMABLE_LOST: [lostRow],
          },
          { walletLostNextCursor: 'more' },
        );

        await createProvider().getPositions({
          address: signer.address,
          claimable: true,
        });

        expect(lostCallConditions().filter(Boolean)).toEqual(['0xpartial']);
        expect(parsedSettledLoss()).toEqual({
          'token-partial': false,
          'token-lost': true,
        });
      });

      it('confirms a default-read candidate by condition even when the wallet holds more lost rows than the page cap', async () => {
        routePositions(
          {
            DEFAULT: [createPositionRow(), partialPayoutRow],
            REDEEMABLE_LOST: [lostRow],
          },
          { walletLostNextCursor: 'more' },
        );

        await createProvider().getPositions({ address: signer.address });

        expect(lostCallConditions()).toEqual(['0xpartial']);
        expect(parsedSettledLoss()).toEqual({
          'token-1': undefined,
          'token-partial': false,
        });
      });

      it('tags a default-read candidate the REDEEMABLE_LOST cohort lists as a settled loss', async () => {
        routePositions({
          DEFAULT: [partialPayoutRow],
          REDEEMABLE_LOST: [partialPayoutRow],
        });

        await createProvider().getPositions({ address: signer.address });

        expect(lostCallConditions()).toEqual(['0xpartial']);
        expect(parsedSettledLoss()).toEqual({ 'token-partial': true });
      });

      it('sends one REDEEMABLE_LOST request per candidate condition', async () => {
        const otherSideRow = createPositionRow({
          ...partialPayoutRow,
          token_id: 'token-partial-no',
          outcome: 'No',
          outcome_index: 1,
          current_price: 0.36,
          current_value: 3.6,
          entry_cost_usdc: 5,
          unrealized_pnl: -1.4,
        });
        const otherConditionRow = createPositionRow({
          ...partialPayoutRow,
          condition_id: '0xother',
          token_id: 'token-other',
        });
        routePositions({
          DEFAULT: [partialPayoutRow, otherSideRow, otherConditionRow],
          REDEEMABLE_LOST: [otherSideRow],
        });

        await createProvider().getPositions({ address: signer.address });

        expect(lostCallConditions().sort()).toEqual(['0xother', '0xpartial']);
        expect(parsedSettledLoss()).toEqual({
          'token-partial': false,
          'token-partial-no': true,
          'token-other': false,
        });
      });

      it('skips the REDEEMABLE_LOST walk on a default read with no candidate', async () => {
        routePositions({
          DEFAULT: [
            createPositionRow(),
            lostRow,
            createPositionRow({
              token_id: 'token-won',
              redeemable: true,
              current_price: 1,
              current_value: 20,
            }),
          ],
        });

        await createProvider().getPositions({ address: signer.address });

        expect(lostCalls()).toHaveLength(0);
        expect(parsedSettledLoss()).toEqual({
          'token-1': undefined,
          'token-lost': undefined,
          'token-won': undefined,
        });
      });

      it('fails the default read when the REDEEMABLE_LOST check fails', async () => {
        routePositions({ DEFAULT: [partialPayoutRow] }, { failLost: true });

        await expect(
          createProvider().getPositions({ address: signer.address }),
        ).rejects.toThrow('network down');

        expect(lostCallConditions()).toEqual(['0xpartial']);
        expect(mockParsePolymarketPositions).not.toHaveBeenCalled();
      });

      it('fails the claimable read when the REDEEMABLE_LOST walk fails', async () => {
        routePositions(
          { REDEEMABLE: [partialPayoutRow, lostRow] },
          { failLost: true },
        );

        await expect(
          createProvider().getPositions({
            address: signer.address,
            claimable: true,
          }),
        ).rejects.toThrow('network down');

        expect(mockParsePolymarketPositions).not.toHaveBeenCalled();
      });
    });

    it('targets a single outcome with condition and a market with event_id', async () => {
      mockActivityCheck();
      mockPositionsPage([]);

      await createProvider().getPositions({
        address: signer.address,
        outcomeId: '0xcondition',
      });
      expect(global.fetch).toHaveBeenLastCalledWith(
        `https://data-api.polymarket.com/v2/positions?limit=100&user=${legacySafeAddress}&sortBy=CURRENT_VALUE&condition=0xcondition`,
        expect.anything(),
      );

      mockActivityCheck();
      mockPositionsPage([]);

      await createProvider().getPositions({
        address: signer.address,
        marketId: 'event-1',
      });
      expect(global.fetch).toHaveBeenLastCalledWith(
        `https://data-api.polymarket.com/v2/positions?limit=100&user=${legacySafeAddress}&sortBy=CURRENT_VALUE&event_id=event-1`,
        expect.anything(),
      );
    });

    it('follows next_cursor until it is exhausted', async () => {
      mockActivityCheck();
      mockPositionsPage([createPositionRow()], 'cursor-2');
      mockPositionsPage([createPositionRow({ token_id: 'token-2' })]);

      await createProvider().getPositions({ address: signer.address });

      expect(global.fetch).toHaveBeenCalledTimes(3);
      expect(global.fetch).toHaveBeenLastCalledWith(
        `https://data-api.polymarket.com/v2/positions?limit=100&user=${legacySafeAddress}&sortBy=CURRENT_VALUE&cursor=cursor-2`,
        expect.anything(),
      );
      expect(mockParsePolymarketPositions).toHaveBeenCalledWith(
        expect.objectContaining({
          positions: [
            mappedPositionRow,
            { ...mappedPositionRow, asset: 'token-2' },
          ],
        }),
      );
    });

    it('caps cursor-following at 5 pages', async () => {
      mockActivityCheck();
      for (let page = 0; page < 6; page += 1) {
        mockPositionsPage([createPositionRow()], `cursor-${page + 1}`);
      }

      await createProvider().getPositions({ address: signer.address });

      // 1 activity check + 5 position pages (the 6th page is never requested).
      expect(global.fetch).toHaveBeenCalledTimes(6);
      const lastParseCall = mockParsePolymarketPositions.mock.calls.at(-1);
      expect(lastParseCall?.[0].positions).toHaveLength(5);
    });

    it('throws when the response is not the v2 envelope', async () => {
      mockActivityCheck();
      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: true,
        text: jest.fn().mockResolvedValue('[]'),
      });

      await expect(
        createProvider().getPositions({ address: signer.address }),
      ).rejects.toThrow('Invalid positions response');
      expect(mockParsePolymarketPositions).not.toHaveBeenCalled();
    });
  });

  describe('getUnrealizedPnL (Data API v2)', () => {
    it('composes cashUpnl from the latest point and percentUpnl from open positions', async () => {
      global.fetch = jest
        .fn()
        .mockResolvedValueOnce({
          ok: true,
          json: jest.fn().mockResolvedValue({ data: [{}] }),
        })
        .mockResolvedValueOnce({
          ok: true,
          json: jest.fn().mockResolvedValue({
            data: {
              proxy_wallet: legacySafeAddress,
              points: [
                { t: 1, unrealized_pnl: 3.5 },
                { t: 2, unrealized_pnl: 7.25 },
              ],
            },
          }),
        })
        .mockResolvedValueOnce({
          ok: true,
          text: jest
            .fn()
            .mockResolvedValue(
              JSON.stringify({ data: [], pagination: { next_cursor: null } }),
            ),
        });
      mockParsePolymarketPositions.mockResolvedValue([
        createClaimPosition({ currentValue: 150, initialValue: 100 }),
        createClaimPosition({
          currentValue: 40,
          initialValue: 100,
          id: 'position-2',
        }),
      ]);

      await expect(
        createProvider().getUnrealizedPnL({ address: signer.address }),
      ).resolves.toEqual({
        user: legacySafeAddress,
        cashUpnl: 7.25,
        // (190 − 200) / 200 × 100
        percentUpnl: -5,
      });
    });

    it('keeps a null latest unrealized_pnl missing instead of zero', async () => {
      global.fetch = jest
        .fn()
        .mockResolvedValueOnce({
          ok: true,
          json: jest.fn().mockResolvedValue({ data: [{}] }),
        })
        .mockResolvedValueOnce({
          ok: true,
          json: jest.fn().mockResolvedValue({
            data: {
              proxy_wallet: legacySafeAddress,
              points: [{ t: 1, unrealized_pnl: 3.5 }, { t: 2 }],
            },
          }),
        })
        .mockResolvedValueOnce({
          ok: true,
          text: jest
            .fn()
            .mockResolvedValue(
              JSON.stringify({ data: [], pagination: { next_cursor: null } }),
            ),
        });
      mockParsePolymarketPositions.mockResolvedValue([]);

      const result = await createProvider().getUnrealizedPnL({
        address: signer.address,
      });

      expect(result.cashUpnl).toBeUndefined();
      expect(result.percentUpnl).toBeUndefined();
    });

    it('treats a null data series as a missing value, not an error', async () => {
      // Mirrors the default E2E mock: /v2/user-pnl serves { data: null }
      // for users with no PnL history.
      global.fetch = jest
        .fn()
        .mockResolvedValueOnce({
          ok: true,
          json: jest.fn().mockResolvedValue({ data: [{}] }),
        })
        .mockResolvedValueOnce({
          ok: true,
          json: jest.fn().mockResolvedValue({ data: null }),
        })
        .mockResolvedValueOnce({
          ok: true,
          text: jest
            .fn()
            .mockResolvedValue(
              JSON.stringify({ data: [], pagination: { next_cursor: null } }),
            ),
        });
      mockParsePolymarketPositions.mockResolvedValue([
        createClaimPosition({ currentValue: 150, initialValue: 100 }),
      ]);

      await expect(
        createProvider().getUnrealizedPnL({ address: signer.address }),
      ).resolves.toEqual({
        user: legacySafeAddress,
        cashUpnl: undefined,
        // (150 − 100) / 100 × 100, still derived from open positions.
        percentUpnl: 50,
      });
    });

    it('treats a missing points list as a missing value, not an error', async () => {
      global.fetch = jest
        .fn()
        .mockResolvedValueOnce({
          ok: true,
          json: jest.fn().mockResolvedValue({ data: [{}] }),
        })
        .mockResolvedValueOnce({
          ok: true,
          json: jest.fn().mockResolvedValue({
            data: { proxy_wallet: legacySafeAddress },
          }),
        })
        .mockResolvedValueOnce({
          ok: true,
          text: jest
            .fn()
            .mockResolvedValue(
              JSON.stringify({ data: [], pagination: { next_cursor: null } }),
            ),
        });
      mockParsePolymarketPositions.mockResolvedValue([]);

      await expect(
        createProvider().getUnrealizedPnL({ address: signer.address }),
      ).resolves.toEqual({
        user: legacySafeAddress,
        cashUpnl: undefined,
        percentUpnl: undefined,
      });
    });

    it('throws when the PnL body is not an object', async () => {
      global.fetch = jest
        .fn()
        .mockResolvedValueOnce({
          ok: true,
          json: jest.fn().mockResolvedValue({ data: [{}] }),
        })
        .mockResolvedValueOnce({
          ok: true,
          json: jest.fn().mockResolvedValue('unauthorized'),
        });

      await expect(
        createProvider().getUnrealizedPnL({ address: signer.address }),
      ).rejects.toThrow('Invalid unrealized P&L response');
    });
  });

  describe('positions settling', () => {
    const emptyPositionsPage = JSON.stringify({
      data: [],
      pagination: { next_cursor: null },
    });

    const createOpenPosition = (overrides: Partial<PredictPosition> = {}) =>
      createClaimPosition({
        outcomeTokenId: basePreview.outcomeTokenId,
        claimable: false,
        size: 10,
        ...overrides,
      });

    const respondWithoutFills = (amount: string) =>
      mockSubmitProtocolClobOrder.mockResolvedValueOnce({
        success: true,
        response: {
          success: true,
          orderID: 'order-1',
          status: 'matched',
          makingAmount: amount,
          takingAmount: amount,
        },
      } as never);

    const readPositions = async (
      provider: PolymarketProvider,
      params: Partial<GetPositionsParams> = {},
    ): Promise<PredictPosition[]> =>
      provider.getPositions({ address: signer.address, ...params });

    beforeEach(() => {
      jest.useFakeTimers();
      // Parsed rows come from mockParsePolymarketPositions; the page body
      // only has to be a valid envelope.
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        json: jest.fn().mockResolvedValue({ data: [{}] }),
        text: jest.fn().mockResolvedValue(emptyPositionsPage),
      });
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    describe('buy without fill amounts', () => {
      it.each([
        ['empty', ''],
        ['zero', '0'],
        ['not a number', 'abc'],
      ])(
        'adds no optimistic row and settles once the API reports the position (%s amounts)',
        async (_label, amount) => {
          const provider = createProvider();
          const preview = await previewWithWarmVersionCache(
            provider,
            v1MarketEvent,
          );
          respondWithoutFills(amount);

          const result = await provider.placeOrder({ signer, preview });

          expect(result.success).toBe(true);
          expect(provider.isPositionsSettling(signer.address)).toBe(true);
          expect(await readPositions(provider)).toEqual([]);
          expect(provider.isPositionsSettling(signer.address)).toBe(true);

          const filled = createOpenPosition();
          mockParsePolymarketPositions.mockResolvedValue([filled]);

          expect(await readPositions(provider)).toEqual([filled]);
          expect(provider.isPositionsSettling(signer.address)).toBe(false);
        },
      );

      it('keeps settling until an existing position grows', async () => {
        const provider = createProvider();
        const preview = await previewWithWarmVersionCache(
          provider,
          v1MarketEvent,
        );
        const existing = createOpenPosition({ size: 10 });
        mockParsePolymarketPositions.mockResolvedValue([existing]);
        respondWithoutFills('');

        await provider.placeOrder({ signer, preview });

        expect(await readPositions(provider)).toEqual([existing]);
        expect(provider.isPositionsSettling(signer.address)).toBe(true);

        mockParsePolymarketPositions.mockResolvedValue([
          createOpenPosition({ size: 25 }),
        ]);
        await readPositions(provider);

        expect(provider.isPositionsSettling(signer.address)).toBe(false);
      });

      it('preserves the deposit preview row and measures growth from the API size when the order returns no fills', async () => {
        const provider = createProvider();
        jest
          .spyOn(provider, 'getMarketDetails')
          .mockRejectedValue(new Error('Gamma down'));
        const preview = await previewWithWarmVersionCache(
          provider,
          v1MarketEvent,
        );
        await provider.createOptimisticPositionFromPreview({
          address: signer.address,
          preview,
        });
        respondWithoutFills('');

        await provider.placeOrder({ signer, preview });

        expect(await readPositions(provider)).toEqual([
          expect.objectContaining({
            outcomeTokenId: preview.outcomeTokenId,
            optimistic: true,
            size: preview.minAmountReceived,
          }),
        ]);
        expect(provider.isPositionsSettling(signer.address)).toBe(true);

        const filled = createOpenPosition({
          size: preview.minAmountReceived,
        });
        mockParsePolymarketPositions.mockResolvedValue([filled]);
        expect(await readPositions(provider)).toEqual([filled]);

        expect(provider.isPositionsSettling(signer.address)).toBe(false);
      });

      it('does not settle an existing position early when the pre-order position lookup fails', async () => {
        const provider = createProvider();
        const preview = await previewWithWarmVersionCache(
          provider,
          v1MarketEvent,
        );
        mockParsePolymarketPositions.mockRejectedValueOnce(
          new Error('Positions lookup failed'),
        );
        respondWithoutFills('');

        const result = await provider.placeOrder({ signer, preview });

        expect(result.success).toBe(true);
        expect(provider.isPositionsSettling(signer.address)).toBe(true);

        const existing = createOpenPosition({ size: 10 });
        mockParsePolymarketPositions.mockResolvedValue([existing]);

        expect(await readPositions(provider)).toEqual([existing]);
        expect(provider.isPositionsSettling(signer.address)).toBe(true);
      });

      it('waits for a second empty-fill order on the same outcome instead of settling on the first order size', async () => {
        const provider = createProvider();
        jest
          .spyOn(provider, 'getMarketDetails')
          .mockRejectedValue(new Error('Gamma down'));
        const preview = await previewWithWarmVersionCache(
          provider,
          v1MarketEvent,
        );

        // Order 1 fills with explicit amounts (size 19) while API is still empty
        await provider.placeOrder({ signer, preview });
        expect(await readPositions(provider)).toEqual([
          expect.objectContaining({
            outcomeTokenId: preview.outcomeTokenId,
            optimistic: true,
            size: 19,
          }),
        ]);

        // Order 2 on the same outcome returns empty fill amounts
        jest.advanceTimersByTime(5_001);
        respondWithoutFills('');
        const secondOrder = await provider.placeOrder({ signer, preview });
        expect(secondOrder.success).toBe(true);

        expect(await readPositions(provider)).toEqual([
          expect.objectContaining({
            outcomeTokenId: preview.outcomeTokenId,
            optimistic: true,
            size: 19,
          }),
        ]);
        expect(provider.isPositionsSettling(signer.address)).toBe(true);

        // API catching up with order 1 alone (19) must not end settling for order 2
        const afterOrder1 = createOpenPosition({ size: 19 });
        mockParsePolymarketPositions.mockResolvedValue([afterOrder1]);
        expect(await readPositions(provider)).toEqual([afterOrder1]);
        expect(provider.isPositionsSettling(signer.address)).toBe(true);

        // API reporting growth past order 1 (29) settles both
        const afterOrder2 = createOpenPosition({ size: 29 });
        mockParsePolymarketPositions.mockResolvedValue([afterOrder2]);
        expect(await readPositions(provider)).toEqual([afterOrder2]);
        expect(provider.isPositionsSettling(signer.address)).toBe(false);
      });

      it('stops settling after 60 seconds when the API never reports the fill', async () => {
        const provider = createProvider();
        const preview = await previewWithWarmVersionCache(
          provider,
          v1MarketEvent,
        );
        respondWithoutFills('');
        await provider.placeOrder({ signer, preview });

        jest.advanceTimersByTime(59_000);
        expect(provider.isPositionsSettling(signer.address)).toBe(true);

        jest.advanceTimersByTime(1_001);
        expect(provider.isPositionsSettling(signer.address)).toBe(false);
      });
    });

    it('shows an optimistic row and does not settle when the buy reports fill amounts', async () => {
      const provider = createProvider();
      jest
        .spyOn(provider, 'getMarketDetails')
        .mockRejectedValue(new Error('Gamma down'));
      const preview = await previewWithWarmVersionCache(
        provider,
        v1MarketEvent,
      );

      await provider.placeOrder({ signer, preview });

      expect(provider.isPositionsSettling(signer.address)).toBe(false);
      expect(await readPositions(provider)).toEqual([
        expect.objectContaining({
          outcomeTokenId: preview.outcomeTokenId,
          optimistic: true,
          size: 19,
        }),
      ]);
    });

    describe('cash out', () => {
      const sell = async (
        provider: PolymarketProvider,
        { positionId }: { positionId?: string } = {},
        orderSigner = signer,
      ) => {
        const preview = await previewWithWarmVersionCache(
          provider,
          v1MarketEvent,
        );
        return provider.placeOrder({
          signer: orderSigner,
          preview: { ...preview, side: Side.SELL, positionId },
        });
      };

      it('hides the sold position and settles after two consecutive complete unfiltered reads omit it', async () => {
        const provider = createProvider();
        const position = createOpenPosition();
        mockParsePolymarketPositions.mockResolvedValue([position]);

        await sell(provider, { positionId: position.id });

        expect(provider.isPositionsSettling(signer.address)).toBe(true);
        expect(await readPositions(provider)).toEqual([]);
        expect(provider.isPositionsSettling(signer.address)).toBe(true);

        mockParsePolymarketPositions.mockResolvedValue([]);
        await readPositions(provider, { marketId: position.marketId });
        await readPositions(provider, { claimable: true });
        expect(provider.isPositionsSettling(signer.address)).toBe(true);

        // First unfiltered read omitting the position keeps REMOVE active
        await readPositions(provider);
        expect(provider.isPositionsSettling(signer.address)).toBe(true);

        // Second consecutive unfiltered read releases REMOVE
        await readPositions(provider);
        expect(provider.isPositionsSettling(signer.address)).toBe(false);
      });

      it('resets the two-read release counter if a stale API read re-lists the sold position', async () => {
        const provider = createProvider();
        const position = createOpenPosition();
        mockParsePolymarketPositions.mockResolvedValue([position]);

        await sell(provider, { positionId: position.id });

        // Read 1 omits the sold position
        mockParsePolymarketPositions.mockResolvedValue([]);
        expect(await readPositions(provider)).toEqual([]);
        expect(provider.isPositionsSettling(signer.address)).toBe(true);

        // Read 2 lags and re-lists it -> still hidden, counter resets
        mockParsePolymarketPositions.mockResolvedValue([position]);
        expect(await readPositions(provider)).toEqual([]);
        expect(provider.isPositionsSettling(signer.address)).toBe(true);

        // Needs two fresh consecutive absent reads to release
        mockParsePolymarketPositions.mockResolvedValue([]);
        await readPositions(provider);
        expect(provider.isPositionsSettling(signer.address)).toBe(true);

        await readPositions(provider);
        expect(provider.isPositionsSettling(signer.address)).toBe(false);
      });

      it('does not release REMOVE when the positions walk stops at PREDICT_POSITIONS_MAX_PAGES', async () => {
        const provider = createProvider();
        const position = createOpenPosition();
        mockParsePolymarketPositions.mockResolvedValue([position]);

        await sell(provider, { positionId: position.id });

        // Every page returns a non-null next_cursor, hitting the 5-page cap
        global.fetch = jest.fn().mockResolvedValue({
          ok: true,
          json: jest.fn().mockResolvedValue({ data: [{}] }),
          text: jest.fn().mockResolvedValue(
            JSON.stringify({
              data: [],
              pagination: { next_cursor: 'more-pages' },
            }),
          ),
        });
        mockParsePolymarketPositions.mockResolvedValue([]);

        await readPositions(provider);
        await readPositions(provider);
        expect(provider.isPositionsSettling(signer.address)).toBe(true);

        // Once the walk completes without hitting the page cap, two reads clear it
        global.fetch = jest.fn().mockResolvedValue({
          ok: true,
          json: jest.fn().mockResolvedValue({ data: [{}] }),
          text: jest.fn().mockResolvedValue(emptyPositionsPage),
        });

        await readPositions(provider);
        expect(provider.isPositionsSettling(signer.address)).toBe(true);
        await readPositions(provider);
        expect(provider.isPositionsSettling(signer.address)).toBe(false);
      });

      it('keeps REMOVE active on a concurrent empty-fill buy until the sold position clears', async () => {
        const provider = createProvider();
        const position = createOpenPosition({ size: 10 });
        mockParsePolymarketPositions.mockResolvedValue([position]);

        await sell(provider, { positionId: position.id });
        expect(await readPositions(provider)).toEqual([]);

        // Concurrent empty-fill BUY on the same outcome while sell REMOVE is active
        const buyPreview = await previewWithWarmVersionCache(
          provider,
          v1MarketEvent,
        );
        respondWithoutFills('');
        await provider.placeOrder({ signer, preview: buyPreview });

        // Pre-sell position must stay hidden and settling must stay active
        expect(await readPositions(provider)).toEqual([]);
        expect(provider.isPositionsSettling(signer.address)).toBe(true);

        // Once the sold position drops from two unfiltered reads, settling
        // continues for the pending buy until the new buy shares appear
        mockParsePolymarketPositions.mockResolvedValue([]);
        await readPositions(provider);
        await readPositions(provider);
        expect(provider.isPositionsSettling(signer.address)).toBe(true);

        const newBuyPosition = createOpenPosition({ size: 5 });
        mockParsePolymarketPositions.mockResolvedValue([newBuyPosition]);
        expect(await readPositions(provider)).toEqual([newBuyPosition]);
        expect(provider.isPositionsSettling(signer.address)).toBe(false);
      });

      it('keeps timed-out REMOVE overlays read-only in isPositionsSettling until getPositions restores the row', async () => {
        const provider = createProvider();
        const position = createOpenPosition();
        mockParsePolymarketPositions.mockResolvedValue([position]);
        await sell(provider, { positionId: position.id });

        jest.advanceTimersByTime(60_001);

        expect(provider.isPositionsSettling(signer.address)).toBe(false);
        // A second read-only check still reports false without mutating the
        // map; getPositions cleans up the expired overlay and restores the row.
        expect(provider.isPositionsSettling(signer.address)).toBe(false);
        expect(await readPositions(provider)).toEqual([position]);
        expect(provider.isPositionsSettling(signer.address)).toBe(false);
      });

      it('shows the position again and stops settling after 60 seconds when the API keeps listing it', async () => {
        const provider = createProvider();
        const position = createOpenPosition();
        mockParsePolymarketPositions.mockResolvedValue([position]);
        await sell(provider, { positionId: position.id });

        jest.advanceTimersByTime(60_001);

        expect(await readPositions(provider)).toEqual([position]);
        expect(provider.isPositionsSettling(signer.address)).toBe(false);
      });

      it('settles a sell without a position id once the position shrinks', async () => {
        const provider = createProvider();
        const position = createOpenPosition({ size: 10 });
        mockParsePolymarketPositions.mockResolvedValue([position]);

        await sell(provider);

        expect(await readPositions(provider)).toEqual([position]);
        expect(provider.isPositionsSettling(signer.address)).toBe(true);

        mockParsePolymarketPositions.mockResolvedValue([
          createOpenPosition({ size: 4 }),
        ]);
        await readPositions(provider);

        expect(provider.isPositionsSettling(signer.address)).toBe(false);
      });

      it('does not settle a sell without a position id when there is no position', async () => {
        const provider = createProvider();

        await sell(provider);

        expect(provider.isPositionsSettling(signer.address)).toBe(false);
      });

      it('matches addresses regardless of casing', async () => {
        const checksummedSigner = {
          ...signer,
          address: '0xabCDeF0123456789AbcdEf0123456789aBCDEF01',
        };
        const lowercaseAddress = checksummedSigner.address.toLowerCase();
        const provider = createProvider();
        const position = createOpenPosition();
        mockParsePolymarketPositions.mockResolvedValue([position]);

        await sell(provider, { positionId: position.id }, checksummedSigner);

        expect(provider.isPositionsSettling(lowercaseAddress)).toBe(true);
        expect(
          await provider.getPositions({ address: lowercaseAddress }),
        ).toEqual([]);

        mockParsePolymarketPositions.mockResolvedValue([]);
        await provider.getPositions({ address: lowercaseAddress });
        expect(provider.isPositionsSettling(checksummedSigner.address)).toBe(
          true,
        );

        await provider.getPositions({ address: lowercaseAddress });
        expect(provider.isPositionsSettling(checksummedSigner.address)).toBe(
          false,
        );
      });
    });

    it('does not treat a confirmed claim as settling', () => {
      const provider = createProvider();

      provider.confirmClaim({ positions: [createClaimPosition()], signer });

      expect(provider.isPositionsSettling(signer.address)).toBe(false);
    });
  });
});

describe('PolymarketProvider.subscribeToOrderbook', () => {
  const mockBook = {
    market: 'market-1',
    asset_id: 'token1',
    hash: 'hash',
    timestamp: '2025-01-12T12:00:00Z',
    bids: [{ price: '0.45', size: '50' }],
    asks: [{ price: '0.55', size: '50' }],
    min_order_size: '1',
    tick_size: '0.01',
    neg_risk: false,
  };

  beforeEach(() => {
    mockWebSocketManagerInstance.subscribeToOrderbook.mockReset();
    mockWebSocketManagerInstance.seedOrderbookSnapshot.mockReset();
    mockGetOrderBook.mockReset();
  });

  it('returns the WebSocketManager unsubscribe function', () => {
    const wsUnsubscribe = jest.fn();
    mockWebSocketManagerInstance.subscribeToOrderbook.mockReturnValue(
      wsUnsubscribe,
    );
    mockGetOrderBook.mockResolvedValue(mockBook);

    const provider = createProvider();
    const callback = jest.fn();
    const unsubscribe = provider.subscribeToOrderbook('token1', callback);

    expect(
      mockWebSocketManagerInstance.subscribeToOrderbook,
    ).toHaveBeenCalledWith('token1', callback);
    expect(unsubscribe).toBe(wsUnsubscribe);
  });

  it('bootstraps with getOrderBook and seeds the WebSocketManager on success', async () => {
    mockWebSocketManagerInstance.subscribeToOrderbook.mockReturnValue(
      jest.fn(),
    );
    mockGetOrderBook.mockResolvedValue(mockBook);

    createProvider().subscribeToOrderbook('token1', jest.fn());

    expect(mockGetOrderBook).toHaveBeenCalledWith({ tokenId: 'token1' });

    // Flush the pending REST promise.
    await Promise.resolve();
    await Promise.resolve();

    expect(
      mockWebSocketManagerInstance.seedOrderbookSnapshot,
    ).toHaveBeenCalledWith('token1', mockBook);
  });

  it('does not seed when getOrderBook rejects, but still returns the WS unsubscribe', async () => {
    const wsUnsubscribe = jest.fn();
    mockWebSocketManagerInstance.subscribeToOrderbook.mockReturnValue(
      wsUnsubscribe,
    );
    mockGetOrderBook.mockRejectedValue(new Error('boom'));

    const unsubscribe = createProvider().subscribeToOrderbook(
      'token1',
      jest.fn(),
    );

    expect(unsubscribe).toBe(wsUnsubscribe);

    await Promise.resolve();
    await Promise.resolve();

    expect(
      mockWebSocketManagerInstance.seedOrderbookSnapshot,
    ).not.toHaveBeenCalled();
  });

  it('subscribes via WS before awaiting REST so a WS book event can populate the cache first', async () => {
    // Asserts the provider's race-safe ordering: the synchronous WS
    // subscription happens before the awaited REST bootstrap. Combined
    // with the WebSocketManager guard (`seedOrderbookSnapshot` no-ops when
    // the cache is already populated), this prevents a late REST snapshot
    // from stomping a newer WS-delivered book.
    const callOrder: string[] = [];
    mockWebSocketManagerInstance.subscribeToOrderbook.mockImplementation(() => {
      callOrder.push('ws.subscribe');
      return jest.fn();
    });
    mockGetOrderBook.mockImplementation(() => {
      callOrder.push('rest.start');
      return Promise.resolve(mockBook);
    });
    mockWebSocketManagerInstance.seedOrderbookSnapshot.mockImplementation(
      () => {
        callOrder.push('ws.seed');
      },
    );

    createProvider().subscribeToOrderbook('token1', jest.fn());

    expect(callOrder).toEqual(['ws.subscribe', 'rest.start']);

    await Promise.resolve();
    await Promise.resolve();

    expect(callOrder).toEqual(['ws.subscribe', 'rest.start', 'ws.seed']);
  });
});

describe('PolymarketProvider.subscribeToCryptoPrices', () => {
  const credentials = {
    apiKey: 'key',
    secret: 'secret',
    passphrase: 'pass',
  };

  beforeEach(() => {
    mockWebSocketManagerInstance.subscribeToCryptoPrices.mockReset();
    mockWebSocketManagerInstance.useCryptoFeed.mockReset();
    mockWebSocketManagerInstance.updateCryptoFeedCredentials.mockReset();
    mockWebSocketManagerInstance.subscribeToCryptoPrices.mockReturnValue(
      jest.fn(),
    );
    jest.mocked(createApiKey).mockReset();
  });

  it('authenticates PolyBolt with the selected account', async () => {
    jest.mocked(createApiKey).mockResolvedValue(credentials);
    const provider = createProvider(undefined, () => '0xabc');
    const callback = jest.fn();

    provider.subscribeToCryptoPrices(['btc/usd'], callback, {
      twapWindowSeconds: 30,
    });
    await flushPromises();

    expect(mockWebSocketManagerInstance.useCryptoFeed).toHaveBeenCalledWith({
      mode: 'polybolt',
      credentials,
    });
    expect(
      mockWebSocketManagerInstance.subscribeToCryptoPrices,
    ).toHaveBeenCalledWith(['btc/usd'], callback, { twapWindowSeconds: 30 });
  });

  it('forwards the price provider to the socket', async () => {
    jest.mocked(createApiKey).mockResolvedValue(credentials);
    const provider = createProvider(undefined, () => '0xabc');
    const callback = jest.fn();

    provider.subscribeToCryptoPrices(['btc/usd'], callback, {
      provider: 'binance',
    });
    await flushPromises();

    expect(
      mockWebSocketManagerInstance.subscribeToCryptoPrices,
    ).toHaveBeenCalledWith(['btc/usd'], callback, { provider: 'binance' });
  });

  it('leaves the socket closed when the API key request fails', async () => {
    jest.mocked(createApiKey).mockRejectedValue(new Error('sign failed'));
    const provider = createProvider(undefined, () => '0xabc');

    provider.subscribeToCryptoPrices(['btc/usd'], jest.fn());
    await flushPromises();

    expect(
      mockWebSocketManagerInstance.subscribeToCryptoPrices,
    ).not.toHaveBeenCalled();
    expect(mockWebSocketManagerInstance.useCryptoFeed).not.toHaveBeenCalled();
  });

  it('leaves the socket closed when no account is selected', () => {
    const provider = createProvider();

    provider.subscribeToCryptoPrices(['btc/usd'], jest.fn());

    expect(
      mockWebSocketManagerInstance.subscribeToCryptoPrices,
    ).not.toHaveBeenCalled();
  });

  it('shares one API key derivation across concurrent subscriptions', async () => {
    let resolveApiKey: (value: typeof credentials) => void = () => undefined;
    jest.mocked(createApiKey).mockReturnValue(
      new Promise((resolve) => {
        resolveApiKey = resolve;
      }),
    );
    const provider = createProvider(undefined, () => '0xabc');

    provider.subscribeToCryptoPrices(['btc/usd'], jest.fn());
    provider.subscribeToCryptoPrices(['eth/usd'], jest.fn());
    provider.subscribeToCryptoPrices(['sol/usd'], jest.fn());
    resolveApiKey(credentials);
    await flushPromises();

    expect(createApiKey).toHaveBeenCalledTimes(1);
    expect(
      mockWebSocketManagerInstance.subscribeToCryptoPrices,
    ).toHaveBeenCalledTimes(3);
  });

  it('retries the API key derivation after a failed one', async () => {
    jest
      .mocked(createApiKey)
      .mockRejectedValueOnce(new Error('sign failed'))
      .mockResolvedValueOnce(credentials);
    const provider = createProvider(undefined, () => '0xabc');

    provider.subscribeToCryptoPrices(['btc/usd'], jest.fn());
    provider.subscribeToCryptoPrices(['eth/usd'], jest.fn());
    await flushPromises();

    expect(createApiKey).toHaveBeenCalledTimes(1);
    expect(
      mockWebSocketManagerInstance.subscribeToCryptoPrices,
    ).not.toHaveBeenCalled();

    provider.subscribeToCryptoPrices(['btc/usd'], jest.fn());
    await flushPromises();

    expect(createApiKey).toHaveBeenCalledTimes(2);
    expect(
      mockWebSocketManagerInstance.subscribeToCryptoPrices,
    ).toHaveBeenCalledTimes(1);
  });

  describe('Chainlink API key', () => {
    const fakeKey = 'fake-chainlink-key-for-tests';

    it('adds the key from remote flags to the PolyBolt credentials', async () => {
      jest.mocked(createApiKey).mockResolvedValue(credentials);
      const provider = createProvider(
        { chainlinkApiKey: fakeKey },
        () => '0xabc',
      );

      provider.subscribeToCryptoPrices(['btc/usd'], jest.fn());
      await flushPromises();

      expect(mockWebSocketManagerInstance.useCryptoFeed).toHaveBeenCalledWith({
        mode: 'polybolt',
        credentials: { ...credentials, chainlinkApiKey: fakeKey },
      });
    });

    it('sends no key field when the flags carry no key', async () => {
      jest.mocked(createApiKey).mockResolvedValue(credentials);
      const provider = createProvider(undefined, () => '0xabc');

      provider.subscribeToCryptoPrices(['btc/usd'], jest.fn());
      await flushPromises();

      const [[feed]] = mockWebSocketManagerInstance.useCryptoFeed.mock.calls;
      expect(feed.credentials).not.toHaveProperty('chainlinkApiKey');
    });

    it('hands a key that arrives after the feed started to the socket', async () => {
      jest.mocked(createApiKey).mockResolvedValue(credentials);
      const featureFlags: Partial<PredictFeatureFlags> = {};
      const provider = createProvider(featureFlags, () => '0xabc');
      provider.subscribeToCryptoPrices(['btc/usd'], jest.fn());
      await flushPromises();

      featureFlags.chainlinkApiKey = fakeKey;
      provider.refreshCryptoPriceFeedCredentials();

      expect(
        mockWebSocketManagerInstance.updateCryptoFeedCredentials,
      ).toHaveBeenCalledWith({ ...credentials, chainlinkApiKey: fakeKey });
    });

    it('does nothing on refresh before the feed has credentials', () => {
      const provider = createProvider({ chainlinkApiKey: fakeKey });

      provider.refreshCryptoPriceFeedCredentials();

      expect(
        mockWebSocketManagerInstance.updateCryptoFeedCredentials,
      ).not.toHaveBeenCalled();
    });
  });
});
