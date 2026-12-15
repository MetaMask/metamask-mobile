import Gestures from '../../framework/Gestures';
import Matchers from '../../framework/Matchers';
import Assertions from '../../framework/Assertions';
import Utilities from '../../framework/Utilities';
import { waitForStableEnabledIOS } from './waitForStableEnabledIOS';
import {
  PerpsAmountDisplaySelectorsIDs,
  PerpsLeverageBottomSheetSelectorsIDs,
  PerpsTPSLViewSelectorsIDs,
  PerpsTradeSheetSelectorsIDs,
} from '../../../app/components/UI/Perps/Perps.testIds';
import { type AppiumElement, PlatformDetector } from '../../framework';

/**
 * Order entry surface. Perps orders always open the PerpsTradeScreen bottom
 * sheet; this page object drives that sheet.
 */
class PerpsOrderView {
  /** Place order button on the trade sheet */
  get placeOrderButton(): Promise<AppiumElement> {
    return Matchers.getElementByID(
      PerpsTradeSheetSelectorsIDs.PLACE_ORDER_BUTTON,
    );
  }

  /**
   * Fee caption — only mounted after fee loading finishes (the sheet renders a
   * skeleton first). Useful readiness signal before tapping Long/Short.
   */
  get feesValue(): Promise<AppiumElement> {
    return Matchers.getElementByID(PerpsTradeSheetSelectorsIDs.FEE_TEXT);
  }

  async waitForFeesReady(timeout = 30_000): Promise<void> {
    await Assertions.expectElementToBeVisible(this.feesValue, {
      timeout,
      description: 'Perps order fee caption (fees finished loading)',
    });
  }

  /** Auto close row — opens the sheet's nested TP/SL screen. */
  get takeProfitButton(): Promise<AppiumElement> {
    return Matchers.getElementByID(PerpsTradeSheetSelectorsIDs.AUTO_CLOSE_ROW);
  }

  get keypadDeleteButton(): Promise<AppiumElement> {
    return Matchers.getElementByID('keypad-delete-button');
  }

  async tapPlaceOrderButton(): Promise<void> {
    await Utilities.waitForReadyState(this.placeOrderButton, {
      checkStability: true,
      timeout: 8000,
      elemDescription: 'Place order button',
    });
    await waitForStableEnabledIOS(this.placeOrderButton, {
      timeout: 22000,
      pollIntervalMs: 120,
      consecutiveSuccess: 5,
    });
    await Gestures.waitAndTap(this.placeOrderButton, {
      timeout: 35000,
      elemDescription: 'Place order button',
      checkForDisplayed: true,
      checkEnabled: true,
      checkStability: true,
      delay: 1000,
    });
  }

  async tapTakeProfitButton() {
    await Gestures.waitAndTap(this.takeProfitButton, {
      elemDescription: 'Open the TP/SL screen from the auto close row',
      checkForDisplayed: true,
      checkStability: true,
      timeout: 15000,
    });
  }

  // Order type — the sheet header is a direct Market/Limit toggle.

  private get orderTypeToggle(): Promise<AppiumElement> {
    return Matchers.getElementByID(
      PerpsTradeSheetSelectorsIDs.ORDER_TYPE_BUTTON,
    );
  }

  private get limitPriceRow(): Promise<AppiumElement> {
    return Matchers.getElementByID(PerpsTradeSheetSelectorsIDs.LIMIT_PRICE_ROW);
  }

  private get limitPricePresetMid(): Promise<AppiumElement> {
    return Matchers.getElementByID(
      PerpsTradeSheetSelectorsIDs.LIMIT_PRICE_PRESET_MID,
    );
  }

  /**
   * Taps the order type toggle to switch to Limit. The sheet starts on Market,
   * so one tap lands on Limit; the limit price row appearing is the proof.
   */
  async toggleOrderTypeToLimit(): Promise<void> {
    await Gestures.waitAndTap(this.orderTypeToggle, {
      elemDescription: 'Toggle order type to Limit',
      checkForDisplayed: true,
      checkEnabled: true,
      timeout: 20000,
    });
    await Assertions.expectElementToBeVisible(this.limitPriceRow, {
      description: 'Limit price row appears after switching to Limit',
      timeout: 15000,
    });
  }

  // Limit price — the sheet has an inline editor (presets + keypad) opened
  // from the limit price row, committed with its Done button.

