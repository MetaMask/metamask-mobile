import {
  ConfirmationRowComponentIDs,
  PayWithBottomSheetIDs,
  PerpsAccountPickerSelectorsIDs,
  PredictAccountPickerSelectorsIDs,
  TransactionPayComponentIDs,
} from '../../../app/components/Views/confirmations/ConfirmationView.testIds';
import { getAssetTestId } from '../../selectors/Wallet/WalletView.selectors';
import { getNetworkFilterTestId } from '../../../app/components/Views/confirmations/components/network-filter/network-filter.testIds';
import { TEXTFIELDSEARCH_TEST_ID } from '../../../app/component-library/components/Form/TextFieldSearch/TextFieldSearch.constants';
import { HEADLESS_HOST_CONTAINER_TEST_ID } from '../../../app/components/UI/Ramp/Views/HeadlessHost/HeadlessHost.testIds';
import enContent from '../../../locales/languages/en.json';
import {
  Assertions,
  Gestures,
  Matchers,
  PlatformDetector,
  Utilities,
  sleep,
  type AppiumElement,
} from '../../framework';

const TOKEN_SEARCH_PLACEHOLDER = enContent.send.search_tokens;
const ETHEREUM_NETWORK_FILTER_TEST_ID = getNetworkFilterTestId('0x1');
const ARBITRUM_NETWORK_FILTER_TEST_ID = getNetworkFilterTestId('0xa4b1');
// Money-funded deposit confirmations set their navbar title (and the navbar
// back button testID, `<title>-navbar-back-button`) from the destination.
const PERPS_SEND_TITLE = enContent.perps.send_to_perps;
const PREDICT_SEND_TITLE = enContent.predict.send_to_predictions;
const MONEY_DEPOSIT_TITLE =
  enContent.confirm.title.money_account_deposit_header;
// `usePayWithFiatSection` row id for the ramps `debit-credit-card` payment type.
const DEBIT_CARD_PAYMENT_ROW_TEST_ID = 'pay-with-fiat-debit-credit-card-row';

export function getKeypadKeyTestId(key: string): string {
  return key === '.' ? 'keypad-key-dot' : `keypad-key-${key}`;
}

class TransactionPayConfirmation {
  get bridgeTime(): Promise<AppiumElement> {
    return Matchers.getElementByID(ConfirmationRowComponentIDs.BRIDGE_TIME);
  }

  get keypad(): Promise<AppiumElement> {
    return Matchers.getElementByID(TransactionPayComponentIDs.KEYPAD);
  }

  async expectKeyboardLoaded(): Promise<void> {
    await Assertions.expectElementToBeVisible(this.keypad, {
      description: 'Deposit keyboard exists',
      timeout: 30000,
    });
  }

  /**
   * The fiat card path hides the percentage row, which leaves `deposit-keyboard`
   * empty and out of the iOS accessibility tree, so wait on a digit key.
   */
  async expectKeypadDigitsLoaded(): Promise<void> {
    await Assertions.expectElementToBeVisible(this.getKeypadButton('1'), {
      description: 'Deposit keypad digits exist',
      timeout: 30000,
    });
  }

  async expectPayWithRowLoaded(): Promise<void> {
    await Assertions.expectElementToBeVisible(this.payWithRow, {
      description: 'Pay with row should finish loading',
      timeout: 15000,
    });
  }

  async focusAmountInput(): Promise<void> {
    await Assertions.expectElementToBeVisible(this.keypad, {
      description: 'Deposit keyboard is visible before typing amount',
    });
    await Gestures.waitAndTap(this.keypad, {
      elemDescription: 'Focus amount via deposit keyboard container',
      checkEnabled: false,
      checkVisibility: false,
    });
  }

  async typeAmount(amount: string): Promise<void> {
    await this.tapKeyboardAmount(amount);
  }

  async tapContinue(): Promise<void> {
    await this.tapKeyboardContinueButton();
  }

  get keyboardContainer(): Promise<AppiumElement> {
    return Matchers.getElementByID(
      TransactionPayComponentIDs.KEYBOARD_CONTAINER,
    );
  }

  get amountValue(): Promise<AppiumElement> {
    return Matchers.getElementByID(TransactionPayComponentIDs.AMOUNT_VALUE);
  }

  get payWithRow(): Promise<AppiumElement> {
    return Matchers.getElementByID(ConfirmationRowComponentIDs.PAY_WITH);
  }

  get payWithSymbol(): Promise<AppiumElement> {
    return Matchers.getElementByID(TransactionPayComponentIDs.PAY_WITH_SYMBOL);
  }

