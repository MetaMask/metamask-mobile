import { test as appiumTest } from '../../framework/fixtures/playwright/index.js';
import { withFixtures } from '../../framework/fixtures/FixtureHelper.js';
import { LocalNodeType } from '../../framework/types.js';
import Assertions from '../../framework/Assertions.js';
import WalletView from '../../page-objects/wallet/WalletView.js';
import { SmokeSwap } from '../../tags.js';
import { loginToAppPlaywright } from '../../flows/wallet.flow.js';
import QuoteView from '../../page-objects/swaps/QuoteView.js';
import { GASLESS_SWAP_QUOTES_ETH_MUSD_7702 } from '../../helpers/swap/constants.js';
import { checkSwapActivity } from '../../helpers/swap/swap-unified-ui.js';
import {
  buildLocalhostFixture,
  mockGaslessMusdQuote,
} from '../../helpers/swap/gasless-swap.helpers.js';

appiumTest.describe(SmokeSwap('Gasless Swap - 7702 ETH to MUSD'), () => {
  // Login + quote + confirm + Activity without Settings reset; keep headroom
  // above observed 240s timeouts when post-trade Activity settles slowly.
  appiumTest.describe.configure({ timeout: 300_000 });

  appiumTest(
    'completes a gasless 7702 ETH to MUSD swap (native source)',
    async ({ driver: _driver, currentDeviceDetails }) => {
      await withFixtures(
        {
          fixture: buildLocalhostFixture,
          localNodeOptions: [
            {
              type: LocalNodeType.anvil,
              options: { chainId: 1 },
            },
          ],
          testSpecificMock: async (mockServer) => {
            await mockGaslessMusdQuote(
              mockServer,
              GASLESS_SWAP_QUOTES_ETH_MUSD_7702,
            );
          },
          restartDevice: true,
          skipReactNativeReload: true,
          currentDeviceDetails,
        },
        async () => {
          // STX disabled via fixture (withDisabledSmartTransactions) — same as
          // bridge-action-smoke; avoid Settings → Reset Account budget burn.
          await loginToAppPlaywright({ scenarioType: 'e2e' });
          await WalletView.tapWalletSwapButton();

          await Assertions.expectElementToBeVisible(QuoteView.sourceTokenArea, {
            description: 'Swap quote view (source token area) visible',
            timeout: 20000,
          });

          await QuoteView.tapSourceAmountInput();
          await QuoteView.enterAmount('1');
          await QuoteView.tapDestinationToken();
          await QuoteView.tapToken('0x1', 'MUSD');

          await QuoteView.verifyGaslessNetworkFeeDisplayed();

          await Assertions.expectElementToBeVisible(QuoteView.confirmSwap, {
            description: 'Confirm swap button visible',
          });
          await QuoteView.tapConfirmSwap();

          await checkSwapActivity('ETH', 'MUSD');
        },
      );
    },
  );
});