  /** Opens the inline limit price editor (presets + keypad) from the row. */
  async openLimitPriceEditor(): Promise<void> {
    await Gestures.waitAndTap(this.limitPriceRow, {
      elemDescription: 'Open the limit price editor',
      checkForDisplayed: true,
      timeout: 15000,
    });
    await Assertions.expectElementToBeVisible(this.limitPricePresetMid, {
      description: 'Limit price presets are visible',
      timeout: 15000,
    });
  }

  /**
   * Applies a named preset inside the limit price editor. The sheet exposes a
   * single book preset — bid for a long, ask for a short.
   */
  async setLimitPricePreset(preset: 'Mid' | 'Bid' | 'Ask'): Promise<void> {
    const presetButton =
      preset === 'Mid'
        ? this.limitPricePresetMid
        : Matchers.getElementByID(
            PerpsTradeSheetSelectorsIDs.LIMIT_PRICE_PRESET_BOOK,
          );
    await Gestures.scrollIntoView(presetButton);
    await Gestures.waitAndTap(presetButton, {
      checkForDisplayed: true,
      timeout: 20000,
      elemDescription: `Select limit price preset ${preset}`,
    });
  }

  /**
   * Applies a percentage preset inside the limit price editor. The sheet only
   * offers the first and second percentage presets (sign is direction
   * relative: −1%/−2% for a long, +1%/+2% for a short).
   */
  async setLimitPricePresetPercent(percentage: number): Promise<void> {
    const magnitude = Math.abs(percentage);
    if (magnitude !== 1 && magnitude !== 2) {
      throw new Error(
        `Unsupported limit price percentage preset ${percentage}%. The sheet only offers 1% and 2% presets.`,
      );
    }
    const presetButton = Matchers.getElementByID(
      magnitude === 1
        ? PerpsTradeSheetSelectorsIDs.LIMIT_PRICE_PRESET_PERCENTAGE_1
        : PerpsTradeSheetSelectorsIDs.LIMIT_PRICE_PRESET_PERCENTAGE_2,
    );
    await Gestures.scrollIntoView(presetButton);
    await Gestures.waitAndTap(presetButton, {
      checkForDisplayed: true,
      timeout: 20000,
      elemDescription: `Select limit price preset ${percentage}%`,
    });
  }

  /** Commits the limit price with the editor's Done button. */
  async confirmLimitPrice(): Promise<void> {
    const doneButton = Matchers.getElementByID(
      PerpsTradeSheetSelectorsIDs.KEYPAD_DONE_BUTTON,
    );
    await Gestures.waitAndTap(doneButton, {
      elemDescription: 'Confirm limit price (Done)',
      checkForDisplayed: true,
      timeout: 15000,
    });
    await Assertions.expectElementToNotBeVisible(this.limitPricePresetMid, {
      timeout: 10_000,
      description: 'Limit price editor closed after Done',
    });
  }

  // Amount display and keypad

  get amountDisplay(): Promise<AppiumElement> {
    return Matchers.getElementByID(PerpsAmountDisplaySelectorsIDs.CONTAINER);
  }

  get amountValue(): Promise<AppiumElement> {
    return Matchers.getElementByID(PerpsAmountDisplaySelectorsIDs.AMOUNT_LABEL);
  }

  /** Pressable wrapper that opens the amount keypad (`onPress` path). */
  get amountTouchable(): Promise<AppiumElement> {
    return Matchers.getElementByID(PerpsAmountDisplaySelectorsIDs.TOUCHABLE);
  }

  /**
   * Opens the amount keypad via the touchable press target.
   *
   * Prefer `TOUCHABLE` over `AMOUNT_LABEL`: iOS Appium intermittently reports
   * `~perps-amount-display-amount` as not displayed after slider/amount
   * updates.
   */
  async openAmountKeypad(): Promise<void> {
    await Assertions.expectElementToExist(this.amountTouchable, {
      description: 'Perps amount display touchable is present',
      timeout: 30_000,
    });
    await Gestures.waitAndTap(this.amountTouchable, {
      elemDescription: 'Open amount keypad by tapping amount touchable',
      checkEnabled: true,
      // iOS can report the pressable as mounted but not displayed after amount
      // animation; existence + enabled is enough to open the keypad.
      checkForDisplayed: false,
    });
  }

