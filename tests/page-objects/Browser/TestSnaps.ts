/* eslint-disable @typescript-eslint/no-explicit-any */
import Browser from './BrowserView';
import Matchers from '../../framework/Matchers';
import { BrowserViewSelectorsIDs } from '../../../app/components/Views/BrowserTab/BrowserView.testIds';
import {
  TestSnapViewSelectorWebIDS,
  TestSnapInputSelectorWebIDS,
  TestSnapResultSelectorWebIDS,
  TestSnapBottomSheetSelectorWebIDS,
  EntropyDropDownSelectorWebIDS,
  NativeDropdownSelectorWebIDS,
  SnapUIRendererSelectorIDs,
  SnapUIInputSelectorIDs,
  SnapUIInputSelectorXPaths,
  snapUiNativeIosXPath,
  snapUISelectorItemAndroidUIAutomator,
  snapUISelectorItemIosXPath,
  SNAP_UI_DROPDOWN_SHEET_TITLE,
  snapUIJsxCountAndroidXPath,
  snapUIJsxCountIosXPath,
  snapUIJsxIncrementCardIosXPath,
  TEST_SNAPS_URL,
  testSnapsAndroidScrollOptions,
} from '../../selectors/Browser/TestSnaps.selectors';
import type { TapOptions } from '../../framework/types';
import WebView, { type WebViewByIdOptions } from '../../framework/WebView';
import Gestures from '../../framework/Gestures';
import { SNAP_INSTALL_CONNECT } from '../../../app/components/Approvals/InstallSnapApproval/components/InstallSnapConnectionRequest/InstallSnapConnectionRequest.constants';
import { SNAP_INSTALL_PERMISSIONS_REQUEST_APPROVE } from '../../../app/components/Approvals/InstallSnapApproval/components/InstallSnapPermissionsRequest/InstallSnapPermissionsRequest.constants';
import { SNAP_INSTALL_OK } from '../../../app/components/Approvals/InstallSnapApproval/InstallSnapApproval.constants';
import Assertions from '../../framework/Assertions';
import Utilities, { sleep } from '../../framework/Utilities';
import { ConfirmationFooterSelectorIDs } from '../../../app/components/Views/confirmations/ConfirmationView.testIds';
import { waitForTestSnapsToLoad } from '../../flows/browser.flow';
import { RetryOptions, type AppiumElement, resolve } from '../../framework';
import { PlatformDetector } from '../../framework/PlatformLocator';
import { getWindowSize } from '../../framework/DeviceInfoCache';
import { getDriver } from '../../framework/AppiumUtilities';
import { Json } from '@metamask/type-utils';
import ToastModal from '../wallet/ToastModal';
import { SolanaTestDappSelectorsWebIDs } from '../../selectors/Browser/SolanaTestDapp.selectors';

export { TEST_SNAPS_URL } from '../../selectors/Browser/TestSnaps.selectors';

const TEST_SNAPS_WEBVIEW_OPTIONS: WebViewByIdOptions = {
  pageUrl: TEST_SNAPS_URL,
  ...testSnapsAndroidScrollOptions,
};
class TestSnaps {
  get getConnectSnapButton(): Promise<AppiumElement> {
    return Matchers.getElementByID(SNAP_INSTALL_CONNECT);
  }

  get getApproveSnapPermissionsRequestButton(): Promise<AppiumElement> {
    return Matchers.getElementByID(SNAP_INSTALL_PERMISSIONS_REQUEST_APPROVE);
  }

  get getConnectSnapInstallOkButton(): Promise<AppiumElement> {
    return Matchers.getElementByID(SNAP_INSTALL_OK);
  }

  get getApproveSignRequestButton(): Promise<AppiumElement> {
    return Matchers.getElementByID(
      TestSnapBottomSheetSelectorWebIDS.BOTTOMSHEET_FOOTER_BUTTON_ID,
    );
  }

  get confirmSignatureButton(): Promise<AppiumElement> {
    return Matchers.getElementByID(
      ConfirmationFooterSelectorIDs.CONFIRM_BUTTON,
    );
  }

  get solanaConfirmButton(): Promise<AppiumElement> {
    return Matchers.getElementByID(
      'confirm-sign-message-confirm-snap-footer-button',
    );
  }

