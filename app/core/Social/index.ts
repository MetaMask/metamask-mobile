// Engine composition
export { SocialDataService } from './SocialDataService';
export type {
  SocialDataServiceActions,
  SocialDataServiceEvents,
  SocialDataServiceMessenger,
} from './SocialDataService';

// Session
export {
  ensureSocialSession,
  getSocialScope,
  isSocialReady,
  onSocialSessionReset,
  resetSocialSession,
  startSocialSession,
} from './session/lifecycle';
export {
  useSocialReady,
  useSocialScope,
  useSocialSessionPending,
} from './session/hooks';
export type { SocialScope } from './session/viewer';
export { resolveSocialProfileId } from './session/resolveSocialProfileId';
export { getSocialProfileId } from './session/getSocialProfileId';

// Errors and reporting
export {
  POSITION_CLOSED_CUTOFF_ERROR_CODE,
  extractSocialHttpStatus,
  isSocialCancellation,
  isTraderDataUnavailable,
} from './errors';

// Profiles
export type {
  FetchLeaderboardOptions,
  ProfileSummary,
  TraderProfileResponse,
} from './types/profiles';
export {
  buildVerifiedAddressMatcher,
  partitionVerifiedRows,
} from './domain/verifiedAddresses';
export type { VerifiableRow } from './domain/verifiedAddresses';
export {
  flattenTraderPositionPages,
  getTraderPositionKey,
  invalidateTraderPositions,
  paginatedTraderPositionsOptions,
  perpsShareProfileOptions,
  prefetchTraderProfileData,
  replaceFirstTraderPositionsPage,
  traderPositionsOptions,
  traderProfileOptions,
} from './queries/profiles';
export type {
  TraderPositionsInfiniteData,
  TraderPositionsStatus,
} from './queries/profiles';

// Positions
export {
  DEVELOPER_POSITION_FLAG,
  INSIDER_POSITION_FLAG,
} from './types/positions';
export type { Position, Trade, TradeAction } from './types/positions';
export type { LargestPositionsResponse, OpenPositionPnl } from './types';
export { resolvePositionAuthorProfileId } from './domain/positionOwnership';
export {
  openPositionForAssetOptions,
  positionByIdOptions,
} from './queries/positions';

// Rankings and holders
export { leaderboardOptions } from './queries/leaderboard';
export {
  followingTokenPositionsOptions,
  selectFollowingTokenPositions,
  tokenHoldersOptions,
} from './queries/holders';

// Reference data
export type {
  QuoteTokensResponse,
  SupportedNetworksResponse,
} from './types/reference';
export {
  quoteTokensOptions,
  supportedNetworksOptions,
} from './queries/rankings';

// Feed
export type { FeedActorSummary, FeedItem, FeedResponse } from './types/feed';
export {
  FEED_CAIP2_CHAINS,
  HYPERLIQUID_CAIP2_CHAIN_ID,
  HYPERLIQUID_CHAIN_NAME,
  chainNameToId,
  isSupportedChain,
} from './domain/feedNetworks';
export { FEED_PAGE_LIMIT } from './queries/feedPagination';
export {
  toFeedAssetId,
  toSocialFeedItemMatcher,
  toSocialFeedRealtimeScope,
  toSocialFeedRequest,
} from './queries/socialFeedSource';
export type {
  SocialFeedQuery,
  SocialFeedSource,
} from './queries/socialFeedSource';
export {
  invalidateFollowingFeed,
  sharedPostOptions,
  socialFeedOptions,
} from './queries/feed';
export type { FeedWindow } from './queries/feed';

// Realtime
export { useSocialRealtimeActive } from './realtime';
export type { SocialFeedEvent } from './realtime/normalizeFeedEvent';
export { acquireSocialRealtime } from './realtime/SocialRealtime';
export type { SocialFeedRealtimeScope } from './realtime/SocialRealtime';
export {
  acquireLivePosition,
  livePositionOptions,
  mergeLivePosition,
} from './realtime/livePosition';
export {
  SOCIAL_FEED_REALTIME_BUFFER_SIZE,
  isNewerThanServer,
  mergeRealtimeFeedItem,
} from './queries/socialFeedRealtime';
export type { PendingRealtimeEvent } from './queries/socialFeedRealtime';
export { observeRealtimeFeed } from './queries/socialFeedRealtimeObserver';

// Following
export type { FollowersResponse, FollowingResponse } from './types/following';
export {
  followMutationKey,
  followMutationOptions,
  followersOptions,
  followingKey,
  followingOptions,
  isFollowPending,
  isFollowingComplete,
  refreshNotificationPreferencesCache,
  traderFollowingOptions,
} from './queries/following';
export type { FollowIntent } from './queries/following';

// Comments and reactions
export type {
  SwapCommentResponse,
  TradeInFlight,
  TranslateCommentOptions,
} from './types/comments';
export type {
  AuthorComment,
  CommentReaction,
  CommentTranslation,
} from './types/engagement';
export {
  createSwapComment,
  isCommentSubmissionUnconfirmed,
  pendingPostsOptions,
} from './queries/comments';
export {
  changeCommentReaction,
  keepReactionOrder,
  optimisticCommentReaction,
  requestCommentTranslation,
} from './queries/engagement';

// Moderation
export type { BlockOptions } from './types/moderation';
export {
  SOCIAL_APPEAL_DESCRIPTION_MAX_LENGTH,
  SOCIAL_APPEAL_EMAIL_MAX_LENGTH,
  blockListOptions,
  blockedIds,
  changeSocialBlock,
  moderationStatusOptions,
  submitSocialAppeal,
} from './queries/moderation';

// Copy trading
export type { CopyTradeOrigin } from './domain/copyTradeIntent';
export { postCopyTradeIntent } from './queries/copyTradeIntent';

// Sharing
export type { SocialOgImageRequest } from './types/ogImages';
export { createSocialOgImage } from './queries/sharing';

// GIFs
export type { GifPageResponse } from './types/gifs';
export { gifPagesOptions, klipyGifPagesOptions } from './queries/gifs';
