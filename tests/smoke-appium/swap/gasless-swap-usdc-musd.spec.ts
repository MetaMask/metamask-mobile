import { test as appiumTest } from '../../framework/fixtures/playwright/index.js';
import { withFixtures } from '../../framework/fixtures/FixtureHelper.js';
import { LocalNodeType } from '../../framework/types.js';
import Assertions from '../../framework/Assertions.js';
import WalletView from '../../page-objects/wallet/WalletView.js';
import { SmokeSwap } from '../../tags.js';
import { loginToAppPlaywright } from '../../flows/wallet.flow.js';
import QuoteView from '../../page-objects/swaps/QuoteView.js';
import { GASLESS_SWAP_QUOTES_USDC_MUSD } from '../../helpers/swap/constants.js';
import { checkSwapActivity } from '../../helpers/swap/swap-unified-ui.js';
import {
  buildLocalhostFixture,
  mockGaslessMusdQuote,
} from '../../helpers/swap/gasless-swap.helpers.js';

appiumTest.describe(SmokeSwap('Gasless Swap - USDC to MUSD'), () => {
  // Login + quote + confirm + Activity without Settings reset; keep headroom
  // above observed 240s timeouts when post-trade Activity settles slowly.
  appiumTest.describe.configure({ timeout: 300_000 });

  appiumTest(
    'completes a gasless USDC to MUSD swap (ERC-20 source with approval)',
    async ({ driver: _driver, currentDeviceDetails }) => {
      await withFixtures(
        {
          fixture: buildLocalhostFixture,
          localNodeOptions: [
            {
              type: LocalNodeType.anvil,
              options: {
                chainId: 1,
                loadState: './tests/smoke-appium/swap/withTokens.json',
              },
            },
          ],
          testSpecificMock: async (mockServer) => {
            await mockGaslessMusdQuote(
              mockServer,
              GASLESS_SWAP_QUOTES_USDC_MUSD,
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

          await QuoteView.tapSourceToken();
          await QuoteView.tapToken('0x1', 'USDC');
          await QuoteView.tapMax();
          await QuoteView.tapDestinationToken();
          await QuoteView.tapToken('0x1', 'MUSD');

          await QuoteView.verifyGaslessNetworkFeeDisplayed();

          await Assertions.expectElementToBeVisible(QuoteView.confirmSwap, {
            description: 'Confirm swap button visible',
          });
          await QuoteView.tapConfirmSwap();

          await checkSwapActivity('USDC', 'MUSD');
        },
      );
    },
  );
});