  get footerButton(): Promise<AppiumElement> {
    return Matchers.getElementByID(
      TestSnapBottomSheetSelectorWebIDS.DEFAULT_FOOTER_BUTTON_ID,
    );
  }

  get checkboxElement(): Promise<AppiumElement> {
    return this.getSnapUiNativeElement(SnapUIRendererSelectorIDs.checkbox);
  }

  get dateTimePickerTouchable(): Promise<AppiumElement> {
    return this.getSnapUiNativeElement(
      SnapUIRendererSelectorIDs.dateTimeTouchable,
    );
  }

  get datePickerTouchable(): Promise<AppiumElement> {
    return this.getSnapUiNativeElement(SnapUIRendererSelectorIDs.dateTouchable);
  }

  get timePickerTouchable(): Promise<AppiumElement> {
    return this.getSnapUiNativeElement(SnapUIRendererSelectorIDs.timeTouchable);
  }

  get dateTimePickerOkButton(): Promise<AppiumElement> {
    return Matchers.getElementByText('OK');
  }

  get snapUIRendererScrollView() {
    return Matchers.scrollContainer(SnapUIRendererSelectorIDs.scrollView);
  }

  /** Native Snap UI control — iOS uses name XPath (testID often not tappable). */
  getSnapUiNativeElement(testID: string): Promise<AppiumElement> {
    return resolve({
      androidAppiumTestID: testID,
      iosAppiumXPath: snapUiNativeIosXPath(testID),
    });
  }

  /** Snap UI text input — iOS: first scrollview textfield (index 0). */
  getSnapUiInput(name: string): Promise<AppiumElement> {
    if (PlatformDetector.isAndroid()) {
      return Matchers.getElementByID(`${name}-snap-ui-input`);
    }
    return Matchers.getElementByNativeXPath(
      SnapUIInputSelectorXPaths.textfieldIos,
      { lastElement: false, index: 0 },
    );
  }

  /** JSX Snap counter ("0" / "1"), scoped under the Snap UI scrollview. */
  jsxCountElement(count: string): Promise<AppiumElement> {
    if (PlatformDetector.isAndroid()) {
      return Matchers.getElementByNativeXPath(
        snapUIJsxCountAndroidXPath(count),
      );
    }
    return Matchers.getElementByNativeXPath(snapUIJsxCountIosXPath(count));
  }

  async tapJsxIncrementButton(): Promise<void> {
    if (PlatformDetector.isIOSAppium()) {
      await this.tapIosJsxIncrementOnGroupedCard();
      return;
    }
    await Gestures.waitAndTap(
      Matchers.getElementByText(/^Increment$/i),
      this.snapUiTapOptions({ elemDescription: 'JSX Increment' }),
    );
  }

  /**
   * iOS groups Increment into the Count card label, so a center tap hits
   * Count and the value never changes. Tap the bottom of that card instead.
   */
  private async tapIosJsxIncrementOnGroupedCard(): Promise<void> {
    const drv = getDriver();
    if (!drv) {
      throw new Error('Driver is not available');
    }

    const xpath = snapUIJsxIncrementCardIosXPath();
    const el = await drv.$(xpath);
    const location = await el.getLocation();
    const size = await el.getSize();
    const x = Math.round(location.x + size.width / 2);
    const y = Math.round(location.y + Math.max(12, size.height * 0.88));

    await drv
      .action('pointer', { parameters: { pointerType: 'touch' } })
      .move({ x, y })
      .down()
      .pause(50)
      .up()
      .perform();
  }

  /** iOS: skip displayed/enabled waits for Snap UI nodes with visible=false. */
  private snapUiTapOptions(extra: TapOptions = {}): TapOptions {
    if (PlatformDetector.isIOSAppium()) {
      return { checkForDisplayed: false, checkEnabled: false, ...extra };
    }
    return extra;
  }

  private getTestSnapsWebElement(innerID: string) {
    return Matchers.getElementByWebID(
      BrowserViewSelectorsIDs.BROWSER_WEBVIEW_ID,
      innerID,
      TEST_SNAPS_URL,
    );
  }

