import '../mocks';
import Routes from '../../../app/constants/navigation/Routes';
import OnboardingNotificationPermission from '../../../app/components/Views/OnboardingNotificationPermission/OnboardingNotificationPermission';
import { buildNotificationsState } from '../presets/notifications';
import { renderComponentViewScreen } from '../render';
import { createStateFixture } from '../stateFixture';

interface RenderOnboardingNotificationPermissionOptions {
  isUnlocked?: boolean;
  isSignedIn?: boolean;
}

export function renderOnboardingNotificationPermission({
  isUnlocked = true,
  isSignedIn = true,
}: RenderOnboardingNotificationPermissionOptions = {}) {
  const onComplete = jest.fn();
  const state = createStateFixture()
    .withMinimalAccounts()
    .withMinimalAnalyticsController()
    .withOverrides(buildNotificationsState({ notificationsEnabled: false }))
    .withRemoteFeatureFlags({ assetsNotificationsEnabled: true })
    .withOverrides({
      security: { dataCollectionForMarketing: false },
      engine: {
        backgroundState: {
          KeyringController: { isUnlocked },
          AuthenticationController: { isSignedIn },
        },
      },
    })
    .build();
  return {
    ...renderComponentViewScreen(
      OnboardingNotificationPermission,
      { name: Routes.ONBOARDING.NOTIFICATION_PERMISSION },
      { state },
      { onComplete, shouldShowQuestionnaire: false },
    ),
    onComplete,
  };
}
