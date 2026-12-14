import { test as perfTest } from '../../../framework/fixtures/playwright/index.js';
import TimerHelper from '../../../framework/TimerHelper.js';
import { AppiumAssertions } from '../../../framework/index.js';
import { onboardingFlowImportSRPPlaywright } from '../../../flows/wallet.flow.js';
import MoneyHomeView from '../../../page-objects/Money/MoneyHomeView.js';
import TabBarComponent from '../../../page-objects/wallet/TabBarComponent.js';
import { Performance, PerformanceMoney } from '../../../tags.performance.js';
import { MONEY_FUNDED_USER_SRP } from '../../../constants/money.js';
import { enableHermesAppProfiling } from '../../helpers/appProfiling';

perfTest.describe(`${Performance} ${PerformanceMoney}`, () => {
  perfTest(
    'Money Home after importing SRP with funded balance',
    { tag: '@mm-earn-team' },
    async ({ currentDeviceDetails, driver: _driver, performanceTracker }) => {
      await onboardingFlowImportSRPPlaywright(MONEY_FUNDED_USER_SRP);

      await AppiumAssertions.expectElementToBeVisible(
        TabBarComponent.tabBarMoneyButton,
        {
          description:
            'Money tab should be available for the funded-account scenario',
        },
      );

      const timer = new TimerHelper(
        'Time since the user taps Money tab until content is visible',
        // Android base from the Oct 2026 Pixel 8 Pro baseline (max 6104ms).
        // iOS stays wide until an iOS baseline exists.
        { ios: 60_000, android: 15_600 },
        currentDeviceDetails.platform,
      );
      // Report-only until a TestMu baseline exists.
      const activityTimer = new TimerHelper(
        'Time since the user taps Money tab until activity content is visible',
        undefined,
        currentDeviceDetails.platform,
      );
      // Overlaps the existing tap-to-content timer; keep it out of the total.
      activityTimer.includeInTotal = false;

      await enableHermesAppProfiling();
      // Best practice: action before measure() with assertions inside measure();
      await TabBarComponent.tapMoney();
      const moneyHomeOpenedAt = Date.now();

      // Measure data load times.
      await timer.measure(async () => {
        await MoneyHomeView.waitForFundedBalanceLoaded();
        await MoneyHomeView.waitForEarningsValuesLoaded();
        await MoneyHomeView.waitForApyLoaded();
      });

      // Polled after the other sections, so this is an upper bound until an in-app probe exists.
      let scrolledForActivity = false;
      await activityTimer.measureFrom(moneyHomeOpenedAt, async () => {
        scrolledForActivity = await MoneyHomeView.waitForActivityLoaded();
      });

      if (scrolledForActivity) {
        await MoneyHomeView.scrollToTop();
      }

      // Only include data fetching assertions in measure().
      // Each assertion carries overhead and can inflate results.
      await MoneyHomeView.expectOnboardingCardTitleVisible();
      await MoneyHomeView.expectSendButtonEnabled();
      await MoneyHomeView.expectEarningsSectionVisible();

      performanceTracker.addTimers(timer, activityTimer);
    },
  );
});
