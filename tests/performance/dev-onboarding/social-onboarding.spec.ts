import { test as perfTest } from '../../framework/fixtures/playwright';
import { AppiumAssertions, Utilities } from '../../framework';
import TabBarComponent from '../../page-objects/wallet/TabBarComponent';
import SocialV1View from '../../page-objects/Social/SocialV1View';
import SocialProfileOnboardingView from '../../page-objects/Social/SocialProfileOnboardingView';
import SocialTermsSheet from '../../page-objects/Social/SocialTermsSheet';
import TimerHelper from '../../framework/TimerHelper';
import { getPasswordForScenario } from '../../framework/utils/TestConstants.js';
import OnboardingView from '../../page-objects/Onboarding/OnboardingView';
import MetaMetricsOptInView from '../../page-objects/Onboarding/MetaMetricsOptInView';
import { createFreshSrpWallet } from '../onboarding/helpers/createFreshSrpWallet';
import {
  closePredictModal,
  dismissPostMetricsOnboardingSteps,
  dismissPushNotificationExistingUserSheet,
} from '../../flows/wallet.flow';
import { enableHermesAppProfiling } from '../helpers/appProfiling';
import {
  Performance,
  PerformanceOnboarding,
  System,
} from '../../tags.performance.js';

const ENTRY_STEP_PROBE_TIMEOUT_MS = 250;
const ENTRY_STEP_POLL_INTERVAL_MS = 100;
const ENTRY_STEP_TIMEOUT_MS = 15_000;

/**
 * Polls sequentially for either the TSA-1925 `skipIntro` treatment entry
 * (`usernameStep`) or the control entry (`intro`) using non-recovering probes
 * so no losing wait keeps polling or triggers guard recovery mid-flow.
 */
const waitForOnboardingEntryStep = async (): Promise<'intro' | 'username'> =>
  Utilities.executeWithRetry(
    async () => {
      if (
        await Utilities.isElementVisible(
          SocialProfileOnboardingView.usernameStep,
          ENTRY_STEP_PROBE_TIMEOUT_MS,
        )
      ) {
        return 'username' as const;
      }
      if (
        await Utilities.isElementVisible(
          SocialProfileOnboardingView.intro,
          ENTRY_STEP_PROBE_TIMEOUT_MS,
        )
      ) {
        return 'intro' as const;
      }
      throw new Error('Social profile onboarding entry step not visible yet');
    },
    {
      timeout: ENTRY_STEP_TIMEOUT_MS,
      interval: ENTRY_STEP_POLL_INTERVAL_MS,
      description: 'Social profile onboarding entry step should be visible',
    },
  );

/**
 * Create-new-wallet onboarding, then Social profile onboarding, against the
 * main-dev-without-srp APK. That build points at the dev API cluster and does
 * not bake a wallet, so the app opens on the onboarding screen. The production
 * onboarding suite does not discover this folder.
 */
perfTest.describe(`${Performance} ${System} ${PerformanceOnboarding}`, () => {
  perfTest(
    'Create a new wallet and onboard into Social on the dev build',
    { tag: '@metamask-onboarding-team' },
    async ({ currentDeviceDetails, performanceTracker }) => {
      perfTest.setTimeout(10 * 60 * 1_000);

      await AppiumAssertions.expectElementToBeVisible(
        OnboardingView.newWalletButton,
        {
          timeout: 60_000,
          description: 'Fresh-install onboarding screen should be ready',
        },
      );

      await enableHermesAppProfiling();

      const password = getPasswordForScenario('onboarding');
      if (!password) {
        throw new Error(
          'The onboarding password is required for the dev onboarding performance test.',
        );
      }
      await createFreshSrpWallet(password);

      // Optional post-onboarding prompts (setup, not timed).
      await MetaMetricsOptInView.tapIAgreeButton();
      await dismissPostMetricsOnboardingSteps();
      await dismissPushNotificationExistingUserSheet();
      await closePredictModal();
      await AppiumAssertions.expectElementToBeVisible(
        TabBarComponent.tabBarWalletButton,
        { description: 'Wallet home should be visible' },
      );

      // Wallet creation above is setup. Only the Social profile onboarding is
      // timed. Social V1 opens for browsing first (PR #40539), so a wallet with
      // no profile triggers onboarding via a gated action (Post). Create
      // manually opens the terms sheet; Agree stays disabled until the terms
      // are scrolled. Connect X is skipped because it needs an external X login.
      const socialIntroTimer = new TimerHelper(
        'Time since the user taps the Social Post button until the profile onboarding intro is visible',
        // Dev-build runs landed between 1.4s and 2.7s.
        { ios: 2_000, android: 3_000 },
        currentDeviceDetails.platform,
      );
      const socialProfileCreatedTimer = new TimerHelper(
        'Time since the ready step is visible until the profile is created and "Let\'s go" is enabled',
        // Social API. Dev-build runs landed around 1.7s.
        { ios: 2_500, android: 3_000 },
        currentDeviceDetails.platform,
      );
      const socialFinishTimer = new TimerHelper(
        'Time since the user taps "Let\'s go" until the Trending tab is visible',
        // Dev-build run landed at 2.0s.
        { ios: 2_000, android: 2_500 },
        currentDeviceDetails.platform,
      );

      await TabBarComponent.tapSocial();
      await AppiumAssertions.expectElementToBeVisible(SocialV1View.plusButton, {
        description: 'Social home Post button should be visible',
      });

      await SocialV1View.tapPlusButton();
      // TSA-1925 A/B test: treatment skips the intro and opens directly on the
      // username step ("Create your profile"), accepting terms on Continue.
      let entryStep: 'intro' | 'username' = 'intro';
      await socialIntroTimer.measure(async () => {
        entryStep = await waitForOnboardingEntryStep();
      });

      if (entryStep === 'intro') {
        await SocialProfileOnboardingView.tapCreateManuallyButton();
        await AppiumAssertions.expectElementToExist(SocialTermsSheet.sheet, {
          description: 'Social terms sheet should be on screen',
        });
        await SocialTermsSheet.acceptTerms();
        await AppiumAssertions.expectElementToBeVisible(
          SocialProfileOnboardingView.usernameStep,
          { description: 'Username step should be visible' },
        );
      }

      // The username is generated by the app, so Continue needs no typing.
      await SocialProfileOnboardingView.tapContinueButton();
      await AppiumAssertions.expectElementToBeVisible(
        SocialProfileOnboardingView.avatarStep,
        { description: 'Avatar step should be visible' },
      );

      await SocialProfileOnboardingView.tapContinueButton();
      await AppiumAssertions.expectElementToBeVisible(
        SocialProfileOnboardingView.accountStep,
        { description: 'Account step should be visible' },
      );

      await SocialProfileOnboardingView.tapContinueButton();
      await AppiumAssertions.expectElementToBeVisible(
        SocialProfileOnboardingView.readyStep,
        { description: 'Ready step should be visible' },
      );

      await socialProfileCreatedTimer.measure(async () => {
        await AppiumAssertions.expectElementToBeInteractive(
          SocialProfileOnboardingView.letsGoButton,
          {
            timeout: 30_000,
            description: 'Lets go should be enabled once the profile exists',
          },
        );
      });

      await SocialProfileOnboardingView.tapLetsGoButton();
      await socialFinishTimer.measure(async () => {
        await AppiumAssertions.expectElementToBeVisible(
          SocialV1View.trendingTab,
          {
            description: 'Trending tab should be visible',
          },
        );
      });

      performanceTracker.addTimers(
        socialIntroTimer,
        socialProfileCreatedTimer,
        socialFinishTimer,
      );
    },
  );
});
