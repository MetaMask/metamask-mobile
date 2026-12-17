import Routes from '../../../../constants/navigation/Routes';
import NavigationService from '../../../NavigationService';
import ReactQueryService from '../../../ReactQueryService';
import DevLogger from '../../../SDKConnect/utils/DevLogger';
import { popToSocialTab } from '../../../../components/Views/SocialLeaderboard/Onboarding/socialLeaderboardOnboardingNavigation';
import {
  parseSocialNotificationDeeplinkParams,
  trackSocialNotificationClick,
} from './socialNotificationDeeplink';
import { openSharedPositionOnProfile } from './socialPositionSheetDeeplink';
import { openSocialTraderPreviewIfNotJoined } from '../../../../components/Views/SocialLeaderboard/TraderPreviewSheet/openSocialTraderPreview';

interface HandleSocialTraderPositionUrlParams {
  actionPath: string;
}

const navigateToFallback = () => {
  popToSocialTab(NavigationService.navigation);
};

/**
 * Handles TraderPosition deeplinks. On Social V1, a shared link opens the
 * position sheet on the trader's profile; a notification still opens the
 * position screen.
 *
 * Supported URL formats:
 * - https://link.metamask.io/social/profile/position?positionId=<positionId>&traderId=<traderId>&deduplication_id=<deduplicationId>&notification_subtype=<notificationSubtype>&notification_template_variant=<variant>
 * - https://link.metamask.io/social-trader-position?positionId=<positionId>&traderId=<traderId>&deduplication_id=<deduplicationId>&notification_subtype=<notificationSubtype>&notification_template_variant=<variant>
 */
export const handleSocialTraderPositionUrl = ({
  actionPath,
}: HandleSocialTraderPositionUrlParams) => {
  try {
    const {
      positionId,
      traderId,
      deduplicationId,
      notificationSubtype,
      notificationTemplateVariant,
    } = parseSocialNotificationDeeplinkParams(actionPath);
    if (!positionId || !traderId) {
      DevLogger.log(
        '[handleSocialTraderPositionUrl] Missing positionId or traderId, falling back to social leaderboard',
      );
      navigateToFallback();
      return;
    }

    // Defense-in-depth: invalidate cached positions for this trader so the
    // profile view fetches fresh data the next time it mounts. Rejections
    // are logged and do not block navigation.
    Promise.all(
      [
        'SocialService:fetchOpenPositions',
        'SocialService:fetchClosedPositions',
      ].map(async (key) =>
        ReactQueryService.queryClient.invalidateQueries({
          queryKey: [key, { addressOrId: traderId }],
          refetchType: 'none',
        }),
      ),
    ).catch(() =>
      DevLogger.log(
        '[handleSocialTraderPositionUrl] Failed to invalidate position queries',
      ),
    );

    trackSocialNotificationClick({
      notificationSubtype,
      notificationTemplateVariant,
      deduplicationId,
    });

    const openedFromNotification = notificationSubtype !== undefined;

    // A shared link from someone who has not joined Social previews the
    // trader first. A notification only reaches Social members.
    if (
      !openedFromNotification &&
      openSocialTraderPreviewIfNotJoined(NavigationService.navigation, {
        kind: 'position',
        traderId,
        positionId,
      })
    ) {
      return;
    }
    if (!openedFromNotification) {
      openSharedPositionOnProfile(positionId, traderId);
      return;
    }
    NavigationService.navigation.navigate(Routes.SOCIAL.POSITION, {
      positionId,
      traderId,
      source: openedFromNotification ? 'notification' : 'deep_link',
      originalEntryPoint: openedFromNotification ? 'notification' : 'deep_link',
      notificationSubtype,
      notificationTemplateVariant,
      isSocialV1: true,
    });
  } catch {
    DevLogger.log('[handleSocialTraderPositionUrl] Failed to handle deeplink');
    navigateToFallback();
  }
};
