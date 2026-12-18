// Session
export {
  ensureSocialSession,
  getSocialScope,
  isSocialReady,
  onSocialSessionReset,
  startSocialSession,
  useSocialReady,
  useSocialScope,
  useSocialSessionPending,
} from './session';
export type { SocialScope } from './session';
export { getSocialProfileId } from './session/getSocialProfileId';

// Errors and reporting
export {
  isSocialCancellation,
  isTraderDataUnavailable,
} from './client/SocialApiError';
export { extractHttpStatus, reportSocialFailure } from './telemetry/requests';
export type { SocialFailureContext } from './telemetry/requests';

// Profiles
export type {
  FetchLeaderboardOptions,
  ProfileSummary,
  TraderProfileResponse,
} from './client/types/profiles';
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
} from './client/types/positions';
export type { Position, Trade, TradeAction } from './client/types/positions';
export type {
  LargestPositionsResponse,
  OpenPositionPnl,
} from './client/endpoints/positions';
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
export type { SupportedNetworksResponse } from './client/types/reference';
export { supportedNetworksOptions } from './queries/rankings';

// Feed
export type {
  FeedActorSummary,
  FeedItem,
  FeedResponse,
} from './client/types/feed';
export {
  FEED_CAIP2_CHAINS,
  FEED_PAGE_LIMIT,
  HYPERLIQUID_CAIP2_CHAIN_ID,
  HYPERLIQUID_CHAIN_NAME,
  chainNameToId,
  isSupportedChain,
} from './queries/feedConstants';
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
  feedPrefix,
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
export type {
  FollowersResponse,
  FollowingResponse,
} from './client/types/following';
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
export type { AuthorComment } from './client/types/engagement';
export { pendingPostsOptions } from './queries/comments';
