import type {
  AuthorComment,
  CommentEngagement,
  Position,
  PositionsResponse,
  Trade,
} from '../client/types';
import { createProfileSummary } from './profiles';

const openedAt = 1_735_819_200;

export const createCommentEngagement = (
  overrides: Partial<CommentEngagement> = {},
): CommentEngagement => ({
  reactions: [],
  userReaction: null,
  ...overrides,
});

export const createAuthorComment = (
  overrides: Partial<AuthorComment> = {},
): AuthorComment => ({
  uid: '40000000-0000-4000-8000-000000000001',
  text: 'Testing a small position.',
  timestamp: openedAt + 60,
  sourceLanguage: null,
  translations: {},
  engagement: createCommentEngagement({ replyCount: 0 }),
  ...overrides,
});

export const createTrade = ({
  comments = [createAuthorComment()],
  ...overrides
}: Partial<Trade> = {}): Trade => ({
  direction: 'buy',
  intent: 'enter',
  action: 'opened',
  category: 'spot',
  classification: 'spot',
  perpPositionType: null,
  perpLeverage: null,
  tokenAmount: 10,
  usdCost: 20,
  marketCap: null,
  timestamp: openedAt,
  transactionHash: 'ab'.repeat(32),
  comment: comments[0] ?? null,
  comments,
  ...overrides,
});

const basePosition = (): Position => ({
  positionId: '30000000-0000-4000-8000-000000000001',
  profileId: createProfileSummary().profileId,
  tokenSymbol: 'FOLD',
  tokenName: 'Paper Fold',
  tokenAddress: `0x${'ac'.repeat(20)}`,
  tokenImageUrl: 'https://images.example.invalid/fold.png',
  chain: 'base',
  positionAmount: 10,
  isOpen: true,
  flags: [],
  boughtUsd: 20,
  soldUsd: 0,
  realizedPnl: 0,
  costBasis: 20,
  copyCount: 0,
  trades: [createTrade()],
  lastTradeAt: openedAt,
  perpPositionType: null,
  perpLeverage: null,
  positionAmountWithLeverage: null,
  marginUsd: 20,
  costBasisWithLeverage: null,
});

export const createPosition = (
  overrides: Partial<Position> = {},
): Position => ({
  ...basePosition(),
  currentValueUSD: 25,
  positionValueUSD: 25,
  pnlValueUsd: 5,
  pnlPercent: 25,
  ...overrides,
});

/** A 3× long with $20 margin and $60 opening notional. */
export const createPerpPosition = (
  overrides: Partial<Position> = {},
): Position => ({
  ...basePosition(),
  positionId: '30000000-0000-4000-8000-000000000002',
  chain: 'hyperliquid',
  tokenAddress: 'FOLD',
  perpPositionType: 'long',
  perpLeverage: 3,
  positionAmountWithLeverage: 30,
  costBasisWithLeverage: 60,
  currentValueUSD: 35,
  positionValueUSD: 75,
  pnlValueUsd: 15,
  pnlPercent: 75,
  trades: [
    createTrade({
      category: 'perp',
      classification: 'perp',
      perpPositionType: 'long',
      perpLeverage: 3,
      transactionHash: 'fa'.repeat(32),
      comments: [],
    }),
  ],
  ...overrides,
});

/** Indexed ETH long for the Perps post-fill and sharing flows. */
export const mockSocialOpenPosition = (
  overrides: Partial<Position> = {},
): Position =>
  createPerpPosition({
    tokenAddress: 'ETH',
    tokenName: 'Ethereum',
    tokenSymbol: 'ETH',
    tokenImageUrl: 'https://images.example.invalid/eth.png',
    ...overrides,
  });

/** The v1 list has no live pricing fields or computedAt. */
export const createClosedPosition = (
  overrides: Partial<Position> = {},
): Position => {
  const closedAt = openedAt + 1800;
  const position = basePosition();
  return {
    ...position,
    positionAmount: 0,
    isOpen: false,
    soldUsd: 25,
    realizedPnl: 5,
    costBasis: 0,
    marginUsd: 0,
    lastTradeAt: closedAt,
    trades: [
      ...position.trades,
      createTrade({
        direction: 'sell',
        intent: 'exit',
        action: 'closed',
        usdCost: 25,
        timestamp: closedAt,
        transactionHash: 'cd'.repeat(32),
        comments: [],
      }),
    ],
    ...overrides,
  };
};

export const createPositionsResponse = (
  overrides: Partial<PositionsResponse> = {},
): PositionsResponse => ({
  positions: [createPosition()],
  pagination: { hasMore: false },
  computedAt: '2025-01-02T12:02:00.000Z',
  ...overrides,
});

export const createClosedPositionsResponse = (
  overrides: Partial<PositionsResponse> = {},
): PositionsResponse => ({
  positions: [createClosedPosition()],
  pagination: { hasMore: false },
  ...overrides,
});
