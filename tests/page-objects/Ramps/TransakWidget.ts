import { CHECKOUT_TEST_IDS } from '../../../app/components/UI/Ramp/Views/Checkout/Checkout.testIds';
import {
  Assertions,
  Gestures,
  Matchers,
  PlatformDetector,
  Utilities,
  type AppiumElement,
} from '../../framework';

/**
 * Checkout.com sandbox card accepted by Transak Staging.
 * https://docs.transak.com/guides/sandbox-credentials
 */
export const TRANSAK_SANDBOX_CARD = {
  number: '4242424242424242',
  expiry: '10/33',
  cvv: '100',
  threeDsPassword: 'Checkout1!',
} as const;

// Visible labels and placeholders on the Staging widget. The card inputs are
// Checkout.com iframes, and the Checkout WebView is not inspectable in release
// builds, so fields are matched in the native accessibility tree (which
// flattens iframes) instead of by DOM id through a WEBVIEW context.
const CARD_NUMBER_LABELS = ['Card number', 'Card Number', 'card number'];
const EXPIRY_LABELS = ['Expiry', 'Expiration', 'MM/YY', 'MM / YY', 'expiry'];
const CVV_LABELS = ['CVV', 'CVC', 'Security code', 'cvv'];
const PAY_BUTTON_LABELS = ['Pay', 'Confirm', 'Buy', 'Continue', 'Proceed'];
const THREE_DS_PASSWORD_LABELS = ['Password', 'password'];
const THREE_DS_SUBMIT_LABELS = ['Continue', 'Submit', 'Confirm'];

const WIDGET_LOAD_TIMEOUT_MS = 90_000;
const FIELD_TIMEOUT_MS = 45_000;
const THREE_DS_TIMEOUT_MS = 45_000;

const xpathContainsAny = (attrs: string[], labels: string[]): string =>
  labels
    .flatMap((label) =>
      attrs.map((attr) => `contains(@${attr},${JSON.stringify(label)})`),
    )
    .join(' or ');

const inputXPath = (labels: string[]): string => {
  if (PlatformDetector.isIOS()) {
    const match = xpathContainsAny(
      ['label', 'name', 'placeholderValue', 'value'],
      labels,
    );
    return [
      `//XCUIElementTypeWebView//XCUIElementTypeTextField[${match}]`,
      `//XCUIElementTypeWebView//XCUIElementTypeSecureTextField[${match}]`,
      `//XCUIElementTypeWebView//XCUIElementTypeStaticText[${xpathContainsAny(['label', 'value'], labels)}]/following::XCUIElementTypeTextField[1]`,
    ].join(' | ');
  }
  return [
    `//android.webkit.WebView//android.widget.EditText[${xpathContainsAny(['hint', 'text', 'content-desc'], labels)}]`,
    `//android.webkit.WebView//android.widget.TextView[${xpathContainsAny(['text'], labels)}]/following::android.widget.EditText[1]`,
  ].join(' | ');
};

const buttonXPath = (labels: string[]): string => {
  if (PlatformDetector.isIOS()) {
    return `//XCUIElementTypeWebView//XCUIElementTypeButton[${xpathContainsAny(['label', 'name'], labels)}]`;
  }
  return [
    `//android.webkit.WebView//android.widget.Button[${xpathContainsAny(['text', 'content-desc'], labels)}]`,
    `//android.webkit.WebView//*[@clickable='true'][${xpathContainsAny(['text', 'content-desc'], labels)}]`,
  ].join(' | ');
};

/**
 * Transak Staging payment widget rendered inside the Ramp Checkout sheet
 * (`checkout-webview`). Drives the sandbox card form and Checkout.com 3DS.
 */
class TransakWidget {
  get webview(): Promise<AppiumElement> {
    return Matchers.getElementByID(CHECKOUT_TEST_IDS.WEBVIEW);
  }

  get closeButton(): Promise<AppiumElement> {
    return Matchers.getElementByID(CHECKOUT_TEST_IDS.CLOSE_BUTTON);
  }

  get cardNumberInput(): Promise<AppiumElement> {
    return Matchers.getLazyElementByNativeXPath(inputXPath(CARD_NUMBER_LABELS));
  }

