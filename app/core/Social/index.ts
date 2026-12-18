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
export type { Position, Trade } from './client/types/positions';
export type { OpenPositionPnl } from './client/endpoints/positions';
export { resolvePositionAuthorProfileId } from './domain/positionOwnership';
export {
  openPositionForAssetOptions,
  positionByIdOptions,
} from './queries/positions';

// Feed
export { FEED_CAIP2_CHAINS } from './queries/feedConstants';
