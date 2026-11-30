import { MoneyAddMoneySheetTestIds } from '../../../app/components/UI/Money/components/MoneyAddMoneySheet/MoneyAddMoneySheet.testIds';
import {
  Assertions,
  Gestures,
  Matchers,
  type AppiumElement,
} from '../../framework';

/** Page object for the Money Home "Add money" bottom sheet. */
class MoneyAddMoneySheet {
  get container(): Promise<AppiumElement> {
    return Matchers.getElementByID(MoneyAddMoneySheetTestIds.CONTAINER);
  }

  get convertCryptoOption(): Promise<AppiumElement> {
    return Matchers.getElementByID(
      MoneyAddMoneySheetTestIds.CONVERT_CRYPTO_OPTION,
    );
  }

  get depositFundsOption(): Promise<AppiumElement> {
    return Matchers.getElementByID(
      MoneyAddMoneySheetTestIds.DEPOSIT_FUNDS_OPTION,
    );
  }

  get moveStablecoinOption(): Promise<AppiumElement> {
    return Matchers.getElementByID(
      MoneyAddMoneySheetTestIds.MOVE_STABLECOIN_OPTION,
    );
  }

  get bankAccountRow(): Promise<AppiumElement> {
    return Matchers.getElementByID(MoneyAddMoneySheetTestIds.BANK_ACCOUNT_ROW);
  }

  get receiveExternalRow(): Promise<AppiumElement> {
    return Matchers.getElementByID(
      MoneyAddMoneySheetTestIds.RECEIVE_EXTERNAL_ROW,
    );
  }

  async expectVisible(): Promise<void> {
    // The design-system BottomSheet container testID is not reliably surfaced as
    // an iOS accessibility id, but its option rows are; assert on an always-present
    // option to confirm the sheet opened.
    await Assertions.expectElementToBeVisible(this.convertCryptoOption, {
      description: 'Money add-money sheet should be visible',
      timeout: 15000,
    });
  }

  async tapConvertCrypto(): Promise<void> {
    await Gestures.waitAndTap(this.convertCryptoOption, {
      elemDescription: 'Add money sheet - Convert crypto option',
    });
  }

  /**
   * Taps the fiat card row ("Debit card or Apple Pay" on iOS, "Debit card" on
   * Android). The row only renders once the region's fiat provider check
   * resolves, so wait for it rather than for the sheet alone.
   */
  async tapFiatCard(): Promise<void> {
    await Assertions.expectElementToBeVisible(this.depositFundsOption, {
      description: 'Add money sheet fiat card option should be visible',
      timeout: 30_000,
    });
    await Gestures.waitAndTap(this.depositFundsOption, {
      elemDescription: 'Add money sheet - fiat card option',
    });
  }

  async tapDepositFunds(): Promise<void> {
    await Gestures.waitAndTap(this.depositFundsOption, {
      elemDescription: 'Add money sheet - Deposit funds option',
    });
  }

  async tapMoveStablecoin(): Promise<void> {
    await Gestures.waitAndTap(this.moveStablecoinOption, {
      elemDescription: 'Add money sheet - stablecoin option',
    });
  }
}

export default new MoneyAddMoneySheet();
