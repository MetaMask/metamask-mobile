// Session
export {
  getSocialScope,
  isSocialReady,
  startSocialSession,
  useSocialReady,
  useSocialScope,
} from './session';

// Errors and reporting
export { isTraderDataUnavailable } from './client/SocialApiError';

// Positions
export type { Trade } from './client/types/positions';
export type { LargestPositionsResponse } from './client/endpoints/positions';

// Rankings and holders
export {
  followingTokenPositionsOptions,
  selectFollowingTokenPositions,
  tokenHoldersOptions,
} from './queries/holders';

// Reference data
export type { SupportedNetworksResponse } from './client/types/reference';
export { supportedNetworksOptions } from './queries/rankings';

// Feed
export type { FeedActorSummary, FeedItem } from './client/types/feed';
export { FEED_CAIP2_CHAINS } from './queries/feedConstants';
