import { test } from '../../framework/fixtures/playwright';
import TimerHelper from '../../framework/TimerHelper';
import { getPasswordForScenario } from '../../framework/utils/TestConstants.js';
import { Performance, PerformanceOnboarding } from '../../tags.performance.js';
import OnboardingView from '../../page-objects/Onboarding/OnboardingView';
import {
  PlatformDetector,
  AppiumAssertions,
  AppiumGestures,
} from '../../framework';
import OnboardingSheet from '../../page-objects/Onboarding/OnboardingSheet';
import ImportWalletView from '../../page-objects/Onboarding/ImportWalletView';
import CreatePasswordView from '../../page-objects/Onboarding/CreatePasswordView';
import MetaMetricsOptInView from '../../page-objects/Onboarding/MetaMetricsOptInView';
import {
  closePredictModal,
  dismissPostMetricsOnboardingSteps,
  dismissPushNotificationExistingUserSheet,
} from '../../flows/wallet.flow';
import WalletView from '../../page-objects/wallet/WalletView.js';
import { enableHermesAppProfiling } from '../helpers/appProfiling';

/* Scenario 4: Imported wallet with +50 accounts */
test.describe(`${Performance} ${PerformanceOnboarding}`, () => {
  test(
    'Onboarding Import SRP with +50 accounts, SRP 3',
    { tag: '@metamask-onboarding-team' },
    async ({ currentDeviceDetails, driver, performanceTracker }) => {
      const timer1 = new TimerHelper(
        'Existing wallet tap → Onboarding sheet',
        { ios: 1500, android: 1800 },
        currentDeviceDetails.platform,
      );
      const timer2 = new TimerHelper(
        'Import SRP tap → Import SRP screen',
        { ios: 2000, android: 2000 },
        currentDeviceDetails.platform,
      );
      const timer3 = new TimerHelper(
        'SRP continue tap → Password screen',
        { ios: 1000, android: 1500 },
        currentDeviceDetails.platform,
      );
      const timer4 = new TimerHelper(
        'Create password → MetaMetrics screen',
        { ios: 2000, android: 3000 },
        currentDeviceDetails.platform,
      );
      const timer7 = new TimerHelper(
        'Prompts dismissed → Wallet home',
        // +50 accounts on TestMu can take longer than local emulator.
        { ios: 21000, android: 2400 },
        currentDeviceDetails.platform,
      );
      const walletTokenLoadTimeoutMs = 60_000;

      await enableHermesAppProfiling();
      await OnboardingView.tapHaveAnExistingWallet();
      await timer1.measure(async () => {
        await AppiumAssertions.expectElementToBeVisible(
          OnboardingSheet.importSeedButton,
        );
      });

      await OnboardingSheet.tapImportSeedButton();
      await timer2.measure(async () => {
        await AppiumAssertions.expectElementToBeVisible(ImportWalletView.title);
      });

      await ImportWalletView.typeSecretRecoveryPhrase(
        process.env.TEST_SRP_3 || '',
        true,
      );
      await AppiumGestures.hideKeyboard();

      await ImportWalletView.tapContinueButton();
      await timer3.measure(async () => {
        await AppiumAssertions.expectElementToBeVisible(
          CreatePasswordView.newPasswordInput,
        );
      });

      await CreatePasswordView.enterPassword(
        getPasswordForScenario('import') || '',
      );
      await CreatePasswordView.reEnterPassword(
        getPasswordForScenario('import') || '',
      );

      await CreatePasswordView.tapPasswordVisibilityIcon();
      await CreatePasswordView.tapConfirmPasswordVisibilityIcon();
      if (await PlatformDetector.isAndroid()) {
        await AppiumGestures.hideKeyboard();
      }
      await CreatePasswordView.tapCreatePasswordButton();
      await CreatePasswordView.tapPasswordWarningConfirmButton();

      await timer4.measure(async () => {
        await AppiumAssertions.expectElementToBeVisible(
          MetaMetricsOptInView.screenTitle,
        );
      });

      await MetaMetricsOptInView.tapIAgreeButton();
      await dismissPostMetricsOnboardingSteps();
      await dismissPushNotificationExistingUserSheet();
      await closePredictModal();
      await timer7.measure(async () => {
        await AppiumAssertions.expectElementToBeVisible(WalletView.headerRoot, {
          timeout: walletTokenLoadTimeoutMs,
        });
      });

      performanceTracker.addTimers(timer1, timer2, timer3, timer4, timer7);
    },
  );
});
