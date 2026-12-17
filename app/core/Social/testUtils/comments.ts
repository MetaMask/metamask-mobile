import type {
  CommentTranslation,
  CopyTradeIntentResponse,
  SwapCommentResponse,
} from '../client/types';
import { createTraderFeedItem } from './feed';
import {
  createAuthorComment,
  createCommentEngagement,
  createTrade,
} from './positions';
import { createProfileSummary, createSwapCommentAuthor } from './profiles';

export const createSwapCommentResponse = (
  overrides: Partial<SwapCommentResponse> = {},
): SwapCommentResponse => {
  const base = createAuthorComment();
  const comment = {
    ...base,
    uid: overrides.uid ?? base.uid,
    text: overrides.commentText ?? base.text,
    timestamp: overrides.timestamp ?? base.timestamp,
  };
  // The card is ready before the new comment is indexed on its fill.
  const feedItem = createTraderFeedItem({
    authorComment: comment,
    commentCount: 0,
    trades: [createTrade({ comments: [] })],
    ...(overrides.positionUid && { positionId: overrides.positionUid }),
  });
  return {
    uid: comment.uid,
    transactionHash: 'ef'.repeat(32),
    chain: feedItem.chain,
    tokenAddress: feedItem.tokenAddress,
    commentText: comment.text,
    author: createSwapCommentAuthor(),
    timestamp: comment.timestamp,
    isAppUserComment: true,
    sourceLanguage: null,
    translations: {},
    metrics: createCommentEngagement(),
    positionUid: feedItem.positionId,
    feedItem: overrides.positionUid === null ? null : feedItem,
    ...overrides,
  };
};

export const createPendingSwapCommentResponse = (
  overrides: Partial<SwapCommentResponse> = {},
): SwapCommentResponse =>
  createSwapCommentResponse({
    chain: 'hyperliquid',
    tokenAddress: 'FOLD',
    transactionHash: '',
    positionUid: null,
    feedItem: null,
    ...overrides,
  });

export const createCommentTranslation = (
  overrides: Partial<CommentTranslation> = {},
): CommentTranslation => {
  const text = 'Je teste une petite position.';
  return {
    uid: createAuthorComment().uid,
    sourceLanguage: 'en',
    translations: { fr: text },
    text,
    ...overrides,
  };
};

export const createCopyTradeIntentResponse = (
  overrides: Partial<CopyTradeIntentResponse> = {},
): CopyTradeIntentResponse => ({
  id: '50000000-0000-4000-8000-000000000001',
  origin: { kind: 'comment', id: createAuthorComment().uid },
  copierAccount: {
    profileId: '10000000-0000-4000-8000-000000000002',
    caip10: `eip155:8453:0x${'ba'.repeat(20)}`,
  },
  sourceAccount: {
    profileId: createProfileSummary().profileId,
    caip10: `eip155:8453:0x${'bc'.repeat(20)}`,
  },
  execution: { product: 'swaps', quoteId: 'paper-fold-quote-1' },
  payoutEligibility: { status: 'payable', reason: 'comment_source' },
  createdAt: '2025-01-02T12:03:00.000Z',
  ...overrides,
});
