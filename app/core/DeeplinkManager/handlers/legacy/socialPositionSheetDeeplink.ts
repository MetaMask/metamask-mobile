import { buildTraderProfileQueryKey } from '#app/util/social/traderProfileQueries';
import {
  ensureSocialSession,
  getSocialScope,
  isSocialReady,
  positionByIdOptions,
  type Position,
  type SocialScope,
  type TraderProfileResponse,
  resolvePositionAuthorProfileId,
} from '#app/core/Social';
import ReactQueryService from '#app/core/ReactQueryService';
import NavigationService from '../../../NavigationService';
import Routes from '../../../../constants/navigation/Routes';
import { navigateToSocialV1Profile } from '../../../../components/Views/SocialLeaderboard/navigation/navigateToSocialV1Profile';
import DevLogger from '../../../SDKConnect/utils/DevLogger';
import type { SocialV1FeedAuthor } from '../../../../components/UI/SocialFeed/types';
import { toWholePercent } from '../../../../components/UI/SocialFeed/utils/feedCardStats';
import { isProfileVerified } from '../../../../components/UI/SocialFeed/utils/profileVerified';

const LOG_PREFIX = '[socialPositionSheetDeeplink]';

const fetchSocialTraderProfile = async (
  traderId: string,
): Promise<TraderProfileResponse | undefined> => {
  try {
    return await ReactQueryService.queryClient.query<TraderProfileResponse>({
      queryKey: buildTraderProfileQueryKey(traderId),
    });
  } catch {
    return undefined;
  }
};

/**
 * The position sheet reads `author.id` unconditionally, so a degraded author
 * still beats not opening the position the link named. Keeping the trader id
 * as `id` preserves the sheet's own-post chrome.
 */
const toSocialPositionAuthor = (
  traderId: string,
  response: TraderProfileResponse | undefined,
): SocialV1FeedAuthor => {
  if (!response) {
    return { id: traderId, username: '', winRatePercent: null };
  }
  const { profile, stats, followerCount } = response;
  return {
    id: profile.profileId,
    username: profile.name,
    address: profile.address,
    avatarUri: profile.imageUrl,
    winRatePercent: toWholePercent(stats.winRate30d),
    pnl30d: stats.pnl30d,
    tradeCount30d: stats.tradeCount30d,
    followerCount,
    verified: isProfileVerified(profile),
  };
};

const isCurrent = (scope: SocialScope): boolean =>
  isSocialReady() && getSocialScope() === scope;

export interface SharedSocialPosition {
  position: Position;
  author: SocialV1FeedAuthor;
  /** The link's `traderId` doesn't own the position; `author` is the owner. */
  isOwnerMismatch: boolean;
}

/**
 * Resolves a shared position and the author to show it under. The link's
 * `traderId` is fetched alongside the position, not after it, and only
 * attributed once the position's owner confirms it.
 */
export const resolveSharedSocialPosition = async (
  positionId: string,
  traderId: string,
): Promise<SharedSocialPosition | undefined> => {
  const scope = await ensureSocialSession().catch(() => undefined);
  if (!scope || !isCurrent(scope)) {
    return undefined;
  }
  const [position, traderProfile] = await Promise.all([
    ReactQueryService.queryClient
      .fetchQuery(positionByIdOptions(positionId, scope))
      .catch(() => undefined),
    fetchSocialTraderProfile(traderId),
  ]);
  if (!position || !isCurrent(scope)) {
    return undefined;
  }

  const authorProfileId = resolvePositionAuthorProfileId(
    position,
    traderId,
    traderProfile?.profile,
  );
  if (authorProfileId === traderId) {
    return {
      position,
      author: toSocialPositionAuthor(traderId, traderProfile),
      isOwnerMismatch: false,
    };
  }

  const ownerProfile = await fetchSocialTraderProfile(authorProfileId);
  if (!isCurrent(scope)) {
    return undefined;
  }
  return {
    position,
    author: toSocialPositionAuthor(authorProfileId, ownerProfile),
    isOwnerMismatch: true,
  };
};

/**
 * A shared position opens like a profile row tap: the trader's Social V1
 * profile, with the position sheet over it. A position that can no longer be
 * fetched leaves the user on the profile. A position the trader doesn't own
 * opens on its real owner's profile instead.
 */
export const openSharedPositionOnProfile = (
  positionId: string,
  traderId: string,
): void => {
  navigateToSocialV1Profile(NavigationService.navigation, {
    traderId,
    source: 'deep_link',
  });
  resolveSharedSocialPosition(positionId, traderId)
    .then((shared) => {
      if (!shared) {
        return;
      }
      const { position, author, isOwnerMismatch } = shared;
      if (isOwnerMismatch) {
        navigateToSocialV1Profile(NavigationService.navigation, {
          traderId: author.id,
          traderName: author.username,
          traderAddress: author.address,
          traderAvatarUri: author.avatarUri ?? undefined,
          source: 'deep_link',
        });
      }
      NavigationService.navigation.navigate(Routes.SOCIAL.POSITION_SHEET, {
        positionId,
        position,
        author,
        shareSource: 'deep_link',
      });
    })
    .catch(() => {
      DevLogger.log(`${LOG_PREFIX} Failed to open the position sheet`);
    });
};
