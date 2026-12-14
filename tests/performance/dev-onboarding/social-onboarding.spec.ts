import { test as perfTest } from '../../framework/fixtures/playwright';
import { AppiumAssertions, sleep } from '../../framework';
import {
  addOverheadSleep,
  withImplicitWait,
} from '../../framework/AppiumUtilities';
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

const ENTRY_STEP_POLL_INTERVAL_MS = 100;
const ENTRY_STEP_TIMEOUT_MS = 15_000;

const isElementInHierarchy = async (
  elem: Promise<Awaited<typeof SocialProfileOnboardingView.gateSheet>>,
): Promise<boolean> => {
  try {
    const resolved = await elem;
    return await resolved.unwrap().isExisting();
  } catch {
    return false;
  }
};

const isElementDisplayedNow = async (
  elem: Promise<Awaited<typeof SocialProfileOnboardingView.intro>>,
): Promise<boolean> => {
  try {
    const resolved = await elem;
    return await resolved.isVisible();
  } catch {
    return false;
  }
};

type SocialOnboardingEntryStep = 'gate-sheet' | 'intro' | 'username';

/**
 * Polls sequentially for the first Social profile onboarding surface using
 * 0ms-implicit-wait non-recovering probes and tracked poll sleeps so no losing
 * wait keeps polling, triggers guard recovery mid-flow, or inflates
 * `socialIntroTimer` with untracked probe waits:
 * - Variant B: `ProfileGateSheet` ("Create your Social profile" bottom sheet)
 * - Variant A (`skipIntro`): `USERNAME_STEP` ("Create your profile")
 * - Control: `INTRO`
 */
const waitForOnboardingEntryStep = async (
  includeGateSheet = true,
): Promise<SocialOnboardingEntryStep> =>
  withImplicitWait(0, async () => {
    const deadline = Date.now() + ENTRY_STEP_TIMEOUT_MS;
    while (Date.now() < deadline) {
      if (
        includeGateSheet &&
        (await isElementInHierarchy(
          SocialProfileOnboardingView.gateSheetCreateManuallyButton,
        ))
      ) {
        return 'gate-sheet' as const;
      }
      if (
        await isElementDisplayedNow(SocialProfileOnboardingView.usernameStep)
      ) {
        return 'username' as const;
      }
      if (await isElementDisplayedNow(SocialProfileOnboardingView.intro)) {
        return 'intro' as const;
      }
      const remaining = deadline - Date.now();
      if (remaining <= 0) {
        break;
      }
      const delay = Math.min(ENTRY_STEP_POLL_INTERVAL_MS, remaining);
      addOverheadSleep(delay);
      await sleep(delay);
    }
    throw new Error(
      `Social profile onboarding entry step not visible within ${ENTRY_STEP_TIMEOUT_MS}ms`,
    );
  });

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
      // Measures Post tap → first profile-onboarding surface across all A/B
      // arms (ProfileGateSheet, intro, or skipIntro username step). The user
      // choice ("Create manually") stays outside this timer, matching control.
      let entryStep: SocialOnboardingEntryStep | undefined;
      await socialIntroTimer.measure(async () => {
        entryStep = await waitForOnboardingEntryStep();
      });

      if (entryStep === 'gate-sheet') {
        await SocialProfileOnboardingView.tapGateSheetCreateManuallyButton();
        entryStep = await waitForOnboardingEntryStep(false);
      }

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