  get expiryInput(): Promise<AppiumElement> {
    return Matchers.getLazyElementByNativeXPath(inputXPath(EXPIRY_LABELS));
  }

  get cvvInput(): Promise<AppiumElement> {
    return Matchers.getLazyElementByNativeXPath(inputXPath(CVV_LABELS));
  }

  get payButton(): Promise<AppiumElement> {
    return Matchers.getLazyElementByNativeXPath(buttonXPath(PAY_BUTTON_LABELS));
  }

  get threeDsPasswordInput(): Promise<AppiumElement> {
    return Matchers.getLazyElementByNativeXPath(
      inputXPath(THREE_DS_PASSWORD_LABELS),
    );
  }

  get threeDsSubmitButton(): Promise<AppiumElement> {
    return Matchers.getLazyElementByNativeXPath(
      buttonXPath(THREE_DS_SUBMIT_LABELS),
    );
  }

  async expectVisible(): Promise<void> {
    await Assertions.expectElementToBeVisible(this.webview, {
      description: 'Transak checkout WebView should be visible',
      timeout: WIDGET_LOAD_TIMEOUT_MS,
    });
  }

  async expectClosed(timeout = 60_000): Promise<void> {
    await Assertions.expectElementToNotBeVisible(this.webview, {
      description: 'Transak checkout WebView should be closed',
      timeout,
    });
  }

  async tapClose(): Promise<void> {
    await Gestures.waitAndTap(this.closeButton, {
      elemDescription: 'Checkout close button',
    });
  }

  /**
   * After a failed payment Staging either redirects to the callback (the app
   * closes the sheet) or stays on its own failure page. In the second case
   * the user closes the sheet, so do the same.
   */
  async waitForCloseOrTapClose(timeout = 90_000): Promise<void> {
    try {
      await this.expectClosed(timeout);
      return;
    } catch {
      // Still on the widget failure page.
    }
    await this.tapClose();
    await this.expectClosed();
  }

  private async fillField(
    field: Promise<AppiumElement>,
    value: string,
    description: string,
  ): Promise<void> {
    await Assertions.expectElementToBeVisible(field, {
      description: `${description} should be visible`,
      timeout: FIELD_TIMEOUT_MS,
    });
    await Gestures.waitAndTap(field, {
      elemDescription: description,
      checkStability: true,
    });
    await Gestures.typeText(field, value, {
      elemDescription: description,
      hideKeyboard: false,
    });
  }

  async fillCard(card = TRANSAK_SANDBOX_CARD): Promise<void> {
    await this.fillField(this.cardNumberInput, card.number, 'Card number');
    await this.fillField(this.expiryInput, card.expiry, 'Card expiry');
    await this.fillField(this.cvvInput, card.cvv, 'Card CVV');
    await Gestures.hideKeyboard();
  }

  async tapPay(): Promise<void> {
    await Utilities.waitForElementToBeEnabled(this.payButton);
    await Gestures.waitAndTap(this.payButton, {
      elemDescription: 'Transak widget pay button',
    });
  }

  /**
   * Completes the Checkout.com sandbox 3DS challenge when Staging shows it.
   * Frictionless cards skip it, so a missing challenge is not an error.
   */
  async completeThreeDsIfShown(card = TRANSAK_SANDBOX_CARD): Promise<void> {
    const challengeShown = await Utilities.isElementVisible(
      this.threeDsPasswordInput,
      THREE_DS_TIMEOUT_MS,
    );
    if (!challengeShown) {
      return;
    }
    await this.fillField(
      this.threeDsPasswordInput,
      card.threeDsPassword,
      '3DS password',
    );
    await Gestures.waitAndTap(this.threeDsSubmitButton, {
      elemDescription: '3DS submit button',
    });
  }

  async payWithSandboxCard(card = TRANSAK_SANDBOX_CARD): Promise<void> {
    await this.expectVisible();
    await this.fillCard(card);
    await this.tapPay();
    await this.completeThreeDsIfShown(card);
  }
}

export default new TransakWidget();