  get payWithFiat(): Promise<AppiumElement> {
    return Matchers.getElementByID(TransactionPayComponentIDs.PAY_WITH_FIAT);
  }

  get payWithBalance(): Promise<AppiumElement> {
    return Matchers.getElementByID(TransactionPayComponentIDs.PAY_WITH_BALANCE);
  }

  get keyboardContinueButton(): Promise<AppiumElement> {
    return Matchers.getElementByID(
      TransactionPayComponentIDs.KEYBOARD_CONTINUE_BUTTON,
    );
  }

  get amount(): Promise<AppiumElement> {
    return Matchers.getElementByID(ConfirmationRowComponentIDs.AMOUNT);
  }

  get total(): Promise<AppiumElement> {
    return Matchers.getElementByID(ConfirmationRowComponentIDs.TOTAL);
  }

  get totalRow(): Promise<AppiumElement> {
    return Matchers.getElementByID('total-row');
  }

  get receive(): Promise<AppiumElement> {
    return Matchers.getElementByID(ConfirmationRowComponentIDs.RECEIVE);
  }

  get receiveRow(): Promise<AppiumElement> {
    return Matchers.getElementByID('receive-row');
  }

  get totalRowSkeleton(): Promise<AppiumElement> {
    return Matchers.getElementByID('total-row-skeleton');
  }

  get availableBalance(): Promise<AppiumElement> {
    return Matchers.getElementByText('Available balance');
  }

  get transactionFee(): Promise<AppiumElement> {
    return Matchers.getElementByID(ConfirmationRowComponentIDs.TRANSACTION_FEE);
  }

  get paidByMetaMask(): Promise<AppiumElement> {
    return Matchers.getElementByID(
      ConfirmationRowComponentIDs.PAID_BY_METAMASK,
    );
  }

  get bridgeFeeRow(): Promise<AppiumElement> {
    return Matchers.getElementByID('bridge-fee-row');
  }

  get payWithTokenList(): Promise<AppiumElement> {
    return Matchers.getElementByID(
      TransactionPayComponentIDs.PAY_WITH_TOKEN_LIST,
    );
  }

  // iOS: match search placeholder text; Android: use testID.
  get tokenSearchInput(): Promise<AppiumElement> {
    if (PlatformDetector.isIOS()) {
      return Matchers.getElementByNativeXPath(
        `//*[contains(@name,'${TOKEN_SEARCH_PLACEHOLDER}') or contains(@label,'${TOKEN_SEARCH_PLACEHOLDER}') or contains(@text,'${TOKEN_SEARCH_PLACEHOLDER}')]`,
      );
    }
    return Matchers.getElementByID(TEXTFIELDSEARCH_TEST_ID);
  }

  getTokenBySymbol(symbol: string): Promise<AppiumElement> {
    return Matchers.getElementByID(getAssetTestId(symbol));
  }

  getTokenOptionAt(tokenSymbol: string, index: number): Promise<AppiumElement> {
    return Matchers.getElementByText(tokenSymbol, index);
  }

  getFirstTokenOption(tokenSymbol: string): Promise<AppiumElement> {
    return Matchers.getElementByNativeXPath(
      `//*[@resource-id='${tokenSymbol}' or contains(@text,'${tokenSymbol}') or contains(@content-desc,'${tokenSymbol}')]/*[@resource-id='badgenetwork']`,
    );
  }

  getNetworkFilter(networkName: string): Promise<AppiumElement> {
    const networkFilter =
      networkName === 'Ethereum'
        ? ETHEREUM_NETWORK_FILTER_TEST_ID
        : ARBITRUM_NETWORK_FILTER_TEST_ID;
    return Matchers.getElementByID(networkFilter);
  }

  getKeypadButton(key: string): Promise<AppiumElement> {
    return Matchers.getElementByID(getKeypadKeyTestId(key));
  }

  async expectText(
    elem: Promise<AppiumElement>,
    text: string,
    description: string,
  ): Promise<void> {
    await Assertions.expectElementToHaveText(elem, text, { description });
  }

  // Amount row text includes the label; match by contains.
  private async expectTextContains(
    elem: Promise<AppiumElement>,
    text: string,
    description: string,
  ): Promise<void> {
    await Utilities.executeWithRetry(
      async () => {
        const resolved = (await elem) as { textContent: () => Promise<string> };
        const actualText = (await resolved.textContent())
          .replace(/\s+/gu, ' ')
          .trim();
        if (!actualText.includes(text)) {
          throw new Error(
            `${description}: expected text containing "${text}" but got "${actualText}"`,
          );
        }
      },
      { timeout: 15000, description },
    );
  }