  async checkResultSpan(
    selector: keyof typeof TestSnapResultSelectorWebIDS,
    expectedMessage: string,
    options: Partial<RetryOptions> = {
      timeout: 30_000,
      interval: 100,
    },
  ): Promise<void> {
    const webId = TestSnapResultSelectorWebIDS[selector];

    await Utilities.executeWithRetry(
      async () => {
        const actualText = await WebView.readTextById(
          webId,
          TEST_SNAPS_WEBVIEW_OPTIONS,
        );

        // Android Appium UiAutomator omits JSON string quotes; Detox/iOS include them
        if (PlatformDetector.isAndroidAppium()) {
          const normalizedExpected = expectedMessage.replace(/^"|"$/g, '');
          if (!actualText.includes(normalizedExpected)) {
            throw new Error(
              `Expected "${webId}" text to contain "${normalizedExpected}", got "${actualText}"`,
            );
          }
          return;
        }

        await Assertions.checkIfTextMatches(actualText, expectedMessage);
      },
      {
        timeout: options.timeout ?? 30_000,
        interval: options.interval ?? 100,
        description: `Assert result "${webId}" matches expected text`,
      },
    );
  }

  async checkInstalledSnaps(
    expectedMessage: string,
    options: Partial<RetryOptions> = {
      timeout: 5_000,
      interval: 100,
    },
  ): Promise<void> {
    return await this.checkResultSpan(
      'installedSnapResultSpan',
      expectedMessage,
      options,
    );
  }

  async checkResultJson(
    selector: keyof typeof TestSnapResultSelectorWebIDS,
    expectedJson: Json,
    options: Partial<RetryOptions> = {
      timeout: 5_000,
      interval: 100,
    },
  ): Promise<void> {
    const webId = TestSnapResultSelectorWebIDS[selector];

    await Utilities.executeWithRetry(
      async () => {
        const actualText = await WebView.readTextById(
          webId,
          TEST_SNAPS_WEBVIEW_OPTIONS,
        );
        await Assertions.checkParsedJsonEqual(
          actualText,
          expectedJson,
          `result span "${selector}"`,
        );
      },
      {
        timeout: options.timeout ?? 5_000,
        interval: options.interval ?? 100,
        description: `Assert JSON result "${webId}"`,
      },
    );
  }

  async checkResultJsonExcluding(
    selector: keyof typeof TestSnapResultSelectorWebIDS,
    excludedKeys: string[],
    expectedJson: Json,
    options: Partial<RetryOptions> = {
      timeout: 5_000,
      interval: 100,
    },
  ): Promise<void> {
    const webId = TestSnapResultSelectorWebIDS[selector];

    await Utilities.executeWithRetry(
      async () => {
        const actualText = await WebView.readTextById(
          webId,
          TEST_SNAPS_WEBVIEW_OPTIONS,
        );
        await Assertions.checkParsedJsonEqualExcluding(
          actualText,
          expectedJson,
          excludedKeys,
          `result span "${selector}"`,
        );
      },
      {
        timeout: options.timeout ?? 5_000,
        interval: options.interval ?? 100,
        description: `Assert JSON result "${webId}" excluding ${excludedKeys.join(', ')}`,
      },
    );
  }

  async checkResultSpanIncludes(
    selector: keyof typeof TestSnapResultSelectorWebIDS,
    expectedMessage: string,
    options: Partial<RetryOptions> = {
      timeout: 30_000,
      interval: 100,
    },
  ): Promise<void> {
    const webId = TestSnapResultSelectorWebIDS[selector];
    // Android Appium UiAutomator omits JSON string quotes; Detox/iOS include them.
    const formattedExpectedMessage = PlatformDetector.isAndroidAppium()
      ? expectedMessage.replace(/^"|"$/g, '')
      : expectedMessage;

    await Utilities.executeWithRetry(
      async () => {
        const actualText = await WebView.readTextById(
          webId,
          TEST_SNAPS_WEBVIEW_OPTIONS,
        );
        if (!actualText.includes(formattedExpectedMessage)) {
          throw new Error(`Text did not contain "${formattedExpectedMessage}"`);
        }
      },
      {
        timeout: options.timeout ?? 30_000,
        interval: options.interval ?? 100,
        description: `Assert result "${webId}" contains "${formattedExpectedMessage}"`,
      },
    );
  }

