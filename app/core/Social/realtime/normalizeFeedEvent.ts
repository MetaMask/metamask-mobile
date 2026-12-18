import type {
  AuthorComment,
  CommentEngagement,
  FeedActorSummary,
  FeedItem,
  Position,
  ProfileIdentity,
  Trade,
} from '../client/types';

export interface SocialPositionEvent {
  version: 1;
  kind: 'feed-item';
  eventId: string;
  feedItemId: string;
  revision: number;
  occurredAt: string;
  data: Pick<FeedItem, 'positionId' | 'lastTradeAt'> & Partial<FeedItem>;
}

export interface SocialFeedEvent extends SocialPositionEvent {
  data: FeedItem;
}

type HydratedTrade = Omit<Trade, 'comments' | 'comment'> & {
  lifecycle?: Trade['action'];
  comments: (Pick<
    AuthorComment,
    'uid' | 'timestamp' | 'sourceLanguage' | 'translations'
  > & {
    commentText: string;
    metrics: CommentEngagement;
    replies?: unknown[];
  })[];
};

interface HydratedPosition {
  itemId: string;
  timestamp: number;
  cardLatestTradeAt: number;
  imageUrl?: string | null;
  actor: {
    address: string;
    name: string;
    images: { sm: string | null; raw: string | null };
    profile: ProfileIdentity & {
      id: string;
      metadata: Pick<
        FeedActorSummary,
        | 'winRate30d'
        | 'pnl30d'
        | 'volumeUsd30d'
        | 'volumeUsd7d'
        | 'tradeCount30d'
      >;
    };
    followerCount?: number | null;
  };
  metadata: Pick<
    FeedItem,
    | 'tokenSymbol'
    | 'tokenName'
    | 'tokenAddress'
    | 'positionAmount'
    | 'perpPositionType'
    | 'perpLeverage'
    | 'positionAmountWithLeverage'
  > & {
    tokenChain: string;
    positionStats: {
      boughtUSD: number | null;
      soldUSD: number | null;
      realizedGainsUSD: number | null;
      holdingsCostBasisUSD: number | null;
      holdingsCostBasisUSDWithLeverage?: number | null;
      receivedCostBasisUSD: number | null;
      holdingReceivedCostBasisUSD: number | null;
      isOpen: boolean;
    };
    trades: HydratedTrade[];
  };
  metrics: { commentCount: number; replyCount: number; copyCount?: number };
  authorComment?: AuthorComment | null;
  flags?: string[] | null;
  firstTradeAt?: number | null;
  holdTimeMs?: number | null;
  entryPriceUsd?: number | null;
  currentValueUSD?: number | null;
  positionValueUSD?: number | null;
  pnlValueUsd?: number | null;
  pnlPercent?: number | null;
}

// Missing fields must not erase HTTP values. Explicit nulls clear them.
function defined<Fields extends object>(fields: Fields): Fields {
  return Object.fromEntries(
    Object.entries(fields).filter(([, value]) => value !== undefined),
  ) as Fields;
}

function normalizeActor({
  profile,
  images,
  address,
  name,
  followerCount,
}: HydratedPosition['actor']): FeedActorSummary {
  const { metadata } = profile;
  return defined({
    profileId: profile.id,
    address,
    name,
    imageUrl: images.sm ?? images.raw,
    followerCount,
    displayName: profile.displayName,
    bio: profile.bio,
    createdAt: profile.createdAt,
    updatedAt: profile.updatedAt,
    connectedToX: profile.connectedToX,
    verified: profile.verified,
    tradingPrivacy: profile.tradingPrivacy,
    winRate30d: metadata.winRate30d ?? null,
    pnl30d: metadata.pnl30d ?? null,
    volumeUsd30d: metadata.volumeUsd30d ?? null,
    volumeUsd7d: metadata.volumeUsd7d ?? null,
    tradeCount30d: metadata.tradeCount30d ?? null,
  });
}

function normalizeTrade({
  comments,
  lifecycle,
  ...trade
}: HydratedTrade): Trade {
  const normalized = comments.map((comment) => ({
    uid: comment.uid,
    text: comment.commentText,
    timestamp: comment.timestamp,
    sourceLanguage: comment.sourceLanguage ?? null,
    translations: comment.translations ?? {},
    engagement: {
      reactions: comment.metrics.reactions,
      userReaction: comment.metrics.userReaction,
      replyCount: comment.replies?.length ?? 0,
    },
  }));
  return {
    ...trade,
    ...(trade.classification && { category: trade.classification }),
    ...(lifecycle && { action: lifecycle }),
    comments: normalized,
    comment: normalized[0] ?? null,
  };
}

