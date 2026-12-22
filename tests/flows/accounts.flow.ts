import ImportSrpView from '../page-objects/importSrp/ImportSrpView';
import AddWalletView from '../page-objects/Onboarding/AddWalletView';
import ManualBackupStep1View from '../page-objects/Onboarding/ManualBackupStep1View';
import ManualBackupStep2View from '../page-objects/Onboarding/ManualBackupStep2View';
import AccountListBottomSheet from '../page-objects/wallet/AccountListBottomSheet';
import AddAccountBottomSheet from '../page-objects/wallet/AddAccountBottomSheet';
import ImportAccountView from '../page-objects/importAccount/ImportAccountView';
import SuccessImportAccountView from '../page-objects/importAccount/SuccessImportAccountView';
import Assertions from '../framework/Assertions';
import SRPListItemComponent from '../page-objects/wallet/MultiSrp/Common/SRPListItemComponent';
import SrpQuizModal from '../page-objects/Settings/SecurityAndPrivacy/SrpQuizModal';
import RevealSecretRecoveryPhrase from '../page-objects/Settings/SecurityAndPrivacy/RevealSecretRecoveryPhrase';
import TabBarComponent from '../page-objects/wallet/TabBarComponent';
import SettingsView from '../page-objects/Settings/SettingsView';
import BackupAndSyncView from '../page-objects/Settings/BackupAndSyncView';
import SecurityAndPrivacyView from '../page-objects/Settings/SecurityAndPrivacy/SecurityAndPrivacyView';
import AccountMenu from '../page-objects/AccountMenu/AccountMenu';
import CommonView from '../page-objects/CommonView';
import AccountDetails from '../page-objects/MultichainAccounts/AccountDetails';
import EditAccountName from '../page-objects/MultichainAccounts/EditAccountName';
import ManageAccounts from '../page-objects/MultichainAccounts/ManageAccounts';
import AccountActionsBottomSheet from '../page-objects/wallet/AccountActionsBottomSheet';
import EditAccountNameView from '../page-objects/wallet/EditAccountNameView';
import Gestures from '../framework/Gestures';
import Utilities from '../framework/Utilities';
import ContactsView from '../page-objects/Settings/Contacts/ContactsView';
import AddContactView from '../page-objects/Settings/Contacts/AddContactView';
import ToastModal from '../page-objects/wallet/ToastModal';
import { resolveE2EWaitTimeoutMs } from '../framework/Constants';
import {
  ensureAccountListOpenPlaywright,
  loginToAppPlaywright,
  waitForWalletHomePlaywright,
} from './wallet.flow';

const PASSWORD = '123123123';

/** Post-import wallet remount under Android CI load (discovery + navigate home). */
const IMPORT_SRP_WALLET_HOME_TIMEOUT_MS = resolveE2EWaitTimeoutMs(60_000);

export const openImportSrpFromAccountList = async (): Promise<void> => {
  await AccountListBottomSheet.openAddAccountSheet();
  await AddAccountBottomSheet.tapImportSrp();
  await Assertions.expectElementToBeVisible(ImportSrpView.container);
};

/**
 * Imports an SRP from the account list and waits until wallet home is ready.
 * After Continue, import keeps the SRP screen mounted while loading, then
 * navigates to wallet home (discovery + remount). Under CI load that remount
 * can exceed the previous 20s budget — wait up to 60s before toast dismiss /
 * account-name asserts.
 */
export const importSrpAndReturnToWalletHome = async (
  mnemonic: string,
  options: { walletHomeTimeout?: number } = {},
): Promise<void> => {
  await openImportSrpFromAccountList();
  await ImportSrpView.enterSrp(mnemonic);
  await ImportSrpView.tapImportButton();
  await waitForWalletHomePlaywright(
    options.walletHomeTimeout ?? IMPORT_SRP_WALLET_HOME_TIMEOUT_MS,
  );
  await ToastModal.waitForToastToDismiss({ appearTimeout: 10_000 });
};

