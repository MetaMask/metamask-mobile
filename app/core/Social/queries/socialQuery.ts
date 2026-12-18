import type { QueryKey } from '@metamask/base-data-service';
import { queryOptions } from '@tanstack/react-query';
import type { SocialDataService } from '../SocialDataService';
import type { SocialScope } from '../session';
import { cachePolicy } from './cachePolicy';

export const SOCIAL_DATA_SERVICE_NAME = 'SocialDataService';

/** Readiness gates execution but doesn't change ownership on lock/unlock. */
export type SocialViewer = Pick<SocialScope, 'generation' | 'profileId'>;

export const socialReads = {
  fetchLeaderboard: 'leaderboard',
  fetchTraderProfile: 'traderProfile',
  fetchPositionById: 'position',
  fetchOpenPositionForAsset: 'position',
  fetchOpenPositions: 'openPositions',
  fetchClosedPositions: 'closedPositions',
  fetchTokenHoldersPage: 'holders',
  fetchFollowingTokenPositions: 'markers',
  fetchFeed: 'feed',
  fetchTraderFeed: 'feed',
  fetchTokenFeed: 'feed',
  fetchFeedItemByCommentId: 'sharedPost',
  fetchFollowing: 'following',
  fetchMyFollowers: 'followers',
  fetchFollowers: 'followers',
  fetchTraderFollowing: 'following',
  fetchBlockedProfiles: 'moderation',
  fetchBlockedContent: 'moderation',
  fetchModerationStatus: 'moderation',
  fetchQuoteTokens: 'quoteTokens',
  fetchSupportedNetworks: 'supportedNetworks',
  fetchTrendingGifs: 'gifs',
  searchGifs: 'gifs',
} as const;

export type SocialRead = keyof typeof socialReads;

export { socialWritePolicy } from './requestPolicy';

/** The UI bridge calls the action with precisely the remaining key elements. */
export function socialQueryKey(
  method: SocialRead,
  { generation, profileId }: SocialViewer,
  ...args: object[]
): QueryKey {
  return [
    `${SOCIAL_DATA_SERVICE_NAME}:${method}`,
    { generation, profileId },
    ...args,
  ] as QueryKey;
}

/** No queryFn: both hooks and imperative reads dispatch through ReactQueryService. */
export function socialQuery<Method extends SocialRead>(
  method: Method,
  ...[viewer, ...args]: Parameters<SocialDataService[Method]>
) {
  type Result = Awaited<ReturnType<SocialDataService[Method]>>;
  return queryOptions<Result, Error, Result, QueryKey>({
    queryKey: socialQueryKey(method, viewer, ...args),
    ...cachePolicy[socialReads[method]],
    retry: false,
  });
}