  async checkResultSpanNotEmpty(
    selector: keyof typeof TestSnapResultSelectorWebIDS,
    options: Partial<RetryOptions> = {
      timeout: 5_000,
      interval: 100,
    },
  ): Promise<void> {
    const webId = TestSnapResultSelectorWebIDS[selector];

    await Utilities.executeWithRetry(
      async () => {
        const actualText = await WebView.readTextById(
          webId,
          TEST_SNAPS_WEBVIEW_OPTIONS,
        );
        if (!actualText || actualText.trim() === '') {
          throw new Error(`Result span is empty`);
        }
      },
      {
        timeout: options.timeout ?? 5_000,
        interval: options.interval ?? 100,
        description: `Assert result "${webId}" is not empty`,
      },
    );
  }

  async checkClientStatus(
    {
      clientVersion: expectedClientVersion,
      ...expectedStatus
    }: Record<string, Json>,
    options: Partial<RetryOptions> = {
      timeout: 5_000,
      interval: 100,
    },
  ) {
    const webId = TestSnapResultSelectorWebIDS.clientStatusResultSpan;

    await Utilities.executeWithRetry(
      async () => {
        const actualText = await WebView.readTextById(
          webId,
          TEST_SNAPS_WEBVIEW_OPTIONS,
        );
        let actualStatusWithVersion;
        try {
          actualStatusWithVersion = JSON.parse(actualText);
        } catch {
          throw new Error(
            `Failed to parse JSON from client status span: ${actualText}`,
          );
        }

        const { clientVersion: actualClientVersion, ...actualStatus } =
          actualStatusWithVersion;

        await Assertions.checkIfJsonEqual(actualStatus, expectedStatus);
        if (!actualClientVersion.startsWith(expectedClientVersion)) {
          throw new Error(
            `Client version mismatch: Expected version to start with "${expectedClientVersion}", got "${actualClientVersion}".`,
          );
        }
      },
      {
        timeout: options.timeout ?? 5_000,
        interval: options.interval ?? 100,
        description: `Assert client status JSON "${webId}"`,
      },
    );
  }

  async navigateToTestSnap(
    options: { skipTabCleanup?: boolean } = {},
  ): Promise<void> {
    // Appium uses dapp:// deeplink for https test-snaps URLs in navigateToURL.
    // Tapping the URL bar first is unnecessary and races with browser chrome.
    await Browser.navigateToURL(TEST_SNAPS_URL, {
      closeAllTabsIfOpen: !options.skipTabCleanup,
    });
    await waitForTestSnapsToLoad();
  }

  async tapButton(
    buttonLocator: keyof typeof TestSnapViewSelectorWebIDS,
  ): Promise<void> {
    const webId = TestSnapViewSelectorWebIDS[buttonLocator];
    await WebView.tapById(webId, {
      ...TEST_SNAPS_WEBVIEW_OPTIONS,
      description: `tapButton:: ${buttonLocator}`,
    });
  }

  async tapOkButton() {
    // Optional "I, " prefix: Snap UI icon accessibility labels (e.g. "I, OK").
    const button = Matchers.getElementByText(/^(I, )?OK$/i);
    await Gestures.waitAndTap(button, this.snapUiTapOptions());
  }

  async tapApproveButton() {
    const button = Matchers.getElementByText(/^Approve$/i);
    await Gestures.waitAndTap(button);
  }

  async tapConfirmButton() {
    // Snap UI footer buttons include the snap icon. iOS concatenates that
    // into the button label ("D, Confirm" for Dialog Example Snap) and leaves
    // the inner "Confirm" text visible=false. Match the button, and skip the
    // displayed check the same way OK / Submit do.
    const button = Matchers.getElementByText(/^(., )?Confirm$/i);
    await Gestures.waitAndTap(
      button,
      this.snapUiTapOptions({ elemDescription: 'Snap UI Confirm' }),
    );
  }

  async tapCancelButton() {
    const button = Matchers.getElementByText(/^Cancel$/i);
    await Gestures.waitAndTap(button);
  }

  async tapFooterButton() {
    await Gestures.waitAndTap(this.footerButton);
  }

  async tapSubmitButton() {
    // Optional "I, " prefix: Snap UI icon accessibility labels (e.g. "I, Submit").
    const button = Matchers.getElementByText(/^(I, )?Submit$/i);
    await Gestures.waitAndTap(button, this.snapUiTapOptions());
  }

