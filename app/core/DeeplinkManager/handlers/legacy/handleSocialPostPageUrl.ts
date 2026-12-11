import Routes from '../../../../constants/navigation/Routes';
import type { RootStackParamList } from '../../../NavigationService/types';
import { selectHasSocialV1Access } from '../../../../selectors/featureFlagController/socialV1';
import { selectProfileControllerLinkedEvmAddress } from '../../../../selectors/profileController';
import { SocialEvent } from '../../../../components/Views/SocialLeaderboard/analytics/socialEvents';
import { popToSocialTab } from '../../../../components/Views/SocialLeaderboard/Onboarding/socialLeaderboardOnboardingNavigation';
import { navigateToSocialOnboarding } from '../../../../components/Views/SocialLeaderboard/ProfileOnboarding/navigateToSocialOnboarding';
import { isSocialProfileOnboardingRequired } from '../../../../components/Views/SocialLeaderboard/navigation/resolveSocialPostComposerWallet';
import { setPendingSocialEntry } from '../../../../components/Views/SocialLeaderboard/terms/socialTermsAcceptance';
import NavigationService from '../../../NavigationService';
import ReduxService from '../../../redux';
import DevLogger from '../../../SDKConnect/utils/DevLogger';
import { parseSocialPostCommentId } from '../../util/deeplinks/socialDeeplinkPath';
import { handleSocialLeaderboardUrl } from './handleSocialLeaderboardUrl';

interface HandleSocialPostPageUrlParams {
  actionPath: string;
  isColdStart?: boolean;
}

/**
 * Opens a shared post: `https://link.metamask.io/social/post/<commentId>?traderId=<traderId>`
 * or `metamask://social/post/<commentId>?traderId=<traderId>`.
 * Runs after the regular wallet unlock and resumes via Social profile onboarding.
 */
export const handleSocialPostPageUrl = ({
  actionPath,
  isColdStart,
}: HandleSocialPostPageUrlParams): void => {
  try {
    const commentId = parseSocialPostCommentId(actionPath);
    const hasSocialV1Access = selectHasSocialV1Access(
      ReduxService.store.getState(),
    );
    if (!commentId || !hasSocialV1Access) {
      handleSocialLeaderboardUrl();
      return;
    }

    const [pathWithoutFragment = ''] = actionPath.split('#', 1);
    const queryStart = pathWithoutFragment.indexOf('?');
    const query =
      queryStart === -1 ? '' : pathWithoutFragment.slice(queryStart + 1);
    const traderId = new URLSearchParams(query).get('traderId')?.trim();
    const params: RootStackParamList[typeof Routes.SOCIAL.POST_PAGE] = {
      commentId,
      ...(traderId ? { traderId } : {}),
    };
    const { navigation } = NavigationService;

    if (isColdStart) {
      // Seed the actual Social tab beneath the post (or onboarding).
      popToSocialTab(navigation, {
        source: SocialEvent.Source.DEEP_LINK,
        initialTab: 'trending',
      });
    }

    const openPost = (): void =>
      navigation.navigate(Routes.SOCIAL.POST_PAGE, params);
    const linkedAddress = selectProfileControllerLinkedEvmAddress(
      ReduxService.store.getState(),
    );
    if (isSocialProfileOnboardingRequired(linkedAddress)) {
      // Same order as useRequireSocialProfileOnboarding: hold the pending
      // entry first, so it is set before onboarding reads it.
      setPendingSocialEntry(openPost);
      navigateToSocialOnboarding(
        (name: string, onboardingParams?: object) =>
          navigation.navigate(name, onboardingParams),
        { trigger: SocialEvent.OnboardingTrigger.DEEPLINK },
      );
      return;
    }

    openPost();
  } catch (error) {
    DevLogger.log(
      '[handleSocialPostPageUrl] Failed to open shared post:',
      error,
    );
    handleSocialLeaderboardUrl();
  }
};
