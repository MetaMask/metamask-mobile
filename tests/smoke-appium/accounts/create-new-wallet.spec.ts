import { test as appiumTest } from '../../framework/fixtures/playwright/index.js';
import { SmokeAccounts } from '../../tags.js';
import { loginAndOpenAccountList } from '../../flows/wallet.flow.js';
import { createNewWalletAndBackupSrp } from '../../flows/accounts.flow.js';
import FixtureBuilder from '../../framework/fixtures/FixtureBuilder.js';
import { withFixtures } from '../../framework/fixtures/FixtureHelper.js';
import WalletView from '../../page-objects/wallet/WalletView.js';
import Assertions from '../../framework/Assertions.js';

// Account indexes are per-wallet, so the newly created wallet's first account
// is named "Account 1".
const NEW_WALLET_ACCOUNT_NAME = 'Account 1';

appiumTest.describe(SmokeAccounts('Create a new wallet'), () => {
  appiumTest(
    'creates a new wallet after onboarding and completes SRP backup',
    async ({ driver: _driver, currentDeviceDetails }) => {
      await withFixtures(
        {
          fixture: new FixtureBuilder()
            .withImportedHdKeyringAndTwoDefaultAccountsOneImportedHdAccountKeyringController()
            .build(),
          restartDevice: true,
          currentDeviceDetails,
        },
        async () => {
          await loginAndOpenAccountList({ scenarioType: 'e2e' });
          await createNewWalletAndBackupSrp();

          await Assertions.expectElementToHaveText(
            WalletView.accountName,
            NEW_WALLET_ACCOUNT_NAME,
            {
              description: `Expect newly created wallet account to be selected (${NEW_WALLET_ACCOUNT_NAME})`,
            },
          );
        },
      );
    },
  );
});