  async dismissAlert() {
    try {
      await this.tapOkButton();
    } catch (error) {
      // Teardown-only helper: specs assert on the alert before dismissing it,
      // and the alert can close on its own first, so a missing OK button means
      // there is nothing left to dismiss.
      const message = error instanceof Error ? error.message : String(error);
      if (
        !/stale|wasn't found|no such element|still not displayed/i.test(message)
      ) {
        throw error;
      }
    }
  }

  private async expectSnapAlert(
    text: string | RegExp,
    timeout: number,
    description: string,
  ): Promise<void> {
    await Assertions.expectElementToBeVisible(Matchers.getElementByText(text), {
      timeout,
      description,
    });
  }

  /**
   * Disabled-Snap alert matcher. Prefer a single UiAutomator-friendly clause on
   * Android (`|` alternation in textMatches is unreliable); keep both orders on
   * iOS where XCUITest handles the alternation.
   */
  private disabledSnapAlertMatcher(): string | RegExp {
    if (PlatformDetector.isAndroid()) {
      return /.*dialog-example-snap.*disabled.*/i;
    }
    return /.*dialog-example-snap.*disabled.*|.*disabled.*dialog-example-snap.*/i;
  }

  /** Single query — sequential substring asserts race the short-lived alert. */
  async expectDisabledSnapAlert(timeout = 30_000): Promise<void> {
    await this.expectSnapAlert(
      this.disabledSnapAlertMatcher(),
      timeout,
      'disabled Snap alert dialog',
    );
  }

  /**
   * After disabling a Snap, the first Send Alert WebView tap can miss (Snap
   * client still bound to the prior enabled session, or late remount after
   * Settings → browser). Re-tap with a short visibility probe; after two
   * missed cycles reload the open tab once (same recovery shape as the enable
   * path / BitcoinTestDapp) and continue until the disabled alert is visible.
   */
  async tapSendAlertAndExpectDisabled(
    options: { timeout?: number } = {},
  ): Promise<void> {
    const timeout = options.timeout ?? 60_000;
    let firstAttempt = true;
    let reloaded = false;
    let attempts = 0;

    await Utilities.executeWithRetry(
      async () => {
        attempts += 1;

        if (!firstAttempt) {
          const dialogAlreadyVisible = await Utilities.isElementVisible(
            Matchers.getElementByText(this.disabledSnapAlertMatcher()),
            1_000,
          );
          if (dialogAlreadyVisible) {
            return;
          }

          if (!reloaded && attempts >= 3) {
            reloaded = true;
            await Browser.tapReloadButton();
            await waitForTestSnapsToLoad();
          }
        }

        firstAttempt = false;
        await this.tapButton('sendAlertButton');
        await this.expectDisabledSnapAlert(8_000);
      },
      {
        timeout,
        interval: 500,
        maxRetries: 8,
        elemDescription: 'Send Alert button / disabled Snap alert dialog',
        description: 'Send disabled Snap alert until dialog is visible',
      },
    );
  }

  /**
   * Asserts the Snap UI image node (`snaps-ui-image`) is visible after a
   * show-SVG / show-PNG button tap. Uses a longer timeout because Snap dialog
   * paint can lag the WebView tap on iOS CI.
   */
  async expectSnapUiImageVisible(
    options: { timeout?: number; description?: string } = {},
  ): Promise<void> {
    await Assertions.expectElementToBeVisible(
      Matchers.getElementByID('snaps-ui-image'),
      {
        timeout: options.timeout ?? 30_000,
        description: options.description ?? 'Snap UI image (snaps-ui-image)',
      },
    );
  }

  // Use one stable text node. Android UiAutomator does not reliably match the
  // prior multi-clause regex even while the dialog is visibly open.
  async expectEnabledSnapAlert(timeout = 30_000): Promise<void> {
    await this.expectSnapAlert(
      'This is an alert dialog',
      timeout,
      'enabled Snap alert dialog',
    );
  }

  async selectInDropdown(
    selector: keyof typeof EntropyDropDownSelectorWebIDS,
    text: string,
  ): Promise<void> {
    await WebView.selectOptionById(
      EntropyDropDownSelectorWebIDS[selector],
      text,
      TEST_SNAPS_WEBVIEW_OPTIONS,
    );
  }

