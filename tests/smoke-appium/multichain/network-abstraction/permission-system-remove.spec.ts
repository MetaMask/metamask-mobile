import { test as appiumTest } from '../../../framework/fixtures/playwright/index.js';
import { SmokeNetworkAbstractions } from '../../../tags.js';
import { loginToAppPlaywright } from '../../../flows/wallet.flow.js';
import {
  connectToTestDapp,
  navigateToBrowserView,
  waitForTestDappToLoad,
} from '../../../flows/browser.flow.js';
import { withFixtures } from '../../../framework/fixtures/FixtureHelper.js';
import FixtureBuilder from '../../../framework/fixtures/FixtureBuilder.js';
import Assertions from '../../../framework/Assertions.js';
import Matchers from '../../../framework/Matchers.js';
import { DappVariants } from '../../../framework/Constants.js';
import { PopularNetworksList } from '../../../resources/networks.e2e.js';
import Browser from '../../../page-objects/Browser/BrowserView.js';
import ConnectedAccountsModal from '../../../page-objects/Browser/ConnectedAccountsModal.js';
import NetworkListModal from '../../../page-objects/Network/NetworkListModal.js';
import WalletView from '../../../page-objects/wallet/WalletView.js';
import NetworkManager from '../../../page-objects/wallet/NetworkManager.js';
import TabBarComponent from '../../../page-objects/wallet/TabBarComponent.js';
import ToastModal from '../../../page-objects/wallet/ToastModal.js';
import { NetworkNonPemittedBottomSheetSelectorsText } from '../../../../app/components/Views/NetworkConnect/NetworkNonPemittedBottomSheet.testIds.js';

const OPTIMISM = PopularNetworksList.Optimism.providerConfig.nickname;

appiumTest.describe(
  SmokeNetworkAbstractions('Chain Permission Management'),
  () => {
    // Matches the sibling permission-system-update-permissions suite (360s).
    appiumTest.describe.configure({ timeout: 360_000 });

    appiumTest(
      'handles permission cleanup when removing a connected chain',
      async ({ driver: _driver, currentDeviceDetails }) => {
        await withFixtures(
          {
            dapps: [{ dappVariant: DappVariants.TEST_DAPP }],
            fixture: new FixtureBuilder()
              .withNetworkController(
                PopularNetworksList.Optimism.providerConfig,
              )
              .build(),
            restartDevice: true,
            currentDeviceDetails,
          },
          async () => {
            await loginToAppPlaywright({ scenarioType: 'e2e' });

            await appiumTest.step(
              'diag: connect dapp on Optimism',
              async () => {
                await navigateToBrowserView();

                // Connect to DApp (current network Optimism is permitted by default)
                await connectToTestDapp();

                await Browser.tapCloseBrowserButton();
              },
            );

            await appiumTest.step('diag: delete Optimism network', async () => {
              await TabBarComponent.tapWallet();
              await WalletView.tapOnNewTokensSection();
              await WalletView.tapTokenNetworkFilter();

              await NetworkListModal.changeNetworkTo(
                NetworkNonPemittedBottomSheetSelectorsText.ETHEREUM_MAIN_NET_NETWORK_NAME,
              );
              await WalletView.tapTokenNetworkFilter();

              await NetworkListModal.tapNetworkRowMenuButton(OPTIMISM);
              await NetworkListModal.tapDeleteButton();
              await NetworkListModal.confirmDeleteNetwork();

              await NetworkListModal.closeNetworkManager();
              await ToastModal.waitForToastToDismiss();
              await NetworkManager.navigateBackFromTokensFullView();
            });

            await appiumTest.step(
              'diag: verify permission cleanup after reload',
              async () => {
                await navigateToBrowserView();
                await Browser.navigateToTestDApp();
                await waitForTestDappToLoad();

                await Browser.tapNetworkAvatarOrAccountButtonOnBrowser();
                await ConnectedAccountsModal.tapPermissionsSummaryTab();
                await ConnectedAccountsModal.tapNavigateToEditNetworksPermissionsButton();

                await Assertions.expectElementToNotBeVisible(
                  Matchers.getElementByID(`${OPTIMISM}-selected`),
                  {
                    description:
                      'Optimism should not remain a selected dapp chain permission after network delete',
                  },
                );
              },
            );
          },
        );
      },
    );
  },
);
