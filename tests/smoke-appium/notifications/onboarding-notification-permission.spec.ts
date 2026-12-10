import { test as appiumTest } from '../../framework/fixtures/playwright/index.js';
import { SmokeWalletPlatform } from '../../tags.js';
import { withFixtures } from '../../framework/fixtures/FixtureHelper.js';
import FixtureBuilder from '../../framework/fixtures/FixtureBuilder.js';
import { isOptionalElementVisible } from '../../framework/AppiumUtilities.js';
import { setupRemoteFeatureFlagsMock } from '../../api-mocking/helpers/remoteFeatureFlagsHelper.js';
import {
  importWalletWithRecoveryPhrase,
  dismissPostMetricsOnboardingSteps,
  waitForWalletHomePlaywright,
} from '../../flows/wallet.flow.js';
import PushNotificationOnboardingView from '../../page-objects/Notifications/PushNotificationOnboardingView.js';
import OnboardingNotificationPermissionView from '../../page-objects/Onboarding/OnboardingNotificationPermissionView.js';
import {
  IDENTITY_TEAM_PASSWORD,
  IDENTITY_TEAM_SEED_PHRASE,
} from '../../smoke/identity/utils/constants.js';

// Requested built-app regression: CV cannot validate native module linkage and
// the complete SRP import transition. CV covers consent/state behavior. The smoke
// driver accepts iOS alerts; Android's runtime prompt is answered explicitly.
// Actual OS denial is covered by CV and manual QA.
// The home push sheet is a second ask; onboarding consent must replace it.
const HOME_SHEET_ABSENT_PROBE_MS = 2_000;
const expectNoHomePushSheet = async (): Promise<void> => {
  const sheetTitles = {
    existingUser: async () => PushNotificationOnboardingView.existingUserTitle,
    newUser: async () => PushNotificationOnboardingView.title,
  };
  for (const [sheet, locator] of Object.entries(sheetTitles)) {
    if (await isOptionalElementVisible(locator, HOME_SHEET_ABSENT_PROBE_MS)) {
      throw new Error(`Home push notification sheet appeared (${sheet})`);
    }
  }
};

appiumTest.describe(
  SmokeWalletPlatform('Onboarding notification permission'),
  () => {
    appiumTest(
      'enables notifications after importing a wallet',
      async ({ driver: _driver, currentDeviceDetails }) => {
        await withFixtures(
          {
            fixture: new FixtureBuilder().withOnboardingFixture().build(),
            restartDevice: true,
            currentDeviceDetails,
            testSpecificMock: async (mockServer) => {
              await setupRemoteFeatureFlagsMock(mockServer, {
                assetsNotificationsEnabled: true,
                assetsEnableNotificationsByDefault: true,
              });
            },
          },
          async () => {
            await importWalletWithRecoveryPhrase({
              seedPhrase: IDENTITY_TEAM_SEED_PHRASE,
              password: IDENTITY_TEAM_PASSWORD,
              optInToMarketing: false,
              stopAtNotificationPermission: true,
            });
            await OnboardingNotificationPermissionView.enable({
              expectNativePrompt: true,
            });
            await dismissPostMetricsOnboardingSteps();
            await waitForWalletHomePlaywright();
            await expectNoHomePushSheet();
          },
        );
      },
    );
  },
);
