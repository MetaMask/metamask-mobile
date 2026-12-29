import { test as appiumTest } from '../../framework/fixtures/playwright/index.js';
import { SmokeAccounts } from '../../tags.js';
import {
  assertAccountCount,
  importAccountViaPrivateKey,
} from '../../flows/accounts.flow.js';
import ManageAccounts from '../../page-objects/MultichainAccounts/ManageAccounts.js';
import FixtureBuilder from '../../framework/fixtures/FixtureBuilder.js';
import { withFixtures } from '../../framework/fixtures/FixtureHelper.js';
import Assertions from '../../framework/Assertions.js';
import { IDENTITY_TEAM_IMPORTED_PRIVATE_KEY } from '../../smoke/identity/utils/constants.js';
import {
  MANAGE_ACCOUNTS_ACCOUNT_1,
  MANAGE_ACCOUNTS_IMPORTED_ACCOUNT_GROUP_ID,
  MANAGE_ACCOUNTS_IMPORTED_ACCOUNT_NAME,
  manageAccountsLoginAndOpenAccountList,
} from './manage-accounts-utils.js';

/**
 * Lives in its own spec (split out of `manage-accounts-hide-unhide.spec.ts`)
 * because shards assign files, not tests, and this case takes ~90s. The new
 * file is pinned to accounts shard 1 in
 * `.github/scripts/qa-automation/e2e-sharding/e2e-timing-shards.mjs` to even
 * out the accounts shard wall times.
 *
 * Product decision 2026-09-10 (docs/account-management/manage-accounts-screen.md):
 * imported accounts are NOT hideable — the row exposes the remove control
 * only. Removal flow coverage lives in
 * `manage-accounts-delete-accounts.spec.ts`.
 */
appiumTest.describe(
  SmokeAccounts('Manage accounts remove-only private key account'),
  () => {
    appiumTest(
      'renders remove-only controls for an imported private key account',
      async ({ driver: _driver, currentDeviceDetails }) => {
        await withFixtures(
          {
            fixture: new FixtureBuilder().build(),
            restartDevice: true,
            currentDeviceDetails,
          },
          async () => {
            await manageAccountsLoginAndOpenAccountList();

            // Import a private key account through the UI.
            await importAccountViaPrivateKey(
              IDENTITY_TEAM_IMPORTED_PRIVATE_KEY,
            );
            await assertAccountCount(MANAGE_ACCOUNTS_IMPORTED_ACCOUNT_NAME, 1);
            // Exact-match control: 'Imported Account 1' substring-matches
            // 'Account 1', so the control needs exactMatch.
            await assertAccountCount(MANAGE_ACCOUNTS_ACCOUNT_1, 1, 5000, true);

            await ManageAccounts.tapManageAccountsButton();
            await Assertions.expectElementToBeVisible(
              ManageAccounts.getRow(MANAGE_ACCOUNTS_IMPORTED_ACCOUNT_GROUP_ID),
              {
                timeout: 10_000,
                description: 'Imported account row should be visible',
              },
            );
            await Assertions.expectElementToBeVisible(
              ManageAccounts.getRemoveButton(
                MANAGE_ACCOUNTS_IMPORTED_ACCOUNT_GROUP_ID,
              ),
              {
                timeout: 10_000,
                description:
                  'Imported account remove control should be visible',
              },
            );
            await Assertions.expectElementToNotBeVisible(
              ManageAccounts.getHideToggle(
                MANAGE_ACCOUNTS_IMPORTED_ACCOUNT_GROUP_ID,
              ),
              {
                timeout: 5_000,
                description:
                  'Imported account hide toggle should not be present (not hideable)',
              },
            );
          },
        );
      },
    );
  },
);
