import type { CaipAssetTypeOrId, CaipChainId } from '@metamask/utils';
import type { AuthorComment } from './engagement';
import type { Position } from './positions';
import type { ProfileSummary } from './profiles';

export type FeedActorSummary = ProfileSummary & {
  winRate30d?: number | null;
  pnl30d?: number | null;
  volumeUsd30d?: number | null;
  volumeUsd7d?: number | null;
  tradeCount30d?: number | null;
  followerCount?: number | null;
};

export type FeedItem = Position & {
  actor: FeedActorSummary;
  /** Unix seconds. */
  timestamp: number;
  authorComment?: AuthorComment | null;
  commentCount?: number;
  replyCount?: number;
  firstTradeAt?: number | null;
  holdTimeMs?: number | null;
  entryPriceUsd?: number | null;
  /** The all, trending and following_v1 feeds can have several rows per position. */
  feedItemId?: string;
  eventId?: string;
  revision?: number;
  occurredAt?: string;
};

export interface FeedPagination {
  olderCursor: string | null;
  newerCursor: string | null;
}

export interface FeedResponse {
  items: FeedItem[];
  pagination: FeedPagination;
}

export type FeedScope =
  | 'following'
  | 'following_v1'
  | 'leaderboard'
  | 'all'
  | 'trending';

interface FeedPageOptions {
  limit?: number;
  olderThan?: string;
  newerThan?: string;
}

export type FetchFeedOptions = FeedPageOptions & {
  scope?: FeedScope;
  chains?: readonly CaipChainId[];
  assetIds?: readonly CaipAssetTypeOrId[];
  profileId?: string;
  commentedOnly?: boolean;
};

export interface FetchFeedItemByCommentIdOptions {
  commentId: string;
}

export type FetchTraderFeedOptions = FeedPageOptions & {
  addressOrId: string;
  commentedOnly?: boolean;
};

export type TokenFeedChain =
  | 'base'
  | 'bsc'
  | 'ethereum'
  | 'hyperliquid'
  | 'robinhood'
  | 'solana';

export type TokenFeedStatus = 'open' | 'closed';

export type FetchTokenFeedOptions = FeedPageOptions & {
  chain: TokenFeedChain;
  contractAddress: string;
  status?: TokenFeedStatus;
};