  async tapPayWithRow(): Promise<void> {
    await Gestures.waitAndTap(this.payWithRow, {
      elemDescription: 'Pay With Row',
    });
  }

  getPercentageButton(pct: 10 | 25 | 50 | 90): Promise<AppiumElement> {
    return Matchers.getElementByText(`${pct}%`);
  }

  async tapPercentage(pct: 10 | 25 | 50 | 90): Promise<void> {
    await Gestures.waitAndTap(this.getPercentageButton(pct), {
      elemDescription: `Keyboard ${pct}% button`,
      timeout: 15000,
    });
  }

  get maxButton(): Promise<AppiumElement> {
    return Matchers.getElementByText('Max');
  }

  async tapMax(): Promise<void> {
    await Gestures.waitAndTap(this.maxButton, {
      elemDescription: 'Keyboard Max button',
      timeout: 15000,
    });
  }

  async verifyPercentageApplied(): Promise<void> {
    await Assertions.expectElementToBeVisible(this.keyboardContinueButton, {
      timeout: 15000,
      description:
        'Percentage tap should populate an amount and reveal the Done button',
    });
  }

  get preferredPayTokenRow(): Promise<AppiumElement> {
    return Matchers.getElementByID(
      PayWithBottomSheetIDs.CRYPTO_PREFERRED_TOKEN_ROW,
    );
  }

  async tapPreferredPayToken(): Promise<void> {
    await Gestures.waitAndTap(this.preferredPayTokenRow, {
      elemDescription: 'Preferred pay token row',
    });
  }

  async searchToken(tokenName: string): Promise<void> {
    await Assertions.expectElementToBeVisible(this.tokenSearchInput, {
      timeout: 15000,
      description: 'Token search field should be visible',
    });
    await Gestures.typeText(this.tokenSearchInput, tokenName, {
      elemDescription: `Search token ${tokenName}`,
      hideKeyboard: false,
    });
  }

  async tapByNetworkFilter(networkName: string): Promise<void> {
    const networkFilter = this.getNetworkFilter(networkName);
    await Assertions.expectElementToBeVisible(networkFilter, {
      timeout: 15000,
      description: 'Network filter should be visible',
    });

    if (PlatformDetector.isIOS()) {
      await Gestures.dblTap(networkFilter);
    } else {
      await Gestures.waitAndTap(networkFilter, {
        checkForDisplayed: true,
        checkEnabled: true,
      });
    }
  }

  async tapFirstUsdc(tokenName: string): Promise<void> {
    const tokenElement = this.getTokenBySymbol(tokenName);

    await Assertions.expectElementToBeVisible(tokenElement, {
      timeout: 15000,
      description: `${tokenName} token should be visible`,
    });
    await Gestures.waitAndTap(tokenElement, {
      checkForDisplayed: true,
      checkEnabled: true,
    });
  }

  async tapPayWithToken(tokenSymbol: string, index = 0): Promise<void> {
    const tokenElement = this.getTokenOptionAt(tokenSymbol, index);
    await Gestures.waitAndTap(tokenElement, {
      elemDescription: `Pay With Token ${tokenSymbol}`,
    });
  }

  // Wait until the continue button stays enabled across consecutive checks.
  private async waitForKeyboardContinueButtonInteractive(
    timeout = 30_000,
  ): Promise<void> {
    const pollIntervalMs = 250;
    const requiredStableReads = 4;
    const settleMs = 400;
    const start = Date.now();
    let stableReads = 0;

    while (Date.now() - start < timeout) {
      try {
        await Utilities.checkElementEnabled(this.keyboardContinueButton);
        stableReads += 1;
        if (stableReads >= requiredStableReads) {
          await sleep(settleMs);
          return;
        }
      } catch {
        stableReads = 0;
      }
      await sleep(pollIntervalMs);
    }

    throw new Error(
      `Keyboard Continue Button was not enabled for ${requiredStableReads} consecutive checks within ${timeout}ms`,
    );
  }

  async tapKeyboardContinueButton(
    options: { timeout?: number } = {},
  ): Promise<void> {
    const timeout = options.timeout ?? 30_000;
    const hasCustomTimeout = options.timeout !== undefined;
    const startedAt = Date.now();
    const stepTimeout = (): number =>
      hasCustomTimeout
        ? Math.max(timeout - (Date.now() - startedAt), 1)
        : timeout;

    await Assertions.expectElementToBeVisible(this.keyboardContinueButton, {
      timeout: stepTimeout(),
      description: 'Keyboard Continue Button should be visible',
    });
    await this.waitForKeyboardContinueButtonInteractive(stepTimeout());
    await Gestures.waitAndTap(this.keyboardContinueButton, {
      elemDescription: 'Keyboard Continue Button',
      timeout: stepTimeout(),
      checkForDisplayed: true,
      checkEnabled: false,
    });
  }