  /** Amount keypad key by testID (the text matcher is ambiguous on iOS). */
  private amountKeypadKey(key: string): Promise<AppiumElement> {
    return Matchers.getElementByID(`keypad-key-${key}`);
  }

  get amountSlider(): Promise<AppiumElement> {
    return Matchers.getElementByID(PerpsTradeSheetSelectorsIDs.AMOUNT_SLIDER);
  }

  get amountKeypadDoneButton(): Promise<AppiumElement> {
    return Matchers.getElementByID(
      PerpsTradeSheetSelectorsIDs.AMOUNT_KEYPAD_DONE_BUTTON,
    );
  }

  /** Percentage label under the amount slider (only rendered while the keypad is closed). */
  amountSliderLabel(
    label: '25%' | '50%' | '75%' | '100%',
  ): Promise<AppiumElement> {
    return Matchers.getElementByText(label);
  }

  /** First text glyph of the amount display, e.g. "$10". */
  private get amountValueText(): Promise<AppiumElement> {
    if (PlatformDetector.isAndroid()) {
      return Matchers.getElementByNativeXPath(
        `//*[@resource-id='${PerpsAmountDisplaySelectorsIDs.AMOUNT_LABEL}']//android.widget.TextView`,
      );
    }
    // The amount container itself has no text on iOS; read its static text.
    return Matchers.getElementByNativeXPath(
      `//*[@name='${PerpsAmountDisplaySelectorsIDs.AMOUNT_LABEL}']//XCUIElementTypeStaticText`,
    );
  }

  async waitForAmountSlider(): Promise<void> {
    await Assertions.expectElementToBeVisible(this.amountSlider, {
      description: 'Perps trade sheet amount slider is visible',
      timeout: 30_000,
    });
  }

  async tapAmountSliderLabel(
    label: '25%' | '50%' | '75%' | '100%',
  ): Promise<void> {
    await Gestures.waitAndTap(this.amountSliderLabel(label), {
      elemDescription: `Amount slider ${label} label`,
      checkForDisplayed: true,
    });
  }

  /** Opens the amount keypad, clears the current amount and types `amount`. */
  async typeAmountOnKeypad(amount: string): Promise<void> {
    await this.openAmountKeypad();
    await Assertions.expectElementToBeVisible(this.amountKeypadDoneButton, {
      description: 'Amount keypad Done button is visible',
    });
    const current = (await this.getAmountUsdText()).replace(/[^0-9.]/g, '');
    for (const digit of current) {
      await Gestures.waitAndTap(this.keypadDeleteButton, {
        checkForDisplayed: true,
        elemDescription: `Keypad: delete ${digit}`,
      });
    }
    for (const ch of amount) {
      await Gestures.waitAndTap(this.amountKeypadKey(ch), {
        checkForDisplayed: true,
        elemDescription: `Keypad: ${ch}`,
      });
    }
    await this.expectAmountUsd(
      amount || '0',
      `Keypad shows $${amount || '0'} before Done`,
    );
  }

  /**
   * Real driver tap on the amount keypad Done button, then waits for the
   * keypad to close so callers cannot read the amount before the slider
   * remount and amount commit have happened.
   *
   * Android Appium intermittently reports a successful tap while
   * `onDonePress` never runs (Done stays displayed). Re-tap while Done is
   * still visible — same shape as TestSnaps.openCustomDialog — instead of a
   * single tap + one-shot closed wait.
   *
   * After each tap, wait for Done to disappear (`expectElementToNotBeVisible`).
   * Do not use `isElementVisible` as the post-tap check: that API polls for
   * appearance and can treat a closing keypad as a miss, then hang on a
   * follow-up `waitAndTap` for a button that already unmounted.
   */
  async tapAmountKeypadDone(): Promise<void> {
    await Utilities.executeWithRetry(
      async () => {
        if (
          !(await Utilities.isElementVisible(this.amountKeypadDoneButton, 500))
        ) {
          return;
        }
        await Gestures.waitAndTap(this.amountKeypadDoneButton, {
          elemDescription: 'Amount keypad Done',
          checkForDisplayed: true,
          // Keep this short so a race where Done already unmounted does not
          // consume the outer retry budget.
          timeout: 5_000,
        });
        await Assertions.expectElementToNotBeVisible(
          this.amountKeypadDoneButton,
          {
            timeout: 3_000,
            description: 'Amount keypad closed after Done',
          },
        );
      },
      {
        timeout: 15_000,
        interval: 500,
        description: 'Close amount keypad via Done',
      },
    );
  }

