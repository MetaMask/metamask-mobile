import { test as appiumTest } from '../../framework/fixtures/playwright/index.js';
import { SmokeAccounts } from '../../tags.js';
import { assertAccountCount } from '../../flows/accounts.flow.js';
import ManageAccounts from '../../page-objects/MultichainAccounts/ManageAccounts.js';
import FixtureBuilder, {
  DEFAULT_FIXTURE_HD_KEYRING_1_ID,
} from '../../framework/fixtures/FixtureBuilder.js';
import { withFixtures } from '../../framework/fixtures/FixtureHelper.js';
import {
  MANAGE_ACCOUNTS_ACCOUNT_1,
  MANAGE_ACCOUNTS_ACCOUNT_1_HD_IMPORT_COUNT,
  MANAGE_ACCOUNTS_ACCOUNT_2_CONTROL_NAME,
  manageAccountsBackAndReopenAccountList,
  manageAccountsLoginAndOpenAccountList,
} from './manage-accounts-utils.js';

/**
 * Account group ID of {@link MANAGE_ACCOUNTS_ACCOUNT_2_CONTROL_NAME} in the
 * primary fixture HD wallet.
 *
 * The fixture's vault carries a deterministic keyring `metadata.id` (entropy
 * source), so the AccountTreeController builds a stable group ID for it:
 * `entropy:<entropySource>/<index>`. The address is the second one in the
 * keyring, so its group index is `1`.
 */
const ACCOUNT_2_GROUP_ID = `entropy:${DEFAULT_FIXTURE_HD_KEYRING_1_ID}/1`;

/**
 * The Manage Accounts screen lets a user hide an entropy or hardware account
 * group; the account list must then drop it, and unhiding must bring it back.
 * Hiding is display-only, so the KeyringController keeps the account —
 * otherwise unhiding could never restore the group.
 *
 * Imported accounts are NOT hideable (product decision 2026-09-10,
 * docs/account-management/manage-accounts-screen.md) — that gating is pinned
 * in `manage-accounts-remove-only-private-key.spec.ts`. Their removal flow
 * lives in `manage-accounts-delete-accounts.spec.ts`.
 *
 * Hardware accounts ARE hideable and are NOT removable from this screen
 * (product decision 2026-09-16). That hide-only gating needs only the seeded
 * account tree, so it is covered by the component-view test
 * `app/components/Views/ManageAccounts/ManageAccounts.hardware.view.test.tsx`.
 */
appiumTest.describe(SmokeAccounts('Manage accounts hide/unhide'), () => {
  appiumTest(
    'hides and unhides an account group and reflects it in the account list',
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
          await manageAccountsLoginAndOpenAccountList();

          // Baseline: Account 2 is unique; Account 1 is not — the imported HD
          // keyring's first group also renders as exact 'Account 1'.
          await assertAccountCount(
            MANAGE_ACCOUNTS_ACCOUNT_1,
            MANAGE_ACCOUNTS_ACCOUNT_1_HD_IMPORT_COUNT,
            5000,
            true,
          );
          await assertAccountCount(
            MANAGE_ACCOUNTS_ACCOUNT_2_CONTROL_NAME,
            1,
            5000,
            true,
          );

          // Hide Account 2 from the Manage Accounts screen.
          await ManageAccounts.tapManageAccountsButton();
          await ManageAccounts.tapHideToggle(ACCOUNT_2_GROUP_ID);
          await manageAccountsBackAndReopenAccountList();

          // Hidden: Account 2 disappears; both Account 1 rows stay.
          await assertAccountCount(
            MANAGE_ACCOUNTS_ACCOUNT_2_CONTROL_NAME,
            0,
            10_000,
            true,
          );
          await assertAccountCount(
            MANAGE_ACCOUNTS_ACCOUNT_1,
            MANAGE_ACCOUNTS_ACCOUNT_1_HD_IMPORT_COUNT,
            5000,
            true,
          );

          // Unhide it again and confirm it reappears.
          await ManageAccounts.tapManageAccountsButton();
          await ManageAccounts.tapHideToggle(ACCOUNT_2_GROUP_ID);
          await manageAccountsBackAndReopenAccountList();

          await assertAccountCount(
            MANAGE_ACCOUNTS_ACCOUNT_2_CONTROL_NAME,
            1,
            10_000,
            true,
          );
          await assertAccountCount(
            MANAGE_ACCOUNTS_ACCOUNT_1,
            MANAGE_ACCOUNTS_ACCOUNT_1_HD_IMPORT_COUNT,
            5000,
            true,
          );
        },
      );
    },
  );
});
