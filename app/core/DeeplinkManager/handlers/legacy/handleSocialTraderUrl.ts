import NavigationService from '../../../NavigationService';
import DevLogger from '../../../SDKConnect/utils/DevLogger';
import { popToSocialTab } from '../../../../components/Views/SocialLeaderboard/Onboarding/socialLeaderboardOnboardingNavigation';
import { navigateToSocialV1Profile } from '../../../../components/Views/SocialLeaderboard/navigation/navigateToSocialV1Profile';
import { openSocialTraderPreviewIfNotJoined } from '../../../../components/Views/SocialLeaderboard/TraderPreviewSheet/openSocialTraderPreview';

interface HandleSocialTraderUrlParams {
  actionPath: string;
}

const parseTraderId = (actionPath: string): string | undefined => {
  const urlParams = new URLSearchParams(
    actionPath.includes('?') ? actionPath.split('?')[1] : '',
  );
  return urlParams.get('traderId')?.trim() || undefined;
};

const navigateToFallback = () => {
  popToSocialTab(NavigationService.navigation);
};

/**
 * Trader profile deeplink. Opens the Social V1 trader profile, or the trader
 * preview sheet for users who have not joined Social.
 *
 * Supported URL formats:
 * - https://link.metamask.io/social/profile?traderId=<traderId>
 * - https://link.metamask.io/social-trader?traderId=<traderId>
 */
export const handleSocialTraderUrl = ({
  actionPath,
}: HandleSocialTraderUrlParams) => {
  DevLogger.log(
    '[handleSocialTraderUrl] Starting deeplink handling with path:',
    actionPath,
  );

  try {
    const traderId = parseTraderId(actionPath);
    DevLogger.log('[handleSocialTraderUrl] Parsed navigation parameters:', {
      traderId,
    });

    if (!traderId) {
      DevLogger.log(
        '[handleSocialTraderUrl] Missing traderId, falling back to social home',
      );
      navigateToFallback();
      return;
    }

    if (
      openSocialTraderPreviewIfNotJoined(NavigationService.navigation, {
        kind: 'trader',
        traderId,
      })
    ) {
      return;
    }

    navigateToSocialV1Profile(NavigationService.navigation, {
      traderId,
      source: 'deep_link',
    });
  } catch (error) {
    DevLogger.log('[handleSocialTraderUrl] Failed to handle deeplink:', error);
    navigateToFallback();
  }
};
