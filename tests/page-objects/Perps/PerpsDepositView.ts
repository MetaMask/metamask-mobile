import Matchers from '../../framework/Matchers';
import Gestures from '../../framework/Gestures';
import Assertions from '../../framework/Assertions';
import { type AppiumElement, PlatformDetector } from '../../framework';

const TIMEOUT = {
  KEYPAD_DIGIT: 10000,
} as const;

class PerpsDepositView {
  // Custom deposit keypad container
  get keypad(): Promise<AppiumElement> {
    return Matchers.getElementByID('deposit-keyboard');
  }

  /** Amount input - wdio PerpsDepositScreen uses 'custom-amount-input' for isAmountInputVisible */
  get amountInput(): Promise<AppiumElement> {
    return Matchers.getElementByID('custom-amount-input');
  }

  /** Add funds button - wdio uses getElementByText('Add funds') for isAddFundsVisible */
  get addFundsButton(): Promise<AppiumElement> {
    return Matchers.getElementByText('Add funds');
  }

  /** Total text - wdio uses getElementByText('Total') for isTotalVisible */
  get totalText(): Promise<AppiumElement> {
    return Matchers.getElementByText('Total');
  }

  // Continue button (toolbar text)
  get continueButtonByText(): Promise<AppiumElement> {
    return Matchers.getElementByText('Continue');
  }

  // Add funds (confirm) button on review screen. Uses testID for reliability:
  // the confirmation screen shows at most one "Add funds" (ConfirmButton);
  // index 1 was failing when no second "Add funds" existed in the hierarchy.
  get confirmButton(): Promise<AppiumElement> {
    return Matchers.getElementByID('confirm-button');
  }

  get infoRow(): Promise<AppiumElement> {
    return Matchers.getElementByID('info-row');
  }

  // Pay with row (open selector)
  get payWithRow(): Promise<AppiumElement> {
    return Matchers.getElementByID('pay-with');
  }

  get usdcOption(): Promise<AppiumElement> {
    return Matchers.getElementByText('USDC');
  }

  async expectLoaded(timeout = 15000): Promise<void> {
    await Assertions.expectElementToBeVisible(this.keypad, {
      description: 'Deposit keyboard is visible',
      timeout,
    });
  }

  async selectUSDC(): Promise<void> {
    await Gestures.waitAndTap(this.payWithRow, {
      elemDescription: 'Open Pay with selector',
    });
    await Gestures.waitAndTap(this.usdcOption, {
      elemDescription: 'Select USDC in Pay with',
    });
  }

  async focusAmount(): Promise<void> {
    // Ensure the deposit keyboard is visible and interactable, then tap it to focus amount entry
    await Assertions.expectElementToBeVisible(this.keypad, {
      description: 'Deposit keyboard is visible before typing amount',
    });
    await Gestures.waitAndTap(this.keypad, {
      elemDescription: 'Focus amount via deposit keyboard container',
      checkEnabled: false,
      checkVisibility: false,
    });
  }

  // Match by testID, not text: the digit also appears elsewhere on screen
  // (e.g. the user's USDC balance), so a text match can tap the wrong element.
  getKeypadKey(digit: string): Promise<AppiumElement> {
    const keyName = digit === '.' ? 'keypad-key-dot' : `keypad-key-${digit}`;
    if (PlatformDetector.isAndroid()) {
      return Matchers.getElementByID(keyName);
    }
    return Matchers.getElementByNativeXPath(
      `//*[contains(@name,'${keyName}')]`,
    );
  }

  async typeUSD(amount: string): Promise<void> {
    for (const digit of amount) {
      const digitEl = this.getKeypadKey(digit);
      await Assertions.expectElementToBeVisible(digitEl, {
        timeout: TIMEOUT.KEYPAD_DIGIT,
        description: `Keypad digit ${digit} should be visible`,
      });
      await Gestures.waitAndTap(digitEl, {
        checkForDisplayed: true,
        checkEnabled: true,
        delay: 1000,
        elemDescription: `Keypad ${digit}`,
      });
    }
  }

  async tapContinue(): Promise<void> {
    await Gestures.waitAndTap(this.continueButtonByText, {
      elemDescription: 'Continue (by text) deposit confirmation',
      checkEnabled: false,
      checkVisibility: false,
      checkForDisplayed: true,
      delay: 1000,
    });
  }

  async tapAddFunds(): Promise<void> {
    await Gestures.waitAndTap(this.confirmButton, {
      elemDescription: 'Add funds (confirm)',
    });
  }
}

export default new PerpsDepositView();
