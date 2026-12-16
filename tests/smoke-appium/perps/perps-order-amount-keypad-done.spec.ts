import { test as appiumTest } from '../../framework/fixtures/playwright/index.js';
import { SmokePerps } from '../../tags.js';
import { withFixtures } from '../../framework/fixtures/FixtureHelper.js';
import { navigateToPerpsOrderEntry } from '../../flows/perps.flow.js';
import PerpsOrderView from '../../page-objects/Perps/PerpsOrderView.js';
import {
  beginPerpsSmokeTestPlaywright,
  buildPerpsSmokeFixture,
  PERPS_SMOKE_MARKET_SYMBOL,
  PERPS_SMOKE_PERMISSIONS,
  setupPerpsSmokeMocks,
} from '../../helpers/perps/perps-smoke-helpers.js';
import { Mockttp } from 'mockttp';

/**
 * TAT-4608: a typed order amount must survive the amount keypad's Done.
 *
 * The keypad clamp used to run a stale mount-time closure (max = 0) in release
 * builds and reset the typed amount to 0 on Done. This runs the real release
 * renderer on a device, on the bottom sheet, and taps
 * Done with the driver.
 */
appiumTest.describe(
  SmokePerps('Perps - Order amount keypad Done (sheet)'),
  () => {
    const run = async (
      currentDeviceDetails: Parameters<
        typeof withFixtures
      >[0]['currentDeviceDetails'],
      steps: () => Promise<void>,
    ): Promise<void> =>
      withFixtures(
        {
          fixture: buildPerpsSmokeFixture(),
          restartDevice: true,
          currentDeviceDetails,
          permissions: PERPS_SMOKE_PERMISSIONS,
          testSpecificMock: (mockServer: Mockttp) =>
            setupPerpsSmokeMocks(mockServer),
        },
        async () => {
          await beginPerpsSmokeTestPlaywright();
          await navigateToPerpsOrderEntry(PERPS_SMOKE_MARKET_SYMBOL, 'long');
          await PerpsOrderView.waitForAmountSlider();
          await PerpsOrderView.waitForFeesReady();
          await steps();
        },
      );

    appiumTest(
      'keeps a typed amount after Done when the size was first set with the slider',
      async ({ driver: _driver, currentDeviceDetails }) => {
        await run(currentDeviceDetails, async () => {
          await PerpsOrderView.tapAmountSliderLabel('25%');
          await PerpsOrderView.expectAmountSliderNotAtZero();

          await PerpsOrderView.typeAmountOnKeypad('10');
          await PerpsOrderView.tapAmountKeypadDone();

          await PerpsOrderView.expectAmountUsd(
            '10',
            'Typed amount stays $10 after keypad Done',
          );

          // $10 rounds to 0% of the fixture max, so use an amount large
          // enough to move the slider to check it follows the typed value.
          await PerpsOrderView.typeAmountOnKeypad('5000');
          await PerpsOrderView.tapAmountKeypadDone();

          await PerpsOrderView.expectAmountUsd(
            '5000',
            'Typed amount stays $5000 after keypad Done',
          );
          await PerpsOrderView.expectAmountSliderNotAtZero();
        });
      },
    );

    appiumTest(
      'keeps a typed amount after Done when the keypad is opened on an empty size',
      async ({ driver: _driver, currentDeviceDetails }) => {
        await run(currentDeviceDetails, async () => {
          await PerpsOrderView.typeAmountOnKeypad('');
          await PerpsOrderView.tapAmountKeypadDone();
          await PerpsOrderView.expectAmountUsd(
            '0',
            'Amount is empty before typing',
          );

          await PerpsOrderView.typeAmountOnKeypad('20');
          await PerpsOrderView.tapAmountKeypadDone();

          await PerpsOrderView.expectAmountUsd(
            '20',
            'Typed amount stays $20 after keypad Done',
          );
        });
      },
    );
  },
);
