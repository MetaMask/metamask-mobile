import {
  classifyPredictBuyFailure,
  getClaimErrorMessage,
  mapClaimFailureReason,
  parseAnalyticsProperties,
  sanitizePredictFailureReason,
} from './analytics';
import {
  Recurrence,
  type PredictMarket,
  type PredictOutcomeToken,
} from '../types';
import type { PredictEntryPoint } from '../types/navigation';

jest.mock('../constants/eventNames', () => ({
  PredictEventValues: {
    ENTRY_POINT: {
      PREDICT_FEED: 'predict_feed',
    },
    TRANSACTION_TYPE: {
      MM_PREDICT_BUY: 'mm_predict_buy',
    },
    MARKET_TYPE: {
      BINARY: 'binary',
      MULTI_OUTCOME: 'multi-outcome',
    },
    OUTCOME_VERSION: {
      V1: 'v1',
      V2: 'v2',
      MIXED: 'mixed',
    },
    CLAIM_FAILURE_REASON: {
      PENDING_RESOLUTION: 'pending_resolution',
      INSUFFICIENT_GAS: 'insufficient_gas',
      GAS_FEE_TOKEN_UNAVAILABLE: 'gas_fee_token_unavailable',
      NETWORK_ERROR: 'network_error',
      USER_REJECTED: 'user_rejected',
      MARKET_UNAVAILABLE: 'market_unavailable',
      UNKNOWN: 'unknown',
    },
    FAILURE_STAGE: {
      SWAP: 'swap',
      ORDER: 'order',
    },
    FAILURE_CATEGORY: {
      GAS_LIMIT: 'gas_limit',
      INSUFFICIENT_BALANCE: 'insufficient_balance',
      NOT_ELIGIBLE: 'not_eligible',
      NO_MATCH: 'no_match',
      RELAYER: 'relayer',
      NETWORK: 'network',
      USER_REJECTED: 'user_rejected',
      OTHER: 'other',
    },
  },
}));

