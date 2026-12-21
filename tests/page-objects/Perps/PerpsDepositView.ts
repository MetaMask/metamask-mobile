import { TransactionPayComponentIDs } from '../../../app/components/Views/confirmations/ConfirmationView.testIds';
import Matchers from '../../framework/Matchers';
import Gestures from '../../framework/Gestures';
import Assertions from '../../framework/Assertions';
import Utilities from '../../framework/Utilities';
import { type AppiumElement, PlatformDetector } from '../../framework';

const TIMEOUT = {
  KEYPAD_DIGIT: 10000,
  KEYPAD_INITIAL_PROBE: 2000,
  CLEAR_AMOUNT: 15000,
} as const;

export function isZeroAmountLabel(label: string): boolean {
  const trimmed = label.trim();
  return trimmed === '0' || trimmed === '$0' || trimmed === '$0.00';
}

class PerpsDepositView {
  // Custom deposit keypad container
  get keypad(): Promise<AppiumElement> {
    return Matchers.getElementByID('deposit-keyboard');
  }

  /** Amount input - wdio PerpsDepositScreen uses 'custom-amount-input' for isAmountInputVisible */
  get amountInput(): Promise<AppiumElement> {
    return Matchers.getElementByID('custom-amount-input');
  }

  get amountValue(): Promise<AppiumElement> {
    return Matchers.getElementByID(TransactionPayComponentIDs.AMOUNT_VALUE);
  }

  get keypadDeleteButton(): Promise<AppiumElement> {
    return Matchers.getElementByID('keypad-delete-button');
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

  /**
   * Ensures the deposit keypad is open. When deposit prefill auto-submits a
   * prefilled amount (e.g. 50% of USDC balance), the screen lands in Review
   * stage with `deposit-keyboard` collapsed. Uses a non-recovering short probe
   * first so InterruptingScreenGuard is not triggered when the keypad is simply
   * closed, then taps `custom-amount-input` to open the keypad.
   */
  async ensureKeypadOpen(timeout = 20000): Promise<void> {
    const isOpen = await Utilities.isElementVisible(
      this.keypad,
      TIMEOUT.KEYPAD_INITIAL_PROBE,
    );
    if (isOpen) {
      return;
    }

    await Gestures.waitAndTap(this.amountInput, {
      elemDescription: 'Custom amount display (open keypad)',
      timeout,
    });
    await Assertions.expectElementToBeVisible(this.keypad, {
      description: 'Deposit keyboard is visible after tapping amount',
      timeout,
    });
  }

  private async readAmountLabel(): Promise<string> {
    const el = await this.amountValue;
    const attr = PlatformDetector.isAndroid() ? 'content-desc' : 'label';
    const attrValue = (await el.getAttribute(attr))?.trim();
    if (attrValue) {
      return attrValue;
    }
    return (await el.textContent()).trim();
  }

  /**
   * Clears any prefilled amount (e.g. "$7.03") via long-press on the keypad
   * delete button until the amount reads as zero. No-op when already zero.
   *
   * Duration must stay well above Keypad.DeleteButton's delayLongPress={500}
   * and AppiumGestures.longPress's 1000 ms default: under Android/TestMu
   * latency, 600 ms intermittently fires onPress (single backspace) instead of
   * onLongPress (Keys.Initial → reset to 0).
   *
   * Post-clear verification uses isZeroAmountLabel (not exact "0") because
   * AnimatedAmountDisplay / custom-amount can expose "0", "$0", or "$0.00".
   */
  async clearAmountIfPrefilled(
    timeout: number = TIMEOUT.CLEAR_AMOUNT,
  ): Promise<void> {
    const current = await this.readAmountLabel();
    if (isZeroAmountLabel(current)) {
      return;
    }

    await Utilities.executeWithRetry(
      async () => {
        await Gestures.longPress(this.keypadDeleteButton, {
          duration: 1200,
          elemDescription: 'Keypad delete button (clear prefilled amount)',
          timeout,
        });
        await Utilities.waitUntil(
          async () => isZeroAmountLabel(await this.readAmountLabel()),
          { timeout: 2000, interval: 200 },
        );
      },
      {
        timeout,
        interval: 400,
        description: 'Clear prefilled Perps deposit amount until 0',
      },
    );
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
