import { AddWalletTestIds } from '../../../app/components/Views/AddWallet/AddWallet.testIds';
import Matchers from '../../framework/Matchers';
import Assertions from '../../framework/Assertions';
import Gestures from '../../framework/Gestures';
import type { AppiumElement } from '../../framework/AppiumElement';

class AddWalletView {
  get container(): Promise<AppiumElement> {
    return Matchers.getElementByID(AddWalletTestIds.SCREEN);
  }

  get createWalletButton(): Promise<AppiumElement> {
    return Matchers.getElementByID(AddWalletTestIds.CREATE_WALLET_BUTTON);
  }

  get importWalletButton(): Promise<AppiumElement> {
    return Matchers.getElementByID(AddWalletTestIds.IMPORT_WALLET_BUTTON);
  }

  get importFromExtensionButton(): Promise<AppiumElement> {
    return Matchers.getElementByID(
      AddWalletTestIds.IMPORT_FROM_EXTENSION_BUTTON,
    );
  }

  async expectScreenVisible(timeout = 15_000): Promise<void> {
    await Assertions.expectElementToBeVisible(this.container, {
      description: 'Add Wallet screen should be visible',
      timeout,
    });
  }

  async tapCreateWallet(): Promise<void> {
    await Gestures.waitAndTap(this.createWalletButton, {
      elemDescription: 'Create a new wallet button',
      timeout: 15_000,
    });
  }

  async tapLinkMetaMaskExtension(): Promise<void> {
    await Gestures.waitAndTap(this.importWalletButton, {
      elemDescription: 'Import wallet button',
      timeout: 15_000,
    });
    await Gestures.waitAndTap(this.importFromExtensionButton, {
      elemDescription: 'Import from MetaMask extension button',
      timeout: 15_000,
    });
  }
}

export default new AddWalletView();