export const goToImportSrp = async () => {
  await ensureAccountListOpenPlaywright();
  await openImportSrpFromAccountList();
};

export const completeSrpQuiz = async (expectedSrp: string) => {
  await SrpQuizModal.tapGetStartedButton();
  await SrpQuizModal.tapQuestionRightAnswerButton(1);
  await SrpQuizModal.tapQuestionContinueButton(1);
  await SrpQuizModal.tapQuestionRightAnswerButton(2);
  await SrpQuizModal.tapQuestionContinueButton(2);

  // Check if already unlocked (biometrics) or need password entry
  let isAlreadyUnlocked = await RevealSecretRecoveryPhrase.isUnlocked();

  if (!isAlreadyUnlocked) {
    await RevealSecretRecoveryPhrase.enterPasswordToRevealSecretCredential(
      PASSWORD,
    );
    // Re-check: "Done" on keyboard triggers tryUnlock() so app may already be on "Tap to reveal"
    isAlreadyUnlocked = await RevealSecretRecoveryPhrase.isUnlocked();
    if (!isAlreadyUnlocked) {
      await RevealSecretRecoveryPhrase.tapConfirmButton();
    }
  }

  // Tap the blur overlay to reveal the SRP
  await RevealSecretRecoveryPhrase.tapToReveal();
  await Assertions.expectElementToBeVisible(
    RevealSecretRecoveryPhrase.container,
  );
  // SRP is now displayed in grid format - verify first word is displayed
  const srpWords = expectedSrp.split(' ');
  await Assertions.expectTextDisplayed(srpWords[0]);
  await RevealSecretRecoveryPhrase.scrollToCopyToClipboardButton();

  await RevealSecretRecoveryPhrase.tapToRevealPrivateCredentialQRCode();
  await Assertions.expectElementToBeVisible(
    RevealSecretRecoveryPhrase.revealCredentialQRCodeImage,
  );

  await RevealSecretRecoveryPhrase.scrollToDone();
  await RevealSecretRecoveryPhrase.tapDoneButton();
};

export const openAccountActionsFromAccountList = async (
  accountIndex: number,
): Promise<void> => {
  await AccountListBottomSheet.tapAccountEllipsisButtonV2(accountIndex);
  await AccountDetails.tapAccountSrpLink();
};

export const goToAccountActions = async (accountIndex: number) => {
  await ensureAccountListOpenPlaywright();
  await openAccountActionsFromAccountList(accountIndex);
};

/** Imports an account via the add-account → import private key flow. */
export const importAccountViaPrivateKey = async (
  privateKey: string,
): Promise<void> => {
  await AccountListBottomSheet.openAddWalletSheet();
  await AddAccountBottomSheet.tapImportAccount();
  await Assertions.expectElementToBeVisible(ImportAccountView.container);
  await ImportAccountView.enterPrivateKey(privateKey);
  await Assertions.expectElementToBeVisible(
    SuccessImportAccountView.container,
    {
      description: 'Import success screen should be visible',
      timeout: 30_000,
    },
  );
  await SuccessImportAccountView.tapCloseButton();
  await AddAccountBottomSheet.tapBackToWalletView();
};

export const openContactsViaAccountMenu = async (): Promise<void> => {
  await TabBarComponent.tapAccountsMenu();
  await AccountMenu.tapContacts();
  await Assertions.expectElementToBeVisible(ContactsView.container, {
    description: 'Contacts view should be visible',
  });
};

export const loginAndOpenContacts = async (
  options: { scenarioType?: string } = {},
): Promise<void> => {
  await loginToAppPlaywright(options);
  await waitForWalletHomePlaywright(15_000);
  await openContactsViaAccountMenu();
};

