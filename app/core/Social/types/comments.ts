import type { CommentEngagement, ThumbnailUrls } from './engagement';
import type { FeedItem } from './feed';
import type { ProfileIdentity, TraderStats } from './profiles';

export interface ReactToCommentOptions {
  commentId: string;
  emotion: string;
}
export interface RemoveCommentReactionOptions {
  commentId: string;
}
export interface TranslateCommentOptions {
  commentId: string;
  targetLanguage: string;
}

export type TradeInFlight = { tokenAddress: string } & (
  | { chain: string; transactionHash: string; orderId?: never }
  | { chain: 'hyperliquid'; orderId: string; transactionHash?: never }
);

export type CreateSwapCommentOptions = {
  commentText: string;
  source?: string;
} & (
  | { positionUid: string; tradeInFlight?: never }
  | { tradeInFlight: TradeInFlight; positionUid?: never }
);

type AuthorMetadata = Omit<TraderStats, 'medianHoldMinutes'> & {
  farcasterUsername: string | null;
  farcasterId: number | null;
  lensHandle: string | null;
  ensName: string | null;
  twitterHandle: string | null;
  xHandle: string | null;
  debankName: string | null;
  hlName: string | null;
  snsName: string | null;
  commentCount30d: number | null;
  volumeUsd7d?: number | null;
  medianHoldingTimeMinutes: number | null;
};

export type SwapCommentAuthor = ProfileIdentity & {
  id: string;
  name: string;
  images?: ThumbnailUrls;
  addresses?: string[];
  externalId?: string;
  metadata?: AuthorMetadata;
  isNSFW?: false | { nsfwImage: boolean; nsfwText: boolean };
};

type CommentReply = CommentEngagement & {
  id: string;
  text: string;
  author: SwapCommentAuthor;
  timestamp: number;
  translations: Record<string, string>;
};

export interface SwapCommentResponse {
  uid: string;
  /** Opaque ID, empty for an unfilled Hyperliquid order. */
  transactionHash: string;
  chain: string;
  tokenAddress: string;
  commentText: string;
  sourceLanguage?: string | null;
  translations?: Record<string, string>;
  author: SwapCommentAuthor;
  timestamp: number;
  isAppUserComment: boolean;
  metrics: CommentEngagement;
  replies?: CommentReply[];
  /** Both are null pending indexing; a known position may still have no card. */
  positionUid?: string | null;
  feedItem?: FeedItem | null;
}
