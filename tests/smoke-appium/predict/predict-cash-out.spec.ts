import { test as appiumTest } from '../../framework/fixtures/playwright/index.js';
import { SmokePredictions } from '../../tags.js';
import { withFixtures } from '../../framework/fixtures/FixtureHelper.js';
import FixtureBuilder from '../../framework/fixtures/FixtureBuilder.js';
import PredictDetailsPage from '../../page-objects/Predict/PredictDetailsPage.js';
import PredictHome from '../../page-objects/Predict/PredictHome.js';
import PredictPositions from '../../page-objects/Predict/PredictPositions.js';
import Assertions from '../../framework/Assertions.js';
import WalletView from '../../page-objects/wallet/WalletView.js';
import {
  remoteFeatureFlagPredictEnabled,
  remoteFeatureFlagHomepageSectionsV1Enabled,
} from '../../api-mocking/mock-responses/feature-flags-mocks.js';
import {
  POLYMARKET_COMPLETE_MOCKS,
  POLYMARKET_POSITIONS_WITH_WINNINGS_MOCKS,
  POLYMARKET_POST_CASH_OUT_MOCKS,
  POLYMARKET_REMOVE_CASHED_OUT_POSITION_MOCKS,
  POLYMARKET_UPDATE_USDC_BALANCE_MOCKS,
} from '../../api-mocking/mock-responses/polymarket/polymarket-mocks.js';
import { Mockttp } from 'mockttp';
import { setupRemoteFeatureFlagsMock } from '../../api-mocking/helpers/remoteFeatureFlagsHelper.js';
import PredictCashOutPage from '../../page-objects/Predict/PredictCashOutPage.js';
import TabBarComponent from '../../page-objects/wallet/TabBarComponent.js';
import { SPURS_PELICANS_POSITION_ID } from '../../api-mocking/mock-responses/polymarket/polymarket-constants.js';
import {
  loginForPredictTests,
  remoteFeatureFlagExtendedSportsMarketsDisabledForPredictSmoke,
  remoteFeatureFlagPerpsDisabledForPredictSmoke,
} from './helpers/predict-helpers.js';
import { resolveE2EWaitTimeoutMs } from '../../framework/Constants.js';
import ToastModal from '../../page-objects/wallet/ToastModal.js';
import {
  dismissToWalletHomePlaywright,
  waitForWalletHomePlaywright,
} from '../../flows/wallet.flow.js';
import { openPredictHomeFromWallet } from '../../flows/predict.flow.js';
import { PlatformDetector } from '../../framework/PlatformLocator.js';

/*
Test Scenario: Cash out on open position - Spurs vs. Pelicans
  Verifies the cash out flow for a predictions position (homepage sections v1 — no wallet tabs):
  1. From wallet homepage Predictions section, open Spurs vs. Pelicans position details
  2. Cash out the position with updated mocks
  3. Verify balance and cash out in Activities tab
  */
const positionDetails = {
  name: 'Spurs vs. Pelicans',
  cashOutValue: '$30.75',
  initialBalance: '$28.16',
  newBalance: '$57.44',
};

const PredictionMarketFeature = async (mockServer: Mockttp) => {
  await setupRemoteFeatureFlagsMock(mockServer, {
    ...remoteFeatureFlagPerpsDisabledForPredictSmoke(),
    ...remoteFeatureFlagExtendedSportsMarketsDisabledForPredictSmoke(),
    ...remoteFeatureFlagPredictEnabled(true),
    ...remoteFeatureFlagHomepageSectionsV1Enabled(),
    // TODO: Fix this test to support the FF-enabled Predict bottom sheet / any-token flow.
    predictBottomSheet: {
      enabled: false,
      minimumVersion: '0.0.0',
    },
    predictWithAnyToken: {
      enabled: false,
      minimumVersion: '0.0.0',
    },
    carouselBanners: false,
  });
  await POLYMARKET_COMPLETE_MOCKS(mockServer);
  await POLYMARKET_POSITIONS_WITH_WINNINGS_MOCKS(mockServer, false); // do not include winnings. Claim Button is animated and problematic for e2e
};