  get keypadDeleteButton(): Promise<AppiumElement> {
    return Matchers.getElementByID('keypad-delete-button');
  }

  async clearAmount(): Promise<void> {
    // Long-press can miss on Android after a percentage tap. Re-issue the
    // gesture until the animated amount value is '0' (Keys.Initial). Short
    // per-attempt assertion timeout; executeWithRetry owns the budget.
    await Utilities.executeWithRetry(
      async () => {
        await Gestures.longPress(this.keypadDeleteButton, {
          duration: 600,
          elemDescription: 'Keypad delete button (long-press clears amount)',
          timeout: 15000,
        });
        await Assertions.expectElementToHaveLabel(this.amountValue, '0', {
          description: 'Amount should be 0 after keypad long-press clear',
          exact: true,
          timeout: 2000,
        });
      },
      {
        timeout: 15000,
        interval: 400,
        description: 'Clear custom amount until 0',
      },
    );
  }

  async tapKeyboardAmount(amount: string): Promise<void> {
    const waitForKeypad = async (): Promise<void> => {
      await Assertions.expectElementToBeVisible(this.getKeypadButton('0'), {
        timeout: 60_000,
        description: 'Transaction pay amount keypad',
      });
    };

    try {
      await waitForKeypad();
    } catch {
      await Assertions.expectElementToBeVisible(this.keyboardContainer, {
        timeout: 60_000,
        description: 'Custom amount input before opening keypad',
      });
      await Gestures.waitAndTap(this.keyboardContainer, {
        elemDescription: 'Custom amount input field',
        timeout: 15_000,
      });
      await waitForKeypad();
    }

    for (const char of amount) {
      await Gestures.waitAndTap(this.getKeypadButton(char), {
        elemDescription: `Keyboard Key ${char}`,
        timeout: 15_000,
      });
    }
  }

  async enterAmountAndContinue(amount: string): Promise<void> {
    await this.tapKeyboardAmount(amount);
    await Assertions.expectElementToBeVisible(this.keyboardContinueButton, {
      timeout: 30_000,
      description: 'Deposit keyboard Done button after amount entry',
    });
    await this.tapKeyboardContinueButton();
  }

  async verifyBridgeTime(time: string): Promise<void> {
    await this.expectText(
      this.bridgeTime,
      time,
      'Bridge time should be correct',
    );
  }

  async verifyAmount(amount: string): Promise<void> {
    await this.expectTextContains(
      this.amount,
      amount,
      'Amount should be correct',
    );
  }

  async verifyTotal(total: string): Promise<void> {
    await this.expectText(this.total, total, 'Total should be correct');
  }

  async verifyTransactionFee(fee: string): Promise<void> {
    await this.expectText(
      this.transactionFee,
      fee,
      'Transaction fee should be correct',
    );
  }

  async verifyTransactionFeeVisible(): Promise<void> {
    await Assertions.expectElementToBeVisible(this.bridgeFeeRow, {
      description: 'Bridge fee row should be visible',
      timeout: 15000,
    });

    // Prod pay configs may sponsor gas (Paid by MetaMask) instead of showing a
    // fiat `transaction-fee` value — either means the quote/fee row resolved.
    await Utilities.waitUntil(
      async () => {
        const feeExisting = await (await this.transactionFee)
          .unwrap()
          .isExisting();
        if (feeExisting) {
          return true;
        }
        return (await this.paidByMetaMask).unwrap().isExisting();
      },
      { interval: 300, timeout: 15000 },
    );
  }

  async verifyCustomAmount(amount: string, description: string): Promise<void> {
    // Exact matching so "50" does not pass when the screen shows "500" or "0.5".
    // Joined accessibility + visible labels ("50, 50") still match "50".
    await Assertions.expectElementToHaveLabel(this.amountValue, amount, {
      description,
      exact: true,
    });
  }

  async verifyReceiveVisible(): Promise<void> {
    await Assertions.expectElementToBeVisible(this.receive, {
      description: "You'll receive row should be visible",
      timeout: 15000,
    });
  }

  async verifyAvailableBalanceVisible(): Promise<void> {
    await Assertions.expectElementToBeVisible(this.availableBalance, {
      description: 'Available balance row should be visible',
      timeout: 15000,
    });
  }

