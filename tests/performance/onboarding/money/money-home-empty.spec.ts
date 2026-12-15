import { test as perfTest } from '../../../framework/fixtures/playwright/index.js';
import TimerHelper from '../../../framework/TimerHelper.js';
import { AppiumAssertions } from '../../../framework/index.js';
import { onboardingFlowImportSRPPlaywright } from '../../../flows/wallet.flow.js';
import MoneyHomeView from '../../../page-objects/Money/MoneyHomeView.js';
import TabBarComponent from '../../../page-objects/wallet/TabBarComponent.js';
import { Performance, PerformanceMoney } from '../../../tags.performance.js';
import { MONEY_NEW_USER_SRP } from '../../../constants/money.js';
import { enableHermesAppProfiling } from '../../helpers/appProfiling';

perfTest.describe(`${Performance} ${PerformanceMoney}`, () => {
  perfTest(
    'Money Home after fresh wallet creation with empty balance',
    { tag: '@mm-earn-team' },
    async ({ currentDeviceDetails, driver: _driver, performanceTracker }) => {
      await onboardingFlowImportSRPPlaywright(MONEY_NEW_USER_SRP);

      await AppiumAssertions.expectElementToBeVisible(
        TabBarComponent.tabBarMoneyButton,
        {
          description:
            'Money tab should be available for the empty-account scenario',
        },
      );

      const timer = new TimerHelper(
        'Time since the user taps Money until content is visible',
        // Android base calibrated from Dec 2–9 2026 TestMu HyperExecute Pixel 8 Pro
        // runs (27 runs: median ~4.6s, range 2.5s–8.6s, ~7.5s p90; +15% margin = 8625ms).
        // iOS stays wide until an iOS baseline exists.
        { ios: 60_000, android: 7_500 },
        currentDeviceDetails.platform,
      );

      await enableHermesAppProfiling();
      // Best practice: action before measure() with assertions inside measure();
      await TabBarComponent.tapMoney();

      await timer.measure(async () => {
        await MoneyHomeView.waitForEmptyBalanceLoaded();
        await MoneyHomeView.waitForApyLoaded();
      });
      // Don't include regular assertions in measure().
      // Each assertion carries overhead and can skew the results.
      await MoneyHomeView.expectOnboardingCardTitleVisible();
      await MoneyHomeView.expectSendButtonEnabled();
      await MoneyHomeView.expectEarningsSectionNotVisible();

      performanceTracker.addTimers(timer);
    },
  );
});
