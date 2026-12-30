import { test } from '../../framework/fixtures/playwright';
import TimerHelper from '../../framework/TimerHelper';
import { Performance, PerformancePreps } from '../../tags.performance.js';
import { loginToAppPlaywright } from '../../flows/wallet.flow';
import { resolvePerpsGtmOnboardingModalEnabled } from '../../flows/perps.flow.js';
import { fetchProductionFeatureFlags } from '../feature-flag-helper.js';
import PerpsOnboarding from '../../page-objects/Perps/PerpsOnboarding';
import PerpsDepositView from '../../page-objects/Perps/PerpsDepositView';
import WalletView from '../../page-objects/wallet/WalletView.js';
import AppiumAssertions from '../../framework/AppiumAssertions';
import TransactionPayConfirmation from '../../page-objects/Confirmation/TransactionPayConfirmation';
import { enableHermesAppProfiling } from '../helpers/appProfiling';

const testEnvironment = process.env.E2E_PERFORMANCE_BUILD_VARIANT || 'rc';

/* Scenario 5: Perps add funds */
test.describe(`${Performance} ${PerformancePreps}`, () => {
  test(
    'Perps add funds',
    { tag: '@mm-perps-engineering-team' },
    async ({ currentDeviceDetails, driver, performanceTracker }, testInfo) => {
      test.setTimeout(10 * 60 * 1000); // 10 minutes

      const selectPerpsMainScreenTimer = new TimerHelper(
        'Perps tap → Perps tutorial',
        { ios: 1500, android: 4200 },
        currentDeviceDetails.platform,
      );
      const openAddFundsTimer = new TimerHelper(
        'Add funds tap → Add funds screen',
        { ios: 5000, android: 5000 },
        currentDeviceDetails.platform,
      );
      const getQuoteTimer = new TimerHelper(
        'Continue tap → Deposit quote',
        { ios: 6000, android: 7000 },
        currentDeviceDetails.platform,
      );

      // Fetched before the tap so the network call is not part of the
      // tap-to-tutorial time.
      const productionFeatureFlags = await fetchProductionFeatureFlags(
        'main',
        testEnvironment,
      );

      await loginToAppPlaywright();
      await enableHermesAppProfiling();
      await WalletView.scrollAndTapPerpsSection();

      const perpsGtmOnboardingModalEnabled =
        await resolvePerpsGtmOnboardingModalEnabled(productionFeatureFlags);

      if (perpsGtmOnboardingModalEnabled) {
        // Open Perps Main Screen
        await selectPerpsMainScreenTimer.measure(async () => {
          await AppiumAssertions.expectElementToBeVisible(
            PerpsOnboarding.tutorialTitle,
          );
        });

        // Skip tutorial
        await PerpsOnboarding.tapSkipButton();
      }

      await PerpsOnboarding.tapAddFunds();
      // Open Add Funds flow
      await openAddFundsTimer.measure(async () => {
        await AppiumAssertions.expectElementToBeVisible(
          PerpsDepositView.amountInput,
        );
      });

      // Deposit prefill can open Add funds in Review stage with the keypad
      // collapsed and a prefilled amount (e.g. 50% of USDC balance). Open the
      // keypad and clear any prefilled value outside timed spans; opening the
      // keypad also unmounts the prefill quote/fee before we request a $10 quote.
      await PerpsDepositView.ensureKeypadOpen(20_000);
      await PerpsDepositView.clearAmountIfPrefilled();
      // Hyperliquid requires a $10 minimum deposit (@metamask/perps-controller
      // validateDepositParams); $1 triggers no_pay_token_quotes. Keep within
      // the funded test account's ~$14 USDC balance.
      await PerpsDepositView.typeUSD('10');
      await PerpsDepositView.tapContinue();

      // Get quote
      await getQuoteTimer.measure(async () => {
        await AppiumAssertions.expectElementToBeVisible(
          TransactionPayConfirmation.transactionFee,
        );
      });

      if (perpsGtmOnboardingModalEnabled) {
        performanceTracker.addTimer(selectPerpsMainScreenTimer);
      }
      performanceTracker.addTimers(openAddFundsTimer, getQuoteTimer);
    },
  );
});
