import { test } from '../../framework/fixtures/playwright';

import TimerHelper from '../../framework/TimerHelper.js';
import { Performance, PerformancePreps } from '../../tags.performance.js';
import {
  onboardingFlowImportSRPPlaywright,
  selectAccountByDevice,
} from '../../flows/wallet.flow.js';
import PerpsOnboarding from '../../page-objects/Perps/PerpsOnboarding.js';
import PerpsMarketListView from '../../page-objects/Perps/PerpsMarketListView.js';
import PerpsMarketDetailsView from '../../page-objects/Perps/PerpsMarketDetailsView.js';
import PerpsOrderView from '../../page-objects/Perps/PerpsOrderView.js';
import {
  dismissPerpsOnboardingTutorialIfPresent,
  isPositionOpen,
  resolvePerpsGtmOnboardingModalEnabled,
} from '../../flows/perps.flow.js';
import AppiumAssertions from '../../framework/AppiumAssertions.js';
import { fetchProductionFeatureFlags } from '../feature-flag-helper.js';
import WalletView from '../../page-objects/wallet/WalletView.js';
import { enableHermesAppProfiling } from '../helpers/appProfiling';
const testEnvironment = process.env.E2E_PERFORMANCE_BUILD_VARIANT || 'rc';
/* Scenario 5: Perps onboarding + add funds 10 USD ARB.USDC + Open Position + Close Position */
test.describe(`${Performance} ${PerformancePreps}`, () => {
  test(
    'Perps open position and close it',
    { tag: '@mm-perps-engineering-team' },
    async ({ currentDeviceDetails, driver, performanceTracker }, testInfo) => {
      const timeoutMinutes = currentDeviceDetails.platform === 'ios' ? 15 : 10;
      test.setTimeout(timeoutMinutes * 60 * 1000);

      const selectPerpsMainScreenTimer = new TimerHelper(
        'Perps tap → Perps tutorial',
        { ios: 2000, android: 2000 },
        currentDeviceDetails.platform,
      );

      const selectMarketTimer = new TimerHelper(
        'Perps open → Market list',
        { ios: 7500, android: 2400 },
        currentDeviceDetails.platform,
      );
      const openOrderScreenTimer = new TimerHelper(
        'Long tap → Order screen',
        { ios: 3000, android: 5000 },
        currentDeviceDetails.platform,
      );
      const openPositionTimer = new TimerHelper(
        'Place order tap → Position opened',
        { ios: 10500, android: 14000 },
        currentDeviceDetails.platform,
      );

      const MarketDetailsScreenTimer = new TimerHelper(
        'Market tap → Market details',
        { ios: 10000, android: 3000 },
        currentDeviceDetails.platform,
      );

      await onboardingFlowImportSRPPlaywright(process.env.TEST_SRP_4 ?? '');
      // Perps requires independent account for each device to avoid clashes when running tests in parallel
      await selectAccountByDevice(currentDeviceDetails.deviceName);

      await enableHermesAppProfiling();
      await WalletView.scrollAndTapPerpsSection();
      const productionFeatureFlags = await fetchProductionFeatureFlags(
        'main',
        testEnvironment,
      );

      const perpsGtmOnboardingModalEnabled =
        await resolvePerpsGtmOnboardingModalEnabled(productionFeatureFlags);

      if (perpsGtmOnboardingModalEnabled) {
        await selectPerpsMainScreenTimer.measure(async () => {
          await AppiumAssertions.expectElementToBeVisible(
            PerpsOnboarding.tutorialTitle,
          );
        });
        await dismissPerpsOnboardingTutorialIfPresent();
      }

      await selectMarketTimer.measure(async () => {
        await AppiumAssertions.expectElementToBeVisible(
          PerpsMarketListView.withdrawButton,
        );
      });

      await PerpsMarketListView.tapMarketRowItemBTC();

      await MarketDetailsScreenTimer.measure(async () => {
        await AppiumAssertions.expectElementToBeVisible(
          PerpsMarketDetailsView.assetName,
        );
      });
      // Check if there's an existing position and close it before continuing
      if (await isPositionOpen()) {
        console.log(
          '⚠️ Position already open, closing it before continuing with the test...',
        );
        try {
          await PerpsMarketDetailsView.closePositionWithRetry();
          console.log('✅ Existing position closed successfully');
        } catch (error) {
          console.error('❌ Error closing existing position:', error);
        }
      }
      await PerpsMarketDetailsView.tapLongButton();
      // Open Position
      await openOrderScreenTimer.measure(async () => {
        await AppiumAssertions.expectElementToBeVisible(
          PerpsOrderView.placeOrderButton,
        );
      });

      await PerpsOrderView.setLeverage(40);
      await PerpsOrderView.typeAmountOnKeypad('10');
      await PerpsOrderView.tapAmountKeypadDone();
      await PerpsOrderView.tapPlaceOrder();

      await openPositionTimer.measure(async () => {
        await AppiumAssertions.expectElementToBeVisible(
          PerpsMarketDetailsView.closeButton,
          { timeout: 30000 },
        );
      });

      try {
        await PerpsMarketDetailsView.closePositionWithRetry();
        console.log('✅ Position closed successfully');
      } catch (error) {
        console.error('❌ Error closing position:', error);
      }

      if (perpsGtmOnboardingModalEnabled) {
        performanceTracker.addTimer(selectPerpsMainScreenTimer);
      }
      performanceTracker.addTimers(
        selectMarketTimer,
        openOrderScreenTimer,
        openPositionTimer,
        MarketDetailsScreenTimer,
      );
    },
  );
});