export const addContact = async (
  name: string,
  address: string,
): Promise<void> => {
  await ContactsView.tapAddContactButton();
  await Assertions.expectElementToBeVisible(AddContactView.container, {
    description: 'Add contact view should be visible',
  });
  await AddContactView.typeInName(name);
  await AddContactView.typeInAddress(address);
  await AddContactView.tapAddContactButton();
  await Assertions.expectElementToBeVisible(ContactsView.container, {
    description: 'Contacts view should be visible after adding contact',
  });
  await ContactsView.expectContactIsVisible(name);
};

/**
 * Disables contact sync in Settings → Backup and Sync and returns to the Account Menu.
 *
 * @param options - Navigation options.
 * @param options.alreadyOnAccountMenu - When true, opens Settings directly from
 * the currently open Account Menu instead of navigating via the Wallet tab bar.
 */
export const disableContactSyncViaSettings = async (
  options: { alreadyOnAccountMenu?: boolean } = {},
): Promise<void> => {
  // Prefer Account Menu → Settings when already on the menu so we do not
  // dismiss to wallet and pay for a second Android tapAccountsMenu (hamburger
  // re-open can burn ~1m and starve the later soft-reload Contacts open).
  if (options.alreadyOnAccountMenu) {
    await AccountMenu.tapSettings();
    await Assertions.expectElementToBeVisible(SettingsView.title, {
      description: 'Settings should be visible from Account Menu',
    });
  } else {
    await TabBarComponent.tapSettings();
  }
  await Assertions.expectElementToBeVisible(
    SettingsView.backupAndSyncSectionButton,
    { description: 'Backup and Sync section should be visible in Settings' },
  );
  await SettingsView.tapBackupAndSync();
  await Assertions.expectElementToBeVisible(
    BackupAndSyncView.backupAndSyncToggle,
    { description: 'Backup and Sync toggle should be visible' },
  );
  await BackupAndSyncView.toggleContactSync();
  await CommonView.tapBackButton();
  await SettingsView.tapBackButton();
  // Leave the Account Menu open so callers can tap Contacts without another
  // wallet → hamburger round-trip. (disableAccountSyncViaSettings dismisses
  // the menu because its callers reopen the account list from wallet home.)
};

export const disableAccountSyncViaSettings = async (): Promise<void> => {
  await TabBarComponent.tapSettings();
  await Assertions.expectElementToBeVisible(
    SettingsView.backupAndSyncSectionButton,
    { description: 'Backup and Sync section should be visible in Settings' },
  );
  await SettingsView.tapBackupAndSync();
  await Assertions.expectElementToBeVisible(
    BackupAndSyncView.backupAndSyncToggle,
    { description: 'Backup and Sync toggle should be visible' },
  );
  await BackupAndSyncView.toggleAccountSync();
  await CommonView.tapBackButton();
  await SettingsView.tapBackButton();
  await AccountMenu.tapBack();
};

export const renameAccountAtIndex = async (
  accountIndex: number,
  newName: string,
  options: { shouldWait?: boolean } = {},
): Promise<void> => {
  await AccountListBottomSheet.tapAccountEllipsisButtonV2(accountIndex, {
    shouldWait: options.shouldWait ?? false,
  });
  await AccountDetails.tapEditAccountName();
  await EditAccountName.updateAccountName(newName);
  await EditAccountName.tapSave();
  await AccountDetails.tapBackButton();

  await AccountListBottomSheet.waitForAccountListVisible();
};

/**
 * Asserts the number of account rows with the given name in the account list.
 *
 * @param accountName - Account display name to count.
 * @param expectedCount - Expected number of matching rows.
 * @param timeout - Retry window for the count to settle.
 * @param exactMatch - Match the name exactly instead of by substring.
 * Substring matching counts any row whose name merely contains the given
 * string (e.g. "Account 3" matches "Account 3 (2)"), which over-counts when
 * another account's name embeds it (e.g. "Imported Account 1").
 */
export const assertAccountCount = async (
  accountName: string,
  expectedCount: number,
  timeout: number = 5000,
  exactMatch: boolean = false,
): Promise<void> => {
  await Utilities.executeWithRetry(
    async () => {
      const accountElements =
        await AccountListBottomSheet.getAccountElementsByAccountNameV2(
          accountName,
          exactMatch,
        );
      return accountElements.length === expectedCount;
    },
    {
      description: `Count accounts with name "${accountName}" in the account list`,
      timeout,
      interval: 500,
    },
  );
};