describe('parseAnalyticsProperties', () => {
  const createMockMarket = (
    overrides?: Partial<PredictMarket>,
  ): PredictMarket => ({
    id: 'market-123',
    title: 'Test Market',
    category: 'sports',
    tags: ['tag1', 'tag2'],
    liquidity: 1000,
    volume: 5000,
    slug: 'test-market',
    providerId: 'provider-1',
    description: 'Test market description',
    image: 'https://example.com/market.png',
    status: 'open',
    recurrence: Recurrence.NONE,
    outcomes: [
      {
        id: 'outcome-1',
        title: 'Yes',
        image: 'image-url',
        tokens: [],
        groupItemTitle: '',
        providerId: 'provider-1',
        marketId: 'market-123',
        description: '',
        status: 'open',
        volume: 0,
      },
    ],
    game: {
      id: 'game-123',
      startTime: '2024-01-01T00:00:00Z',
      league: 'nfl',
      status: 'ongoing',
      period: '2',
      elapsed: '10:30',
      endTime: undefined,
      score: null,
      homeTeam: {
        id: 'team-1',
        name: 'Home Team',
        logo: 'https://example.com/home.png',
        abbreviation: 'HT',
        color: 'color-default',
        alias: 'Home',
      },
      awayTeam: {
        id: 'team-2',
        name: 'Away Team',
        logo: 'https://example.com/away.png',
        abbreviation: 'AT',
        color: 'color-inverse',
        alias: 'Away',
      },
    },
    ...overrides,
  });

  const createMockOutcomeToken = (
    overrides?: Partial<PredictOutcomeToken>,
  ): PredictOutcomeToken => ({
    id: 'token-123',
    title: 'Yes',
    price: 0.65,
    ...overrides,
  });

  describe('with all fields populated', () => {
    it('returns all properties from market, outcome token, and entry point', () => {
      const market = createMockMarket();
      const outcomeToken = createMockOutcomeToken();
      const entryPoint: PredictEntryPoint = 'predict_market_details';

      const result = parseAnalyticsProperties(market, outcomeToken, entryPoint);

      expect(result).toEqual({
        marketId: 'market-123',
        marketTitle: 'Test Market',
        marketCategory: 'sports',
        marketTags: ['tag1', 'tag2'],
        entryPoint: 'predict_market_details',
        transactionType: 'mm_predict_buy',
        liquidity: 1000,
        volume: 5000,
        sharePrice: 0.65,
        marketType: 'binary',
        outcome: 'yes',
        marketSlug: 'test-market',
        gameId: 'game-123',
        gameStartTime: '2024-01-01T00:00:00Z',
        gameLeague: 'nfl',
        gameStatus: 'ongoing',
        gamePeriod: '2',
        gameClock: '10:30',
      });
    });
  });

  describe('with undefined market', () => {
    it('returns undefined for market-related properties', () => {
      const outcomeToken = createMockOutcomeToken();
      const entryPoint: PredictEntryPoint = 'predict_feed';

      const result = parseAnalyticsProperties(
        undefined,
        outcomeToken,
        entryPoint,
      );

      expect(result.marketId).toBeUndefined();
      expect(result.marketTitle).toBeUndefined();
      expect(result.marketCategory).toBeUndefined();
      expect(result.marketTags).toBeUndefined();
      expect(result.liquidity).toBeUndefined();
      expect(result.volume).toBeUndefined();
      expect(result.marketSlug).toBeUndefined();
      expect(result.gameId).toBeUndefined();
      expect(result.gameStartTime).toBeUndefined();
      expect(result.gameLeague).toBeUndefined();
      expect(result.gameStatus).toBeUndefined();
      expect(result.gamePeriod).toBeUndefined();
      expect(result.gameClock).toBeUndefined();
    });

    it('still returns transaction type and outcome token properties', () => {
      const outcomeToken = createMockOutcomeToken();
      const entryPoint: PredictEntryPoint = 'predict_feed';

      const result = parseAnalyticsProperties(
        undefined,
        outcomeToken,
        entryPoint,
      );

      expect(result.transactionType).toBe('mm_predict_buy');
      expect(result.sharePrice).toBe(0.65);
      expect(result.outcome).toBe('yes');
    });
  });

  describe('with undefined outcome token', () => {
    it('returns undefined for outcome token properties', () => {
      const market = createMockMarket();
      const entryPoint: PredictEntryPoint = 'predict_feed';

      const result = parseAnalyticsProperties(market, undefined, entryPoint);

      expect(result.sharePrice).toBeUndefined();
      expect(result.outcome).toBeUndefined();
    });

    it('still returns market properties', () => {
      const market = createMockMarket();
      const entryPoint: PredictEntryPoint = 'predict_feed';

      const result = parseAnalyticsProperties(market, undefined, entryPoint);

      expect(result.marketId).toBe('market-123');
      expect(result.marketTitle).toBe('Test Market');
      expect(result.marketType).toBe('binary');
    });
  });

  describe('outcome version', () => {
    it.each([
      ['v2', 'v2'],
      ['v1', 'v1'],
      [undefined, 'v1'],
    ])(
      'sets outcomeVersion from outcome version %s to %s',
      (version, expected) => {
        const result = parseAnalyticsProperties(
          createMockMarket(),
          createMockOutcomeToken(),
          undefined,
          undefined,
          undefined,
          { version },
        );

        expect(result.outcomeVersion).toBe(expected);
      },
    );

    it('omits outcomeVersion when the outcome is not provided', () => {
      const result = parseAnalyticsProperties(
        createMockMarket(),
        createMockOutcomeToken(),
        undefined,
      );

      expect(result).not.toHaveProperty('outcomeVersion');
    });
  });

  describe('with undefined entry point', () => {
    it('defaults to PREDICT_FEED entry point', () => {
      const market = createMockMarket();
      const outcomeToken = createMockOutcomeToken();

      const result = parseAnalyticsProperties(market, outcomeToken, undefined);

      expect(result.entryPoint).toBe('predict_feed');
    });
  });

  describe('with feed tab and screen context', () => {
    it('includes predictFeedTab and predictScreen when provided', () => {
      const market = createMockMarket();
      const outcomeToken = createMockOutcomeToken();

      const result = parseAnalyticsProperties(
        market,
        outcomeToken,
        'predict_feed',
        'sports',
        'predict_positions_screen',
      );

      expect(result.predictFeedTab).toBe('sports');
      expect(result.predictScreen).toBe('predict_positions_screen');
    });

    it('includes only predictFeedTab when screen is omitted', () => {
      const market = createMockMarket();
      const outcomeToken = createMockOutcomeToken();

      const result = parseAnalyticsProperties(
        market,
        outcomeToken,
        'predict_feed',
        'trending',
      );

      expect(result.predictFeedTab).toBe('trending');
      expect(result).not.toHaveProperty('predictScreen');
    });

    it('omits both properties when not provided', () => {
      const market = createMockMarket();
      const outcomeToken = createMockOutcomeToken();

      const result = parseAnalyticsProperties(
        market,
        outcomeToken,
        'predict_feed',
      );

      expect(result).not.toHaveProperty('predictFeedTab');
      expect(result).not.toHaveProperty('predictScreen');
    });
  });

  describe('market type detection', () => {
    it('returns BINARY type when market has single outcome', () => {
      const market = createMockMarket({
        outcomes: [
          {
            id: 'outcome-1',
            title: 'Yes',
            image: 'image-url',
            tokens: [],
            groupItemTitle: '',
            providerId: 'provider-1',
            marketId: 'market-123',
            description: '',
            status: 'open',
            volume: 0,
          },
        ],
      });
      const outcomeToken = createMockOutcomeToken();

      const result = parseAnalyticsProperties(
        market,
        outcomeToken,
        'predict_feed',
      );

      expect(result.marketType).toBe('binary');
    });

    it('returns MULTI_OUTCOME type when market has multiple outcomes', () => {
      const market = createMockMarket({
        outcomes: [
          {
            id: 'outcome-1',
            title: 'Yes',
            image: 'image-url',
            tokens: [],
            groupItemTitle: '',
            providerId: 'provider-1',
            marketId: 'market-123',
            description: '',
            status: 'open',
            volume: 0,
          },
          {
            id: 'outcome-2',
            title: 'No',
            image: 'image-url',
            tokens: [],
            groupItemTitle: '',
            providerId: 'provider-1',
            marketId: 'market-123',
            description: '',
            status: 'open',
            volume: 0,
          },
          {
            id: 'outcome-3',
            title: 'Maybe',
            image: 'image-url',
            tokens: [],
            groupItemTitle: '',
            providerId: 'provider-1',
            marketId: 'market-123',
            description: '',
            status: 'open',
            volume: 0,
          },
        ],
      });
      const outcomeToken = createMockOutcomeToken();

      const result = parseAnalyticsProperties(
        market,
        outcomeToken,
        'predict_feed',
      );

      expect(result.marketType).toBe('multi-outcome');
    });
  });

  describe('outcome title case conversion', () => {
    it('converts outcome title to lowercase', () => {
      const market = createMockMarket();
      const outcomeToken = createMockOutcomeToken({ title: 'YES' });

      const result = parseAnalyticsProperties(
        market,
        outcomeToken,
        'predict_feed',
      );

      expect(result.outcome).toBe('yes');
    });

    it('handles mixed case outcome titles', () => {
      const market = createMockMarket();
      const outcomeToken = createMockOutcomeToken({ title: 'MayBe' });

      const result = parseAnalyticsProperties(
        market,
        outcomeToken,
        'predict_feed',
      );

      expect(result.outcome).toBe('maybe');
    });
  });

  describe('with game fields present', () => {
    it('includes all game properties when present', () => {
      const market = createMockMarket({
        game: {
          id: 'game-456',
          startTime: '2024-02-15T18:00:00Z',
          league: 'nba',
          status: 'scheduled',
          period: '1',
          elapsed: '5:45',
          endTime: undefined,
          score: null,
          homeTeam: {
            id: 'team-1',
            name: 'Home Team',
            logo: 'https://example.com/home.png',
            abbreviation: 'HT',
            color: 'color-default',
            alias: 'Home',
          },
          awayTeam: {
            id: 'team-2',
            name: 'Away Team',
            logo: 'https://example.com/away.png',
            abbreviation: 'AT',
            color: 'color-inverse',
            alias: 'Away',
          },
        },
      });
      const outcomeToken = createMockOutcomeToken();

      const result = parseAnalyticsProperties(
        market,
        outcomeToken,
        'predict_feed',
      );

      expect(result.gameId).toBe('game-456');
      expect(result.gameStartTime).toBe('2024-02-15T18:00:00Z');
      expect(result.gameLeague).toBe('nba');
      expect(result.gameStatus).toBe('scheduled');
      expect(result.gamePeriod).toBe('1');
      expect(result.gameClock).toBe('5:45');
    });
  });

  describe('with undefined game fields', () => {
    it('returns undefined for game properties when game is undefined', () => {
      const market = createMockMarket({ game: undefined });
      const outcomeToken = createMockOutcomeToken();

      const result = parseAnalyticsProperties(
        market,
        outcomeToken,
        'predict_feed',
      );

      expect(result.gameId).toBeUndefined();
      expect(result.gameStartTime).toBeUndefined();
      expect(result.gameLeague).toBeUndefined();
      expect(result.gameStatus).toBeUndefined();
      expect(result.gamePeriod).toBeUndefined();
      expect(result.gameClock).toBeUndefined();
    });
  });

  describe('edge cases', () => {
    it('handles all parameters as undefined', () => {
      const result = parseAnalyticsProperties(undefined, undefined, undefined);

      expect(result.entryPoint).toBe('predict_feed');
      expect(result.transactionType).toBe('mm_predict_buy');
      expect(result.marketId).toBeUndefined();
      expect(result.sharePrice).toBeUndefined();
    });

    it('handles empty market tags array', () => {
      const market = createMockMarket({ tags: [] });
      const outcomeToken = createMockOutcomeToken();

      const result = parseAnalyticsProperties(
        market,
        outcomeToken,
        'predict_feed',
      );

      expect(result.marketTags).toEqual([]);
    });

    it('handles zero liquidity and volume', () => {
      const market = createMockMarket({ liquidity: 0, volume: 0 });
      const outcomeToken = createMockOutcomeToken();

      const result = parseAnalyticsProperties(
        market,
        outcomeToken,
        'predict_feed',
      );

      expect(result.liquidity).toBe(0);
      expect(result.volume).toBe(0);
    });

    it('handles zero share price', () => {
      const market = createMockMarket();
      const outcomeToken = createMockOutcomeToken({ price: 0 });

      const result = parseAnalyticsProperties(
        market,
        outcomeToken,
        'predict_feed',
      );

      expect(result.sharePrice).toBe(0);
    });
  });

  describe('share price source (buy side)', () => {
    it('tracks the ask (buyPrice) as sharePrice when present, not the mid', () => {
      const market = createMockMarket();
      // Wide spread: mid 0.63, ask 0.92 -> analytics must record the ask.
      const outcomeToken = createMockOutcomeToken({
        price: 0.63,
        buyPrice: 0.92,
      });

      const result = parseAnalyticsProperties(
        market,
        outcomeToken,
        'predict_feed',
      );

      expect(result.sharePrice).toBe(0.92);
    });

    it('falls back to the mid price when buyPrice is absent', () => {
      const market = createMockMarket();
      const outcomeToken = createMockOutcomeToken({ price: 0.63 });

      const result = parseAnalyticsProperties(
        market,
        outcomeToken,
        'predict_feed',
      );

      expect(result.sharePrice).toBe(0.63);
    });
  });

  describe('mapClaimFailureReason', () => {
    it.each([
      ['PREDICT_MARKET_UNAVAILABLE', 'market_unavailable'],
      ['PREDICT_MARKET_PENDING_RESOLUTION', 'pending_resolution'],
      ['Market is pending resolution', 'pending_resolution'],
      ['No claimable positions found', 'pending_resolution'],
      ['Tried to claim but no positions were won', 'pending_resolution'],
      ['User denied transaction signature', 'user_rejected'],
      ['User rejected the request', 'user_rejected'],
      [
        'Gas fee token not found and insufficient native balance',
        'gas_fee_token_unavailable',
      ],
      ['insufficient funds for gas', 'insufficient_gas'],
      [
        'insufficient funds for gas * price + value: balance 0, tx cost 21000',
        'insufficient_gas',
      ],
      ['insufficient funds for intrinsic transaction cost', 'insufficient_gas'],
      ['insufficient funds for transfer', 'insufficient_gas'],
      ['InsufficientFunds', 'insufficient_gas'],
      ['INSUFFICIENT FUNDS', 'insufficient_gas'],
      ['Insufficient gas for transaction', 'insufficient_gas'],
      ['out of gas', 'insufficient_gas'],
      ['gas required exceeds allowance (30000000)', 'insufficient_gas'],
      ['intrinsic gas too low', 'insufficient_gas'],
      ['insufficient allowance', 'unknown'],
      ['network request failed', 'network_error'],
      ['Request timed out', 'network_error'],
      ['failed to fetch', 'network_error'],
      ['Something unexpected happened', 'unknown'],
    ])('maps "%s" to "%s"', (message, expected) => {
      expect(mapClaimFailureReason(new Error(message))).toBe(expected);
    });

    it('maps gas fee token message case-insensitively', () => {
      const message = 'GAS FEE TOKEN NOT FOUND and insufficient native balance';

      const result = mapClaimFailureReason(message);

      expect(result).toBe('gas_fee_token_unavailable');
    });

    it('prioritizes user rejection over gas fee token unavailability', () => {
      const error = new Error(
        'User rejected the request: Gas fee token not found and insufficient native balance',
      );

      const result = mapClaimFailureReason(error);

      expect(result).toBe('user_rejected');
    });

    it('accepts a raw string message', () => {
      expect(mapClaimFailureReason('out of gas')).toBe('insufficient_gas');
    });

    it('returns unknown for undefined or non-error values', () => {
      expect(mapClaimFailureReason(undefined)).toBe('unknown');
      expect(mapClaimFailureReason({ some: 'object' })).toBe('unknown');
    });
  });

  describe('getClaimErrorMessage', () => {
    it('returns the message of an Error', () => {
      expect(getClaimErrorMessage(new Error('out of gas'))).toBe('out of gas');
    });

    it('returns a string error as is', () => {
      expect(getClaimErrorMessage('out of gas')).toBe('out of gas');
    });

    it.each([undefined, null, 42, { message: 'out of gas' }])(
      'returns an empty string for %p',
      (error) => {
        expect(getClaimErrorMessage(error)).toBe('');
      },
    );
  });

  describe('classifyPredictBuyFailure', () => {
    it.each([
      ['RPC transaction gas limit too high', 'gas_limit'],
      ['insufficient balance for bet', 'insufficient_balance'],
      ['PREDICT_NOT_ELIGIBLE', 'not_eligible'],
      ['PREDICT_BUY_ORDER_NOT_FULLY_FILLED', 'no_match'],
      ['Polymarket relayer unavailable', 'relayer'],
      ['Network request timed out', 'network'],
      ['User rejected the request', 'user_rejected'],
      ['Unexpected provider error', 'other'],
    ])('maps "%s" to "%s"', (message, expected) => {
      const result = classifyPredictBuyFailure(new Error(message), 'order');

      expect(result.failureCategory).toBe(expected);
    });

    it('marks no-match failures as retryable', () => {
      const result = classifyPredictBuyFailure(
        new Error('PREDICT_BUY_ORDER_NOT_FULLY_FILLED'),
        'order',
      );

      expect(result.isRetryable).toBe(true);
      expect(result.isUserRejected).toBe(false);
    });

    it('marks provider rejection code as user rejected', () => {
      const result = classifyPredictBuyFailure(
        { code: 4001, message: 'Request rejected' },
        'swap',
      );

      expect(result.failureCategory).toBe('user_rejected');
      expect(result.isUserRejected).toBe(true);
    });
  });

  describe('sanitizePredictFailureReason', () => {
    it('removes HTML and limits output to 255 characters', () => {
      const result = sanitizePredictFailureReason(
        `<html>${'failure '.repeat(80)}</html>`,
      );

      expect(result).not.toContain('<html>');
      expect(result).toHaveLength(255);
    });

    it('extracts a message from a JSON error without sending the full payload', () => {
      const result = sanitizePredictFailureReason(
        JSON.stringify({
          message: 'Relayer request failed',
          response: { privatePayload: 'do-not-send' },
        }),
      );

      expect(result).toBe('Relayer request failed');
    });

    it('redacts addresses, URLs, and credentials', () => {
      const result = sanitizePredictFailureReason(
        'Request https://rpc.example/path failed for 0x1111111111111111111111111111111111111111 token=secret',
      );

      expect(result).toBe(
        'Request [redacted] failed for [redacted] token=[redacted]',
      );
    });

    it('redacts transaction hashes', () => {
      const txHash = `0x${'ab'.repeat(32)}`;

      const result = sanitizePredictFailureReason(
        `Transaction ${txHash} reverted`,
      );

      expect(result).toBe('Transaction [redacted] reverted');
    });

    it('redacts calldata-padded addresses and long hex blobs case-insensitively', () => {
      const paddedAddress = `0x${'0'.repeat(24)}${'A1b2C3d4E5'.repeat(4)}`;
      const calldata = `0X${'DEADBEEF'.repeat(17)}`;

      const result = sanitizePredictFailureReason(
        `call failed for ${paddedAddress} with data ${calldata}`,
      );

      expect(result).toBe('call failed for [redacted] with data [redacted]');
    });

    it('keeps short hex values such as error selectors', () => {
      const result = sanitizePredictFailureReason(
        'execution reverted: 0x08c379a0',
      );

      expect(result).toBe('execution reverted: 0x08c379a0');
    });

    it('redacts have/want balance amounts and keeps the surrounding words', () => {
      const result = sanitizePredictFailureReason(
        'insufficient funds for intrinsic transaction cost: have 1234567 want 7654321',
      );

      expect(result).toBe(
        'insufficient funds for intrinsic transaction cost: have [redacted] want [redacted]',
      );
    });

    it('redacts decimal and hex have/want amounts case-insensitively', () => {
      const result = sanitizePredictFailureReason(
        'Insufficient funds: HAVE 0.0042 Want 0x1bc16d674ec80000',
      );

      expect(result).toBe(
        'Insufficient funds: HAVE [redacted] Want [redacted]',
      );
    });

    it.each([
      ['balance: 123456', 'balance: [redacted]'],
      ['balance 0.0042 ETH', 'balance [redacted]'],
      ['Balance=1,234.56 USDC.e', 'Balance=[redacted]'],
      ['required: 1000000000000000000 wei', 'required: [redacted]'],
      ['available 25.5 USDC', 'available [redacted]'],
      ['allowance=0x0de0b6b3a7640000', 'allowance=[redacted]'],
      ['needed 1e18', 'needed [redacted]'],
      ['balance: 500n', 'balance: [redacted]'],
      ['tx cost 21000', 'tx cost [redacted]'],
      ['overshot=0x5208', 'overshot=[redacted]'],
    ])('redacts the labeled amount in "%s"', (input, expected) => {
      const result = sanitizePredictFailureReason(input);

      expect(result).toBe(expected);
    });

    it('redacts every labeled amount in a single message', () => {
      const result = sanitizePredictFailureReason(
        'Not enough USDC: balance 10.5, required 20, available 3 USDC',
      );

      expect(result).toBe(
        'Not enough USDC: balance [redacted], required [redacted], available [redacted]',
      );
    });

    it('redacts balance, tx cost, and overshot in a Geth txpool error', () => {
      const result = sanitizePredictFailureReason(
        'insufficient funds for gas * price + value: balance 1234567, tx cost 2000000, overshot 765433',
      );

      expect(result).toBe(
        'insufficient funds for gas * price + value: balance [redacted], tx cost [redacted], overshot [redacted]',
      );
    });

    it.each([
      'Gas fee token not found and insufficient native balance',
      'insufficient funds for gas * price + value',
      'execution reverted: 0x08c379a0',
      'Request failed with status 500',
      'RPC error code -32000: header not found',
      'gas required exceeds allowance (30000000)',
    ])('leaves non-balance text untouched in "%s"', (input) => {
      const result = sanitizePredictFailureReason(input);

      expect(result).toBe(input);
    });
  });
});
