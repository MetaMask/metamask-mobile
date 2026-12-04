import { query } from '@metamask/controller-utils';
import EthQuery from '@metamask/eth-query';
import { SignTypedDataVersion } from '@metamask/keyring-controller';
import { Interface } from 'ethers/lib/utils';
import { captureMessage } from '@sentry/react-native';
// eslint-disable-next-line import-x/no-nodejs-modules
import { webcrypto } from 'crypto';
import Engine from '../../../../../core/Engine';
import Logger from '../../../../../util/Logger';
import {
  PredictPositionStatus,
  Side,
  type OrderPreview,
  type PredictMarket,
  type PredictOutcome,
  type PredictSportsLeague,
} from '../../types';
import type { PredictFeeCollection } from '../../types/flags';
import { PREDICT_ERROR_CODES } from '../../constants/errors';
import { PREDICT_WIMBLEDON_DEFAULT_QUERY_PARAMS } from '../../constants/flags';
import { PolymarketEdgeBlockedError } from './edgeBlock';
import {
  DEFAULT_CLOB_BASE_URL,
  MATIC_CONTRACTS_V2,
  POLYGON_MAINNET_CHAIN_ID,
  POLYMARKET_PROVIDER_ID,
} from './constants';
import {
  buildMarketListQueryParams,
  buildPolyHmacSignature,
  calculateConservativeBuyMarketFee,
  calculateConservativeSellMarketFee,
  calculateFees,
  clearClobMarketInfoCache,
  clearClobMarketInfoSessionState,
  clearMarketTagSlugsCache,
  createApiKey,
  deriveApiKey,
  encodeRouterRedeem,
  fetchChildEventsFromGammaApi,
  fetchEventsFromPolymarketApi,
  fetchMarketsFromPolymarketApi,
  fetchRelatedTagsFromPolymarketApi,
  mapPolymarketActivityV2,
  mapPolymarketPositionsV2,
  normalizeRelatedTagsToFilterOptions,
  getAllowance,
  getClobMarketInfo,
  getClobMarketInfoSafe,
  getContractConfig,
  getIsApprovedForAll,
  getOrderBook,
  getPredictPositionStatus,
  isPartialPayoutCandidate,
  getRawBalance,
  getTickSizeRoundConfig,
  parseCryptoPriceProvider,
  parsePolymarketEvents,
  parsePolymarketMarket,
  parsePolymarketActivity,
  parsePolymarketPositions,
  previewMaxBuyOrder,
  previewOrder,
  searchEventsFromPolymarketApi,
  toBytes31ConditionId,
} from './utils';
import type {
  PolymarketApiActivity,
  PolymarketApiEvent,
  PolymarketApiMarket,
  PolymarketApiTeam,
  PolymarketActivityV2,
  PolymarketPosition,
  PolymarketPositionV2,
} from './types';

const mockSignTypedMessage = jest.fn();

const createPolymarketApiMarket = (): PolymarketApiMarket => ({
  conditionId: 'condition',
  question: 'Bitcoin Up or Down',
  description: 'Description',
  icon: '',
  image: '',
  groupItemTitle: '',
  status: 'open',
  volumeNum: 0,
  liquidity: 0,
  negRisk: false,
  clobTokenIds: '[]',
  outcomes: '[]',
  outcomePrices: '[]',
  closed: false,
  active: true,
  resolvedBy: '',
  orderPriceMinTickSize: 0.01,
  umaResolutionStatus: '',
});

jest.mock('@metamask/controller-utils', () => ({
  ...jest.requireActual('@metamask/controller-utils'),
  query: jest.fn(),
}));

jest.mock('@metamask/eth-query', () =>
  jest.fn().mockImplementation(() => ({})),
);

jest.mock('../../../../../core/Engine', () => ({
  context: {
    KeyringController: {
      signTypedMessage: (...args: unknown[]) => mockSignTypedMessage(...args),
    },
    NetworkController: {
      findNetworkClientIdByChainId: jest.fn(),
      getNetworkClientById: jest.fn(),
    },
  },
}));

jest.mock('../../../../../util/Logger', () => ({
  __esModule: true,
  default: {
    error: jest.fn(),
  },
}));

const mockFetch = jest.fn();
global.fetch = mockFetch;
const mockQuery = jest.mocked(query);
const mockLoggerError = jest.mocked(Logger.error);
const mockEthQuery = jest.mocked(EthQuery);
const mockFindNetworkClientIdByChainId = jest.mocked(
  Engine.context.NetworkController.findNetworkClientIdByChainId,
);
const mockGetNetworkClientById = jest.mocked(
  Engine.context.NetworkController.getNetworkClientById,
);

const apiKeyCreds = {
  apiKey: 'api-key',
  secret: 'secret',
  passphrase: 'passphrase',
};

const orderBook = {
  market: 'market-1',
  asset_id: 'token-1',
  hash: 'hash',
  timestamp: new Date('2026-01-01T00:00:00.000Z').toISOString(),
  asks: [{ price: '0.50', size: '100' }],
  bids: [{ price: '0.49', size: '100' }],
  min_order_size: '1',
  tick_size: '0.01',
  neg_risk: false,
};

const buyPreview: OrderPreview = {
  marketId: 'market-1',
  outcomeId: 'condition-1',
  outcomeTokenId: 'token-1',
  timestamp: 1,
  side: Side.BUY,
  sharePrice: 0.5,
  maxAmountSpent: 10,
  minAmountReceived: 20,
  slippage: 0.1,
  tickSize: 0.01,
  minOrderSize: 1,
  negRisk: false,
  feeRateBps: '0',
};