  /** Current USD amount without thousands separators, e.g. "$5970". */
  async getAmountUsdText(): Promise<string> {
    const amountElement = await this.amountValueText;
    return ((await amountElement.textContent()) ?? '').trim().replace(/,/g, '');
  }

  /**
   * Slider position in percent, read from the accessibility value the slider
   * exposes ("Order amount, 25%").
   */
  async getAmountSliderPercent(): Promise<number> {
    const slider = await this.amountSlider;
    const raw =
      (await slider.getAttribute(
        PlatformDetector.isAndroid() ? 'content-desc' : 'value',
      )) ?? '';
    const match = raw.match(/(\d+(?:\.\d+)?)%/);
    if (!match) {
      throw new Error(`Could not read amount slider percent from "${raw}"`);
    }
    return Number(match[1]);
  }

  /** Asserts the USD amount, ignoring thousands separators ("$5,000"). */
  async expectAmountUsd(amount: string, description: string): Promise<void> {
    const expected = `$${amount}`;
    await Utilities.executeWithRetry(
      async () => {
        const actual = await this.getAmountUsdText();
        if (actual !== expected) {
          throw new Error(`Expected amount "${expected}" but got "${actual}"`);
        }
      },
      { description: `Assert ${description}` },
    );
  }

  /**
   * Asserts the amount slider accessibility percent is greater than 0.
   *
   * After a label tap or keypad Done, Android can briefly still expose `0%`
   * before the remounted slider commits the new accessibility value. Poll with
   * fresh queries (same shape as `expectAmountUsd`) instead of a one-shot read.
   */
  async expectAmountSliderNotAtZero(): Promise<void> {
    await Utilities.executeWithRetry(
      async () => {
        await this.waitForAmountSlider();
        const percent = await this.getAmountSliderPercent();
        if (!(percent > 0)) {
          throw new Error(
            `Amount slider is at ${percent}% (expected > 0 after size update)`,
          );
        }
      },
      {
        description: 'Amount slider percent > 0 after size update',
        timeout: 10_000,
      },
    );
  }

  // Leverage — nested screen reusing the leverage picker bottom sheet.

  private get leverageRow(): Promise<AppiumElement> {
    return Matchers.getElementByID(PerpsTradeSheetSelectorsIDs.LEVERAGE_ROW);
  }

  /**
   * Opens the sheet's leverage screen from the leverage row, scrolls the
   * picker to the target value, taps it, then confirms with Set.
   */
  async setLeverage(leverageX: number): Promise<void> {
    await Gestures.waitAndTap(this.leverageRow, {
      elemDescription: 'Open the sheet leverage screen',
    });

    const pickerItem = Matchers.getElementByID(
      `${PerpsLeverageBottomSheetSelectorsIDs.PICKER_ITEM}-${leverageX}`,
    );
    const picker = await Matchers.getElementByID(
      PerpsLeverageBottomSheetSelectorsIDs.PICKER,
    );

    // The picker is a snapping horizontal ScrollView; items outside the
    // visible window must be scrolled into view before they can be tapped.
    for (let attempt = 0; attempt < 15; attempt++) {
      if (await Utilities.isElementVisible(pickerItem, 500)) break;
      await Gestures.swipe(picker, 'left');
    }

    await Gestures.waitAndTap(pickerItem, {
      elemDescription: `Select leverage ${leverageX}x`,
    });

    await Gestures.waitAndTap(
      Matchers.getElementByID(PerpsLeverageBottomSheetSelectorsIDs.SET_BUTTON),
      { elemDescription: `Confirm leverage ${leverageX}x` },
    );
  }

  // TP/SL nested screen

  getTpslDoneButton(): Promise<AppiumElement> {
    if (PlatformDetector.isAndroid()) {
      return Matchers.getElementByID(PerpsTPSLViewSelectorsIDs.DONE_BUTTON);
    }
    return Matchers.getElementByNativeXPath(
      "//*[@type='XCUIElementTypeButton' and (@name='Done' or @label='Done')]",
    );
  }