/** Taps back on Manage Accounts and waits for the account list to be visible again. */
export const tapBackToAccountList = async (): Promise<void> => {
  await ManageAccounts.waitForManageAccountsVisible();
  await ManageAccounts.tapBackButton();
  await AccountListBottomSheet.waitForAccountListVisible();
};

/**
 * Detects whether the multichain account details UI is currently shown.
 * Returns true if multichain flow is active, false if legacy flow is active.
 */
const detectMultichainFlow = async (): Promise<boolean> => {
  if (await Utilities.isElementVisible(AccountDetails.container, 5000)) {
    return true;
  }
  if (
    await Utilities.isElementVisible(
      AccountActionsBottomSheet.editAccount,
      5000,
    )
  ) {
    return false;
  }
  throw new Error(
    'Unable to detect rename UI flow - neither multichain nor legacy UI elements found',
  );
};

/** Handles the modern multichain rename flow. */
const handleMultichainRename = async (newName: string): Promise<void> => {
  await Utilities.waitForElementToBeVisible(AccountDetails.container, 5000);
  await AccountDetails.tapEditAccountName();
  await EditAccountName.updateAccountName(newName);
  await EditAccountName.tapSave();
  await AccountDetails.tapBackButton();
};

/** Handles the legacy rename flow. */
const handleLegacyRename = async (newName: string): Promise<void> => {
  await Gestures.typeText(EditAccountNameView.accountNameInput, newName, {
    hideKeyboard: true,
    clearFirst: true,
  });
  await EditAccountNameView.tapSave();
};

/**
 * Force multichain rename flow (for testing edge cases - use with mocked feature flag).
 * Use renameActiveAccount() instead for normal scenarios.
 */
export const renameActiveAccountMultichain = async (
  newName: string,
): Promise<void> => {
  await handleMultichainRename(newName);
};

/**
 * Force legacy rename flow (for testing edge cases - use with mocked feature flag).
 * Use renameActiveAccount() instead for normal scenarios.
 */
export const renameActiveAccountLegacy = async (
  newName: string,
): Promise<void> => {
  await AccountActionsBottomSheet.tapEditAccount();
  await handleLegacyRename(newName);
};

/** This method adapts to feature flag changes for multichain accounts. */
export const renameActiveAccount = async (newName: string): Promise<void> => {
  if (await detectMultichainFlow()) {
    await handleMultichainRename(newName);
  } else {
    await AccountActionsBottomSheet.tapEditAccount();
    await handleLegacyRename(newName);
  }
};

export const startExportForKeyring = async (keyringId: string) => {
  await TabBarComponent.tapSettings();
  await SettingsView.tapSecurityAndPrivacy();
  await SecurityAndPrivacyView.tapRevealSecretRecoveryPhraseButton();
  await SRPListItemComponent.tapListItem(keyringId);
};

/**
 * Creates a new wallet (post-onboarding SRP) from the Account List and
 * completes the 2-step manual Secret Recovery Phrase backup flow.
 */
export const createNewWalletAndBackupSrp = async (): Promise<void> => {
  await AccountListBottomSheet.openAddWalletSheet();
  await AddWalletView.expectScreenVisible();
  await AddWalletView.tapCreateWallet();

  await ManualBackupStep1View.expectScreenVisible();
  await ManualBackupStep1View.tapRevealPhrase();
  const seedWords = await ManualBackupStep1View.readSeedPhraseWords();
  await ManualBackupStep1View.tapContinue();

  await ManualBackupStep2View.expectScreenVisible();
  await ManualBackupStep2View.completeMissingWords(seedWords);

  await waitForWalletHomePlaywright();
  await ToastModal.waitForToastToDismiss({ appearTimeout: 10_000 });
};