const sum = (a: number | null, b: number | null): number | null =>
  a === null || b === null ? null : a + b;

function normalizePosition(raw: HydratedPosition): FeedItem {
  const { metadata, metrics } = raw;
  const stats = metadata.positionStats;
  return defined({
    positionId: raw.itemId,
    tokenSymbol: metadata.tokenSymbol,
    tokenName: metadata.tokenName,
    tokenAddress: metadata.tokenAddress,
    chain: metadata.tokenChain,
    positionAmount: metadata.positionAmount,
    isOpen: stats.isOpen,
    boughtUsd: sum(stats.boughtUSD, stats.receivedCostBasisUSD),
    soldUsd: stats.soldUSD,
    realizedPnl: stats.realizedGainsUSD,
    costBasis: sum(
      stats.holdingsCostBasisUSD,
      stats.holdingReceivedCostBasisUSD,
    ),
    marginUsd: stats.holdingsCostBasisUSD,
    costBasisWithLeverage: stats.holdingsCostBasisUSDWithLeverage,
    trades: metadata.trades.map(normalizeTrade),
    lastTradeAt: raw.cardLatestTradeAt,
    tokenImageUrl: raw.imageUrl,
    perpPositionType: metadata.perpPositionType,
    perpLeverage: metadata.perpLeverage,
    positionAmountWithLeverage: metadata.positionAmountWithLeverage,
    actor: normalizeActor(raw.actor),
    timestamp: raw.timestamp,
    authorComment: raw.authorComment,
    commentCount: metrics.commentCount,
    replyCount: metrics.replyCount,
    copyCount: metrics.copyCount ?? 0,
    firstTradeAt: raw.firstTradeAt,
    holdTimeMs: raw.holdTimeMs,
    entryPriceUsd: raw.entryPriceUsd,
    flags: raw.flags,
    currentValueUSD: raw.currentValueUSD,
    positionValueUSD: raw.positionValueUSD,
    pnlValueUsd: raw.pnlValueUsd,
    pnlPercent: raw.pnlPercent,
  });
}

const isId = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0;

/** A partial flat revision can patch a known position but cannot create a card. */
export function isFeedEvent(
  event: SocialPositionEvent,
): event is SocialFeedEvent {
  const { data } = event;
  return (
    isId(data.actor?.profileId) &&
    Number.isFinite(data.timestamp) &&
    isPosition(data)
  );
}

export function isPosition(
  data: SocialPositionEvent['data'],
): data is Position {
  return (
    typeof data.tokenSymbol === 'string' &&
    typeof data.tokenName === 'string' &&
    typeof data.tokenAddress === 'string' &&
    typeof data.chain === 'string' &&
    Array.isArray(data.trades) &&
    Number.isFinite(data.positionAmount) &&
    data.boughtUsd !== undefined &&
    data.soldUsd !== undefined &&
    data.costBasis !== undefined &&
    data.realizedPnl !== undefined
  );
}

/** Normalize one entry at a time so malformed siblings cannot discard a batch. */
export function normalizeFeedEvent(
  value: unknown,
): SocialPositionEvent | undefined {
  const event = value as SocialPositionEvent | null;
  if (
    event?.version !== 1 ||
    event.kind !== 'feed-item' ||
    !isId(event.feedItemId) ||
    !isId(event.eventId) ||
    !Number.isSafeInteger(event.revision) ||
    event.revision < 1 ||
    !isId(event.occurredAt) ||
    !Number.isFinite(Date.parse(event.occurredAt)) ||
    !event.data ||
    typeof event.data !== 'object'
  ) {
    return undefined;
  }

  try {
    const data =
      'metadata' in event.data
        ? normalizePosition(event.data as unknown as HydratedPosition)
        : event.data;
    if (
      !isId(data.positionId) ||
      !Number.isFinite(data.lastTradeAt) ||
      (data.trades !== undefined &&
        (!Array.isArray(data.trades) ||
          data.trades.some((trade) => !Number.isFinite(trade?.timestamp)))) ||
      (data.positionAmount !== undefined &&
        !Number.isFinite(data.positionAmount)) ||
      ![
        data.boughtUsd,
        data.soldUsd,
        data.costBasis,
        data.realizedPnl,
        data.currentValueUSD,
        data.positionValueUSD,
        data.pnlValueUsd,
        data.pnlPercent,
      ].every((amount) => amount == null || Number.isFinite(amount))
    ) {
      return undefined;
    }
    return { ...event, data };
  } catch {
    return undefined;
  }
}