  async fillInput(name: string, text: string) {
    await Gestures.typeText(this.getSnapUiInput(name), text, {
      hideKeyboard: !PlatformDetector.isIOSAppium(),
    });
    if (PlatformDetector.isIOSAppium()) {
      await this.dismissSnapUiKeyboard();
    }
  }

  /** iOS: WDA tapOutside fails on Snap UI sheets — tap near the header instead. */
  private async dismissSnapUiKeyboard(): Promise<void> {
    const drv = getDriver();
    if (!drv) {
      return;
    }
    try {
      const { width, height } = getWindowSize();
      await drv
        .action('pointer', { parameters: { pointerType: 'touch' } })
        .move({ x: Math.floor(width / 2), y: Math.floor(height * 0.18) })
        .down()
        .pause(50)
        .up()
        .perform();
    } catch {
      // already dismissed
    }
  }

  /**
   * Opens the Dialog Snap custom sheet. Retries the WebView button when the
   * first CDP/native tap is swallowed (Custom Dialog never appears).
   */
  async openCustomDialog(): Promise<void> {
    await Utilities.executeWithRetry(
      async () => {
        if (
          await Utilities.isElementVisible(
            Matchers.getElementByText(/^Custom Dialog$/i),
            1_000,
          )
        ) {
          return;
        }
        await this.tapButton('sendCustomButton');
        await Assertions.expectTextDisplayed('Custom Dialog', {
          timeout: 5_000,
          description: 'Custom Dialog heading',
        });
      },
      {
        timeout: 30_000,
        interval: 1_000,
        description: 'open Custom Dialog from test-snaps',
      },
    );
  }

  async fillCustomDialogInput(text: string) {
    const input = resolve({
      androidAppiumTestID: SnapUIInputSelectorIDs.customDialogInput,
      iosAppiumXPath: SnapUIInputSelectorXPaths.textfieldIos,
    });

    // iOS tapOutside on this sheet hits the approval backdrop
    // (onBackdropPress cancels the dialog) or leaves the keyboard over the
    // absolute footer, so Confirm stays displayed=false.
    await Gestures.typeText(input, text, {
      hideKeyboard: !PlatformDetector.isIOSAppium(),
    });
    if (PlatformDetector.isIOSAppium()) {
      // Do not tap the Custom Dialog heading to dismiss — under the keyboard it
      // often is missing / displayed=false (#37999 residual). Use the same
      // header-region coordinate dismiss as other Snap UI inputs.
      await this.dismissSnapUiKeyboard();
    }
  }

  async selectInNativeDropdown(
    selector: keyof typeof NativeDropdownSelectorWebIDS,
    text: string,
  ): Promise<void> {
    const dropdown = this.getSnapUiNativeElement(
      NativeDropdownSelectorWebIDS[selector],
    );

    await Gestures.tap(dropdown, this.snapUiTapOptions());
    try {
      await this.waitForSnapUiDropdownOption(text);
    } catch (firstError) {
      if (!PlatformDetector.isIOSAppium()) {
        throw firstError;
      }
      // First tap often swallowed while keyboard is up — blur and retry once.
      await this.dismissSnapUiKeyboard();
      await Gestures.tap(dropdown, this.snapUiTapOptions());
      await this.waitForSnapUiDropdownOption(text);
    }

    const selectorItem = PlatformDetector.isAndroid()
      ? Matchers.getElementByAndroidUIAutomator(
          snapUISelectorItemAndroidUIAutomator(text),
        )
      : Matchers.getElementByNativeXPath(snapUISelectorItemIosXPath(text), {
          lastElement: true,
        });
    await Gestures.tap(selectorItem, this.snapUiTapOptions());
  }

