import { test as appiumTest } from '../../framework/fixtures/playwright/index.js';
import { SmokeAccounts } from '../../tags.js';
import {
  ensureAccountListOpenPlaywright,
  loginAndOpenAccountList,
  waitForWalletHomePlaywright,
} from '../../flows/wallet.flow.js';
import AccountListBottomSheet from '../../page-objects/wallet/AccountListBottomSheet.js';
import {
  assertAccountCount,
  disableAccountSyncViaSettings,
} from '../../flows/accounts.flow.js';
import { withIdentityFixtures } from '../../smoke/identity/utils/withIdentityFixtures.js';
import { arrangeTestUtils } from '../../smoke/identity/utils/helpers.js';
import {
  UserStorageMockttpControllerEvents,
  UserStorageMockttpController,
} from '../../smoke/identity/utils/user-storage/userStorageMockttpController.js';
import { createUserStorageController } from '../../smoke/identity/utils/mocks.js';
import { identityFixtureOptions } from './identity-fixture-options.js';

appiumTest.describe(SmokeAccounts('Account syncing - Setting'), () => {
  let sharedUserStorageController: UserStorageMockttpController;

  appiumTest.beforeAll(() => {
    sharedUserStorageController = createUserStorageController();
  });

  const DEFAULT_ACCOUNT_NAME = 'Account 1';
  const SECOND_ACCOUNT_NAME = 'Account 2';
  const THIRD_ACCOUNT_NAME = 'Account 3';

  appiumTest(
    'syncs new accounts when account sync is enabled and excludes accounts created when sync is disabled',
    async ({ driver: _driver, currentDeviceDetails }) => {
      const fixtureOptions = identityFixtureOptions(
        sharedUserStorageController,
        currentDeviceDetails,
      );

      // Phase 1: With account sync enabled, add Account 2 and verify it is written
      // to user storage (PUT_SINGLE). Disable account sync in Settings, then add
      // Account 3 locally — it should not be synced.
      await withIdentityFixtures(
        fixtureOptions,
        async ({ userStorageMockttpController }) => {
          await appiumTest.step(
            'diag: login and open account list',
            async () => {
              await loginAndOpenAccountList({ scenarioType: 'e2e' });
              await assertAccountCount(DEFAULT_ACCOUNT_NAME, 1);
            },
          );

          const {
            prepareEventsEmittedCounter,
            waitUntilSyncedAccountsNumberEquals,
          } = arrangeTestUtils(userStorageMockttpController);

          // Initial account-tree sync must finish before mutating — otherwise
          // enqueueSingleGroupSync can drop the PUT_SINGLE while sync is still
          // in progress (UI already shows idle "Add account").
          await appiumTest.step(
            'diag: initial account sync settles',
            async () => {
              await waitUntilSyncedAccountsNumberEquals(1);
            },
          );

          const { waitUntilEventsEmittedNumberEquals } =
            prepareEventsEmittedCounter(
              UserStorageMockttpControllerEvents.PUT_SINGLE,
            );

          await appiumTest.step(
            'diag: add account 2 while sync enabled',
            async () => {
              await AccountListBottomSheet.tapAddAccountButtonV2();
              await waitUntilEventsEmittedNumberEquals(1);
              await assertAccountCount(SECOND_ACCOUNT_NAME, 1);
            },
          );

          // Post-create sync chrome / glass header can briefly hide the back
          // control — settle before dismissing to Settings.
          await appiumTest.step(
            'diag: settle sync chrome and back to wallet',
            async () => {
              await AccountListBottomSheet.waitForAccountSyncToComplete(
                30_000,
                {
                  addAccountButtonIndex: 0,
                },
              );
              await AccountListBottomSheet.tapBackButton({
                onDismissed: () => waitForWalletHomePlaywright(20_000),
              });
            },
          );

          await appiumTest.step(
            'diag: disable account sync in settings',
            async () => {
              await disableAccountSyncViaSettings();
            },
          );

          await appiumTest.step(
            'diag: reopen account list and add account 3',
            async () => {
              // Retry-capable open: a single identicon tap can miss after Settings.
              await ensureAccountListOpenPlaywright();
              await AccountListBottomSheet.tapAddAccountButtonV2();
              await assertAccountCount(THIRD_ACCOUNT_NAME, 1);
            },
          );
        },
      );

      // Phase 2: Restart the app with the same shared user-storage state. Only
      // accounts created while sync was enabled (Account 1 and 2) should persist;
      // Account 3 (created after sync was disabled) must be absent.
      await appiumTest.step(
        'diag: restart and verify persisted accounts',
        async () => {
          await withIdentityFixtures(fixtureOptions, async () => {
            await loginAndOpenAccountList({ scenarioType: 'e2e' });

            await assertAccountCount(DEFAULT_ACCOUNT_NAME, 1);
            await assertAccountCount(SECOND_ACCOUNT_NAME, 1);
            await assertAccountCount(THIRD_ACCOUNT_NAME, 0);
          });
        },
      );
    },
  );
});