  getTpslKeypadKey(key: string): Promise<AppiumElement> {
    const testId = key === '.' ? 'keypad-key-dot' : `keypad-key-${key}`;
    return Matchers.getElementByID(testId);
  }

  private getTpslPriceInput(
    inputTestId:
      | typeof PerpsTPSLViewSelectorsIDs.TAKE_PROFIT_PRICE_INPUT
      | typeof PerpsTPSLViewSelectorsIDs.STOP_LOSS_PRICE_INPUT,
  ): Promise<AppiumElement> {
    return Matchers.getElementByID(inputTestId);
  }

  private get tpslSetButton(): Promise<AppiumElement> {
    return Matchers.getElementByID(PerpsTPSLViewSelectorsIDs.SET_BUTTON);
  }

  private get tpslAutoCloseTitle(): Promise<AppiumElement> {
    return Matchers.getElementByText('Auto close');
  }

  /**
   * On the sheet's Auto close screen, focus TP or SL trigger price, enter via
   * keypad, Done, Set.
   */
  private async enterTpslTriggerPriceViaKeypad(
    price: string,
    inputTestId:
      | typeof PerpsTPSLViewSelectorsIDs.TAKE_PROFIT_PRICE_INPUT
      | typeof PerpsTPSLViewSelectorsIDs.STOP_LOSS_PRICE_INPUT,
    focusInputElemDescription: string,
  ): Promise<void> {
    await Assertions.expectElementToBeVisible(this.tpslAutoCloseTitle, {
      description: 'TPSL Auto close screen visible',
      timeout: 15000,
    });

    const input = this.getTpslPriceInput(inputTestId);
    const firstKey = price[0] ?? '0';

    await Utilities.executeWithRetry(
      async () => {
        await Gestures.waitAndTap(input, {
          elemDescription: focusInputElemDescription,
          checkForDisplayed: true,
          checkEnabled: false,
        });
        await Assertions.expectElementToBeVisible(
          this.getTpslKeypadKey(firstKey),
          {
            description: `TPSL keypad key ${firstKey} should be visible`,
            timeout: 5000,
          },
        );
      },
      {
        timeout: 20000,
        interval: 1000,
        description: 'Focus TPSL input and wait for keypad',
        elemDescription: focusInputElemDescription,
      },
    );

    for (const ch of price) {
      const keypadKey = this.getTpslKeypadKey(ch);

      if (!(await Utilities.isElementVisible(keypadKey, 1500))) {
        await Gestures.waitAndTap(input, {
          elemDescription: `${focusInputElemDescription} (refocus keypad)`,
          checkForDisplayed: true,
          checkEnabled: false,
        });
      }

      await Gestures.waitAndTap(keypadKey, {
        elemDescription: `TPSL keypad key ${ch}`,
        checkForDisplayed: true,
        checkEnabled: false,
      });
    }

    await Gestures.waitAndTap(this.getTpslDoneButton(), {
      elemDescription: 'Dismiss TPSL keypad (Done)',
      checkForDisplayed: true,
      checkEnabled: false,
    });
    await Gestures.waitAndTap(this.tpslSetButton, {
      elemDescription: 'Confirm TP/SL (Set)',
      checkForDisplayed: true,
      checkEnabled: true,
    });
  }

  /**
   * On the sheet's Auto close screen, focus TP trigger price and enter value
   * via the in-view keypad, then dismiss the keypad and confirm with Set.
   */
  async enterCustomTakeProfitTriggerPrice(price: string): Promise<void> {
    await this.enterTpslTriggerPriceViaKeypad(
      price,
      PerpsTPSLViewSelectorsIDs.TAKE_PROFIT_PRICE_INPUT,
      'Focus take profit trigger price input',
    );
  }

  /**
   * On the sheet's Auto close screen, focus SL trigger price and enter value
   * via the in-view keypad, then dismiss the keypad and confirm with Set.
   */
  async enterCustomStopLossTriggerPrice(price: string): Promise<void> {
    await this.enterTpslTriggerPriceViaKeypad(
      price,
      PerpsTPSLViewSelectorsIDs.STOP_LOSS_PRICE_INPUT,
      'Focus stop loss trigger price input',
    );
  }

  async tapPlaceOrder(): Promise<void> {
    await this.tapPlaceOrderButton();
  }
}

export default new PerpsOrderView();