  /** Wait for dropdown sheet + option (iOS: hierarchy only, not displayed). */
  private async waitForSnapUiDropdownOption(text: string): Promise<void> {
    if (PlatformDetector.isAndroidAppium()) {
      await Assertions.expectTextDisplayed(text, {
        timeout: 15_000,
        description: `Snap UI dropdown option "${text}"`,
      });
      return;
    }

    if (!PlatformDetector.isIOSAppium()) {
      return;
    }

    const optionXPath = snapUISelectorItemIosXPath(text);
    const sheetOpenXPath = [
      `//*[@name="${SnapUIRendererSelectorIDs.selectorItem}"]`,
      `//*[@label="${SNAP_UI_DROPDOWN_SHEET_TITLE}" or @name="${SNAP_UI_DROPDOWN_SHEET_TITLE}"]`,
    ].join(' | ');

    await Utilities.executeWithRetry(
      async () => {
        const drv = getDriver();
        if (!drv) {
          throw new Error('Driver is not available');
        }
        const sheetNodes = await drv.$$(sheetOpenXPath);
        if ((await sheetNodes.length) === 0) {
          throw new Error('Snap UI dropdown/selector sheet not open yet');
        }
        const optionNodes = await drv.$$(optionXPath);
        if ((await optionNodes.length) === 0) {
          throw new Error(
            `Snap UI dropdown option "${text}" not in hierarchy yet`,
          );
        }
      },
      {
        timeout: 15_000,
        description: `Snap UI dropdown option "${text}"`,
      },
    );
  }

  async selectRadioButton(text: string) {
    const radioButton = PlatformDetector.isAndroid()
      ? Matchers.getElementByAndroidUIAutomator(
          `.resourceIdMatches(".*${SnapUIRendererSelectorIDs.radioButton}.*").childSelector(new UiSelector().text("${text}"))`,
        )
      : Matchers.getElementByNativeXPath(
          `//*[@name="${SnapUIRendererSelectorIDs.radioButton}" and (@label="${text}" or contains(@label,"${text}") or @name="${text}")] | //*[@name="${SnapUIRendererSelectorIDs.radioButton}"]//*[@label="${text}" or @name="${text}" or @value="${text}"]`,
        );
    await Gestures.tap(radioButton, this.snapUiTapOptions());
  }

  async tapCheckbox() {
    await Gestures.tap(this.checkboxElement, this.snapUiTapOptions());
  }

  /** Android: swipe Snap UI scrollview so date/time rows enter the hierarchy. */
  async revealSnapUiDatePickers(): Promise<void> {
    if (!PlatformDetector.isAndroidAppium()) {
      return;
    }

    const scrollView = this.getSnapUiNativeElement(
      SnapUIRendererSelectorIDs.scrollView,
    );
    for (let i = 0; i < 2; i++) {
      await Gestures.swipe(scrollView, 'up', {
        speed: 'slow',
        percentage: 0.45,
        elemDescription: 'Snap UI scrollview — reveal date/time pickers',
      });
    }
  }

  private async openSnapUiPicker(
    touchable: Promise<AppiumElement>,
    elemDescription: string,
    scrollOptions: { startPositionX?: number; startPositionY?: number } = {},
  ): Promise<void> {
    await Gestures.scrollToElement(touchable, this.snapUIRendererScrollView, {
      elemDescription,
      ...scrollOptions,
    });
    await Gestures.waitAndTap(
      touchable,
      this.snapUiTapOptions({ checkStability: true, elemDescription }),
    );
    await Gestures.waitAndTap(this.dateTimePickerOkButton, {
      elemDescription: `${elemDescription} OK`,
    });
  }

  async selectDateInDateTimePicker() {
    await this.openSnapUiPicker(
      this.dateTimePickerTouchable,
      'date-time picker',
      {
        startPositionX: 0,
        startPositionY: 0,
      },
    );
    // Android date+time is two native steps.
    if (PlatformDetector.isAndroid()) {
      await Gestures.waitAndTap(this.dateTimePickerOkButton);
    }
  }

  async selectDateInDatePicker() {
    await this.revealSnapUiDatePickers();
    await this.openSnapUiPicker(this.datePickerTouchable, 'date picker');
  }

  async selectTimeInTimePicker() {
    await this.revealSnapUiDatePickers();
    await this.openSnapUiPicker(this.timePickerTouchable, 'time picker');
  }

  async expectSnapDialogLinkDisplayed(
    options: { timeout?: number } = { timeout: 30_000 },
  ): Promise<void> {
    await Assertions.expectTextDisplayed('Confirmation Dialog', options);

    if (PlatformDetector.isIOSAppium()) {
      // Detox / Android can target `snaps-ui-link-icon`. On iOS Appium, XCUITest
      // does not expose that testID for inline SnapUILink — it surfaces as Text —
      // so assert the visible link label instead (same coverage as before for Detox).
      await Assertions.expectTextDisplayed('link', options);
      return;
    }

    await Assertions.expectElementToBeVisible(
      Matchers.getElementByID('snaps-ui-link-icon'),
      options,
    );
  }