  get perpsAccountPickerRow(): Promise<AppiumElement> {
    return Matchers.getElementByID(PerpsAccountPickerSelectorsIDs.ROW);
  }

  get predictAccountPickerRow(): Promise<AppiumElement> {
    return Matchers.getElementByID(PredictAccountPickerSelectorsIDs.ROW);
  }

  async verifyPerpsAccountPickerRowVisible(): Promise<void> {
    await Assertions.expectElementToBeVisible(this.perpsAccountPickerRow, {
      description: 'Perps account picker row should be visible',
      timeout: 15000,
    });
  }

  async verifyPredictAccountPickerRowVisible(): Promise<void> {
    await Assertions.expectElementToBeVisible(this.predictAccountPickerRow, {
      description: 'Predict account picker row should be visible',
      timeout: 15000,
    });
  }

  getNavbarBackButton(title: string): Promise<AppiumElement> {
    return Matchers.getElementByID(`${title}-navbar-back-button`);
  }

  async tapNavbarBackButton(title: string): Promise<void> {
    await Gestures.waitAndTap(this.getNavbarBackButton(title), {
      elemDescription: `${title} navbar back button`,
      timeout: 15000,
    });
  }

  async tapPerpsNavbarBackButton(): Promise<void> {
    await this.tapNavbarBackButton(PERPS_SEND_TITLE);
  }

  async tapPredictNavbarBackButton(): Promise<void> {
    await this.tapNavbarBackButton(PREDICT_SEND_TITLE);
  }

  get moneyDepositNavbarBackButton(): Promise<AppiumElement> {
    return this.getNavbarBackButton(MONEY_DEPOSIT_TITLE);
  }

  /** Transparent HEADLESS_ENTRY Host that sits over the confirmation. */
  get headlessHostContainer(): Promise<AppiumElement> {
    return Matchers.getElementByID(HEADLESS_HOST_CONTAINER_TEST_ID);
  }

  /**
   * Picks the debit or credit card fiat method in the Pay With sheet. On iOS
   * the ramps API ranks Apple Pay first, and Apple Pay cannot complete on a
   * simulator.
   */
  async selectDebitCardPayment(): Promise<void> {
    await Assertions.expectElementToBeVisible(this.payWithSymbol, {
      description: 'Pay with row should show a payment method',
      timeout: 30_000,
    });
    await this.tapPayWithRow();
    await Gestures.waitAndTap(
      Matchers.getElementByID(DEBIT_CARD_PAYMENT_ROW_TEST_ID),
      { elemDescription: 'Pay With sheet - debit or credit card row' },
    );
    await this.expectTextContains(
      this.payWithSymbol,
      'Debit',
      'Pay with row should show the debit or credit card payment',
    );
  }

  /**
   * The Host container is transparent and may not be in the accessibility
   * tree at all, so this only rules out a lingering Host. Pair it with a tap
   * on the confirmation to prove touches reach it.
   */
  async expectHeadlessOverlayDismissed(timeout = 60_000): Promise<void> {
    await Assertions.expectElementToNotBeVisible(this.headlessHostContainer, {
      description: 'Headless buy overlay should be dismissed',
      timeout,
    });
  }

  /**
   * Proves the confirmation accepts touches again: tapping Pay With opens the
   * Pay With sheet. A stuck transparent overlay swallows this tap.
   */
  async expectPayWithRowAcceptsTap(): Promise<void> {
    await this.tapPayWithRow();
    await Assertions.expectElementToBeVisible(
      Matchers.getElementByID(PayWithBottomSheetIDs.BOTTOM_SHEET),
      {
        description: 'Pay With sheet should open from the confirmation',
        timeout: 15_000,
      },
    );
  }

  /**
   * Taps the Money deposit back control and waits for the confirmation to
   * leave. A stuck transparent overlay swallows this tap.
   */
  async expectBackControlNavigatesAway(): Promise<void> {
    await this.tapNavbarBackButton(MONEY_DEPOSIT_TITLE);
    await Assertions.expectElementToNotBeVisible(
      this.moneyDepositNavbarBackButton,
      {
        description: 'Money deposit confirmation should close on back',
        timeout: 15_000,
      },
    );
  }

  async verifyReceive(amount: string): Promise<void> {
    await this.expectText(
      this.receive,
      amount,
      "You'll receive amount should be correct",
    );
  }

  async verifyPayWithSymbol(symbol: string): Promise<void> {
    await this.expectText(
      this.payWithSymbol,
      symbol,
      `Pay with row should show selected symbol ${symbol}`,
    );
  }
}

export default new TransactionPayConfirmation();
