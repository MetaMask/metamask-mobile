import { commentEndpoints, type CommentEndpoints } from './comments';
import { copyTradeEndpoints, type CopyTradeEndpoints } from './copyTrade';
import { feedEndpoints, type FeedEndpoints } from './feed';
import { followingEndpoints, type FollowingEndpoints } from './following';
import { gifEndpoints, type GifEndpoints } from './gifs';
import { moderationEndpoints, type ModerationEndpoints } from './moderation';
import { ogImageEndpoints, type OgImageEndpoints } from './ogImages';
import { positionEndpoints, type PositionEndpoints } from './positions';
import { profileEndpoints, type ProfileEndpoints } from './profiles';
import { referenceEndpoints, type ReferenceEndpoints } from './reference';
import type { SocialRequest } from './request';

export type { RequestOptions, SocialRequest } from './request';
export type { SocialAppealRequest, SocialAppealResponse } from './moderation';
export type {
  SocialOgImageRequest,
  SocialOgImageResponse,
  SocialOgImageTheme,
  SocialOgProfileCard,
  SocialOgTradeCard,
} from './ogImages';
export type {
  FetchOpenPositionForAssetOptions,
  FetchTokenPositionsOptions,
  LargestPositionsResponse,
  OpenPositionPnl,
} from './positions';

export type SocialEndpoints = CommentEndpoints &
  CopyTradeEndpoints &
  FeedEndpoints &
  FollowingEndpoints &
  GifEndpoints &
  ModerationEndpoints &
  OgImageEndpoints &
  PositionEndpoints &
  ProfileEndpoints &
  ReferenceEndpoints;

export const createEndpoints = (request: SocialRequest): SocialEndpoints => ({
  ...commentEndpoints(request),
  ...copyTradeEndpoints(request),
  ...feedEndpoints(request),
  ...followingEndpoints(request),
  ...gifEndpoints(request),
  ...moderationEndpoints(request),
  ...ogImageEndpoints(request),
  ...positionEndpoints(request),
  ...profileEndpoints(request),
  ...referenceEndpoints(request),
});