  async installSnap(
    buttonLocator: keyof typeof TestSnapViewSelectorWebIDS,
  ): Promise<void> {
    await this.tapButton(buttonLocator);

    // The next sheet appearing is the signal that this step finished. A second
    // 60s wait for the previous control to leave the accessibility tree is what
    // stretched Snap connect toward the suite timeout.
    const stepTimeout = PlatformDetector.isAndroidAppium() ? 60_000 : 15_000;
    const finalSheetTimeout = 10_000;

    await Gestures.waitAndTap(this.getConnectSnapButton, {
      elemDescription: 'Connect Snap button',
      timeout: stepTimeout,
    });
    await Gestures.waitAndTap(this.getApproveSnapPermissionsRequestButton, {
      elemDescription: 'Approve permission for Snap button',
      timeout: stepTimeout,
    });
    await Gestures.waitAndTap(this.getConnectSnapInstallOkButton, {
      elemDescription: 'OK button',
      timeout: stepTimeout,
    });
    await Utilities.waitForElementToDisappear(
      this.getConnectSnapInstallOkButton,
      finalSheetTimeout,
    );
  }

  async fillMessage(
    locator: keyof typeof TestSnapInputSelectorWebIDS,
    message: string,
  ) {
    const webId = TestSnapInputSelectorWebIDS[locator];
    await WebView.fillById(webId, message, TEST_SNAPS_WEBVIEW_OPTIONS);
  }

  async approveSignRequest() {
    await Gestures.tap(this.getApproveSignRequestButton);
  }

  /**
   * Blurs the focused field inside the test-snaps WebView so iOS does not keep the
   * keyboard input accessory (prev/next/done bar) over the native confirmation footer.
   */
  async blurActiveWebViewInput(): Promise<void> {
    await WebView.blurActiveElement(TEST_SNAPS_URL);
  }

  async approveNativeConfirmation() {
    // Network-added toasts can sit above the confirmation footer and steal hit tests.
    await Assertions.expectElementToNotBeVisible(
      ToastModal.designSystemContainer,
      {
        description: 'network toast dismissed before confirming snap signature',
        timeout: 15_000,
      },
    );
    await this.blurActiveWebViewInput();
    await Utilities.waitForElementToStopMoving(this.confirmSignatureButton, {
      stableCount: 2,
      timeout: 5_000,
    });
    await Gestures.tap(this.confirmSignatureButton, {
      elemDescription: 'confirm snap signature',
    });
  }

  async approveSolanaConfirmation() {
    await Assertions.expectElementToNotBeVisible(
      ToastModal.designSystemContainer,
      {
        description:
          'network toast dismissed before confirming Solana snap signature',
        timeout: 15_000,
      },
    );
    await this.blurActiveWebViewInput();
    // Multichain Solana signing can use SnapDialog/BottomSheetFooter instead of
    // confirmation `confirm-button`.
    await Gestures.waitAndTap(
      Matchers.getElementByID(
        SolanaTestDappSelectorsWebIDs.CONFIRM_SIGN_MESSAGE_BUTTON,
      ),
      { elemDescription: 'confirm Solana snap signature' },
    );
  }

  async waitForWebSocketUpdate(state: {
    open: boolean;
    origin: string | null;
    blockNumber: string | null;
  }): Promise<void> {
    await Utilities.waitUntil(
      async () => {
        try {
          await this.tapButton('getWebSocketState');
          await sleep(250);

          const text = await WebView.readTextById(
            TestSnapResultSelectorWebIDS.networkAccessResultSpan,
            TEST_SNAPS_WEBVIEW_OPTIONS,
          );

          const { open, origin, blockNumber } = JSON.parse(text);

          const blockNumberMatch =
            typeof state.blockNumber === 'string'
              ? typeof blockNumber === state.blockNumber
              : blockNumber === state.blockNumber;

          return (
            open === state.open && origin === state.origin && blockNumberMatch
          );
        } catch (error) {
          return false;
        }
      },
      { timeout: 30_000, interval: 1000 },
    );
  }
}

export default new TestSnaps();
