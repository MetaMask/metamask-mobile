import '../mocks';
import Routes from '../../../app/constants/navigation/Routes';
import OnboardingNotificationPermission from '../../../app/components/Views/OnboardingNotificationPermission/OnboardingNotificationPermission';
import { buildNotificationsState } from '../presets/notifications';
import { renderScreenWithRoutes } from '../render';
import { createStateFixture } from '../stateFixture';

interface RenderOnboardingNotificationPermissionOptions {
  isUnlocked?: boolean;
  isSignedIn?: boolean;
  shouldShowQuestionnaire?: boolean;
  hasMarketingConsent?: boolean | null;
  marketingConsentDecisionMade?: boolean;
  isSocialLogin?: boolean;
}

export function renderOnboardingNotificationPermission({
  isUnlocked = true,
  isSignedIn = true,
  shouldShowQuestionnaire = false,
  hasMarketingConsent = false,
  marketingConsentDecisionMade = hasMarketingConsent !== null,
  isSocialLogin = false,
}: RenderOnboardingNotificationPermissionOptions = {}) {
  const onComplete = jest.fn();
  const optedInToMarketing = hasMarketingConsent === true;
  const state = createStateFixture()
    .withMinimalAccounts()
    .withMinimalAnalyticsController()
    .withOverrides(buildNotificationsState({ notificationsEnabled: false }))
    .withRemoteFeatureFlags({ assetsNotificationsEnabled: true })
    .withOverrides({
      security: { dataCollectionForMarketing: optedInToMarketing },
      engine: {
        backgroundState: {
          AnalyticsController: {
            optedInToMarketing,
            marketingConsentDecisionMade,
          },
          KeyringController: { isUnlocked },
          AuthenticationController: { isSignedIn },
          ...(isSocialLogin && {
            SeedlessOnboardingController: { vault: 'encrypted-vault' },
          }),
        },
      },
    })
    .build();
  return {
    ...renderScreenWithRoutes(
      OnboardingNotificationPermission,
      { name: Routes.ONBOARDING.NOTIFICATION_PERMISSION },
      [{ name: Routes.ONBOARDING.INTEREST_QUESTIONNAIRE }],
      { state },
      { onComplete, shouldShowQuestionnaire },
    ),
    onComplete,
  };
}
