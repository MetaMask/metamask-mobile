import { AccountActionsBottomSheetSelectorsIDs } from '../../../app/components/Views/AccountActions/AccountActionsBottomSheet.testIds';
import Matchers from '../../framework/Matchers';
import Gestures from '../../framework/Gestures';
import { type AppiumElement } from '../../framework';
class AccountActionsBottomSheet {
  get editAccount(): Promise<AppiumElement> {
    return Matchers.getElementByID(
      AccountActionsBottomSheetSelectorsIDs.EDIT_ACCOUNT,
    );
  }

  get showPrivateKey(): Promise<AppiumElement> {
    return Matchers.getElementByID(
      AccountActionsBottomSheetSelectorsIDs.SHOW_PRIVATE_KEY,
    );
  }

  get switchToSmartAccount(): Promise<AppiumElement> {
    return Matchers.getElementByID(
      AccountActionsBottomSheetSelectorsIDs.SWITCH_TO_SMART_ACCOUNT,
    );
  }

  get showSrp(): Promise<AppiumElement> {
    return Matchers.getElementByID(
      AccountActionsBottomSheetSelectorsIDs.SHOW_SECRET_RECOVERY_PHRASE,
    );
  }

  get multichainEditName(): Promise<AppiumElement> {
    return Matchers.getElementByID(
      AccountActionsBottomSheetSelectorsIDs.MULTICHAIN_EDIT_NAME,
    );
  }

  get multichainAccountDetails(): Promise<AppiumElement> {
    return Matchers.getElementByID(
      AccountActionsBottomSheetSelectorsIDs.MULTICHAIN_ACCOUNT_DETAILS,
    );
  }

  async tapEditAccount(): Promise<void> {
    await Gestures.waitAndTap(this.editAccount, {
      elemDescription: 'Edit account button',
    });
  }

  async tapShowPrivateKey(): Promise<void> {
    await Gestures.waitAndTap(this.showPrivateKey, {
      elemDescription: 'Show private key button',
    });
  }

  async tapSwitchToSmartAccount(): Promise<void> {
    await Gestures.waitAndTap(this.switchToSmartAccount, {
      elemDescription: 'Switch to smart account button',
    });
  }

  async tapShowSRP(): Promise<void> {
    await Gestures.waitAndTap(this.showSrp, {
      elemDescription: 'Show secret recovery phrase button',
    });
  }

  async tapRenameAccount(): Promise<void> {
    await Gestures.waitAndTap(this.multichainEditName, {
      elemDescription: 'Edit Account Name button in V2 account actions modal',
    });
  }

  async tapAccountDetails(): Promise<void> {
    await Gestures.waitAndTap(this.multichainAccountDetails, {
      elemDescription: 'Account Details button in V2 account actions modal',
    });
  }
}

export default new AccountActionsBottomSheet();