describe('polymarket utils', () => {
  describe('buildPolyHmacSignature', () => {
    const originalSubtle = global.crypto.subtle;

    beforeAll(() => {
      Object.defineProperty(global.crypto, 'subtle', {
        value: webcrypto.subtle,
        configurable: true,
      });
    });

    afterAll(() => {
      Object.defineProperty(global.crypto, 'subtle', {
        value: originalSubtle,
        configurable: true,
      });
    });

    it('creates a base64 HMAC-SHA256 signature of the request', async () => {
      const result = await buildPolyHmacSignature(
        'c2VjcmV0',
        1_700_000_000,
        'GET',
        '/orders',
      );

      expect(result).toBe('5pq6uRxdFFvJzbzIJRObr9401649NDsVtb6H2TgxZRY=');
    });

    it('signs the body and returns URL-safe base64 with padding', async () => {
      const result = await buildPolyHmacSignature(
        'c2VjcmV0',
        1_700_000_000,
        'POST',
        '/order',
        '{"order":2}',
      );

      expect(result).toBe('pRzrxeC2oeF_Dk2ipne3W7ErhC-B2Xee-DusSbPAkUE=');
    });

    it('rejects an empty secret', async () => {
      await expect(
        buildPolyHmacSignature('', 1_700_000_000, 'GET', '/orders'),
      ).rejects.toThrow(
        'Unsafe key length: Key must not be zero bytes for HMAC-SHA-256.',
      );
    });
  });

  describe('getPredictPositionStatus', () => {
    it.each([
      {
        claimable: false,
        cashPnl: 10,
        currentValue: 20,
        curPrice: 0.6,
        expectedStatus: PredictPositionStatus.OPEN,
      },
      {
        claimable: false,
        cashPnl: -10,
        currentValue: 0,
        curPrice: 0,
        expectedStatus: PredictPositionStatus.OPEN,
      },
      // Settled winner.
      {
        claimable: true,
        cashPnl: 10,
        currentValue: 20,
        curPrice: 1,
        expectedStatus: PredictPositionStatus.WON,
      },
      // Winner whose price has not settled yet is already in profit.
      {
        claimable: true,
        cashPnl: 2699.75,
        currentValue: 2999.75,
        curPrice: 0.9995,
        expectedStatus: PredictPositionStatus.WON,
      },
      // 50/50 push bought at 50c: pays back exactly what it cost.
      {
        claimable: true,
        cashPnl: 0,
        currentValue: 10,
        curPrice: 0.5,
        expectedStatus: PredictPositionStatus.REDEEMABLE,
      },
      // 50/50 push bought above 50c (PRED-959): pays back less than it cost,
      // still claimable. Values from a real settled Polymarket position.
      {
        claimable: true,
        cashPnl: -134.4055,
        currentValue: 2259.5,
        curPrice: 0.5,
        expectedStatus: PredictPositionStatus.REDEEMABLE,
      },
      // Winner dragged below break-even by fees still redeems for 1/share.
      {
        claimable: true,
        cashPnl: -0.5,
        currentValue: 100,
        curPrice: 1,
        expectedStatus: PredictPositionStatus.REDEEMABLE,
      },
      // Settled loser.
      {
        claimable: true,
        cashPnl: -10,
        currentValue: 0,
        curPrice: 0,
        expectedStatus: PredictPositionStatus.LOST,
      },
      // Loser flagged redeemable before its price settled: still carries its
      // last traded price, so currentValue is positive. Must not be claimable.
      // Values from real Polymarket positions observed mid-settlement.
      {
        claimable: true,
        cashPnl: -304.1314,
        currentValue: 1.5283,
        curPrice: 0.0005,
        expectedStatus: PredictPositionStatus.LOST,
      },
      {
        claimable: true,
        cashPnl: -9.9019,
        currentValue: 0.098,
        curPrice: 0.005,
        expectedStatus: PredictPositionStatus.LOST,
      },
      // Below break-even at a mid price with no lost-cohort check: not proven
      // redeemable.
      {
        claimable: true,
        cashPnl: -2,
        currentValue: 53,
        curPrice: 0.53,
        expectedStatus: PredictPositionStatus.LOST,
      },
      // Same mid price listed in the REDEEMABLE_LOST cohort: a loser.
      {
        claimable: true,
        cashPnl: -2,
        currentValue: 53,
        curPrice: 0.53,
        settledLoss: true,
        expectedStatus: PredictPositionStatus.LOST,
      },
      // LFMP partial payout below cost (PRED-1658): settled at 0.64, bought
      // higher, confirmed outside the REDEEMABLE_LOST cohort.
      {
        claimable: true,
        cashPnl: -2.4,
        currentValue: 6.4,
        curPrice: 0.64,
        settledLoss: false,
        expectedStatus: PredictPositionStatus.REDEEMABLE,
      },
      // LFMP partial payout bought at exactly the settle price.
      {
        claimable: true,
        cashPnl: 0,
        currentValue: 6.4,
        curPrice: 0.64,
        settledLoss: false,
        expectedStatus: PredictPositionStatus.REDEEMABLE,
      },
      // Small LFMP partial payout for an underdog side.
      {
        claimable: true,
        cashPnl: -0.8,
        currentValue: 0.2,
        curPrice: 0.02,
        settledLoss: false,
        expectedStatus: PredictPositionStatus.REDEEMABLE,
      },
      // Profitable LFMP settle: P&L decides, whatever the price.
      {
        claimable: true,
        cashPnl: 1.4,
        currentValue: 6.4,
        curPrice: 0.64,
        expectedStatus: PredictPositionStatus.WON,
      },
      // Sub-cent LFMP settle with enough shares to pay at least one cent.
      {
        claimable: true,
        cashPnl: -9.9019,
        currentValue: 0.098,
        curPrice: 0.005,
        settledLoss: false,
        expectedStatus: PredictPositionStatus.REDEEMABLE,
      },
      // Same stale sub-cent price on a loser the lost cohort lists.
      {
        claimable: true,
        cashPnl: -9.9019,
        currentValue: 0.098,
        curPrice: 0.005,
        settledLoss: true,
        expectedStatus: PredictPositionStatus.LOST,
      },
      // Payout value gate at one cent, the Claim button's precision.
      {
        claimable: true,
        cashPnl: -0.99,
        currentValue: 0.01,
        curPrice: 0.01,
        settledLoss: false,
        expectedStatus: PredictPositionStatus.REDEEMABLE,
      },
      {
        claimable: true,
        cashPnl: -0.9801,
        currentValue: 0.0099,
        curPrice: 0.0099,
        settledLoss: false,
        expectedStatus: PredictPositionStatus.LOST,
      },
      // 0.1-share dust at a one-cent settle would render Claim $0.00.
      {
        claimable: true,
        cashPnl: -0.049,
        currentValue: 0.001,
        curPrice: 0.01,
        settledLoss: false,
        expectedStatus: PredictPositionStatus.LOST,
      },
      // Nothing to redeem even though P&L rounds to zero.
      {
        claimable: true,
        cashPnl: 0,
        currentValue: 0,
        curPrice: 0,
        expectedStatus: PredictPositionStatus.LOST,
      },
      {
        claimable: true,
        cashPnl: -10,
        currentValue: 0,
        curPrice: 0,
        settledLoss: false,
        expectedStatus: PredictPositionStatus.LOST,
      },
    ])(
      'returns $expectedStatus when claimable is $claimable, cashPnl is $cashPnl, currentValue is $currentValue, curPrice is $curPrice and settledLoss is $settledLoss',
      ({
        claimable,
        cashPnl,
        currentValue,
        curPrice,
        settledLoss,
        expectedStatus,
      }: {
        claimable: boolean;
        cashPnl: number;
        currentValue: number;
        curPrice: number;
        settledLoss?: boolean;
        expectedStatus: PredictPositionStatus;
      }) => {
        expect(
          getPredictPositionStatus({
            claimable,
            cashPnl,
            currentValue,
            curPrice,
            settledLoss,
          }),
        ).toBe(expectedStatus);
      },
    );
  });

  describe('isPartialPayoutCandidate', () => {
    it.each([
      { curPrice: 0.64, cashPnl: -2.4, currentValue: 6.4, expected: true },
      { curPrice: 0.02, cashPnl: -0.8, currentValue: 0.2, expected: true },
      { curPrice: 0.5, cashPnl: -1, currentValue: 5, expected: false },
      { curPrice: 1, cashPnl: -0.5, currentValue: 10, expected: false },
      { curPrice: 0.005, cashPnl: -9.9, currentValue: 0.098, expected: true },
      { curPrice: 0.01, cashPnl: -0.99, currentValue: 0.01, expected: true },
      { curPrice: 0.01, cashPnl: -0.98, currentValue: 0.0099, expected: false },
      { curPrice: 0.01, cashPnl: -0.049, currentValue: 0.001, expected: false },
      { curPrice: 0.64, cashPnl: 1, currentValue: 6.4, expected: false },
      { curPrice: 0.64, cashPnl: -10, currentValue: 0, expected: false },
    ])(
      'returns $expected for curPrice $curPrice, cashPnl $cashPnl and currentValue $currentValue',
      ({ curPrice, cashPnl, currentValue, expected }) => {
        expect(
          isPartialPayoutCandidate({
            claimable: true,
            cashPnl,
            currentValue,
            curPrice,
          }),
        ).toBe(expected);
      },
    );

    it('returns false for a position that is not claimable', () => {
      expect(
        isPartialPayoutCandidate({
          claimable: false,
          cashPnl: -2.4,
          currentValue: 6.4,
          curPrice: 0.64,
        }),
      ).toBe(false);
    });
  });

  describe('parsePolymarketPositions', () => {
    // Shape and values of a real settled 50/50 push bought above 50c.
    const createRedeemablePosition = (
      overrides: Partial<PolymarketPosition>,
    ): PolymarketPosition => ({
      conditionId: 'condition',
      eventId: 'event',
      icon: '',
      title: 'Nippon Ham Fighters vs. Fukuoka SoftBank Hawks',
      slug: 'slug',
      size: 4519,
      outcome: 'Fukuoka SoftBank Hawks',
      outcomeIndex: 1,
      cashPnl: -134.4055,
      curPrice: 0.5,
      currentValue: 2259.5,
      percentPnl: -5.6,
      initialValue: 2393.9055,
      avgPrice: 0.5297,
      redeemable: true,
      negativeRisk: false,
      endDate: '2026-09-01',
      asset: 'asset',
      realizedPnl: 0,
      ...overrides,
    });

    it('marks a settled push bought above 50c as redeemable', async () => {
      const [position] = await parsePolymarketPositions({
        positions: [createRedeemablePosition({})],
      });

      expect(position.status).toBe(PredictPositionStatus.REDEEMABLE);
      expect(position.claimable).toBe(true);
      expect(position.currentValue).toBe(2259.5);
    });

    it('does not mark a loser redeemable while its price is still settling', async () => {
      const [position] = await parsePolymarketPositions({
        positions: [
          createRedeemablePosition({
            title: 'Bitcoin Up or Down - September 2, 1:55PM-2:00PM ET',
            outcome: 'Down',
            size: 19.6078,
            cashPnl: -9.9019,
            curPrice: 0.005,
            currentValue: 0.098,
            initialValue: 9.9999,
            avgPrice: 0.5099,
          }),
        ],
      });

      expect(position.status).toBe(PredictPositionStatus.LOST);
      expect(position.claimable).toBe(true);
    });

    it('marks an LFMP partial payout outside the lost cohort as redeemable', async () => {
      const [position] = await parsePolymarketPositions({
        positions: [
          createRedeemablePosition({
            size: 10,
            cashPnl: -2.4,
            curPrice: 0.64,
            currentValue: 6.4,
            initialValue: 8.8,
            avgPrice: 0.88,
            settledLoss: false,
          }),
        ],
      });

      expect(position.status).toBe(PredictPositionStatus.REDEEMABLE);
      expect(position.currentValue).toBe(6.4);
    });

    it('marks a position in the lost cohort as lost', async () => {
      const [position] = await parsePolymarketPositions({
        positions: [
          createRedeemablePosition({
            size: 10,
            cashPnl: -2.4,
            curPrice: 0.64,
            currentValue: 6.4,
            initialValue: 8.8,
            avgPrice: 0.88,
            settledLoss: true,
          }),
        ],
      });

      expect(position.status).toBe(PredictPositionStatus.LOST);
    });
  });

  beforeEach(() => {
    jest.clearAllMocks();
    clearClobMarketInfoSessionState();
    clearMarketTagSlugsCache();
    mockSignTypedMessage.mockResolvedValue('0xsig');
    mockFindNetworkClientIdByChainId.mockReturnValue('test-network-client-id');
    mockGetNetworkClientById.mockReturnValue({
      provider: {},
    } as ReturnType<
      typeof Engine.context.NetworkController.getNetworkClientById
    >);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  const createRawActivity = (
    overrides: Partial<PolymarketApiActivity> = {},
  ): PolymarketApiActivity => ({
    type: 'TRADE',
    side: 'BUY',
    price: 0.5,
    usdcSize: 10,
    timestamp: 100,
    transactionHash: '0xtransaction',
    conditionId: 'condition-1',
    outcomeIndex: 0,
    title: 'Market',
    outcome: 'Yes',
    icon: 'icon.png',
    ...overrides,
  });

  const createNbaTeam = (
    abbreviation: string,
    overrides: Partial<PolymarketApiTeam> = {},
  ): PolymarketApiTeam => ({
    id: `team-${abbreviation}`,
    name: abbreviation.toUpperCase(),
    logo: `${abbreviation}.png`,
    abbreviation,
    color: 'red',
    alias: abbreviation.toUpperCase(),
    league: 'nba',
    ...overrides,
  });

  const nbaTeamsByAbbreviation: Record<string, PolymarketApiTeam> = {
    bos: createNbaTeam('bos'),
    nyk: createNbaTeam('nyk', { color: 'blue' }),
  };

  const nflTeamsByAbbreviation: Record<string, PolymarketApiTeam> = {
    ne: createNbaTeam('ne', {
      name: 'New England Patriots',
      alias: 'Patriots',
      league: 'nfl',
    }),
    den: createNbaTeam('den', {
      name: 'Denver Broncos',
      alias: 'Broncos',
      league: 'nfl',
      color: 'blue',
    }),
  };

  const createSportsMarket = ({
    id,
    sportsMarketType,
    volume = 100,
    overrides = {},
  }: {
    id: string;
    sportsMarketType?: string;
    volume?: number;
    overrides?: Partial<PolymarketApiEvent['markets'][number]>;
  }): PolymarketApiEvent['markets'][number] =>
    ({
      conditionId: id,
      question: `${id} question`,
      description: `${id} description`,
      icon: 'icon.png',
      image: 'image.png',
      groupItemTitle: id,
      sportsMarketType,
      status: 'open',
      volumeNum: volume,
      liquidity: 100,
      negRisk: false,
      clobTokenIds: `["${id}-yes","${id}-no"]`,
      outcomes: '["Yes","No"]',
      outcomePrices: '["0.5","0.5"]',
      closed: false,
      active: true,
      acceptingOrders: true,
      resolvedBy: '',
      orderPriceMinTickSize: 0.01,
      umaResolutionStatus: '',
      ...overrides,
    }) as PolymarketApiEvent['markets'][number];

  const createNbaGameEvent = (
    markets: PolymarketApiEvent['markets'],
  ): PolymarketApiEvent => ({
    id: 'nba-game-event',
    slug: 'nba-bos-nyk-2026-06-12',
    title: 'Boston Celtics vs New York Knicks',
    description: 'NBA game',
    icon: 'icon.png',
    closed: false,
    active: true,
    series: [
      {
        id: 'nba-series',
        slug: 'nba',
        title: 'NBA',
        recurrence: 'daily',
      },
    ],
    markets,
    tags: [
      { id: 'games', label: 'Games', slug: 'games' },
      { id: 'nba', label: 'NBA', slug: 'nba' },
    ],
    teams: Object.values(nbaTeamsByAbbreviation),
    liquidity: 100,
    volume: 100,
    gameId: 'nba-game-1',
    startTime: '2026-06-12T20:00:00.000Z',
    live: false,
    ended: false,
  });

  const createNflGameEvent = (
    markets: PolymarketApiEvent['markets'],
  ): PolymarketApiEvent => ({
    ...createNbaGameEvent(markets),
    id: 'nfl-game-event',
    slug: 'nfl-ne-den-2026-09-10',
    title: 'New England Patriots vs Denver Broncos',
    series: [
      {
        id: 'nfl-series',
        slug: 'nfl-2026',
        title: 'NFL 2026',
        recurrence: 'daily',
      },
    ],
    tags: [
      { id: 'games', label: 'Games', slug: 'games' },
      { id: 'nfl', label: 'NFL', slug: 'nfl' },
    ],
    teams: Object.values(nflTeamsByAbbreviation),
    gameId: 'nfl-game-1',
  });

  const createEsportsTeam = (
    abbreviation: string,
    name: string,
    league: string,
  ): PolymarketApiTeam => ({
    id: `team-${abbreviation}`,
    name,
    logo: `${abbreviation}.png`,
    abbreviation,
    color: 'red',
    alias: name,
    league,
  });

  const createEsportsGameEvent = ({
    league,
    slug,
    tagSlug,
    seriesSlug,
    teams,
    markets,
  }: {
    league: PredictSportsLeague;
    slug: string;
    tagSlug: string;
    seriesSlug: string;
    teams: [PolymarketApiTeam, PolymarketApiTeam];
    markets: PolymarketApiEvent['markets'];
  }): PolymarketApiEvent => ({
    id: `${league}-game-event`,
    slug,
    title: `${teams[0].name} vs ${teams[1].name}`,
    description: `${league} game`,
    icon: 'icon.png',
    closed: false,
    active: true,
    series: [
      {
        id: `${league}-series`,
        slug: seriesSlug,
        title: seriesSlug,
        recurrence: 'daily',
      },
    ],
    markets,
    tags: [
      { id: 'games', label: 'Games', slug: 'games' },
      { id: league, label: league, slug: tagSlug },
    ],
    teams,
    liquidity: 100,
    volume: 100,
    gameId: `${league}-game-1`,
    startTime: '2026-07-28T20:00:00.000Z',
    live: false,
    ended: false,
    score: '000-000|0-0|Bo3',
    period: '0/3',
  });

  const createEsportsMarket = ({
    id,
    sportsMarketType,
    question,
    line,
  }: {
    id: string;
    sportsMarketType: string;
    question: string;
    line?: number;
  }): PolymarketApiEvent['markets'][number] =>
    createSportsMarket({
      id,
      sportsMarketType,
      overrides: {
        question,
        groupItemTitle: question,
        ...(line !== undefined && { line }),
      },
    });

  const getGroupedOutcomeIds = (market: PredictMarket): string[] =>
    market.outcomeGroups?.flatMap((group) => [
      ...group.outcomes.map((outcome) => outcome.id),
      ...(group.subgroups?.flatMap((subgroup) =>
        subgroup.outcomes.map((outcome) => outcome.id),
      ) ?? []),
    ]) ?? [];

  it('parses activity with deterministic ids when transaction hash is missing', () => {
    const rawActivity = createRawActivity({
      transactionHash: undefined as unknown as string,
    });

    const firstParse = parsePolymarketActivity([rawActivity]);
    const secondParse = parsePolymarketActivity([rawActivity]);

    expect(firstParse[0].id).toBe(secondParse[0].id);
  });

  it('parses same-transaction activity rows with distinct ids', () => {
    const parsedActivity = parsePolymarketActivity([
      createRawActivity({ conditionId: 'condition-1', outcomeIndex: 0 }),
      createRawActivity({ conditionId: 'condition-2', outcomeIndex: 1 }),
    ]);

    expect(parsedActivity[0].id).not.toBe(parsedActivity[1].id);
  });

  it('preserves trade size from activity rows', () => {
    const rawActivity = createRawActivity({
      price: 0.18,
      size: 11.11111,
      usdcSize: 2.129179,
    });

    const [parsedActivity] = parsePolymarketActivity([rawActivity]);

    expect(parsedActivity.entry).toMatchObject({
      type: 'buy',
      amount: 2.129179,
      price: 0.18,
      size: 11.11111,
    });
  });

  it('preserves market slugs from activity rows when present', () => {
    const [activity] = parsePolymarketActivity([
      createRawActivity({
        slug: 'will-it-rain-tomorrow',
        eventSlug: 'weather-markets',
      }),
    ]);

    expect(activity.slug).toBe('will-it-rain-tomorrow');
    expect(activity.eventSlug).toBe('weather-markets');
  });

  it('preserves P&L fields from activity rows when present', () => {
    const [activity] = parsePolymarketActivity([
      createRawActivity({
        netPnlUsd: -2.5,
        totalNetPnlUsd: 12.5,
      }),
    ]);

    expect(activity.netPnlUsd).toBe(-2.5);
    expect(activity.totalNetPnlUsd).toBe(12.5);
  });

  it.each([
    ['null', null],
    ['undefined', undefined],
    ['zero', 0],
    ['empty string', ''],
  ])('omits %s trade size instead of coercing it to zero', (_label, size) => {
    const [activity] = parsePolymarketActivity([
      createRawActivity({
        size: size as PolymarketApiActivity['size'],
        usdcSize: 2.129179,
        price: 0.18,
      }),
    ]);

    expect(activity.entry).toMatchObject({
      type: 'buy',
      amount: 2.129179,
      price: 0.18,
    });
    expect(activity.entry).not.toHaveProperty('size');
  });

  it('builds outcome groups only from supported and enabled sports market types', () => {
    const event = createNbaGameEvent([
      createSportsMarket({ id: 'moneyline', sportsMarketType: 'moneyline' }),
      createSportsMarket({ id: 'spreads', sportsMarketType: 'spreads' }),
      createSportsMarket({ id: 'totals', sportsMarketType: 'totals' }),
      createSportsMarket({ id: 'points', sportsMarketType: 'points' }),
      createSportsMarket({
        id: 'halftime-result',
        sportsMarketType: 'soccer_halftime_result',
      }),
      createSportsMarket({
        id: 'second-half-result',
        sportsMarketType: 'soccer_second_half_result',
      }),
    ]);

    const [market] = parsePolymarketEvents([event], {
      category: 'hot',
      teamLookup: (_league, abbreviation) =>
        nbaTeamsByAbbreviation[abbreviation],
      extendedSportsMarketsLeagues: ['nba'],
      enabledSportsMarketTypes: [
        'moneyline',
        'spreads',
        'totals',
        'points',
        'soccer_halftime_result',
        'soccer_second_half_result',
      ],
    });

    expect(market.outcomes).toHaveLength(6);
    expect(market.outcomes.map((outcome) => outcome.sportsMarketType)).toEqual(
      expect.arrayContaining([
        'moneyline',
        'spreads',
        'totals',
        'points',
        'soccer_halftime_result',
        'soccer_second_half_result',
      ]),
    );
    expect(market.outcomeGroups).toEqual([
      expect.objectContaining({
        key: 'game_lines',
        outcomes: [],
        subgroups: [
          expect.objectContaining({ key: 'moneyline' }),
          expect.objectContaining({ key: 'spreads' }),
          expect.objectContaining({ key: 'totals' }),
        ],
      }),
      expect.objectContaining({
        key: 'halves',
        outcomes: [],
        subgroups: [
          expect.objectContaining({ key: 'soccer_halftime_result' }),
          expect.objectContaining({ key: 'soccer_second_half_result' }),
        ],
      }),
    ]);
  });

  it('groups CFB first-half moneyline outcomes separately from game lines', () => {
    const teamsByAbbreviation: Record<string, PolymarketApiTeam> = {
      mia: createNbaTeam('mia', { league: 'cfb' }),
      ind: createNbaTeam('ind', { league: 'cfb', color: 'blue' }),
    };
    const event: PolymarketApiEvent = {
      ...createNbaGameEvent([
        createSportsMarket({ id: 'moneyline', sportsMarketType: 'moneyline' }),
        createSportsMarket({ id: 'spreads', sportsMarketType: 'spreads' }),
        createSportsMarket({ id: 'totals', sportsMarketType: 'totals' }),
        createSportsMarket({
          id: 'first-half-moneyline',
          sportsMarketType: 'first_half_moneyline',
        }),
      ]),
      id: 'cfb-game-event',
      slug: 'cfb-mia-ind-2026-01-19',
      title: 'Miami vs. Indiana',
      series: [
        {
          id: 'cfb-series',
          slug: 'cfb-2025',
          title: 'CFB 2025',
          recurrence: 'daily',
        },
      ],
      tags: [
        { id: 'games', label: 'Games', slug: 'games' },
        { id: 'cfb', label: 'CFB', slug: 'cfb' },
      ],
      teams: Object.values(teamsByAbbreviation),
      gameId: 'cfb-game-1',
    };

    const [market] = parsePolymarketEvents([event], {
      category: 'sports',
      teamLookup: (_league, abbreviation) => teamsByAbbreviation[abbreviation],
      extendedSportsMarketsLeagues: ['cfb'],
      enabledSportsMarketTypes: [
        'moneyline',
        'spreads',
        'totals',
        'first_half_moneyline',
      ],
    });

    expect(market.game?.league).toBe('cfb');
    expect(market.outcomeGroups?.map((group) => group.key)).toEqual([
      'game_lines',
      'first_half',
    ]);
    expect(market.outcomeGroups?.[1].outcomes).toEqual([
      expect.objectContaining({ sportsMarketType: 'first_half_moneyline' }),
    ]);
  });

  it('parses NFL game lines, team totals, and player props into groups', () => {
    const markets = [
      createSportsMarket({
        id: 'moneyline',
        sportsMarketType: 'moneyline',
        overrides: {
          groupItemTitle: 'Patriots',
          outcomes: '["Patriots","Broncos"]',
        },
      }),
      createSportsMarket({
        id: 'spread',
        sportsMarketType: 'spreads',
        overrides: {
          groupItemTitle: 'Patriots -3.5',
          outcomes: '["Patriots","Broncos"]',
          line: -3.5,
        },
      }),
      createSportsMarket({
        id: 'total',
        sportsMarketType: 'totals',
        overrides: {
          groupItemTitle: 'O/U 43.5',
          line: 43.5,
        },
      }),
      createSportsMarket({
        id: 'first-half-moneyline',
        sportsMarketType: 'first_half_moneyline',
        overrides: {
          groupItemTitle: 'Patriots',
          outcomes: '["Patriots","Broncos"]',
        },
      }),
      createSportsMarket({
        id: 'first-half-spread',
        sportsMarketType: 'first_half_spreads',
        overrides: {
          groupItemTitle: 'Patriots -1.5',
          outcomes: '["Patriots","Broncos"]',
          line: -1.5,
        },
      }),
      createSportsMarket({
        id: 'first-half-total',
        sportsMarketType: 'first_half_totals',
        overrides: {
          groupItemTitle: 'O/U 20.5',
          line: 20.5,
        },
      }),
      createSportsMarket({
        id: 'home-total',
        sportsMarketType: 'team_totals',
        overrides: {
          groupItemTitle: 'Patriots O/U 23.5',
          groupItemThreshold: 2,
          line: 23.5,
        },
      }),
      createSportsMarket({
        id: 'away-total',
        sportsMarketType: 'team_totals',
        overrides: {
          groupItemTitle: 'Broncos O/U 17.5',
          line: 17.5,
        },
      }),
      createSportsMarket({
        id: 'anytime-touchdown',
        sportsMarketType: 'anytime_touchdowns',
        overrides: {
          groupItemTitle: 'Rhamondre Stevenson: Anytime Touchdown',
        },
      }),
      createSportsMarket({
        id: 'first-touchdown',
        sportsMarketType: 'first_touchdowns',
        overrides: {
          groupItemTitle: 'RJ Harvey: First Touchdown',
        },
      }),
      createSportsMarket({
        id: 'rushing-yards',
        sportsMarketType: 'rushing_yards',
        overrides: {
          groupItemTitle: 'Rhamondre Stevenson: Rushing Yards O/U 49.5',
          line: 49.5,
        },
      }),
      createSportsMarket({
        id: 'receiving-yards',
        sportsMarketType: 'receiving_yards',
        overrides: {
          groupItemTitle: 'Stefon Diggs: Receiving Yards O/U 59.5',
          line: 59.5,
        },
      }),
    ];
    const event = createNflGameEvent(markets);
    const enabledSportsMarketTypes = [
      'moneyline',
      'spreads',
      'totals',
      'first_half_moneyline',
      'first_half_spreads',
      'first_half_totals',
      'team_totals',
      'anytime_touchdowns',
      'first_touchdowns',
      'rushing_yards',
      'receiving_yards',
    ];

    const [market] = parsePolymarketEvents([event], {
      category: 'sports',
      teamLookup: (_league, abbreviation) =>
        nflTeamsByAbbreviation[abbreviation],
      extendedSportsMarketsLeagues: ['nfl'],
      enabledSportsMarketTypes,
    });

    expect(market.game).toMatchObject({
      league: 'nfl',
      homeTeam: { abbreviation: 'den' },
      awayTeam: { abbreviation: 'ne' },
    });
    expect(market.outcomes).toHaveLength(markets.length);
    expect(
      new Set(market.outcomes.map((outcome) => outcome.sportsMarketType)),
    ).toEqual(new Set(enabledSportsMarketTypes));
    expect(
      market.outcomes.find((outcome) => outcome.id === 'home-total'),
    ).toEqual(
      expect.objectContaining({
        groupItemTitle: 'Patriots O/U 23.5',
        groupItemThreshold: 2,
        line: 23.5,
        tokens: expect.arrayContaining([
          expect.objectContaining({ title: 'Over' }),
          expect.objectContaining({ title: 'Under' }),
        ]),
      }),
    );
    expect(market.outcomeGroups?.map((group) => group.key)).toEqual([
      'game_lines',
      'team_totals',
      'halves',
      'first_half',
      'touchdowns',
      'rushing',
      'receiving',
    ]);
    expect(
      market.outcomeGroups
        ?.find((group) => group.key === 'team_totals')
        ?.subgroups?.map((subgroup) => subgroup.title),
    ).toEqual(['Patriots Totals', 'Broncos Totals']);
    expect(
      market.outcomeGroups
        ?.find((group) => group.key === 'first_half')
        ?.subgroups?.map((subgroup) => subgroup.key),
    ).toEqual(['first_half_moneyline', 'first_half_spreads']);
    expect(
      market.outcomeGroups?.flatMap((group) => [
        ...group.outcomes,
        ...(group.subgroups?.flatMap((subgroup) => subgroup.outcomes) ?? []),
      ]),
    ).toHaveLength(markets.length);
  });

  it('parses every supported CS2 market into one match with map groups', () => {
    const homeTeam = createEsportsTeam('g1', 'GenOne', 'csgo');
    const awayTeam = createEsportsTeam('newvis', 'NEW VISION', 'csgo');
    const markets = [
      createEsportsMarket({
        id: 'map-2-rounds',
        sportsMarketType: 'cs2_odd_even_total_rounds',
        question: 'Map 2: Odd/Even Total Rounds?',
      }),
      createEsportsMarket({
        id: 'match-winner',
        sportsMarketType: 'moneyline',
        question: 'Counter-Strike: GenOne vs NEW VISION (BO3)',
      }),
      createEsportsMarket({
        id: 'series-total',
        sportsMarketType: 'totals',
        question: 'Games Total: O/U 2.5',
        line: 2.5,
      }),
      createEsportsMarket({
        id: 'series-handicap',
        sportsMarketType: 'map_handicap',
        question: 'Map Handicap: GenOne (-1.5) vs NEW VISION (+1.5)',
        line: -1.5,
      }),
      ...[1, 2, 3, 7].flatMap((map) => [
        createEsportsMarket({
          id: `map-${map}-winner`,
          sportsMarketType: 'child_moneyline',
          question: `Counter-Strike: GenOne vs NEW VISION - Map ${map} Winner`,
        }),
        createEsportsMarket({
          id: `map-${map}-handicap`,
          sportsMarketType: `round_handicap_game_${map}`,
          question: `Map ${map} Rounds Handicap: GenOne (-3.5) vs NEW VISION (+3.5)`,
          line: -3.5,
        }),
        createEsportsMarket({
          id: `map-${map}-total`,
          sportsMarketType: `round_over_under_game_${map}`,
          question: `Map ${map} Total Rounds: Over/Under 21.5`,
          line: 21.5,
        }),
      ]),
      createEsportsMarket({
        id: 'map-1-kills',
        sportsMarketType: 'cs2_odd_even_total_kills',
        question: 'Map 1: Odd/Even Total Kills?',
      }),
    ];
    const event = createEsportsGameEvent({
      league: 'cs2',
      slug: 'cs2-g1-newvis-2026-07-28',
      tagSlug: 'counter-strike-2',
      seriesSlug: 'counter-strike',
      teams: [homeTeam, awayTeam],
      markets,
    });

    const [market] = parsePolymarketEvents([event], {
      category: 'sports',
      teamLookup: () => undefined,
      extendedSportsMarketsLeagues: ['cs2'],
    });

    expect(market.game).toMatchObject({
      league: 'cs2',
      homeTeam: { abbreviation: 'g1' },
      awayTeam: { abbreviation: 'newvis' },
    });
    expect(market.outcomes).toHaveLength(markets.length);
    expect(market.outcomes[0].sportsMarketType).toBe('moneyline');
    expect(market.outcomeGroups?.map((group) => group.key)).toEqual([
      'game_lines',
      'map_1',
      'map_2',
      'map_3',
      'map_7',
    ]);
    expect(new Set(getGroupedOutcomeIds(market))).toEqual(
      new Set(markets.map((item) => item.conditionId)),
    );
  });

  it('parses every supported LoL market into one match with game groups', () => {
    const homeTeam = createEsportsTeam('bar', 'Barça eSports', 'lol');
    const awayTeam = createEsportsTeam('gxp', 'GIANTX Pride', 'lol');
    const markets = [
      createEsportsMarket({
        id: 'game-2-inhibitors',
        sportsMarketType: 'lol_both_teams_inhibitors',
        question: 'Game 2: Both Teams Destroy Inhibitors?',
      }),
      createEsportsMarket({
        id: 'match-winner',
        sportsMarketType: 'moneyline',
        question: 'LoL: Barça eSports vs GIANTX Pride (BO3)',
      }),
      createEsportsMarket({
        id: 'series-total',
        sportsMarketType: 'totals',
        question: 'Games Total: O/U 2.5',
        line: 2.5,
      }),
      createEsportsMarket({
        id: 'series-handicap',
        sportsMarketType: 'map_handicap',
        question: 'Game Handicap: Barça eSports (-1.5) vs GIANTX Pride (+1.5)',
        line: -1.5,
      }),
      ...[1, 2, 3, 7].map((game) =>
        createEsportsMarket({
          id: `game-${game}-winner`,
          sportsMarketType: 'child_moneyline',
          question: `LoL: Barça eSports vs GIANTX Pride - Game ${game} Winner`,
        }),
      ),
      createEsportsMarket({
        id: 'game-1-first-blood',
        sportsMarketType: 'first_blood_game',
        question: 'First Blood in Game 1?',
      }),
      createEsportsMarket({
        id: 'game-2-kills',
        sportsMarketType: 'kill_over_under_game',
        question: 'Total Kills Over/Under 30.5 in Game 2?',
        line: 30.5,
      }),
      createEsportsMarket({
        id: 'game-1-baron',
        sportsMarketType: 'lol_both_teams_baron',
        question: 'Game 1: Both Teams Slay Baron Nashor?',
      }),
      createEsportsMarket({
        id: 'game-2-dragon',
        sportsMarketType: 'lol_both_teams_dragon',
        question: 'Game 2: Both Teams Slay a Dragon?',
      }),
      createEsportsMarket({
        id: 'game-3-kills-odd-even',
        sportsMarketType: 'lol_odd_even_total_kills',
        question: 'Game 3: Odd/Even Total Kills?',
      }),
      createEsportsMarket({
        id: 'game-1-penta',
        sportsMarketType: 'lol_penta_kill',
        question: 'Game 1: Any Player Penta Kill?',
      }),
      createEsportsMarket({
        id: 'game-2-quadra',
        sportsMarketType: 'lol_quadra_kill',
        question: 'Game 2: Any Player Quadra Kill?',
      }),
      createEsportsMarket({
        id: 'series-map-wins',
        sportsMarketType: 'map_participant_win_total',
        question: 'Will Barça eSports win at least 2 maps?',
        line: 1.5,
      }),
    ];
    const event = createEsportsGameEvent({
      league: 'lol',
      slug: 'lol-bar-gxp-2026-07-28',
      tagSlug: 'league-of-legends',
      seriesSlug: 'league-of-legends',
      teams: [homeTeam, awayTeam],
      markets,
    });

    const [market] = parsePolymarketEvents([event], {
      category: 'sports',
      teamLookup: () => undefined,
      extendedSportsMarketsLeagues: ['lol'],
    });

    expect(market.game).toMatchObject({
      league: 'lol',
      homeTeam: { abbreviation: 'bar' },
      awayTeam: { abbreviation: 'gxp' },
    });
    expect(market.outcomes).toHaveLength(markets.length);
    expect(market.outcomes[0].sportsMarketType).toBe('moneyline');
    expect(market.outcomeGroups?.map((group) => group.key)).toEqual([
      'game_lines',
      'game_1',
      'game_2',
      'game_3',
      'game_7',
    ]);
    expect(new Set(getGroupedOutcomeIds(market))).toEqual(
      new Set(markets.map((item) => item.conditionId)),
    );
  });

  it('builds player goal subgroups per player', () => {
    const event = createNbaGameEvent([
      createSportsMarket({
        id: 'player-a-1',
        sportsMarketType: 'soccer_player_goals',
        overrides: {
          groupItemTitle: 'Player A: 1+ goals',
          conditionId: 'player-a-1',
        },
      }),
      createSportsMarket({
        id: 'player-a-2',
        sportsMarketType: 'soccer_player_goals',
        overrides: {
          groupItemTitle: 'Player A: 2+ goals',
          conditionId: 'player-a-2',
        },
      }),
      createSportsMarket({
        id: 'player-b-1',
        sportsMarketType: 'soccer_player_goals',
        overrides: {
          groupItemTitle: 'Player B: 1+ goals',
          conditionId: 'player-b-1',
        },
      }),
    ]);

    const [market] = parsePolymarketEvents([event], {
      category: 'hot',
      teamLookup: (_league, abbreviation) =>
        nbaTeamsByAbbreviation[abbreviation],
      extendedSportsMarketsLeagues: ['nba'],
      enabledSportsMarketTypes: ['soccer_player_goals'],
    });

    expect(market.outcomeGroups).toEqual([
      expect.objectContaining({
        key: 'goals',
        outcomes: [],
        subgroups: [
          expect.objectContaining({
            key: 'soccer_player_goals-player-a',
            title: 'Player A',
            outcomes: [
              expect.objectContaining({ id: 'player-a-1' }),
              expect.objectContaining({ id: 'player-a-2' }),
            ],
          }),
          expect.objectContaining({
            key: 'soccer_player_goals-player-b',
            title: 'Player B',
            outcomes: [expect.objectContaining({ id: 'player-b-1' })],
          }),
        ],
      }),
    ]);
  });

  it('surfaces extra time and penalty shootout as binary game lines subgroups', () => {
    const event = createNbaGameEvent([
      createSportsMarket({ id: 'moneyline', sportsMarketType: 'moneyline' }),
      createSportsMarket({
        id: 'extra-time',
        sportsMarketType: 'soccer_extra_time',
      }),
      createSportsMarket({
        id: 'penalty-shootout',
        sportsMarketType: 'soccer_penalty_shootout',
      }),
    ]);

    const [market] = parsePolymarketEvents([event], {
      category: 'hot',
      teamLookup: (_league, abbreviation) =>
        nbaTeamsByAbbreviation[abbreviation],
      extendedSportsMarketsLeagues: ['nba'],
      enabledSportsMarketTypes: [
        'moneyline',
        'soccer_extra_time',
        'soccer_penalty_shootout',
      ],
    });

    const gameLines = market.outcomeGroups?.find(
      (group) => group.key === 'game_lines',
    );

    expect(gameLines?.subgroups?.map((subgroup) => subgroup.key)).toEqual([
      'moneyline',
      'soccer_extra_time',
      'soccer_penalty_shootout',
    ]);

    const extraTime = gameLines?.subgroups?.find(
      (subgroup) => subgroup.key === 'soccer_extra_time',
    );
    expect(extraTime?.outcomes[0]?.tokens.map((token) => token.title)).toEqual([
      'Yes',
      'No',
    ]);
  });

  it('keeps supported but unlisted sports market types out of outcome groups', () => {
    const event = createNbaGameEvent([
      createSportsMarket({ id: 'moneyline', sportsMarketType: 'moneyline' }),
      createSportsMarket({ id: 'spreads', sportsMarketType: 'spreads' }),
      createSportsMarket({ id: 'totals', sportsMarketType: 'totals' }),
    ]);

    const [market] = parsePolymarketEvents([event], {
      category: 'hot',
      teamLookup: (_league, abbreviation) =>
        nbaTeamsByAbbreviation[abbreviation],
      extendedSportsMarketsLeagues: ['nba'],
      enabledSportsMarketTypes: ['moneyline'],
    });

    expect(market.outcomes).toHaveLength(3);
    expect(market.outcomes.map((outcome) => outcome.sportsMarketType)).toEqual(
      expect.arrayContaining(['moneyline', 'spreads', 'totals']),
    );
    expect(market.outcomeGroups).toEqual([
      expect.objectContaining({
        key: 'game_lines',
        outcomes: [expect.objectContaining({ sportsMarketType: 'moneyline' })],
      }),
    ]);
  });

  it('defaults outcome groups to supported market types when enabledSportsMarketTypes is missing', () => {
    const event = createNbaGameEvent([
      createSportsMarket({ id: 'moneyline', sportsMarketType: 'moneyline' }),
      createSportsMarket({ id: 'spreads', sportsMarketType: 'spreads' }),
    ]);

    const [market] = parsePolymarketEvents([event], {
      category: 'hot',
      teamLookup: (_league, abbreviation) =>
        nbaTeamsByAbbreviation[abbreviation],
      extendedSportsMarketsLeagues: ['nba'],
    });

    expect(market.outcomes).toHaveLength(2);
    expect(market.outcomes.map((outcome) => outcome.sportsMarketType)).toEqual(
      expect.arrayContaining(['moneyline', 'spreads']),
    );
    expect(market.outcomeGroups).toEqual([
      expect.objectContaining({
        key: 'game_lines',
        outcomes: [],
        subgroups: [
          expect.objectContaining({ key: 'moneyline' }),
          expect.objectContaining({ key: 'spreads' }),
        ],
      }),
    ]);
  });

  it('does not build outcome groups when enabledSportsMarketTypes is empty', () => {
    const event = createNbaGameEvent([
      createSportsMarket({ id: 'moneyline', sportsMarketType: 'moneyline' }),
      createSportsMarket({ id: 'spreads', sportsMarketType: 'spreads' }),
    ]);

    const [market] = parsePolymarketEvents([event], {
      category: 'hot',
      teamLookup: (_league, abbreviation) =>
        nbaTeamsByAbbreviation[abbreviation],
      extendedSportsMarketsLeagues: ['nba'],
      enabledSportsMarketTypes: [],
    });

    expect(market.outcomes).toHaveLength(2);
    expect(market.outcomeGroups).toBeUndefined();
  });

  it('uses group item title for neg-risk soccer first-to-score yes token labels', () => {
    const event = createNbaGameEvent([
      createSportsMarket({
        id: 'portugal-first',
        sportsMarketType: 'soccer_first_to_score',
        overrides: {
          groupItemTitle: 'Portugal',
          negRisk: true,
          clobTokenIds: '["portugal-yes","portugal-no"]',
          outcomePrices: '["0.83","0.17"]',
        },
      }),
      createSportsMarket({
        id: 'neither-first',
        sportsMarketType: 'soccer_first_to_score',
        overrides: {
          groupItemTitle: 'Neither',
          negRisk: true,
          clobTokenIds: '["neither-yes","neither-no"]',
          outcomePrices: '["0.03","0.97"]',
        },
      }),
      createSportsMarket({
        id: 'uzbekistan-first',
        sportsMarketType: 'soccer_first_to_score',
        overrides: {
          groupItemTitle: 'Uzbekistan',
          negRisk: true,
          clobTokenIds: '["uzbekistan-yes","uzbekistan-no"]',
          outcomePrices: '["0.13","0.87"]',
        },
      }),
    ]);

    const [market] = parsePolymarketEvents([event], {
      category: 'hot',
    });

    expect(market.outcomes.map((outcome) => outcome.tokens[0].title)).toEqual([
      'Portugal',
      'Neither',
      'Uzbekistan',
    ]);
  });

  it('parses World Cup game events with game metadata when team data is available', () => {
    const teamsByAbbreviation: Record<string, PolymarketApiTeam> = {
      usa: {
        id: 'team-usa',
        name: 'United States',
        logo: 'usa.png',
        abbreviation: 'usa',
        color: 'red',
        alias: 'USA',
        league: 'fifwc',
      },
      can: {
        id: 'team-can',
        name: 'Canada',
        logo: 'can.png',
        abbreviation: 'can',
        color: 'white',
        alias: 'CAN',
        league: 'fifwc',
      },
    };
    const event: PolymarketApiEvent = {
      id: 'event-1',
      slug: 'fifwc-usa-can-2026-06-12',
      title: 'United States vs Canada',
      description: 'World Cup match',
      icon: 'icon.png',
      closed: false,
      active: true,
      series: [
        {
          id: '11433',
          slug: 'world-cup',
          title: 'World Cup',
          recurrence: 'none',
        },
      ],
      markets: [
        {
          conditionId: 'condition-1',
          question: 'United States vs Canada',
          description: 'Market description',
          icon: 'icon.png',
          image: 'image.png',
          groupItemTitle: 'United States',
          sportsMarketType: 'moneyline',
          status: 'open',
          volumeNum: 100,
          liquidity: 100,
          negRisk: true,
          clobTokenIds: '["token-yes","token-no"]',
          outcomes: '["Yes","No"]',
          outcomePrices: '["0.5","0.5"]',
          closed: false,
          active: true,
          acceptingOrders: true,
          resolvedBy: '',
          orderPriceMinTickSize: 0.01,
          umaResolutionStatus: '',
        },
        {
          conditionId: 'condition-draw',
          question: 'United States vs Canada',
          description: 'Draw market description',
          icon: 'icon.png',
          image: 'image.png',
          groupItemTitle: 'Draw',
          sportsMarketType: 'moneyline',
          status: 'open',
          volumeNum: 100,
          liquidity: 100,
          negRisk: true,
          clobTokenIds: '["token-draw-yes","token-draw-no"]',
          outcomes: '["Yes","No"]',
          outcomePrices: '["0.25","0.75"]',
          closed: false,
          active: true,
          acceptingOrders: true,
          resolvedBy: '',
          orderPriceMinTickSize: 0.01,
          umaResolutionStatus: '',
        },
      ],
      tags: [
        { id: 'games', label: 'Games', slug: 'games' },
        { id: 'world-cup', label: 'World Cup', slug: 'fifa-world-cup' },
      ],
      liquidity: 100,
      volume: 100,
      gameId: 'game-1',
      startTime: '2026-06-12T20:00:00.000Z',
      live: false,
      ended: false,
    };

    const [market] = parsePolymarketEvents([event], {
      category: 'hot',
      teamLookup: (_league, abbreviation) => teamsByAbbreviation[abbreviation],
    });

    expect(market.game).toEqual(
      expect.objectContaining({
        id: 'game-1',
        league: 'fifwc',
        startTime: '2026-06-12T20:00:00.000Z',
        status: 'scheduled',
        homeTeam: expect.objectContaining({ abbreviation: 'usa' }),
        awayTeam: expect.objectContaining({ abbreviation: 'can' }),
      }),
    );
    expect(market.active).toBe(true);
    expect(market.outcomes[0]).toEqual(
      expect.objectContaining({
        active: true,
        acceptingOrders: true,
        image: 'usa.png',
        tokens: [
          expect.objectContaining({
            id: 'token-yes',
            title: 'United States',
            shortTitle: 'usa',
          }),
          expect.objectContaining({
            id: 'token-no',
            title: 'No',
            shortTitle: 'can',
          }),
        ],
      }),
    );
    expect(market.outcomes[1]).toEqual(
      expect.objectContaining({
        image: 'icon.png',
        tokens: [
          expect.objectContaining({
            id: 'token-draw-yes',
            title: 'Draw',
            shortTitle: 'Draw',
          }),
          expect.objectContaining({
            id: 'token-draw-no',
            title: 'No',
          }),
        ],
      }),
    );
  });

  it('parses World Cup team-to-advance tokens with team logos', () => {
    const teamsByAbbreviation: Record<string, PolymarketApiTeam> = {
      fra: {
        id: 'team-fra',
        name: 'France',
        logo: 'fra.png',
        abbreviation: 'fra',
        color: 'blue',
        alias: 'FRA',
        league: 'fifwc',
      },
      mar: {
        id: 'team-mar',
        name: 'Morocco',
        logo: 'mar.png',
        abbreviation: 'mar',
        color: 'red',
        alias: 'MAR',
        league: 'fifwc',
      },
    };
    const event: PolymarketApiEvent = {
      id: 'event-team-to-advance',
      slug: 'fifwc-fra-mar-2026-07-09',
      title: 'France vs Morocco',
      description: 'World Cup match',
      icon: 'event-icon.png',
      closed: false,
      active: true,
      series: [
        {
          id: '11433',
          slug: 'world-cup',
          title: 'World Cup',
          recurrence: 'none',
        },
      ],
      markets: [
        {
          conditionId: 'condition-team-to-advance',
          question: 'France vs. Morocco: Team to Advance',
          description: 'Team to advance market',
          icon: 'soccer-ball.png',
          image: 'soccer-ball.png',
          groupItemTitle: 'Team to Advance',
          groupItemThreshold: 11,
          sportsMarketType: 'soccer_team_to_advance',
          status: 'open',
          volumeNum: 1889622.657849014,
          liquidity: 3102688.1944,
          negRisk: false,
          clobTokenIds: '["token-fra","token-mar"]',
          outcomes: '["France","Morocco"]',
          outcomePrices: '["0.785","0.215"]',
          closed: false,
          active: true,
          acceptingOrders: true,
          resolvedBy: '',
          orderPriceMinTickSize: 0.01,
          umaResolutionStatus: '',
        },
      ],
      tags: [
        { id: 'games', label: 'Games', slug: 'games' },
        { id: 'world-cup', label: 'World Cup', slug: 'fifa-world-cup' },
      ],
      liquidity: 3102688.1944,
      volume: 1889622.657849014,
      gameId: 'game-fra-mar',
      startTime: '2026-07-09T20:00:00.000Z',
      live: false,
      ended: false,
    };

    const [market] = parsePolymarketEvents([event], {
      category: 'hot',
      teamLookup: (_league, abbreviation) => teamsByAbbreviation[abbreviation],
    });

    expect(market.game).toEqual(
      expect.objectContaining({
        id: 'game-fra-mar',
        league: 'fifwc',
        homeTeam: expect.objectContaining({ abbreviation: 'fra' }),
        awayTeam: expect.objectContaining({ abbreviation: 'mar' }),
      }),
    );
    expect(market.outcomes[0]).toEqual(
      expect.objectContaining({
        image: 'soccer-ball.png',
        groupItemTitle: 'Team to Advance',
        sportsMarketType: 'soccer_team_to_advance',
        tokens: [
          expect.objectContaining({
            id: 'token-fra',
            title: 'France',
            shortTitle: 'fra',
            image: 'fra.png',
          }),
          expect.objectContaining({
            id: 'token-mar',
            title: 'Morocco',
            shortTitle: 'mar',
            image: 'mar.png',
          }),
        ],
      }),
    );
  });

  it('does not apply team logo and short title normalization to non-moneyline markets', () => {
    const teamsByAbbreviation: Record<string, PolymarketApiTeam> = {
      usa: {
        id: 'team-usa',
        name: 'United States',
        logo: 'usa.png',
        abbreviation: 'usa',
        color: 'red',
        alias: 'USA',
        league: 'fifwc',
      },
      can: {
        id: 'team-can',
        name: 'Canada',
        logo: 'can.png',
        abbreviation: 'can',
        color: 'white',
        alias: 'CAN',
        league: 'fifwc',
      },
    };
    const event: PolymarketApiEvent = {
      id: 'event-non-moneyline',
      slug: 'fifwc-usa-can-2026-06-12',
      title: 'United States vs Canada',
      description: 'World Cup match',
      icon: 'icon.png',
      closed: false,
      active: true,
      series: [
        {
          id: '11433',
          slug: 'world-cup',
          title: 'World Cup',
          recurrence: 'none',
        },
      ],
      markets: [
        {
          conditionId: 'condition-non-moneyline',
          question: 'United States vs Canada',
          description: 'Market description',
          icon: 'icon.png',
          image: 'image.png',
          groupItemTitle: 'United States',
          sportsMarketType: 'custom_market',
          status: 'open',
          volumeNum: 100,
          liquidity: 100,
          negRisk: true,
          clobTokenIds: '["token-yes","token-no"]',
          outcomes: '["Yes","No"]',
          outcomePrices: '["0.5","0.5"]',
          closed: false,
          active: true,
          acceptingOrders: true,
          resolvedBy: '',
          orderPriceMinTickSize: 0.01,
          umaResolutionStatus: '',
        },
      ],
      tags: [
        { id: 'games', label: 'Games', slug: 'games' },
        { id: 'world-cup', label: 'World Cup', slug: 'fifa-world-cup' },
      ],
      liquidity: 100,
      volume: 100,
      gameId: 'game-1',
      startTime: '2026-06-12T20:00:00.000Z',
      live: false,
      ended: false,
    };

    const [market] = parsePolymarketEvents([event], {
      category: 'hot',
      teamLookup: (_league, abbreviation) => teamsByAbbreviation[abbreviation],
    });

    expect(market.outcomes[0]).toEqual(
      expect.objectContaining({
        image: 'icon.png',
        tokens: [
          { id: 'token-yes', title: 'Yes', price: 0.5 },
          { id: 'token-no', title: 'No', price: 0.5 },
        ],
      }),
    );
  });

  it('parses ATP game events from provider metadata when league tag is missing', () => {
    const teamsByAbbreviation: Record<string, PolymarketApiTeam> = {
      ivashka: {
        id: 'team-ivashka',
        name: 'Ilya Ivashka',
        logo: 'ivashka.png',
        abbreviation: 'ivashka',
        color: 'red',
        alias: 'I. Ivashka',
        league: 'atp',
      },
      stewart: {
        id: 'team-stewart',
        name: 'Hamish Stewart',
        logo: 'stewart.png',
        abbreviation: 'stewart',
        color: 'orange',
        alias: 'H. Stewart',
        league: 'atp',
      },
    };
    const event: PolymarketApiEvent = {
      id: '509179',
      slug: 'atp-ivashka-stewart-2026-05-22',
      title: 'Bengaluru 3: Ilya Ivashka vs Hamish Stewart',
      description: 'ATP match',
      icon: 'icon.png',
      closed: false,
      active: true,
      series: [
        {
          id: '10365',
          slug: 'atp',
          title: 'ATP',
          recurrence: 'daily',
        },
      ],
      markets: [
        {
          conditionId: 'condition-1',
          question: 'Bengaluru 3: Ilya Ivashka vs Hamish Stewart',
          description: 'Market description',
          icon: 'icon.png',
          image: 'image.png',
          groupItemTitle: '',
          groupItemThreshold: 0,
          sportsMarketType: 'moneyline',
          status: 'open',
          volumeNum: 100,
          liquidity: 100,
          negRisk: false,
          clobTokenIds: '["token-ivashka","token-stewart"]',
          outcomes: '["Ilya Ivashka","Hamish Stewart"]',
          outcomePrices: '["0.625","0.375"]',
          closed: false,
          active: true,
          acceptingOrders: true,
          resolvedBy: '',
          orderPriceMinTickSize: 0.01,
          umaResolutionStatus: '',
        },
      ],
      tags: [
        { id: 'tennis', label: 'Tennis', slug: 'tennis' },
        { id: 'games', label: 'Games', slug: 'games' },
      ],
      teams: [teamsByAbbreviation.ivashka, teamsByAbbreviation.stewart],
      liquidity: 100,
      volume: 100,
      gameId: '5658375',
      startTime: '2026-05-22T07:30:00Z',
      live: false,
      ended: false,
    };

    const [market] = parsePolymarketEvents([event], {
      category: 'hot',
      teamLookup: (_league, abbreviation) => teamsByAbbreviation[abbreviation],
      extendedSportsMarketsLeagues: ['atp'],
    });

    expect(market.game).toEqual(
      expect.objectContaining({
        id: '5658375',
        league: 'atp',
        startTime: '2026-05-22T07:30:00Z',
        status: 'scheduled',
        homeTeam: expect.objectContaining({ abbreviation: 'ivashka' }),
        awayTeam: expect.objectContaining({ abbreviation: 'stewart' }),
      }),
    );
  });

  it('parses WTA game events from provider metadata when league tag is missing', () => {
    const teamsByAbbreviation: Record<string, PolymarketApiTeam> = {
      sasnovi: {
        id: 'team-sasnovi',
        name: 'Aliaksandra Sasnovich',
        logo: 'sasnovi.png',
        abbreviation: 'sasnovi',
        color: 'red',
        alias: 'A. Sasnovich',
        league: 'wta',
      },
      ribera: {
        id: 'team-ribera',
        name: 'Marina Bassols Ribera',
        logo: 'ribera.png',
        abbreviation: 'ribera',
        color: 'orange',
        alias: 'M. Ribera',
        league: 'wta',
      },
    };
    const event: PolymarketApiEvent = {
      id: '506439',
      slug: 'wta-sasnovi-ribera-2026-05-22',
      title:
        'Roland Garros, Qualification WTA: Aliaksandra Sasnovich vs Marina Bassols Ribera',
      description: 'WTA match',
      icon: 'icon.png',
      closed: false,
      active: true,
      series: [
        {
          id: '10366',
          slug: 'wta',
          title: 'WTA',
          recurrence: 'daily',
        },
      ],
      markets: [
        {
          conditionId: 'condition-1',
          question:
            'Roland Garros, Qualification WTA: Aliaksandra Sasnovich vs Marina Bassols Ribera',
          description: 'Market description',
          icon: 'icon.png',
          image: 'image.png',
          groupItemTitle: '',
          groupItemThreshold: 0,
          sportsMarketType: 'moneyline',
          status: 'open',
          volumeNum: 100,
          liquidity: 100,
          negRisk: false,
          clobTokenIds: '["token-sasnovi","token-ribera"]',
          outcomes: '["Aliaksandra Sasnovich","Marina Bassols Ribera"]',
          outcomePrices: '["0.735","0.265"]',
          closed: false,
          active: true,
          acceptingOrders: true,
          resolvedBy: '',
          orderPriceMinTickSize: 0.01,
          umaResolutionStatus: '',
        },
      ],
      tags: [
        { id: 'tennis', label: 'Tennis', slug: 'tennis' },
        { id: 'games', label: 'Games', slug: 'games' },
      ],
      teams: [teamsByAbbreviation.sasnovi, teamsByAbbreviation.ribera],
      liquidity: 100,
      volume: 100,
      gameId: '5655456',
      startTime: '2026-05-22T09:00:00Z',
      live: false,
      ended: false,
    };

    const [market] = parsePolymarketEvents([event], {
      category: 'hot',
      teamLookup: (_league, abbreviation) => teamsByAbbreviation[abbreviation],
      extendedSportsMarketsLeagues: ['wta'],
    });

    expect(market.game).toEqual(
      expect.objectContaining({
        id: '5655456',
        league: 'wta',
        startTime: '2026-05-22T09:00:00Z',
        status: 'scheduled',
        homeTeam: expect.objectContaining({ abbreviation: 'sasnovi' }),
        awayTeam: expect.objectContaining({ abbreviation: 'ribera' }),
      }),
    );
  });

  it('parses ITF game events from provider metadata when league tag is missing', () => {
    const teamsByAbbreviation: Record<string, PolymarketApiTeam> = {
      back: {
        id: 'team-back',
        name: 'Dayeon Back',
        logo: 'back.png',
        abbreviation: 'back',
        color: 'red',
        alias: 'D. Back',
        league: 'itf',
      },
      eunjile: {
        id: 'team-eunjile',
        name: 'Eun Ji Lee',
        logo: 'eunjile.png',
        abbreviation: 'eunjile',
        color: 'orange',
        alias: 'E. Lee',
        league: 'itf',
      },
    };
    const event: PolymarketApiEvent = {
      id: '506396',
      slug: 'itf-back-eunjile-2026-05-21',
      title: 'ITF Changwon: Dayeon Back vs Eun Ji Lee',
      description: 'ITF match',
      icon: 'icon.png',
      closed: false,
      active: true,
      series: [
        {
          id: '11634',
          slug: 'itf',
          title: 'ITF',
          recurrence: 'daily',
        },
      ],
      markets: [
        {
          conditionId: 'condition-1',
          question: 'ITF Changwon: Dayeon Back vs Eun Ji Lee',
          description: 'Market description',
          icon: 'icon.png',
          image: 'image.png',
          groupItemTitle: '',
          groupItemThreshold: 0,
          sportsMarketType: 'moneyline',
          status: 'open',
          volumeNum: 100,
          liquidity: 100,
          negRisk: false,
          clobTokenIds: '["token-back","token-eunjile"]',
          outcomes: '["Dayeon Back","Eun Ji Lee"]',
          outcomePrices: '["0.86","0.14"]',
          closed: false,
          active: true,
          acceptingOrders: true,
          resolvedBy: '',
          orderPriceMinTickSize: 0.01,
          umaResolutionStatus: '',
        },
      ],
      tags: [
        { id: 'tennis', label: 'Tennis', slug: 'tennis' },
        { id: 'games', label: 'Games', slug: 'games' },
      ],
      teams: [teamsByAbbreviation.back, teamsByAbbreviation.eunjile],
      liquidity: 100,
      volume: 100,
      gameId: '1631097223',
      startTime: '2026-05-21T01:00:00Z',
      live: false,
      ended: false,
    };

    const [market] = parsePolymarketEvents([event], {
      category: 'hot',
      teamLookup: (_league, abbreviation) => teamsByAbbreviation[abbreviation],
      extendedSportsMarketsLeagues: ['itf'],
    });

    expect(market.game).toEqual(
      expect.objectContaining({
        id: '1631097223',
        league: 'itf',
        startTime: '2026-05-21T01:00:00Z',
        status: 'scheduled',
        homeTeam: expect.objectContaining({ abbreviation: 'back' }),
        awayTeam: expect.objectContaining({ abbreviation: 'eunjile' }),
      }),
    );
  });

  describe('fetchEventsFromPolymarketApi', () => {
    beforeEach(() => {
      mockFetch.mockResolvedValue({
        ok: true,
        json: jest.fn().mockResolvedValue({ events: [], next_cursor: null }),
      });
    });

    it('fetches events from keyset endpoint with cursor and without offset', async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        json: jest.fn().mockResolvedValue({
          events: [{ id: 'event-1' }],
          next_cursor: 'next-cursor',
        }),
      });

      await expect(
        fetchEventsFromPolymarketApi({
          category: 'trending',
          limit: 20,
          afterCursor: 'cursor-1',
        }),
      ).resolves.toEqual({
        events: [{ id: 'event-1' }],
        category: 'trending',
        nextCursor: 'next-cursor',
      });

      const [url] = mockFetch.mock.calls[0];
      expect(url).toContain('https://gamma-api.polymarket.com/events/keyset?');
      expect(url).toContain('after_cursor=cursor-1');
      expect(url).not.toContain('offset=');
    });

    it('uses exact Wimbledon custom query params without normal feed filters', async () => {
      await fetchEventsFromPolymarketApi({
        category: 'wimbledon',
        limit: 20,
        customQueryParams: 'tag_slug=wimbledon&order=volume24hr',
      });

      expect(mockFetch).toHaveBeenCalledWith(
        'https://gamma-api.polymarket.com/events/keyset?limit=20&tag_slug=wimbledon&order=volume24hr',
        expect.objectContaining({ signal: expect.any(AbortSignal) }),
      );
      const requestedUrl = String(mockFetch.mock.calls[0][0]);
      expect(requestedUrl).not.toContain('liquidity_min');
      expect(requestedUrl).not.toContain('volume_min');
      expect(requestedUrl).not.toContain('offset=');
    });

    it('falls back to default Wimbledon query params without normal feed filters', async () => {
      await fetchEventsFromPolymarketApi({
        category: 'wimbledon',
        limit: 10,
      });

      expect(mockFetch).toHaveBeenCalledWith(
        `https://gamma-api.polymarket.com/events/keyset?limit=10&${PREDICT_WIMBLEDON_DEFAULT_QUERY_PARAMS}`,
        expect.objectContaining({ signal: expect.any(AbortSignal) }),
      );
      const requestedUrl = String(mockFetch.mock.calls[0][0]);
      expect(requestedUrl).toContain('tag_id=100639');
      expect(requestedUrl).toContain('tag_slug=tennis');
      expect(requestedUrl).toContain('title_search=Wimbledon');
      expect(requestedUrl).toContain('ended=false');
      expect(requestedUrl).toContain('order=volume24hr');
      expect(requestedUrl).not.toContain('liquidity_min');
      expect(requestedUrl).not.toContain('volume_min');
      expect(requestedUrl).not.toContain('offset=');
    });

    it('keeps Hot category default query on normal feed filters without custom params', async () => {
      await fetchEventsFromPolymarketApi({
        category: 'hot',
        limit: 20,
      });

      const requestedUrl = String(mockFetch.mock.calls[0][0]);
      expect(requestedUrl).toContain('liquidity_min=10000');
      expect(requestedUrl).toContain('volume_min=10000');
      expect(requestedUrl).toContain('order=volume24hr');
      expect(requestedUrl).not.toContain('offset=');
    });

    it('fetches hot custom query events without default filters', async () => {
      await fetchEventsFromPolymarketApi({
        category: 'hot',
        limit: 20,
        customQueryParams: 'tag_id=149&order=volume24hr',
      });

      const [url] = mockFetch.mock.calls[0];
      expect(url).toContain(
        '/events/keyset?limit=20&tag_id=149&order=volume24hr',
      );
      expect(url).not.toContain('active=true');
      expect(url).not.toContain('offset=');
    });
  });

  describe('buildMarketListQueryParams', () => {
    it('applies open + volume24hr + limit 20 defaults with no params', () => {
      const params = buildMarketListQueryParams();

      expect(params.get('limit')).toBe('20');
      expect(params.get('active')).toBe('true');
      expect(params.get('archived')).toBe('false');
      expect(params.get('closed')).toBe('false');
      expect(params.get('order')).toBe('volume24hr');
      expect(params.get('ascending')).toBe('false');
    });

    it.each([
      ['volume24hr', { order: 'volume24hr', ascending: 'false' }],
      ['volume', { order: 'volume', ascending: 'false' }],
      ['liquidity', { order: 'liquidity', ascending: 'false' }],
      ['ending_soon', { order: 'endDate', ascending: 'true' }],
      ['newest', { order: 'startDate', ascending: 'false' }],
      ['upcoming', { order: 'startDate', ascending: 'true' }],
      ['start_time', { order: 'startTime', ascending: 'true' }],
    ] as const)('maps order=%s correctly', (order, expected) => {
      const params = buildMarketListQueryParams({ order });

      expect(params.get('order')).toBe(expected.order);
      expect(params.get('ascending')).toBe(expected.ascending);
    });

    it('maps status=open to active/archived/closed flags', () => {
      const params = buildMarketListQueryParams({ status: 'open' });

      expect(params.get('active')).toBe('true');
      expect(params.get('archived')).toBe('false');
      expect(params.get('closed')).toBe('false');
    });

    it.each(['closed', 'resolved'] as const)(
      'maps status=%s to closed=true',
      (status) => {
        const params = buildMarketListQueryParams({ status });

        expect(params.get('closed')).toBe('true');
        expect(params.get('active')).toBeNull();
        expect(params.get('archived')).toBeNull();
      },
    );

    it('appends multiple tags as repeated tag_id params', () => {
      const params = buildMarketListQueryParams({ tags: ['100', '200'] });

      expect(params.getAll('tag_id')).toEqual(['100', '200']);
      expect(params.getAll('tag_slug')).toEqual([]);
    });

    it('appends multiple tagSlugs as repeated tag_slug params', () => {
      const params = buildMarketListQueryParams({ tagSlugs: ['nba', 'nfl'] });

      expect(params.getAll('tag_slug')).toEqual(['nba', 'nfl']);
    });

    it('appends tag_id and tag_slug independently when both are provided', () => {
      const params = buildMarketListQueryParams({
        tags: ['100'],
        tagSlugs: ['politics'],
      });

      expect(params.getAll('tag_id')).toEqual(['100']);
      expect(params.getAll('tag_slug')).toEqual(['politics']);
    });

    it('appends excluded tags as repeated exclude_tag_id params', () => {
      const params = buildMarketListQueryParams({
        excludedTags: ['100639', '102169'],
      });

      expect(params.getAll('exclude_tag_id')).toEqual(['100639', '102169']);
    });

    it('appends multiple series as repeated series_id params', () => {
      const params = buildMarketListQueryParams({ series: ['10', '20'] });

      expect(params.getAll('series_id')).toEqual(['10', '20']);
    });

    it('sets live=true only when live is requested', () => {
      expect(buildMarketListQueryParams({ live: true }).get('live')).toBe(
        'true',
      );
      expect(
        buildMarketListQueryParams({ live: false }).get('live'),
      ).toBeNull();
      expect(buildMarketListQueryParams().get('live')).toBeNull();
    });

    it('maps afterCursor to after_cursor and respects custom limit', () => {
      const params = buildMarketListQueryParams({
        limit: 50,
        afterCursor: 'cursor-1',
      });

      expect(params.get('limit')).toBe('50');
      expect(params.get('after_cursor')).toBe('cursor-1');
    });

    it('uses raw queryParams as the base query when provided', () => {
      const params = buildMarketListQueryParams({
        queryParams:
          'limit=10&active=true&closed=false&tag_slug=soccer&order=startTime&ascending=true',
      });

      expect(params.toString()).toBe(
        'limit=10&active=true&closed=false&tag_slug=soccer&order=startTime&ascending=true',
      );
    });

    it('applies explicit order overrides to raw queryParams', () => {
      const params = buildMarketListQueryParams({
        queryParams:
          'tag_slug=soccer&order=startTime&ascending=true&volume_min=1000',
        order: 'volume',
      });

      expect(params.toString()).toBe(
        'tag_slug=soccer&order=volume&ascending=false&volume_min=1000',
      );
    });

    it('applies live-first ordering to raw queryParams', () => {
      const params = buildMarketListQueryParams({
        queryParams:
          'tag_slug=soccer&live=false&order=startTime&ascending=true',
        live: true,
      });

      expect(params.toString()).toBe(
        'tag_slug=soccer&live=true&order=volume24hr&ascending=false',
      );
    });

    it('removes live from raw queryParams for the regular phase', () => {
      const params = buildMarketListQueryParams({
        queryParams: 'tag_slug=soccer&live=true&order=startTime',
        live: false,
      });

      expect(params.toString()).toBe('tag_slug=soccer&order=startTime');
    });

    it('adds pagination to raw queryParams when afterCursor is provided', () => {
      const params = buildMarketListQueryParams({
        queryParams: '?limit=10&tag_slug=soccer',
        afterCursor: 'cursor-1',
      });

      expect(params.get('limit')).toBe('10');
      expect(params.get('tag_slug')).toBe('soccer');
      expect(params.get('after_cursor')).toBe('cursor-1');
    });

    it('applies startTimeMinMinutesAgo on top of raw queryParams', () => {
      jest
        .spyOn(Date, 'now')
        .mockReturnValue(new Date('2026-01-17T10:00:00.000Z').getTime());

      const params = buildMarketListQueryParams({
        queryParams:
          'limit=10&tag_slug=soccer&start_time_min=2026-01-01T00%3A00%3A00.000Z',
        startTimeMinMinutesAgo: 30,
      });

      expect(params.get('start_time_min')).toBe('2026-01-17T09:30:00.000Z');
    });

    it('maps startTimeMinMinutesAgo to a relative start_time_min param', () => {
      jest
        .spyOn(Date, 'now')
        .mockReturnValue(new Date('2026-01-17T10:00:00.000Z').getTime());

      const params = buildMarketListQueryParams({
        startTimeMinMinutesAgo: 30,
      });

      expect(params.get('start_time_min')).toBe('2026-01-17T09:30:00.000Z');
    });

    it('maps search to the title_search param', () => {
      const params = buildMarketListQueryParams({ search: 'bitcoin' });

      expect(params.get('title_search')).toBe('bitcoin');
    });

    it('trims the search value before applying title_search', () => {
      const params = buildMarketListQueryParams({ search: '  bitcoin  ' });

      expect(params.get('title_search')).toBe('bitcoin');
    });

    it.each(['', '   '])(
      'does not set title_search for blank search (%j)',
      (search) => {
        const params = buildMarketListQueryParams({ search });

        expect(params.get('title_search')).toBeNull();
      },
    );

    it('does not set title_search when search is omitted', () => {
      const params = buildMarketListQueryParams();

      expect(params.get('title_search')).toBeNull();
    });

    it('uses custom query params to override generated filters', () => {
      const params = buildMarketListQueryParams({
        live: true,
        order: 'volume24hr',
        customQueryParams:
          'tag_id=100&tag_id=200&live=false&order=startDate&ascending=true',
      });

      expect(params.getAll('tag_id')).toEqual(['100', '200']);
      expect(params.get('live')).toBe('false');
      expect(params.get('order')).toBe('startDate');
      expect(params.get('ascending')).toBe('true');
    });

    it('keeps pagination and page size app-controlled', () => {
      const params = buildMarketListQueryParams({
        limit: 15,
        afterCursor: 'cursor-2',
        customQueryParams: 'limit=100&after_cursor=remote-cursor',
      });

      expect(params.get('limit')).toBe('15');
      expect(params.get('after_cursor')).toBe('cursor-2');
    });
  });

  describe('fetchMarketsFromPolymarketApi', () => {
    it('hits the keyset endpoint and normalizes next_cursor to nextCursor', async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        json: jest.fn().mockResolvedValue({
          events: [{ id: 'event-1' }],
          next_cursor: 'next-cursor',
        }),
      });

      await expect(
        fetchMarketsFromPolymarketApi({ order: 'liquidity', limit: 5 }),
      ).resolves.toEqual({
        events: [{ id: 'event-1' }],
        nextCursor: 'next-cursor',
      });

      const [url] = mockFetch.mock.calls[0];
      expect(url).toContain('https://gamma-api.polymarket.com/events/keyset?');
      expect(url).toContain('order=liquidity');
      expect(url).toContain('limit=5');
    });

    it('defaults nextCursor to null when absent', async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        json: jest.fn().mockResolvedValue({ events: [] }),
      });

      await expect(fetchMarketsFromPolymarketApi()).resolves.toEqual({
        events: [],
        nextCursor: null,
      });
    });

    it('throws when the response is not ok', async () => {
      mockFetch.mockResolvedValue({ ok: false });

      await expect(fetchMarketsFromPolymarketApi()).rejects.toThrow(
        'Failed to list markets',
      );
    });

    it('throws when events are malformed', async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        json: jest.fn().mockResolvedValue({ events: null }),
      });

      await expect(fetchMarketsFromPolymarketApi()).rejects.toThrow(
        'Malformed keyset events response',
      );
    });
  });

  describe('fetchRelatedTagsFromPolymarketApi', () => {
    it('builds the related-tags endpoint URL for the general "all" root', async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        json: jest.fn().mockResolvedValue([{ id: '1', slug: 'nba' }]),
      });

      await expect(fetchRelatedTagsFromPolymarketApi('all')).resolves.toEqual([
        { id: '1', slug: 'nba' },
      ]);

      const [url] = mockFetch.mock.calls[0];
      expect(url).toBe(
        'https://gamma-api.polymarket.com/tags/slug/all/related-tags/tags?omit_empty=true&status=active',
      );
    });

    it('builds the URL for a feed-specific slug such as politics', async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        json: jest.fn().mockResolvedValue([]),
      });

      await fetchRelatedTagsFromPolymarketApi('politics');

      const [url] = mockFetch.mock.calls[0];
      expect(url).toBe(
        'https://gamma-api.polymarket.com/tags/slug/politics/related-tags/tags?omit_empty=true&status=active',
      );
    });

    it('url-encodes the slug', async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        json: jest.fn().mockResolvedValue([]),
      });

      await fetchRelatedTagsFromPolymarketApi('march madness');

      const [url] = mockFetch.mock.calls[0];
      expect(url).toContain('/tags/slug/march%20madness/related-tags/tags');
    });

    it('throws when the response is not ok', async () => {
      mockFetch.mockResolvedValue({ ok: false });

      await expect(fetchRelatedTagsFromPolymarketApi('all')).rejects.toThrow(
        'Failed to fetch related tags',
      );
    });

    it('throws when the payload is not an array', async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        json: jest.fn().mockResolvedValue({ tags: [] }),
      });

      await expect(fetchRelatedTagsFromPolymarketApi('all')).rejects.toThrow(
        'Malformed related-tags response',
      );
    });
  });

  describe('normalizeRelatedTagsToFilterOptions', () => {
    it('normalizes each tag into a slug-based filter option with ready params', () => {
      const result = normalizeRelatedTagsToFilterOptions(
        [
          { id: '1', label: 'NBA', slug: 'nba' },
          { id: '2', label: 'NFL', slug: 'nfl' },
        ],
        { source: 'hot-tags' },
      );

      expect(result).toEqual([
        {
          id: 'nba',
          label: 'NBA',
          source: 'hot-tags',
          params: { tagSlugs: ['nba'], order: 'volume24hr', status: 'open' },
        },
        {
          id: 'nfl',
          label: 'NFL',
          source: 'hot-tags',
          params: { tagSlugs: ['nfl'], order: 'volume24hr', status: 'open' },
        },
      ]);
    });

    it('merges baseParams into each option params', () => {
      const [option] = normalizeRelatedTagsToFilterOptions(
        [{ id: '1', label: 'NBA', slug: 'nba' }],
        {
          source: 'hot-tags',
          baseParams: { tagSlugs: ['sports'], live: true },
        },
      );

      // tagSlugs is overridden with the option's own slug; other base params kept.
      expect(option.params).toEqual({
        tagSlugs: ['nba'],
        live: true,
        order: 'volume24hr',
        status: 'open',
      });
    });

    it('never leaks a pagination cursor (afterCursor) from baseParams into option params', () => {
      const [option] = normalizeRelatedTagsToFilterOptions(
        [{ id: '1', label: 'NBA', slug: 'nba' }],
        {
          source: 'hot-tags',
          baseParams: { live: true, afterCursor: 'cursor-123' },
        },
      );

      expect(option.params).not.toHaveProperty('afterCursor');
      expect(option.params).toEqual({
        order: 'volume24hr',
        status: 'open',
        live: true,
        tagSlugs: ['nba'],
      });
    });

    it('lets baseParams override the default order/status, but never tagSlugs', () => {
      const [option] = normalizeRelatedTagsToFilterOptions(
        [{ id: '1', label: 'NBA', slug: 'nba' }],
        {
          source: 'hot-tags',
          baseParams: {
            order: 'newest',
            status: 'closed',
            tagSlugs: ['sports'],
          },
        },
      );

      expect(option.params).toEqual({
        order: 'newest',
        status: 'closed',
        tagSlugs: ['nba'],
      });
    });

    it('falls back to the slug when label is missing/blank', () => {
      const [option] = normalizeRelatedTagsToFilterOptions(
        [{ id: '1', label: '  ', slug: 'nba' }],
        { source: 'hot-tags' },
      );

      expect(option.label).toBe('nba');
    });

    it('dedupes by slug (id), keeping the first occurrence', () => {
      const result = normalizeRelatedTagsToFilterOptions(
        [
          { id: '1', label: 'NBA', slug: 'nba' },
          { id: '2', label: 'NBA dup', slug: 'nba' },
        ],
        { source: 'hot-tags' },
      );

      expect(result).toHaveLength(1);
      expect(result[0].label).toBe('NBA');
    });

    it('drops options whose slug is in existingIds (static-vs-dynamic dedupe)', () => {
      const result = normalizeRelatedTagsToFilterOptions(
        [
          { id: '1', label: 'Politics', slug: 'politics' },
          { id: '2', label: 'NBA', slug: 'nba' },
        ],
        { source: 'hot-tags', existingIds: ['politics'] },
      );

      expect(result.map((o) => o.id)).toEqual(['nba']);
    });

    it('skips tags with missing/blank slugs', () => {
      const result = normalizeRelatedTagsToFilterOptions(
        [
          { id: '1', label: 'No slug', slug: '' },
          { id: '2', label: 'NBA', slug: 'nba' },
        ],
        { source: 'hot-tags' },
      );

      expect(result.map((o) => o.id)).toEqual(['nba']);
    });

    it('respects limit', () => {
      const result = normalizeRelatedTagsToFilterOptions(
        [
          { id: '1', label: 'NBA', slug: 'nba' },
          { id: '2', label: 'NFL', slug: 'nfl' },
          { id: '3', label: 'NHL', slug: 'nhl' },
        ],
        { source: 'hot-tags', limit: 2 },
      );

      expect(result.map((o) => o.id)).toEqual(['nba', 'nfl']);
    });

    it('returns an empty list when limit is 0', () => {
      expect(
        normalizeRelatedTagsToFilterOptions(
          [
            { id: '1', label: 'NBA', slug: 'nba' },
            { id: '2', label: 'NFL', slug: 'nfl' },
          ],
          { source: 'hot-tags', limit: 0 },
        ),
      ).toEqual([]);
    });

    it('returns an empty list for empty input', () => {
      expect(
        normalizeRelatedTagsToFilterOptions([], { source: 'hot-tags' }),
      ).toEqual([]);
    });

    it('skips tags with activeEventsCount of 0 (empty chips like "Other")', () => {
      const result = normalizeRelatedTagsToFilterOptions(
        [
          { id: '1', label: 'Other', slug: 'other', activeEventsCount: 0 },
          { id: '2', label: 'NBA', slug: 'nba', activeEventsCount: 4 },
        ],
        { source: 'hot-tags' },
      );

      expect(result.map((o) => o.id)).toEqual(['nba']);
    });

    it('keeps tags with a missing activeEventsCount (fail-open)', () => {
      const result = normalizeRelatedTagsToFilterOptions(
        [
          { id: '1', label: 'NBA', slug: 'nba' },
          { id: '2', label: 'NFL', slug: 'nfl', activeEventsCount: 2 },
        ],
        { source: 'hot-tags' },
      );

      expect(result.map((o) => o.id)).toEqual(['nba', 'nfl']);
    });

    it('does not let empty tags consume a limit slot', () => {
      const result = normalizeRelatedTagsToFilterOptions(
        [
          { id: '1', label: 'Other', slug: 'other', activeEventsCount: 0 },
          { id: '2', label: 'NBA', slug: 'nba', activeEventsCount: 4 },
          { id: '3', label: 'NFL', slug: 'nfl', activeEventsCount: 3 },
        ],
        { source: 'hot-tags', limit: 2 },
      );

      expect(result.map((o) => o.id)).toEqual(['nba', 'nfl']);
    });
  });

  it('searches events via public-search endpoint', async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: jest.fn().mockResolvedValue({
        events: [{ id: 'event-1' }],
        pagination: { totalResults: 1 },
      }),
    });

    await expect(
      searchEventsFromPolymarketApi({ q: 'bitcoin', limit: 10, page: 2 }),
    ).resolves.toEqual({ events: [{ id: 'event-1' }], totalResults: 1 });

    const [url] = mockFetch.mock.calls[0];
    expect(url).toContain('https://gamma-api.polymarket.com/public-search?');
    expect(url).toContain('q=bitcoin');
    expect(url).toContain('limit_per_type=10');
    expect(url).toContain('page=2');
  });

  it('fetches child events from keyset endpoint with bounded limit', async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: jest.fn().mockResolvedValue({ events: [{ id: 'child-1' }] }),
    });

    await expect(
      fetchChildEventsFromGammaApi({ parentEventId: 'parent-1' }),
    ).resolves.toEqual([{ id: 'child-1' }]);

    const [url] = mockFetch.mock.calls[0];
    expect(url).toContain('https://gamma-api.polymarket.com/events/keyset?');
    expect(url).toContain('parent_event_id=parent-1');
    expect(url).toContain('include_children=true');
    expect(url).toContain('limit=100');
    expect(url).not.toContain('offset=');
  });

  it('creates API keys against the canonical CLOB host', async () => {
    mockFetch.mockResolvedValue({
      status: 200,
      ok: true,
      json: jest.fn().mockResolvedValue(apiKeyCreds),
      text: jest.fn().mockResolvedValue(JSON.stringify(apiKeyCreds)),
    });

    await expect(
      createApiKey({ address: '0x1111111111111111111111111111111111111111' }),
    ).resolves.toEqual(apiKeyCreds);

    expect(mockSignTypedMessage).toHaveBeenCalledWith(
      expect.any(Object),
      SignTypedDataVersion.V4,
    );
    expect(mockFetch).toHaveBeenCalledWith(
      `${DEFAULT_CLOB_BASE_URL}/auth/api-key`,
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('derives API keys against the canonical CLOB host', async () => {
    mockFetch.mockResolvedValue({
      status: 200,
      ok: true,
      json: jest.fn().mockResolvedValue(apiKeyCreds),
      text: jest.fn().mockResolvedValue(JSON.stringify(apiKeyCreds)),
    });

    await expect(
      deriveApiKey({ address: '0x1111111111111111111111111111111111111111' }),
    ).resolves.toEqual(apiKeyCreds);

    expect(mockFetch).toHaveBeenCalledWith(
      `${DEFAULT_CLOB_BASE_URL}/auth/derive-api-key`,
      expect.objectContaining({ method: 'GET' }),
    );
  });

  it('falls back to deriving an API key when creation returns 400', async () => {
    mockFetch
      .mockResolvedValueOnce({
        status: 400,
        ok: false,
        json: jest.fn(),
        text: jest.fn().mockResolvedValue('Bad Request'),
      })
      .mockResolvedValueOnce({
        status: 200,
        ok: true,
        json: jest.fn().mockResolvedValue(apiKeyCreds),
        text: jest.fn().mockResolvedValue(JSON.stringify(apiKeyCreds)),
      });

    await expect(
      createApiKey({ address: '0x1111111111111111111111111111111111111111' }),
    ).resolves.toEqual(apiKeyCreds);

    expect(mockFetch).toHaveBeenNthCalledWith(
      1,
      `${DEFAULT_CLOB_BASE_URL}/auth/api-key`,
      expect.objectContaining({ method: 'POST' }),
    );
    expect(mockFetch).toHaveBeenNthCalledWith(
      2,
      `${DEFAULT_CLOB_BASE_URL}/auth/derive-api-key`,
      expect.objectContaining({ method: 'GET' }),
    );
  });

  it('fetches order books from the canonical CLOB host', async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: jest.fn().mockResolvedValue(orderBook),
    });

    await expect(getOrderBook({ tokenId: 'token-1' })).resolves.toEqual(
      orderBook,
    );

    expect(mockFetch).toHaveBeenCalledWith(
      `${DEFAULT_CLOB_BASE_URL}/book?token_id=token-1`,
      expect.objectContaining({
        method: 'GET',
        signal: expect.any(AbortSignal),
      }),
    );
  });

  it('maps missing order book errors to the Predict preview error code', async () => {
    mockFetch.mockResolvedValue({
      ok: false,
      json: jest.fn().mockResolvedValue({
        error: 'No orderbook exists for the requested token id',
      }),
    });

    await expect(getOrderBook({ tokenId: 'token-1' })).rejects.toThrow(
      PREDICT_ERROR_CODES.PREVIEW_NO_ORDER_BOOK,
    );
  });

  describe('getTickSizeRoundConfig', () => {
    it('uses explicit rounding config for documented 0.0025 tick size', () => {
      expect(getTickSizeRoundConfig({ tickSize: '0.0025' })).toEqual({
        tickSize: '0.0025',
        roundConfig: {
          price: 4,
          size: 2,
          amount: 6,
        },
      });
    });

    it('derives rounding config for valid tick sizes not in the static config', () => {
      expect(getTickSizeRoundConfig({ tickSize: '0.005' })).toEqual({
        tickSize: '0.005',
        roundConfig: {
          price: 3,
          size: 2,
          amount: 5,
        },
      });
    });

    it('normalizes scientific notation tick sizes before deriving config', () => {
      expect(getTickSizeRoundConfig({ tickSize: 1e-6 })).toEqual({
        tickSize: '0.000001',
        roundConfig: {
          price: 6,
          size: 2,
          amount: 6,
        },
      });
    });

    it.each([undefined, null, 0, -0.01, 1, Number.NaN, Infinity, 'invalid'])(
      'throws for invalid tick size %p',
      (tickSize) => {
        expect(() => getTickSizeRoundConfig({ tickSize })).toThrow(
          'Invalid Polymarket tick size',
        );
      },
    );
  });

  it('fetches CLOB market info and caches by condition ID', async () => {
    const marketInfo = {
      fd: {
        r: 0.02,
        e: 1,
        to: true,
      },
      mts: 1,
      mos: 1,
    };

    mockFetch.mockResolvedValue({
      ok: true,
      json: jest.fn().mockResolvedValue(marketInfo),
    });

    await expect(
      getClobMarketInfo({ conditionId: 'condition-1' }),
    ).resolves.toEqual(marketInfo);
    await expect(
      getClobMarketInfo({ conditionId: 'condition-1' }),
    ).resolves.toEqual(marketInfo);

    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(mockFetch).toHaveBeenCalledWith(
      `${DEFAULT_CLOB_BASE_URL}/clob-markets/condition-1`,
      expect.objectContaining({
        method: 'GET',
        signal: expect.any(AbortSignal),
      }),
    );
  });

  it('rejects invalid CLOB market info responses without caching', async () => {
    const validMarketInfo = {
      fd: {
        r: 0.02,
        e: 1,
        to: true,
      },
      mts: 1,
      mos: 1,
    };

    mockFetch
      .mockResolvedValueOnce({
        ok: true,
        json: jest.fn().mockResolvedValue({
          fd: 'invalid',
          mts: '1',
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: jest.fn().mockResolvedValue(validMarketInfo),
      });

    await expect(
      getClobMarketInfo({ conditionId: 'condition-1' }),
    ).rejects.toThrow('Invalid CLOB market info response');
    await expect(
      getClobMarketInfo({ conditionId: 'condition-1' }),
    ).resolves.toEqual(validMarketInfo);

    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it('logs CLOB market info failures once per condition ID and fails open', async () => {
    mockFetch.mockRejectedValue(new Error('network down'));

    await expect(
      getClobMarketInfoSafe({ conditionId: 'condition-1' }),
    ).resolves.toBeUndefined();
    await expect(
      getClobMarketInfoSafe({ conditionId: 'condition-1' }),
    ).resolves.toBeUndefined();

    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(mockLoggerError).toHaveBeenCalledTimes(1);
    expect(mockLoggerError).toHaveBeenCalledWith(
      expect.any(Error),
      expect.objectContaining({
        tags: expect.objectContaining({
          feature: 'Predict',
          provider: 'polymarket',
        }),
        context: expect.objectContaining({
          name: 'PolymarketUtils',
          data: expect.objectContaining({
            method: 'getClobMarketInfo',
            conditionId: 'condition-1',
          }),
        }),
      }),
    );
  });

  it('clears CLOB market info failure suppression after a later success', async () => {
    const marketInfo = {
      fd: {
        r: 0.02,
        e: 1,
        to: true,
      },
    };

    mockFetch
      .mockRejectedValueOnce(new Error('network down'))
      .mockResolvedValueOnce({
        ok: true,
        json: jest.fn().mockResolvedValue(marketInfo),
      })
      .mockRejectedValueOnce(new Error('network down again'));

    await expect(
      getClobMarketInfoSafe({ conditionId: 'condition-1' }),
    ).resolves.toBeUndefined();
    await expect(
      getClobMarketInfoSafe({ conditionId: 'condition-1' }),
    ).resolves.toEqual(marketInfo);

    clearClobMarketInfoCache();

    await expect(
      getClobMarketInfoSafe({ conditionId: 'condition-1' }),
    ).resolves.toBeUndefined();

    expect(mockLoggerError).toHaveBeenCalledTimes(2);
  });

  it('does not log edge blocks in getClobMarketInfoSafe and does not suppress later failures', async () => {
    mockFetch
      .mockRejectedValueOnce(new PolymarketEdgeBlockedError(451))
      .mockRejectedValueOnce(new Error('network down'));

    await expect(
      getClobMarketInfoSafe({ conditionId: 'condition-1' }),
    ).resolves.toBeUndefined();
    expect(mockLoggerError).not.toHaveBeenCalled();

    await expect(
      getClobMarketInfoSafe({ conditionId: 'condition-1' }),
    ).resolves.toBeUndefined();
    expect(mockLoggerError).toHaveBeenCalledTimes(1);
  });

  describe('calculateConservativeBuyMarketFee', () => {
    it('uses endpoint maximum when no interior critical point is in the interval', () => {
      expect(
        calculateConservativeBuyMarketFee({
          preview: buyPreview,
          marketInfo: {
            fd: {
              r: 0.02,
              e: 1,
            },
          },
        }),
      ).toBe(0.1);
    });

    it('uses the interior critical point when it is inside the interval', () => {
      expect(
        calculateConservativeBuyMarketFee({
          preview: {
            ...buyPreview,
            minAmountReceived: 50,
            slippage: 0.5,
          },
          marketInfo: {
            fd: {
              r: 0.02,
              e: 2,
            },
          },
        }),
      ).toBe(0.02963);
    });

    it('treats exponent zero as valid', () => {
      expect(
        calculateConservativeBuyMarketFee({
          preview: buyPreview,
          marketInfo: {
            fd: {
              r: 0.02,
              e: 0,
            },
          },
        }),
      ).toBe(0.4);
    });

    it('returns zero when the fee rate is zero', () => {
      expect(
        calculateConservativeBuyMarketFee({
          preview: buyPreview,
          marketInfo: {
            fd: {
              r: 0,
              e: 1,
            },
          },
        }),
      ).toBe(0);
    });

    it('returns zero for invalid fee metadata', () => {
      expect(
        calculateConservativeBuyMarketFee({
          preview: buyPreview,
          marketInfo: {
            fd: {
              r: 0.02,
              e: -1,
            },
          },
        }),
      ).toBe(0);
    });

    it('returns zero when the buy interval cannot be derived', () => {
      expect(
        calculateConservativeBuyMarketFee({
          preview: {
            ...buyPreview,
            minAmountReceived: 0,
          },
          marketInfo: {
            fd: {
              r: 0.02,
              e: 1,
            },
          },
        }),
      ).toBe(0);
    });

    it('rounds the market fee to five decimals', () => {
      expect(
        calculateConservativeBuyMarketFee({
          preview: buyPreview,
          marketInfo: {
            fd: {
              r: 0.0246912,
              e: 1,
            },
          },
        }),
      ).toBe(0.12346);
    });

    it('rounds values below half of the smallest unit to zero', () => {
      expect(
        calculateConservativeBuyMarketFee({
          preview: buyPreview,
          marketInfo: {
            fd: {
              r: 0.0000008,
              e: 1,
            },
          },
        }),
      ).toBe(0);
    });

    it('returns zero for SELL previews', () => {
      expect(
        calculateConservativeBuyMarketFee({
          preview: {
            ...buyPreview,
            side: Side.SELL,
          },
          marketInfo: {
            fd: {
              r: 0.02,
              e: 1,
            },
          },
        }),
      ).toBe(0);
    });
  });

  describe('calculateConservativeSellMarketFee', () => {
    it('uses the maximum fee in the sell slippage interval', () => {
      const preview: OrderPreview = {
        ...buyPreview,
        side: Side.SELL,
        maxAmountSpent: 20,
        minAmountReceived: 12,
        slippage: 0.5,
      };

      const fee = calculateConservativeSellMarketFee({
        preview,
        marketInfo: {
          fd: {
            r: 0.05,
            e: 1,
          },
        },
      });

      expect(fee).toBe(0.25);
    });
  });

  it('waives only the MetaMask fee for a membership policy', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: jest.fn().mockResolvedValue({ tags: [] }),
    });

    await expect(
      calculateFees({
        feeCollection: {
          enabled: true,
          metamaskFee: 0.02,
          providerFee: 0.03,
          waiveList: [],
          collector: '0x1111111111111111111111111111111111111111',
          executors: [],
          permit2Enabled: false,
        },
        feePolicy: {
          builderCode: 'predict-pro-builder',
        },
        marketId: 'market-1',
        userBetAmount: 10,
      }),
    ).resolves.toEqual({
      fees: {
        metamaskFee: 0,
        providerFee: 0.3,
        totalFee: 0.3,
        totalFeePercentage: 3,
        collector: '0x1111111111111111111111111111111111111111',
        executors: [],
        permit2Enabled: false,
      },
      originalFees: {
        metamaskFee: 0.2,
        providerFee: 0.3,
        totalFee: 0.5,
        totalFeePercentage: 5,
        collector: '0x1111111111111111111111111111111111111111',
        executors: [],
        permit2Enabled: false,
      },
    });
  });

  it('returns zero fees when market fees are waived', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: jest.fn().mockResolvedValue({
        tags: [{ slug: 'middle-east' }],
      }),
    });

    const waivedFees = {
      metamaskFee: 0,
      providerFee: 0,
      totalFee: 0,
      totalFeePercentage: 0,
      collector: '0x0',
      executors: [],
      permit2Enabled: false,
    };

    const result = await calculateFees({
      feeCollection: {
        enabled: true,
        metamaskFee: 0.02,
        providerFee: 0.03,
        waiveList: ['middle-east'],
        collector: '0x1111111111111111111111111111111111111111',
        executors: [],
        permit2Enabled: false,
      },
      feePolicy: {
        builderCode: 'predict-pro-builder',
      },
      marketId: 'market-1',
      userBetAmount: 10,
    });

    expect(result).toEqual({ fees: waivedFees });
  });

  describe('fee waiver market lookup', () => {
    const waiverFeeCollection: PredictFeeCollection = {
      enabled: true,
      metamaskFee: 0.02,
      providerFee: 0.03,
      waiveList: ['middle-east'],
      collector: '0x1111111111111111111111111111111111111111',
      executors: [],
      permit2Enabled: false,
    };

    it('fetches market tags once across repeated and overlapping previews', async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        json: jest.fn().mockResolvedValue({
          tags: [{ slug: 'middle-east' }],
        }),
      });
      const params = {
        feeCollection: waiverFeeCollection,
        marketId: 'market-1',
        userBetAmount: 10,
      };

      const results = await Promise.all([
        calculateFees(params),
        calculateFees(params),
      ]);
      results.push(await calculateFees(params));

      expect(mockFetch).toHaveBeenCalledTimes(1);
      for (const { fees } of results) {
        expect(fees.totalFee).toBe(0);
      }
    });

    it('retries the market tags lookup after a failure', async () => {
      mockFetch
        .mockRejectedValueOnce(new Error('gamma unavailable'))
        .mockResolvedValueOnce({
          ok: true,
          json: jest.fn().mockResolvedValue({
            tags: [{ slug: 'middle-east' }],
          }),
        });
      const params = {
        feeCollection: waiverFeeCollection,
        marketId: 'market-1',
        userBetAmount: 10,
      };

      const failed = await calculateFees(params);
      const retried = await calculateFees(params);

      expect(failed.fees.totalFee).toBe(0.5);
      expect(retried.fees.totalFee).toBe(0);
      expect(mockFetch).toHaveBeenCalledTimes(2);
    });
  });

  it('uses configured service fees when no membership policy is available', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: jest.fn().mockResolvedValue({ tags: [] }),
    });

    const result = await calculateFees({
      feeCollection: {
        enabled: true,
        metamaskFee: 0.02,
        providerFee: 0.03,
        waiveList: [],
        collector: '0x1111111111111111111111111111111111111111',
        executors: [],
        permit2Enabled: false,
      },
      marketId: 'market-1',
      userBetAmount: 10,
    });

    expect(result).toEqual({
      fees: {
        metamaskFee: 0.2,
        providerFee: 0.3,
        totalFee: 0.5,
        totalFeePercentage: 5,
        collector: '0x1111111111111111111111111111111111111111',
        executors: [],
        permit2Enabled: false,
      },
    });
  });

  it('keeps the CLOB market fee in a membership preview', async () => {
    mockFetch
      .mockResolvedValueOnce({
        ok: true,
        json: jest.fn().mockResolvedValue(orderBook),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: jest.fn().mockResolvedValue({
          fd: {
            r: 0.02,
            e: 1,
            to: true,
          },
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: jest.fn().mockResolvedValue({ tags: [] }),
      });

    const preview = await previewOrder({
      marketId: 'market-1',
      outcomeId:
        '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      outcomeTokenId: 'token-1',
      side: Side.BUY,
      size: 10,
      feeCollection: {
        enabled: true,
        metamaskFee: 0.02,
        providerFee: 0.03,
        waiveList: [],
        collector: '0x1111111111111111111111111111111111111111',
        executors: [],
        permit2Enabled: false,
      },
      feePolicy: {
        builderCode: 'predict-pro-builder',
      },
    });

    expect(preview.fees).toEqual(
      expect.objectContaining({
        metamaskFee: 0,
        providerFee: 0.3,
        totalFee: 0.3,
        marketFee: 0.1,
      }),
    );
    expect(preview.originalFees).toEqual(
      expect.objectContaining({
        metamaskFee: 0.2,
        providerFee: 0.3,
        totalFee: 0.5,
        totalFeePercentage: 5,
        marketFee: 0.1,
      }),
    );
  });

  it('previews buy orders with CLOB market fee and zero fee-rate bps', async () => {
    mockFetch
      .mockResolvedValueOnce({
        ok: true,
        json: jest.fn().mockResolvedValue(orderBook),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: jest.fn().mockResolvedValue({
          fd: {
            r: 0.02,
            e: 1,
            to: true,
          },
        }),
      });

    const preview = await previewOrder({
      marketId: 'market-1',
      outcomeId:
        '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      outcomeTokenId: 'token-1',
      side: Side.BUY,
      size: 10,
    });

    expect(preview).toEqual(
      expect.objectContaining({
        marketId: 'market-1',
        outcomeTokenId: 'token-1',
        feeRateBps: '0',
        fees: expect.objectContaining({
          marketFee: 0.1,
          totalFee: 0,
          totalFeePercentage: 0,
        }),
        negRisk: false,
      }),
    );
    expect(preview.originalFees).toBeUndefined();
    expect(mockFetch).toHaveBeenCalledWith(
      `${DEFAULT_CLOB_BASE_URL}/clob-markets/0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa`,
      expect.objectContaining({
        method: 'GET',
        signal: expect.any(AbortSignal),
      }),
    );
  });

  describe('previewMaxBuyOrder', () => {
    it('finds the largest fully fillable stake whose all-in cost fits the balance', async () => {
      mockFetch
        .mockResolvedValueOnce({
          ok: true,
          json: jest.fn().mockResolvedValue({
            ...orderBook,
            asks: [
              { price: '0.75', size: '100' },
              { price: '0.50', size: '100' },
            ],
          }),
        })
        .mockResolvedValueOnce({
          ok: true,
          json: jest.fn().mockResolvedValue({
            fd: { r: 0.02, e: 1, to: true },
          }),
        })
        .mockResolvedValueOnce({
          ok: true,
          json: jest.fn().mockResolvedValue({ tags: [] }),
        });

      const preview = await previewMaxBuyOrder({
        marketId: 'market-1',
        outcomeId:
          '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
        outcomeTokenId: 'token-1',
        availableBalance: 100,
        feeCollection: {
          enabled: true,
          metamaskFee: 0.02,
          providerFee: 0.02,
          waiveList: [],
          collector: '0x1111111111111111111111111111111111111111',
          executors: [],
          permit2Enabled: false,
        },
      });

      expect(preview?.maxAmountSpent).toBe(95.4);
      expect(preview?.minAmountReceived).toBeCloseTo(160.53333);
      expect(
        (preview?.maxAmountSpent ?? 0) +
          (preview?.fees?.metamaskFee ?? 0) +
          (preview?.fees?.providerFee ?? 0) +
          (preview?.fees?.marketFee ?? 0),
      ).toBeLessThanOrEqual(100);
      expect(mockFetch).toHaveBeenCalledTimes(3);
    });

    it('raises the max fillable stake when a membership policy waives the MetaMask fee', async () => {
      mockFetch
        .mockResolvedValueOnce({
          ok: true,
          json: jest.fn().mockResolvedValue({
            ...orderBook,
            asks: [
              { price: '0.75', size: '100' },
              { price: '0.50', size: '100' },
            ],
          }),
        })
        .mockResolvedValueOnce({
          ok: true,
          json: jest.fn().mockResolvedValue({
            fd: { r: 0.02, e: 1, to: true },
          }),
        })
        .mockResolvedValueOnce({
          ok: true,
          json: jest.fn().mockResolvedValue({ tags: [] }),
        });

      const preview = await previewMaxBuyOrder({
        marketId: 'market-1',
        outcomeId:
          '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
        outcomeTokenId: 'token-1',
        availableBalance: 100,
        feeCollection: {
          enabled: true,
          metamaskFee: 0.02,
          providerFee: 0.02,
          waiveList: [],
          collector: '0x1111111111111111111111111111111111111111',
          executors: [],
          permit2Enabled: false,
        },
        feePolicy: {
          builderCode: 'predict-pro-builder',
        },
      });

      const stake = preview?.maxAmountSpent ?? 0;

      expect(stake).toBe(97.26);
      expect(preview?.minAmountReceived).toBeCloseTo(163.0133);
      expect(preview?.fees).toEqual(
        expect.objectContaining({
          metamaskFee: 0,
          providerFee: expect.closeTo(stake * 0.02, 10),
        }),
      );
      expect(preview?.originalFees).toEqual(
        expect.objectContaining({
          metamaskFee: expect.closeTo(stake * 0.02, 10),
          providerFee: expect.closeTo(stake * 0.02, 10),
          totalFee: expect.closeTo(stake * 0.04, 10),
          totalFeePercentage: 4,
        }),
      );
      expect(
        stake +
          (preview?.fees?.metamaskFee ?? 0) +
          (preview?.fees?.providerFee ?? 0) +
          (preview?.fees?.marketFee ?? 0),
      ).toBeLessThanOrEqual(100);
    });

    it('caps the maximum stake at the fully fillable order-book liquidity', async () => {
      mockFetch
        .mockResolvedValueOnce({
          ok: true,
          json: jest.fn().mockResolvedValue({
            ...orderBook,
            asks: [{ price: '0.50', size: '20' }],
          }),
        })
        .mockResolvedValueOnce({
          ok: true,
          json: jest.fn().mockResolvedValue({}),
        });

      const preview = await previewMaxBuyOrder({
        marketId: 'market-1',
        outcomeId:
          '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
        outcomeTokenId: 'token-1',
        availableBalance: 100,
      });

      expect(preview?.maxAmountSpent).toBe(10);
      expect(preview?.minAmountReceived).toBe(20);
    });

    it('returns null when fillable liquidity is below one cent', async () => {
      mockFetch
        .mockResolvedValueOnce({
          ok: true,
          json: jest.fn().mockResolvedValue({
            ...orderBook,
            asks: [{ price: '0.50', size: '0.01' }],
          }),
        })
        .mockResolvedValueOnce({
          ok: true,
          json: jest.fn().mockResolvedValue({}),
        });

      await expect(
        previewMaxBuyOrder({
          marketId: 'market-1',
          outcomeId:
            '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
          outcomeTokenId: 'token-1',
          availableBalance: 100,
        }),
      ).resolves.toBeNull();
    });

    it('returns null when the order book has no asks', async () => {
      mockFetch
        .mockResolvedValueOnce({
          ok: true,
          json: jest.fn().mockResolvedValue({ ...orderBook, asks: [] }),
        })
        .mockResolvedValueOnce({
          ok: true,
          json: jest.fn().mockResolvedValue({}),
        });

      await expect(
        previewMaxBuyOrder({
          marketId: 'market-1',
          outcomeId:
            '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
          outcomeTokenId: 'token-1',
          availableBalance: 100,
        }),
      ).resolves.toBeNull();
    });

    it('narrows the search instead of throwing when a candidate cannot be matched', async () => {
      mockFetch
        .mockResolvedValueOnce({
          ok: true,
          json: jest.fn().mockResolvedValue({
            ...orderBook,
            asks: [
              { price: '1', size: '10000000000000000' },
              { price: '1', size: '-10000000000000000' },
              { price: '1', size: '1' },
            ],
          }),
        })
        .mockResolvedValueOnce({
          ok: true,
          json: jest.fn().mockResolvedValue({}),
        });

      const preview = await previewMaxBuyOrder({
        marketId: 'market-1',
        outcomeId:
          '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
        outcomeTokenId: 'token-1',
        availableBalance: 100,
      });

      expect(preview?.maxAmountSpent).toBe(0.99);
    });

    it('returns null without fetching when the balance is not positive', async () => {
      await expect(
        previewMaxBuyOrder({
          marketId: 'market-1',
          outcomeId: 'outcome-1',
          outcomeTokenId: 'token-1',
          availableBalance: 0,
        }),
      ).resolves.toBeNull();

      expect(mockFetch).not.toHaveBeenCalled();
    });
  });

  it('previews buy orders with 0.0025 tick size from ROUNDING_CONFIG', async () => {
    mockFetch
      .mockResolvedValueOnce({
        ok: true,
        json: jest.fn().mockResolvedValue({
          ...orderBook,
          tick_size: '0.0025',
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: jest.fn().mockResolvedValue({
          fd: {
            r: 0.02,
            e: 1,
            to: true,
          },
        }),
      });

    const preview = await previewOrder({
      marketId: 'market-1',
      outcomeId:
        '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      outcomeTokenId: 'token-1',
      side: Side.BUY,
      size: 10,
    });

    expect(preview).toEqual(
      expect.objectContaining({
        tickSize: 0.0025,
        maxAmountSpent: 10,
        minAmountReceived: 20,
      }),
    );
  });

  it('previews buy orders with runtime CLOB tick sizes outside the legacy config', async () => {
    mockFetch
      .mockResolvedValueOnce({
        ok: true,
        json: jest.fn().mockResolvedValue({
          ...orderBook,
          tick_size: '0.005',
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: jest.fn().mockResolvedValue({
          fd: {
            r: 0.02,
            e: 1,
            to: true,
          },
        }),
      });

    const preview = await previewOrder({
      marketId: 'market-1',
      outcomeId:
        '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      outcomeTokenId: 'token-1',
      side: Side.BUY,
      size: 10,
    });

    expect(preview).toEqual(
      expect.objectContaining({
        tickSize: 0.005,
        maxAmountSpent: 10,
        minAmountReceived: 20,
      }),
    );
  });

  it('uses v2 CLOB endpoint for buy preview order book and market info', async () => {
    const v2ClobBaseUrl = 'https://clob-v2.example.com';
    mockFetch
      .mockResolvedValueOnce({
        ok: true,
        json: jest.fn().mockResolvedValue(orderBook),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: jest.fn().mockResolvedValue({
          fd: {
            r: 0.02,
            e: 1,
            to: true,
          },
        }),
      });

    await previewOrder({
      marketId: 'market-1',
      outcomeId:
        '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      outcomeTokenId: 'token-1',
      side: Side.BUY,
      size: 10,
      isV2: true,
      clobBaseUrl: v2ClobBaseUrl,
    });

    expect(mockFetch).toHaveBeenNthCalledWith(
      1,
      `${v2ClobBaseUrl}/book?token_id=token-1`,
      expect.objectContaining({
        method: 'GET',
        signal: expect.any(AbortSignal),
      }),
    );
    expect(mockFetch).toHaveBeenNthCalledWith(
      2,
      `${v2ClobBaseUrl}/clob-markets/0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa`,
      expect.objectContaining({
        method: 'GET',
        signal: expect.any(AbortSignal),
      }),
    );
  });

  it('previews sell orders with the CLOB market fee', async () => {
    mockFetch
      .mockResolvedValueOnce({
        ok: true,
        json: jest.fn().mockResolvedValue(orderBook),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: jest.fn().mockResolvedValue({
          fd: {
            r: 0.05,
            e: 1,
            to: true,
          },
        }),
      });

    const preview = await previewOrder({
      marketId: 'market-1',
      outcomeId:
        '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      outcomeTokenId: 'token-1',
      side: Side.SELL,
      size: 10,
    });

    expect(preview).toEqual(
      expect.objectContaining({
        marketId: 'market-1',
        outcomeTokenId: 'token-1',
        feeRateBps: '0',
        side: Side.SELL,
        fees: expect.objectContaining({
          marketFee: 0.12495,
        }),
      }),
    );
    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(mockFetch).toHaveBeenNthCalledWith(
      1,
      `${DEFAULT_CLOB_BASE_URL}/book?token_id=token-1`,
      expect.objectContaining({
        method: 'GET',
        signal: expect.any(AbortSignal),
      }),
    );
    expect(mockFetch).toHaveBeenNthCalledWith(
      2,
      `${DEFAULT_CLOB_BASE_URL}/clob-markets/0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa`,
      expect.objectContaining({
        method: 'GET',
        signal: expect.any(AbortSignal),
      }),
    );
  });

  it.each([
    { size: 4, expectedWorstFillPrice: 0.49 },
    { size: 10, expectedWorstFillPrice: 0.45 },
    { size: 12, expectedWorstFillPrice: 0.4 },
  ])(
    'reports $expectedWorstFillPrice as the worst fill price when selling $size shares',
    async ({ size, expectedWorstFillPrice }) => {
      mockFetch
        .mockResolvedValueOnce({
          ok: true,
          json: jest.fn().mockResolvedValue({
            ...orderBook,
            bids: [
              { price: '0.40', size: '100' },
              { price: '0.45', size: '5' },
              { price: '0.49', size: '5' },
            ],
          }),
        })
        .mockResolvedValueOnce({
          ok: true,
          json: jest.fn().mockResolvedValue({}),
        });

      const preview = await previewOrder({
        marketId: 'market-1',
        outcomeId:
          '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
        outcomeTokenId: 'token-1',
        side: Side.SELL,
        size,
      });

      expect(preview.sharePrice).toBe(0.49);
      expect(preview.worstFillPrice).toBe(expectedWorstFillPrice);
    },
  );

  it('returns original fees for a membership sell preview', async () => {
    mockFetch
      .mockResolvedValueOnce({
        ok: true,
        json: jest.fn().mockResolvedValue(orderBook),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: jest.fn().mockResolvedValue({
          fd: {
            r: 0.05,
            e: 1,
            to: true,
          },
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: jest.fn().mockResolvedValue({ tags: [] }),
      });

    const preview = await previewOrder({
      marketId: 'market-1',
      outcomeId:
        '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      outcomeTokenId: 'token-1',
      side: Side.SELL,
      size: 10,
      feeCollection: {
        enabled: true,
        metamaskFee: 0.02,
        providerFee: 0.03,
        waiveList: [],
        collector: '0x1111111111111111111111111111111111111111',
        executors: [],
        permit2Enabled: false,
      },
      feePolicy: {
        builderCode: 'predict-pro-builder',
      },
    });

    expect(preview.fees).toEqual(
      expect.objectContaining({
        metamaskFee: 0,
        providerFee: expect.closeTo(0.147, 10),
      }),
    );
    expect(preview.originalFees).toEqual(
      expect.objectContaining({
        metamaskFee: expect.closeTo(0.098, 10),
        providerFee: expect.closeTo(0.147, 10),
        totalFee: expect.closeTo(0.245, 10),
      }),
    );
  });

  it('returns the v2 contract config for Polygon', () => {
    expect(getContractConfig(POLYGON_MAINNET_CHAIN_ID)).toBe(
      MATIC_CONTRACTS_V2,
    );
  });

  it('treats empty balance results as zero', async () => {
    mockQuery.mockResolvedValue('0x');

    await expect(
      getRawBalance({
        address: '0x1111111111111111111111111111111111111111',
        tokenAddress: '0x2222222222222222222222222222222222222222',
      }),
    ).resolves.toBe(0n);

    expect(mockEthQuery).toHaveBeenCalled();
  });

  it('treats empty allowance results as zero', async () => {
    mockQuery.mockResolvedValue('0x');

    await expect(
      getAllowance({
        tokenAddress: '0x2222222222222222222222222222222222222222',
        owner: '0x1111111111111111111111111111111111111111',
        spender: '0x3333333333333333333333333333333333333333',
      }),
    ).resolves.toBe(0n);
  });

  it('treats empty approval results as false', async () => {
    mockQuery.mockResolvedValue('0x');

    await expect(
      getIsApprovedForAll({
        tokenAddress: '0x2222222222222222222222222222222222222222',
        owner: '0x1111111111111111111111111111111111111111',
        operator: '0x3333333333333333333333333333333333333333',
      }),
    ).resolves.toBe(false);
  });

  it('preserves parent market id when parsing Polymarket events', () => {
    const event: PolymarketApiEvent = {
      id: 'child-event',
      slug: 'child-event',
      title: 'Child Event',
      description: 'Child event description',
      icon: '',
      closed: false,
      series: [],
      markets: [],
      tags: [],
      liquidity: 0,
      volume: 0,
      parentEventId: 'parent-market',
    };

    expect(parsePolymarketEvents([event], 'trending')).toEqual([
      expect.objectContaining({
        id: 'child-event',
        parentMarketId: 'parent-market',
      }),
    ]);
  });

  describe('Protocol V2 markets', () => {
    const createCtfMarket = (): PolymarketApiMarket => ({
      conditionId: 'ctf-condition',
      question: 'CTF question',
      description: 'CTF market',
      icon: '',
      image: '',
      groupItemTitle: 'Yes',
      status: 'open',
      volumeNum: 10,
      liquidity: 10,
      negRisk: false,
      clobTokenIds: '["yes","no"]',
      outcomes: '["Yes","No"]',
      outcomePrices: '["0.6","0.4"]',
      closed: false,
      active: true,
      resolvedBy: '',
      orderPriceMinTickSize: 0.01,
      umaResolutionStatus: '',
      version: 'v1',
    });
    const createV2Market = (): PolymarketApiMarket => ({
      ...createCtfMarket(),
      conditionId: 'v2-condition',
      question: 'V2 question',
      clobTokenIds: '',
      positionIds: ['v2-yes', 'v2-no'],
      version: 'v2',
    });
    const createEvent = (
      id: string,
      markets: PolymarketApiMarket[],
    ): PolymarketApiEvent => ({
      id,
      slug: id,
      title: id,
      description: `${id} description`,
      icon: '',
      closed: false,
      series: [],
      markets,
      tags: [],
      liquidity: 10,
      volume: 10,
    });

    it('keeps an event when every market version is v2', () => {
      const event = createEvent('v2-event', [createV2Market()]);

      const [market] = parsePolymarketEvents([event], 'trending');

      expect(market.id).toBe('v2-event');
      expect(market.outcomes.map((outcome) => outcome.id)).toEqual([
        'v2-condition',
      ]);
    });

    it('keeps CTF and v2 markets in a mixed event', () => {
      const event = createEvent('mixed-event', [
        createCtfMarket(),
        createV2Market(),
      ]);

      const [market] = parsePolymarketEvents([event], 'trending');

      expect(market.outcomes.map((outcome) => outcome.id)).toEqual([
        'ctf-condition',
        'v2-condition',
      ]);
    });

    it('drops an event when every market version is v2 and v2 markets are hidden', () => {
      const event = createEvent('v2-event', [createV2Market()]);

      expect(
        parsePolymarketEvents([event], {
          category: 'trending',
          hideV2Markets: true,
        }),
      ).toEqual([]);
    });

    it('keeps only CTF markets in a mixed event when v2 markets are hidden', () => {
      const event = createEvent('mixed-event', [
        createCtfMarket(),
        createV2Market(),
      ]);

      const [market] = parsePolymarketEvents([event], {
        category: 'trending',
        hideV2Markets: true,
      });

      expect(market.outcomes.map((outcome) => outcome.id)).toEqual([
        'ctf-condition',
      ]);
    });

    it.each([false, true])(
      'parses a CTF-only event the same way when hideV2Markets is %s',
      (hideV2Markets) => {
        const event = createEvent('ctf-event', [createCtfMarket()]);

        expect(
          parsePolymarketEvents([event], {
            category: 'trending',
            hideV2Markets,
          }),
        ).toEqual(parsePolymarketEvents([event], 'trending'));
      },
    );

    it.each([false, true])(
      'drops inactive markets when hideV2Markets is %s',
      (hideV2Markets) => {
        const event = createEvent('inactive-event', [
          { ...createCtfMarket(), active: false },
          { ...createV2Market(), active: false },
        ]);

        expect(
          parsePolymarketEvents([event], {
            category: 'trending',
            hideV2Markets,
          })[0]?.outcomes ?? [],
        ).toEqual([]);
      },
    );
  });

  it('falls back to question when a spread market is missing group item title', () => {
    const marketWithoutGroupItemTitle = {
      conditionId: 'spread-condition',
      question: 'Knicks -3.5',
      description: 'Spread market',
      icon: 'icon.png',
      image: 'image.png',
      sportsMarketType: 'spreads',
      status: 'open',
      volumeNum: 100,
      liquidity: 100,
      negRisk: false,
      clobTokenIds: '["token-knicks","token-spurs"]',
      outcomes: '["NYK","SAS"]',
      outcomePrices: '["0.5","0.5"]',
      closed: false,
      active: true,
      acceptingOrders: true,
      resolvedBy: '',
      orderPriceMinTickSize: 0.01,
      umaResolutionStatus: '',
      line: -3.5,
    } as unknown as PolymarketApiEvent['markets'][number];
    const event: PolymarketApiEvent = {
      id: 'spread-event',
      slug: 'knicks-vs-spurs',
      title: 'Knicks vs. Spurs',
      description: 'Game description',
      icon: 'icon.png',
      closed: false,
      active: true,
      series: [],
      markets: [marketWithoutGroupItemTitle],
      tags: [],
      liquidity: 100,
      volume: 100,
    };

    expect(() => parsePolymarketEvents([event], 'sports')).not.toThrow();

    const [parsedMarket] = parsePolymarketEvents([event], 'sports');

    expect(parsedMarket.outcomes[0].groupItemTitle).toBe('Knicks 3.5');
  });

  it.each(['map_handicap', 'round_handicap_game_2'])(
    'keeps the handicap sign in %s titles',
    (sportsMarketType) => {
      const handicapMarket = {
        conditionId: 'handicap-condition',
        question: 'Map Handicap: GenOne (-1.5) vs NEW VISION (+1.5)',
        description: 'Handicap market',
        icon: 'icon.png',
        image: 'image.png',
        groupItemTitle: 'Map Handicap: GenOne (-1.5) vs NEW VISION (+1.5)',
        sportsMarketType,
        status: 'open',
        volumeNum: 100,
        liquidity: 100,
        negRisk: false,
        clobTokenIds: '["token-g1","token-newvis"]',
        outcomes: '["GenOne","NEW VISION"]',
        outcomePrices: '["0.5","0.5"]',
        closed: false,
        active: true,
        acceptingOrders: true,
        resolvedBy: '',
        orderPriceMinTickSize: 0.01,
        umaResolutionStatus: '',
        line: -1.5,
      } as unknown as PolymarketApiEvent['markets'][number];
      const event: PolymarketApiEvent = {
        id: 'handicap-event',
        slug: 'cs2-g1-newvis-2026-07-28',
        title: 'GenOne vs. NEW VISION',
        description: 'Game description',
        icon: 'icon.png',
        closed: false,
        active: true,
        series: [],
        markets: [handicapMarket],
        tags: [],
        liquidity: 100,
        volume: 100,
      };

      const [parsedMarket] = parsePolymarketEvents([event], 'sports');

      expect(parsedMarket.outcomes[0].groupItemTitle).toBe(
        'Map Handicap: GenOne (-1.5) vs NEW VISION (+1.5)',
      );
      expect(
        parsedMarket.outcomes[0].tokens.map((token) => token.title),
      ).toEqual(['GenOne -1.5', 'NEW VISION +1.5']);
    },
  );

  it('parses crypto up/down price to beat from event metadata', () => {
    const event: PolymarketApiEvent = {
      id: 'crypto-event',
      slug: 'bitcoin-up-or-down-may-26-2026-7pm-et',
      title: 'Bitcoin Up or Down - May 26, 7PM ET',
      description: 'Description',
      icon: '',
      closed: false,
      active: true,
      series: [
        {
          id: '10114',
          slug: 'btc-up-or-down-hourly',
          title: 'BTC Up or Down Hourly',
          recurrence: 'hourly',
        },
      ],
      markets: [],
      tags: [
        { id: 'crypto', label: 'Crypto', slug: 'crypto' },
        { id: 'up-or-down', label: 'Up or Down', slug: 'up-or-down' },
      ],
      liquidity: 0,
      volume: 0,
      eventMetadata: {
        priceToBeat: 75749.02,
      },
    };

    expect(parsePolymarketEvents([event], 'crypto')).toEqual([
      expect.objectContaining({
        id: 'crypto-event',
        priceToBeat: 75749.02,
      }),
    ]);
  });

  it('falls back to pendingPriceToBeat when the endpoint omits priceToBeat', () => {
    // `GET /events/:id`, used by the details screen, only returns
    // `pendingPriceToBeat` while a window is live.
    const event: PolymarketApiEvent = {
      id: 'gold-event',
      slug: 'xau-updown-15m-1795464000',
      title: 'Gold Up or Down 15m',
      description: 'Description',
      icon: '',
      closed: false,
      active: true,
      series: [
        {
          id: '12967',
          slug: 'xau-up-or-down-15m',
          title: 'Gold Up or Down 15m',
          recurrence: '15m',
        },
      ],
      markets: [],
      tags: [
        { id: 'crypto', label: 'Crypto', slug: 'crypto' },
        { id: 'up-or-down', label: 'Up or Down', slug: 'up-or-down' },
      ],
      liquidity: 0,
      volume: 0,
      eventMetadata: {
        pendingPriceToBeat: 3643.22,
      },
    };

    expect(parsePolymarketEvents([event], 'crypto')).toEqual([
      expect.objectContaining({
        id: 'gold-event',
        priceToBeat: 3643.22,
      }),
    ]);
  });

  it('prefers priceToBeat over pendingPriceToBeat', () => {
    const event: PolymarketApiEvent = {
      id: 'gold-event-both',
      slug: 'xau-updown-15m-1795464000',
      title: 'Gold Up or Down 15m',
      description: 'Description',
      icon: '',
      closed: false,
      active: true,
      series: [],
      markets: [],
      tags: [],
      liquidity: 0,
      volume: 0,
      eventMetadata: {
        priceToBeat: 3643.22,
        pendingPriceToBeat: 3600,
      },
    };

    expect(parsePolymarketEvents([event], 'crypto')).toEqual([
      expect.objectContaining({ priceToBeat: 3643.22 }),
    ]);
  });

  it('parses startTime from event.startTime and falls back to markets[0].eventStartTime', () => {
    const eventWithStartTime: PolymarketApiEvent = {
      id: 'gold-event-start-time',
      slug: 'xau-updown-15m-1795464000',
      title: 'Gold Up or Down 15m',
      description: 'Description',
      icon: '',
      closed: false,
      active: true,
      startTime: '2026-11-10T23:15:00Z',
      series: [],
      markets: [
        {
          ...createPolymarketApiMarket(),
          eventStartTime: '2026-11-10T23:00:00Z',
        },
      ],
      tags: [],
      liquidity: 0,
      volume: 0,
    };
    const eventWithMarketStartTime: PolymarketApiEvent = {
      ...eventWithStartTime,
      id: 'gold-event-market-start-time',
      startTime: undefined,
      markets: [
        {
          ...createPolymarketApiMarket(),
          eventStartTime: '2026-11-10T23:15:00Z',
        },
      ],
    };
    const eventWithoutStartTime: PolymarketApiEvent = {
      ...eventWithStartTime,
      id: 'gold-event-no-start-time',
      startTime: undefined,
      markets: [],
    };

    expect(
      parsePolymarketEvents(
        [eventWithStartTime, eventWithMarketStartTime, eventWithoutStartTime],
        'crypto',
      ),
    ).toEqual([
      expect.objectContaining({
        id: 'gold-event-start-time',
        startTime: '2026-11-10T23:15:00Z',
      }),
      expect.objectContaining({
        id: 'gold-event-market-start-time',
        startTime: '2026-11-10T23:15:00Z',
      }),
      expect.not.objectContaining({ startTime: expect.anything() }),
    ]);
  });

  it.each([
    ['zero', 0],
    ['negative', -1],
    ['not a number', 'n/a'],
  ])(
    'ignores a %s pendingPriceToBeat',
    (_label, pendingPriceToBeat: number | string) => {
      const event: PolymarketApiEvent = {
        id: 'gold-event-invalid',
        slug: 'xau-updown-15m-1795464000',
        title: 'Gold Up or Down 15m',
        description: 'Description',
        icon: '',
        closed: false,
        active: true,
        series: [],
        markets: [],
        tags: [],
        liquidity: 0,
        volume: 0,
        eventMetadata: { pendingPriceToBeat },
      };

      expect(parsePolymarketEvents([event], 'crypto')).toEqual([
        expect.not.objectContaining({ priceToBeat: expect.anything() }),
      ]);
    },
  );

  it('parses the TWAP window from Polymarket crypto market config', () => {
    const event: PolymarketApiEvent = {
      id: 'crypto-twap-event',
      slug: 'btc-updown-5m',
      title: 'Bitcoin Up or Down',
      description: 'Description',
      icon: '',
      closed: false,
      active: true,
      series: [
        {
          id: 'series',
          slug: 'btc-up-or-down-5m',
          title: 'BTC Up or Down 5m',
          recurrence: '5m',
        },
      ],
      markets: [
        {
          ...createPolymarketApiMarket(),
          cryptoMarketConfig: {
            twapEnabled: true,
            twapLookbackSeconds: 30,
          },
        },
      ],
      tags: [
        { id: 'crypto', label: 'Crypto', slug: 'crypto' },
        { id: 'up-or-down', label: 'Up or Down', slug: 'up-or-down' },
      ],
      liquidity: 0,
      volume: 0,
      eventMetadata: { priceToBeat: 65000 },
    };

    expect(parsePolymarketEvents([event], 'crypto')).toEqual([
      expect.objectContaining({
        priceToBeat: 65000,
        twapWindowSeconds: 30,
      }),
    ]);
  });

  it('leaves non-TWAP markets unchanged', () => {
    const event: PolymarketApiEvent = {
      id: 'crypto-hourly-event',
      slug: 'btc-updown-hourly',
      title: 'Bitcoin Up or Down',
      description: 'Description',
      icon: '',
      closed: false,
      active: true,
      series: [],
      markets: [
        {
          ...createPolymarketApiMarket(),
          cryptoMarketConfig: {
            twapEnabled: false,
            twapLookbackSeconds: null,
          },
        },
      ],
      tags: [],
      liquidity: 0,
      volume: 0,
    };

    expect(parsePolymarketEvents([event], 'crypto')[0]).not.toHaveProperty(
      'twapWindowSeconds',
    );
  });
});

describe('parseCryptoPriceProvider', () => {
  // resolutionSource values copied from live Gamma events on 2026-11-09.
  it.each([
    [
      'btc-up-or-down-5m',
      'https://data.chain.link/streams/btc-usd',
      'chainlink',
    ],
    [
      'btc-up-or-down-15m',
      'https://data.chain.link/streams/btc-usd-twap-60s-streams',
      'chainlink',
    ],
    [
      'btc-up-or-down-4h',
      'https://data.chain.link/streams/btc-usd-twap-60s-streams',
      'chainlink',
    ],
    [
      'btc-up-or-down-hourly',
      'https://www.binance.com/en/trade/BTC_USDT',
      'binance',
    ],
    [
      'btc-up-or-down-daily',
      'https://www.binance.com/en/trade/BTC_USDT',
      'binance',
    ],
    [
      'hype-up-or-down-hourly',
      'https://www.binance.com/en/futures/HYPEUSDT',
      'binance',
    ],
  ])('reads %s settled on %s as %s', (_series, resolutionSource, provider) => {
    expect(parseCryptoPriceProvider({}, [{ resolutionSource }])).toBe(provider);
  });

  it.each([
    ['a Pyth source', 'https://pythdata.app/explore/Equity.US.AAPL%2FUSD'],
    ['a look-alike host', 'https://binance.com.example.org/trade'],
    ['an empty source', ''],
    ['no source', null],
  ])('returns undefined for %s', (_case, resolutionSource) => {
    expect(
      parseCryptoPriceProvider({ resolutionSource }, [{ resolutionSource }]),
    ).toBeUndefined();
  });

  it('prefers the market source over the event source', () => {
    expect(
      parseCryptoPriceProvider(
        { resolutionSource: 'https://data.chain.link/streams/btc-usd' },
        [{ resolutionSource: 'https://www.binance.com/en/trade/BTC_USDT' }],
      ),
    ).toBe('binance');
  });

  it('falls back to the event source when markets carry none', () => {
    expect(
      parseCryptoPriceProvider(
        { resolutionSource: 'https://www.binance.com/en/trade/ETH_USDT' },
        [{ resolutionSource: '' }],
      ),
    ).toBe('binance');
  });

  it('sets the provider on a parsed hourly crypto market', () => {
    const event: PolymarketApiEvent = {
      id: 'crypto-hourly-event',
      slug: 'bitcoin-up-or-down-november-9-2026-1pm-et',
      title: 'Bitcoin Up or Down',
      description: 'Description',
      icon: '',
      closed: false,
      active: true,
      series: [],
      markets: [
        {
          ...createPolymarketApiMarket(),
          resolutionSource: 'https://www.binance.com/en/trade/BTC_USDT',
        },
      ],
      tags: [],
      liquidity: 0,
      volume: 0,
    };

    expect(parsePolymarketEvents([event], 'crypto')[0]).toEqual(
      expect.objectContaining({ cryptoPriceProvider: 'binance' }),
    );
  });

  describe('a crypto up/down market without a known vendor', () => {
    const cryptoEvent = (
      id: string,
      resolutionSource?: string,
    ): PolymarketApiEvent => ({
      id,
      slug: 'btc-updown-5m-1763000000',
      title: 'Bitcoin Up or Down',
      description: 'Description',
      icon: '',
      closed: false,
      active: true,
      series: [
        {
          id: 'series',
          slug: 'btc-up-or-down-5m',
          title: 'BTC Up or Down 5m',
          recurrence: '5m',
        },
      ],
      markets: [{ ...createPolymarketApiMarket(), resolutionSource }],
      tags: [
        { id: 'crypto', label: 'Crypto', slug: 'crypto' },
        { id: 'up-or-down', label: 'Up or Down', slug: 'up-or-down' },
      ],
      liquidity: 0,
      volume: 0,
    });

    beforeEach(() => {
      jest.mocked(captureMessage).mockClear();
    });

    it.each([
      ['an unknown', 'unknown-source-event', 'https://pythdata.app/BTC'],
      ['a missing', 'missing-source-event', undefined],
    ])(
      'warns Sentry once for %s resolution source',
      (_case, id, resolutionSource) => {
        const event = cryptoEvent(id, resolutionSource);

        parsePolymarketEvents([event], 'crypto');
        parsePolymarketEvents([event], 'crypto');

        expect(jest.mocked(captureMessage).mock.calls).toEqual([
          [
            'Polymarket: crypto market settles on an unknown vendor',
            {
              level: 'warning',
              tags: { feature: 'Predict', provider: 'polymarket' },
              contexts: {
                parsePolymarketEvents: {
                  marketId: id,
                  slug: 'btc-updown-5m-1763000000',
                  symbol: 'BTC',
                  resolutionSource: resolutionSource ?? null,
                  defaultProvider: 'chainlink',
                },
              },
            },
          ],
        ]);
      },
    );

    it('does not warn for a known vendor or a market that is not crypto up/down', () => {
      parsePolymarketEvents(
        [
          cryptoEvent(
            'chainlink-source-event',
            'https://data.chain.link/streams/btc-usd',
          ),
          { ...cryptoEvent('not-crypto-event'), tags: [] },
        ],
        'crypto',
      );

      expect(jest.mocked(captureMessage)).not.toHaveBeenCalled();
    });
  });
});

describe('mapPolymarketPositionsV2', () => {
  const row: PolymarketPositionV2 = {
    condition_id: '0xcondition',
    event_id: 'event-1',
    icon: 'icon.png',
    title: 'Market',
    slug: 'market-slug',
    event_slug: 'event-slug',
    current_size: 20,
    outcome: 'Yes',
    outcome_index: 1,
    unrealized_pnl: 5,
    current_price: 0.75,
    current_value: 15,
    entry_cost_usdc: 10,
    avg_price: 0.5,
    redeemable: true,
    negative_risk: true,
    realized_pnl: 2,
    end_date: '2026-12-31',
    token_id: 'token-1',
  };

  it('maps snake_case v2 fields to the v1-shaped camelCase DTO', () => {
    expect(mapPolymarketPositionsV2([row])).toEqual([
      {
        conditionId: '0xcondition',
        eventId: 'event-1',
        icon: 'icon.png',
        title: 'Market',
        slug: 'market-slug',
        eventSlug: 'event-slug',
        size: 20,
        outcome: 'Yes',
        outcomeIndex: 1,
        cashPnl: 5,
        curPrice: 0.75,
        currentValue: 15,
        percentPnl: 50,
        initialValue: 10,
        avgPrice: 0.5,
        redeemable: true,
        negativeRisk: true,
        realizedPnl: 2,
        endDate: '2026-12-31',
        asset: 'token-1',
      },
    ]);
  });

  it('derives percentPnl with the portfolio formula and guards a zero cost basis', () => {
    expect(
      mapPolymarketPositionsV2([
        { ...row, current_value: 12, entry_cost_usdc: 8 },
      ])[0].percentPnl,
    ).toBe(50);
    expect(
      mapPolymarketPositionsV2([{ ...row, entry_cost_usdc: 0 }])[0].percentPnl,
    ).toBe(0);
  });

  it('coerces a missing unrealized_pnl to zero cashPnl', () => {
    expect(
      mapPolymarketPositionsV2([{ ...row, unrealized_pnl: null }])[0].cashPnl,
    ).toBe(0);
  });

  it('coerces missing current_size/current_price to zero so live-sync math stays finite', () => {
    // `size`/`cur_price` are v1 names; v2 sends `current_size`/`current_price`.
    // Mapping a missing field to undefined previously poisoned the live-price
    // sync (size * bestBid === NaN) into an infinite render loop.
    const mapped = mapPolymarketPositionsV2([
      {
        ...row,
        current_size: undefined as unknown as number,
        current_price: undefined as unknown as number,
      },
    ])[0];
    expect(mapped.size).toBe(0);
    expect(mapped.curPrice).toBe(0);
  });
});

describe('mapPolymarketActivityV2', () => {
  const row: PolymarketActivityV2 = {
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
    token_id: 'token-1',
  };

  it('maps snake_case v2 fields to the v1-shaped camelCase DTO', () => {
    expect(mapPolymarketActivityV2([row])).toEqual([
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
    ]);
  });

  it('drops lost redeems (zero payout) but keeps winning redeems', () => {
    // The last row simulates a malformed row with no payout field at all.
    const rows = [
      row,
      { ...row, type: 'REDEEM', usdc_size: 0 },
      { ...row, type: 'REDEEM', usdc_size: 25 },
      { ...row, type: 'REDEEM', usdc_size: undefined },
    ] as PolymarketActivityV2[];

    const mapped = mapPolymarketActivityV2(rows);

    expect(mapped).toHaveLength(2);
    expect(mapped[0]).toMatchObject({ type: 'TRADE' });
    expect(mapped[1]).toMatchObject({ type: 'REDEEM', usdcSize: 25 });
  });
});

describe('parsePolymarketMarket market version', () => {
  const event = {
    id: 'event-1',
    description: 'Description',
  } as PolymarketApiEvent;
  const createVersionedMarket = (
    overrides: Partial<PolymarketApiMarket> = {},
  ): PolymarketApiMarket => ({
    ...createPolymarketApiMarket(),
    clobTokenIds: '["ctf-yes","ctf-no"]',
    outcomes: '["Yes","No"]',
    outcomePrices: '["0.5","0.5"]',
    ...overrides,
  });

  it('copies the Gamma version onto the parsed market', () => {
    const parsed = parsePolymarketMarket(
      createVersionedMarket({ version: 'v2' }),
      event,
    );

    expect(parsed.version).toBe('v2');
  });

  it('uses positionIds for outcome token ids on v2 markets', () => {
    const parsed = parsePolymarketMarket(
      createVersionedMarket({
        version: 'v2',
        positionIds: '["pos-yes","pos-no"]',
      }),
      event,
    );

    expect(parsed.tokens.map((token) => token.id)).toEqual([
      'pos-yes',
      'pos-no',
    ]);
  });

  it('uses native-array positionIds for outcome token ids on v2 markets', () => {
    const parsed = parsePolymarketMarket(
      createVersionedMarket({
        version: 'v2',
        positionIds: ['pos-yes', 'pos-no'],
      }),
      event,
    );

    expect(parsed.tokens.map((token) => token.id)).toEqual([
      'pos-yes',
      'pos-no',
    ]);
  });

  it('yields no outcome token ids when a v2 market has no positionIds', () => {
    const parsed = parsePolymarketMarket(
      createVersionedMarket({ version: 'v2' }),
      event,
    );

    expect(parsed.tokens).toEqual([]);
  });

  it('keeps clobTokenIds for v1 markets', () => {
    const parsed = parsePolymarketMarket(
      createVersionedMarket({ version: 'v1' }),
      event,
    );

    expect(parsed.tokens.map((token) => token.id)).toEqual([
      'ctf-yes',
      'ctf-no',
    ]);
  });

  it('keeps clobTokenIds when the version is missing', () => {
    const parsed = parsePolymarketMarket(createVersionedMarket(), event);

    expect(parsed.tokens.map((token) => token.id)).toEqual([
      'ctf-yes',
      'ctf-no',
    ]);
  });

  it('keeps clobTokenIds for v1 markets even when positionIds are present', () => {
    const parsed = parsePolymarketMarket(
      createVersionedMarket({
        version: 'v1',
        positionIds: '["pos-yes","pos-no"]',
      }),
      event,
    );

    expect(parsed.tokens.map((token) => token.id)).toEqual([
      'ctf-yes',
      'ctf-no',
    ]);
  });

  it('keeps clobTokenIds when the version is missing even when positionIds are present', () => {
    const parsed = parsePolymarketMarket(
      createVersionedMarket({ positionIds: '["pos-yes","pos-no"]' }),
      event,
    );

    expect(parsed.tokens.map((token) => token.id)).toEqual([
      'ctf-yes',
      'ctf-no',
    ]);
  });

  it.each(['inactive', 'active', 'resolved'])(
    'reads the Protocol V2 resolutionStatus "%s" on v2 markets',
    (resolutionStatus) => {
      const parsed = parsePolymarketMarket(
        createVersionedMarket({
          version: 'v2',
          resolutionStatus,
          umaResolutionStatus: 'proposed',
        }),
        event,
      );

      expect(parsed.resolutionStatus).toBe(resolutionStatus);
    },
  );

  it('leaves resolutionStatus undefined when a v2 market has none', () => {
    const parsed = parsePolymarketMarket(
      createVersionedMarket({
        version: 'v2',
        resolutionStatus: null,
        umaResolutionStatus: 'resolved',
      }),
      event,
    );

    expect(parsed.resolutionStatus).toBeUndefined();
  });

  it.each([
    ['v1', 'v1'],
    ['missing', undefined],
    ['unknown', 'v3'],
  ])('reads umaResolutionStatus when the version is %s', (_label, version) => {
    const parsed = parsePolymarketMarket(
      createVersionedMarket({
        version,
        resolutionStatus: 'active',
        umaResolutionStatus: 'resolved',
      }),
      event,
    );

    expect(parsed.resolutionStatus).toBe('resolved');
  });
});

describe('calculateFees', () => {
  it('degrades to standard fees when the waiver lookup fails', async () => {
    mockFetch.mockRejectedValue(new Error('gamma unavailable'));

    const { fees } = await calculateFees({
      feeCollection: {
        enabled: true,
        collector: '0x9cNcwJegqX3hyKLM8jb9vpxUtqMVBetNhhF97k5Xy',
        metamaskFee: 0.01,
        providerFee: 0.02,
        waiveList: ['some-waived-slug'],
        executors: [],
        permit2Enabled: false,
      },
      marketId: 'some-market',
      userBetAmount: 10,
    });

    expect(fees.metamaskFee).toBeCloseTo(0.1);
    expect(fees.providerFee).toBeCloseTo(0.2);
    expect(fees.totalFee).toBeCloseTo(0.3);
  });
});

describe('toBytes31ConditionId', () => {
  it('passes a bytes31 condition id through unchanged', () => {
    const value = `0x${'ab'.repeat(31)}`;

    expect(toBytes31ConditionId(value)).toBe(value);
  });

  it('narrows a padded bytes32 condition id when the final byte is zero', () => {
    expect(toBytes31ConditionId(`0x${'ab'.repeat(31)}00`)).toBe(
      `0x${'ab'.repeat(31)}`,
    );
  });

  it('accepts uppercase hex digits', () => {
    const value = `0x${'AB'.repeat(31)}`;

    expect(toBytes31ConditionId(value)).toBe(value);
  });

  it('throws for a padded bytes32 condition id with a non-zero final byte', () => {
    expect(() => toBytes31ConditionId(`0x${'ab'.repeat(31)}01`)).toThrow(
      'Cannot narrow condition id to bytes31',
    );
  });

  it('throws for values that are neither bytes31 nor padded bytes32', () => {
    expect(() => toBytes31ConditionId('0x1234')).toThrow(
      'Cannot narrow condition id to bytes31',
    );
    expect(() => toBytes31ConditionId('not-a-hex-value')).toThrow(
      'Cannot narrow condition id to bytes31',
    );
  });
});

describe('encodeRouterRedeem', () => {
  const redeemInterface = new Interface([
    'function redeem(bytes31 conditionId, uint256 outcomeIndex, uint256 amount)',
  ]);
  const conditionId = `0x${'cd'.repeat(31)}`;

  it('encodes the Router redeem call with a bytes31 condition id, outcome index, and base-unit amount', () => {
    // Snapshot: selector 0xd217a3cc, bytes31 word right-padded with 00,
    // outcomeIndex 0, amount 1000000 (0xf4240).
    const expectedCalldata =
      '0xd217a3cc' +
      'cd'.repeat(31) +
      '00' +
      '0'.repeat(64) +
      '0'.repeat(59) +
      'f4240';

    expect(
      encodeRouterRedeem({
        conditionId,
        outcomeIndex: 0,
        amount: 1000000,
      }),
    ).toBe(expectedCalldata);
  });

  it('narrows a padded bytes32 condition id before encoding', () => {
    const data = encodeRouterRedeem({
      conditionId: `${conditionId}00`,
      outcomeIndex: 1,
      amount: '2500000',
    });
    const [decodedConditionId, outcomeIndex, amount] =
      redeemInterface.decodeFunctionData('redeem', data);

    expect(decodedConditionId).toBe(conditionId);
    expect(String(outcomeIndex)).toBe('1');
    expect(String(amount)).toBe('2500000');
  });

  it('throws when the condition id cannot be narrowed', () => {
    expect(() =>
      encodeRouterRedeem({
        conditionId: `${conditionId}01`,
        outcomeIndex: 0,
        amount: 1000000,
      }),
    ).toThrow('Cannot narrow condition id to bytes31');
  });
});