appiumTest.describe(SmokePredictions('Predictions'), () => {
  // Skipped on Android (flaky on main): scrolling to the Spurs vs. Pelicans position
  // fails or wallet home is not ready. Tracked in MMQA-2677 (https://consensyssoftware.atlassian.net/browse/MMQA-2677).
  // Fix in progress: https://github.com/MetaMask/metamask-mobile/pull/41245
  appiumTest(
    'cashes out on open position: Spurs vs. Pelicans',
    async ({ driver: _driver, currentDeviceDetails }) => {
      appiumTest.skip(
        PlatformDetector.isAndroid(),
        'Flaky on main (Android): Spurs vs. Pelicans position scroll/tap fails; tracked in MMQA-2677',
      );

      await withFixtures(
        {
          fixture: new FixtureBuilder()
            .withPolygon()
            .withMetaMetricsOptIn()
            .build(),
          restartDevice: true,
          disableLocalNodes: true,
          testSpecificMock: PredictionMarketFeature,
          currentDeviceDetails,
        },
        async ({ mockServer }) => {
          await loginForPredictTests();
          await WalletView.scrollAndTapPredictionsPosition(
            positionDetails.name,
            SPURS_PELICANS_POSITION_ID,
          );
          await Assertions.expectElementToBeVisible(
            PredictDetailsPage.container,
            {
              timeout: resolveE2EWaitTimeoutMs(20_000),
              description: 'Predict market details screen should be visible',
            },
          );
          await POLYMARKET_POST_CASH_OUT_MOCKS(mockServer);

          await PredictDetailsPage.tapGameCashOutButton(
            SPURS_PELICANS_POSITION_ID,
          );
          await Assertions.expectElementToBeVisible(
            PredictCashOutPage.container,
            {
              description: 'Predict cash out page should be visible',
            },
          );

          await Assertions.expectElementToBeVisible(
            PredictCashOutPage.cashOutButton,
            {
              description: 'Predict cash out button should be visible',
            },
          );

          await PredictCashOutPage.tapCashOutButton();

          // Register position-removal and balance-update mocks only AFTER the
          // cash-out confirmation tap. Registering them earlier causes a race
          // condition: a background refetch can pick up the "position removed"
          // response while the Cash Out button is still needed, making it vanish.
          await POLYMARKET_REMOVE_CASHED_OUT_POSITION_MOCKS(mockServer);
          await POLYMARKET_UPDATE_USDC_BALANCE_MOCKS(mockServer, 'cash-out');

          // Top toast covers the market-details back control until it auto-dismisses.
          await ToastModal.waitForToastToDismiss();
          await PredictDetailsPage.tapBackButton();
          // A successful back tap can still race the market-details pop. Wait
          // until that screen leaves the hierarchy before polling wallet home.
          // Android scrollIntoView fails if wallet-scroll-view is not mounted.
          await Assertions.expectElementToNotExist(
            PredictDetailsPage.container,
            {
              description:
                'Predict market details should leave the hierarchy after back',
            },
          );
          // Nested Predict chrome can linger on Android after details dismiss —
          // same settle path as MM Pay Predict withdraw smokes.
          if (currentDeviceDetails.platform === 'android') {
            await dismissToWalletHomePlaywright(
              resolveE2EWaitTimeoutMs(30_000),
            );
          } else {
            await waitForWalletHomePlaywright(resolveE2EWaitTimeoutMs(20_000));
          }
          await openPredictHomeFromWallet({
            description: 'Predict home should be visible after cash out',
          });
          await PredictHome.tapPositions();
          await PredictPositions.waitForScreenToDisplay();
          await PredictPositions.expectAvailableBalance(
            positionDetails.newBalance,
          );
          await PredictPositions.tapBackButton();
          await PredictHome.waitForScreenToDisplay({
            description:
              'Predict home should be visible after verifying balance',
          });

          await PredictHome.tapBackButton();
          await waitForWalletHomePlaywright(resolveE2EWaitTimeoutMs(20_000));
          await TabBarComponent.tapActivity();
        },
      );
    },
  );
});
