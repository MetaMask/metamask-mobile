import {
  BrowserViewSelectorsIDs,
  BrowserViewSelectorsText,
  BrowserViewSelectorsXPaths,
} from '../../../app/components/Views/BrowserTab/BrowserView.testIds';
import { AccountOverviewSelectorsIDs } from '../../../app/components/UI/AccountRightButton/AccountOverview.testIds';
import { BrowserURLBarSelectorsIDs } from '../../../app/components/UI/BrowserUrlBar/BrowserURLBar.testIds';
import { PhishingModalSelectorsIDs } from '../../../app/components/UI/PhishingModal/PhishingModal.testIds';
import { AddBookmarkViewSelectorsIDs } from '../../../app/components/Views/AddBookmark/AddBookmarkView.testIds';
import { getDappUrl } from '../../framework/fixtures/FixtureUtils';
import type { AppiumElement } from '../../framework/AppiumElement';
import { DEFAULT_TAB_ID } from '../../framework/Constants';
import {
  Assertions,
  Gestures,
  Matchers,
  Utilities,
  sleep,
} from '../../framework';
import AppiumContextHelpers from '../../framework/AppiumContextHelpers';
import {
  executeMobileDeepLink,
  withImplicitWait,
} from '../../framework/AppiumUtilities';
import { PlatformDetector } from '../../framework/PlatformLocator';

/** Keep in sync with AppConstants.HOMEPAGE_URL — do not import app constants (pulls RN). */
const HOMEPAGE_URL =
  'https://portfolio.metamask.io/explore?MetaMaskEntry=mobile/';

interface TransactionParams {
  [key: string]: string | number | boolean;
}

class Browser {
  get reloadButton(): Promise<AppiumElement> {
    return Matchers.getElementByID(BrowserViewSelectorsIDs.RELOAD_BUTTON);
  }

  get bookmarkButton(): Promise<AppiumElement> {
    return Matchers.getElementByID(BrowserViewSelectorsIDs.BOOKMARK_BUTTON);
  }

  get newTabButton(): Promise<AppiumElement> {
    return Matchers.getElementByID(BrowserViewSelectorsIDs.NEW_TAB_BUTTON);
  }

  get closeBrowserButton(): Promise<AppiumElement> {
    return Matchers.getElementByID(
      BrowserViewSelectorsIDs.BROWSER_CLOSE_BUTTON,
    );
  }

  // Legacy getters for backward compatibility with existing tests
  get homeButton(): Promise<AppiumElement> {
    // Home button removed, but kept for backward compatibility
    // Tests using this should be updated
    return this.newTabButton;
  }

  get browserScreenID(): Promise<AppiumElement> {
    return Matchers.getElementByID(BrowserViewSelectorsIDs.BROWSER_SCREEN_ID);
  }

  get androidBrowserWebViewID(): Promise<AppiumElement> {
    return Matchers.getElementByID(BrowserViewSelectorsIDs.BROWSER_WEBVIEW_ID);
  }

  get addressBar(): Promise<AppiumElement> {
    return Matchers.getElementByID(BrowserViewSelectorsIDs.URL_INPUT);
  }

  get urlInputBoxID(): Promise<AppiumElement> {
    return Matchers.getElementByID(BrowserURLBarSelectorsIDs.URL_INPUT);
  }

  /**
   * Visible URL label when the bar is unfocused. Tapping it runs
   * `onPressUrlText` → `inputRef.focus()` so the TextInput appears.
   */
  get urlBarDisplayText(): Promise<AppiumElement> {
    return Matchers.getElementByID(BrowserURLBarSelectorsIDs.URL_DISPLAY_TEXT);
  }

  /**
   * Editable URL field after the bar is focused (Android needs the inner EditText).
   */
  get urlBarTextInput(): Promise<AppiumElement> {
    if (PlatformDetector.isAndroid()) {
      return Matchers.getElementByID(
        new RegExp(BrowserURLBarSelectorsIDs.URL_INPUT),
      );
    }
    return Matchers.getElementByID(BrowserURLBarSelectorsIDs.URL_INPUT);
  }

  get clearURLButton(): Promise<AppiumElement> {
    return Matchers.getElementByID(BrowserURLBarSelectorsIDs.URL_CLEAR_ICON);
  }

  get cancelUrlInputButton(): Promise<AppiumElement> {
    return Matchers.getElementByID(
      BrowserURLBarSelectorsIDs.CANCEL_BUTTON_ON_BROWSER_ID,
    );
  }

  get backToSafetyButton(): Promise<AppiumElement> {
    return Matchers.getElementByID(
      PhishingModalSelectorsIDs.BACK_TO_SAFETY_BUTTON,
    );
  }

  get returnHomeButton(): Promise<AppiumElement> {
    return Matchers.getElementByText(BrowserViewSelectorsText.RETURN_HOME);
  }

  get addFavouritesButton(): Promise<AppiumElement> {
    return Matchers.getElementByID(BrowserViewSelectorsIDs.ADD_NEW_TAB);
  }

  get homePageFavouritesTab(): Promise<AppiumElement> {
    return Matchers.getElementByXPath(
      BrowserViewSelectorsIDs.BROWSER_WEBVIEW_ID,
      BrowserViewSelectorsXPaths.FAVORITE_TAB,
      HOMEPAGE_URL,
    );
  }

  get testDappURLInFavouritesTab(): Promise<AppiumElement> {
    return PlatformDetector.isIOS()
      ? Matchers.getElementByXPath(
          BrowserViewSelectorsIDs.BROWSER_WEBVIEW_ID,
          BrowserViewSelectorsXPaths.TEST_DAPP_LINK,
          HOMEPAGE_URL,
        )
      : Matchers.getElementByXPath(
          BrowserViewSelectorsIDs.BROWSER_WEBVIEW_ID,
          BrowserViewSelectorsXPaths.TEST_DAPP_TEXT,
          HOMEPAGE_URL,
        );
  }

  get multiTabButton(): Promise<AppiumElement> {
    return Matchers.getElementByID(BrowserViewSelectorsIDs.ADD_NEW_TAB);
  }

  get DefaultAvatarImageForLocalHost(): Promise<AppiumElement> {
    return Matchers.getElementByLabel('L');
  }

  get networkAvatarOrAccountButton(): Promise<AppiumElement> {
    return Matchers.getElementByID(AccountOverviewSelectorsIDs.ACCOUNT_BUTTON);
  }

  get addBookmarkButton(): Promise<AppiumElement> {
    return PlatformDetector.isIOS()
      ? Matchers.getElementByID(AddBookmarkViewSelectorsIDs.CONFIRM_BUTTON)
      : Matchers.getElementByLabel(AddBookmarkViewSelectorsIDs.CONFIRM_BUTTON);
  }

  get tabsNumber(): Promise<AppiumElement> {
    return Matchers.getElementByID(BrowserViewSelectorsIDs.TABS_NUMBER);
  }

  get closeAllTabsButton(): Promise<AppiumElement> {
    return Matchers.getElementByID('tabs_close_all');
  }

  get noTabsMessage(): Promise<AppiumElement> {
    return Matchers.getElementByID(BrowserViewSelectorsIDs.NO_TABS_MESSAGE);
  }

  async getFavoritesURL(url: string): Promise<AppiumElement> {
    return Matchers.getElementByHref(
      BrowserViewSelectorsIDs.BROWSER_WEBVIEW_ID,
      url,
      HOMEPAGE_URL,
    );
  }

  async tapUrlInputBox(): Promise<void> {
    await this.focusUrlBarAppium();
  }

  /**
   * Prefer the URL bar when the scheme must be preserved or ENS resolution is
   * required.
   */
  private requiresUrlBarNavigation(url: string): boolean {
    return /^http:\/\//i.test(url) || !/^https?:\/\//i.test(url);
  }

  /**
   * Focus the URL editor so `browser-modal-url-input` becomes visible.
   * Taps the display Text (`browser-url-display-text`).
   */
  private async focusUrlBarAppium(): Promise<void> {
    if (await Utilities.isElementVisible(this.urlBarTextInput, 3_000)) {
      return;
    }

    await Gestures.waitAndTap(this.urlBarDisplayText, {
      elemDescription: 'URL bar display text (focus URL editor)',
    });
    await Assertions.expectElementToBeVisible(this.urlBarTextInput);
  }

  /**
   * Navigate via the browser URL bar (preserves `http://` scheme / ENS names).
   * Android: clear + fill + KEYCODE_ENTER via tapKeyboardReturnKey (matches prior
   * submitAndroidUrlBar). iOS: clear + fill + addValue('\n') on the focused
   * field — bulk fill is fast for long URLs; fill('\n') would wipe the URL and
   * tapKeyboardReturnKey('Go') is too slow on iOS CI.
   *
   * @param options.skipUrlEditorDismissal - When true, leave the editor alone
   * after submit. Phishing / redirect flows need this: Cancel can unmount under
   * the phishing modal and a forced dismiss burns ~10–15s of the suite budget.
   */
  private async navigateToUrlViaUrlBarAppium(
    url: string,
    options: { skipUrlEditorDismissal?: boolean } = {},
  ): Promise<void> {
    await this.focusUrlBarAppium();

    await Gestures.replaceText(this.urlBarTextInput, url, {
      elemDescription: 'Browser URL bar input',
    });

    if (PlatformDetector.isAndroid()) {
      await Gestures.tapKeyboardReturnKey('Go');
    } else {
      await Gestures.appendText(this.urlBarTextInput, '\n');
    }

    // Dismiss the editor so subsequent reads/taps see the page — unless the
    // caller opted out (e.g. phishing redirect where Cancel races the modal).
    if (!options.skipUrlEditorDismissal) {
      await this.dismissUrlEditorIfOpen();
    }
  }

  /**
   * Opens a URL via the in-app dapp:// deeplink handler (bypasses the URL bar).
   * Reliable on Appium where the URL TextInput is often not exposed.
   */
  private async navigateToUrlViaDeeplink(url: string): Promise<void> {
    const hostAndPath = url.replace(/^https?:\/\//, '');
    const deeplink = `dapp://${hostAndPath}`;

    await executeMobileDeepLink(deeplink);
    const settleMs = process.env.CI === 'true' ? 8_000 : 3_000;
    await sleep(settleMs);
  }

  private async typeUrlAppium(
    url: string,
    options: { skipUrlEditorDismissal?: boolean } = {},
  ): Promise<void> {
    if (this.requiresUrlBarNavigation(url)) {
      await this.navigateToUrlViaUrlBarAppium(url, options);
      return;
    }
    await this.navigateToUrlViaDeeplink(url);
  }

  async tapLocalHostDefaultAvatar(): Promise<void> {
    await Gestures.waitAndTap(this.DefaultAvatarImageForLocalHost, {
      elemDescription: 'Local host default avatar',
    });
  }

  async tapReloadButton(): Promise<void> {
    await Gestures.waitAndTap(this.reloadButton, {
      elemDescription: 'Reload button',
    });
  }

  async tapBookmarkButton(): Promise<void> {
    await Gestures.waitAndTap(this.bookmarkButton, {
      elemDescription: 'Bookmark button',
    });
  }

  async tapNewTabButtonBottomBar(): Promise<void> {
    await Gestures.waitAndTap(this.newTabButton, {
      elemDescription: 'New tab button in bottom bar',
    });
  }

  async tapCloseBrowserButton(): Promise<void> {
    // The close button (`browser-tab-close-button`) is conditionally rendered
    // and is removed from the tree while the URL bar is focused (i.e. the
    // URL editor / "Recents" autocomplete overlay is open). After flows that
    // dismiss a modal (e.g. transaction confirmation) the URL bar focus can
    // be restored under RN 0.81 / React 19, leaving the close button missing.
    // Defensively dismiss the URL editor if the Cancel button is visible.
    const MAX_ATTEMPTS = 3;
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      await this.dismissUrlEditorIfOpen();
      const isCloseVisible = await Utilities.isElementVisible(
        this.closeBrowserButton,
        3_000,
      );
      if (isCloseVisible) {
        await Gestures.waitAndTap(this.closeBrowserButton, {
          elemDescription: 'Close browser button',
        });
        return;
      }
      if (attempt < MAX_ATTEMPTS) {
        await sleep(1_000);
      }
    }

    await this.dismissUrlEditorIfOpen();

    await Gestures.waitAndTap(this.closeBrowserButton, {
      elemDescription: 'Close browser button',
    });
  }

  /**
   * Tap the URL bar "Cancel" button if the URL editor / autocomplete overlay
   * is currently open. Used defensively before tapping any of the top-bar
   * action buttons (network/account avatar, close button, etc.) which are
   * unmounted while the URL editor is focused.
   */
  async dismissUrlEditorIfOpen(): Promise<void> {
    // Phishing modal covers the URL editor; Cancel is gone and a waitAndTap
    // here only burns the suite budget. Leave dismissal to the phishing flow.
    if (await Utilities.isElementVisible(this.backToSafetyButton, 500)) {
      return;
    }

    if (!(await Utilities.isElementVisible(this.cancelUrlInputButton, 3_000))) {
      return;
    }

    try {
      await Gestures.waitAndTap(this.cancelUrlInputButton, {
        elemDescription: 'Cancel URL input (dismiss URL editor)',
      });
    } catch (error) {
      // Submitting the URL bar calls `dismissEditing()` in-app, so Cancel can
      // unmount between the visibility check above and the tap. The editor
      // being closed is the desired outcome either way — only rethrow if it
      // is still open.
      if (await Utilities.isElementVisible(this.cancelUrlInputButton, 3_000)) {
        throw error;
      }
    }
  }

  // Legacy methods for backward compatibility with existing tests
  async tapBottomSearchBar(): Promise<void> {
    // Search button removed from bottom bar
    // This is now handled by tapping the URL bar directly
    await this.tapUrlInputBox();
  }

  async tapOpenAllTabsButton({
    delay,
  }: {
    delay?: number;
  } = {}): Promise<void> {
    // Tabs button moved from bottom bar to URL bar
    const tabsButton = Matchers.getElementByID(
      BrowserViewSelectorsIDs.TABS_BUTTON,
    );
    await Gestures.waitAndTap(tabsButton, {
      elemDescription: 'Tabs button in URL bar',
      delay,
    });
  }

  async tapHomeButton(): Promise<void> {
    // Home button removed from bottom bar
    // No direct replacement - this is a no-op for backward compatibility
    // Tests should be updated to navigate differently
  }

  async tapSecondTabButton(): Promise<void> {
    // We start from the base tab id set by the fixtures and add 1 to get the second tab id
    const secondTabId = DEFAULT_TAB_ID + 1;
    // the interger value is the tabID.
    // This value comes from the `browser` object in fixture builder
    const secondTab = Matchers.getElementByID(`browser-tab-${secondTabId}`);
    await Gestures.waitAndTap(secondTab, {
      elemDescription: 'Second tab button',
    });
  }

  async tapFirstTabButton(): Promise<void> {
    // the interger value is the tabID.
    // This value comes from the `browser` object in fixture builder
    const secondTab = Matchers.getElementByID('browser-tab-1692550481062');
    await Gestures.waitAndTap(secondTab, {
      elemDescription: 'First tab button',
    });
  }

  async tapCloseTabsButton(): Promise<void> {
    await Gestures.waitAndTap(this.closeAllTabsButton, {
      elemDescription: 'Close all tabs button',
    });
  }

  /**
   * Opens the tabs overview (if needed) and selects the tab whose a11y label
   * matches `{host}, Switch tab` (TabThumbnail). Pass a URL or origin such as
   * `https://metamask.github.io`.
   */
  async selectTabByPartialUrl(url: string): Promise<void> {
    await this.dismissUrlEditorIfOpen();

    const tabsOverview = Matchers.getElementByID(
      BrowserViewSelectorsIDs.TABS_OPENED_TITLE,
    );
    const alreadyOnOverview = await Utilities.isElementVisible(
      tabsOverview,
      2_000,
    );
    if (!alreadyOnOverview) {
      await this.tapOpenAllTabsButton();
    }

    await Assertions.expectElementToBeVisible(tabsOverview, {
      timeout: 10_000,
      description: 'Tabs overview should be visible before selecting a tab',
    });

    const host = url.replace(/^https?:\/\//, '');
    await Gestures.waitAndTap(
      Matchers.getElementByLabel(`${host}, Switch tab`),
      {
        elemDescription: `Browser tab matching "${url}"`,
        timeout: 10_000,
      },
    );
  }

  /**
   * Closes every open in-app browser tab so WebView/Chromedriver only sees the
   * upcoming navigation target (CI emulators can accumulate stale tabs).
   * Always leaves the tabs overview so callers resume on single-tab browser UI.
   */
  async closeAllBrowserTabsIfOpen(): Promise<void> {
    await this.dismissUrlEditorIfOpen();
    await this.tapOpenAllTabsButton();
    const canCloseAll = await Utilities.isElementVisible(
      this.closeAllTabsButton,
      3_000,
    );
    if (canCloseAll) {
      await this.tapCloseTabsButton();
      if (await Utilities.isElementVisible(this.noTabsMessage, 3_000)) {
        await this.tapOpenNewTabButton();
      }
      return;
    }

    // Close-all was unavailable — select an existing tab to exit the overview.
    await this.tapFirstTabButton();
  }

  async tapCloseSecondTabButton(): Promise<void> {
    // We start from the base tab id set by the fixtures and add 1 to get the second tab id
    const secondTabId = DEFAULT_TAB_ID + 1;
    // the interger value is the tabID.
    // This value comes from the `browser` object in fixture builder
    const secondTab = Matchers.getElementByID(
      `tab-close-button-${secondTabId}`,
    );
    await Gestures.waitAndTap(secondTab, {
      elemDescription: 'Close second tab button',
    });
  }

  async tapOpenNewTabButton(): Promise<void> {
    await Gestures.waitAndTap(this.multiTabButton, {
      elemDescription: 'Open new tab button',
    });
  }

  async tapNetworkAvatarOrAccountButtonOnBrowser(): Promise<void> {
    await Gestures.waitAndTap(this.networkAvatarOrAccountButton, {
      elemDescription: 'Network avatar or account button',
    });
  }

  async tapAddToFavoritesButton(): Promise<void> {
    await Gestures.waitAndTap(this.addFavouritesButton, {
      elemDescription: 'Add to favorites button',
    });
  }

  async tapAddBookmarksButton(): Promise<void> {
    await Gestures.waitAndTap(this.addBookmarkButton, {
      elemDescription: 'Add bookmarks button',
    });
  }

  async tapBackToSafetyButton(): Promise<void> {
    await Gestures.waitAndTap(this.backToSafetyButton, {
      elemDescription: 'Back to safety button',
    });
    // Do not wait here for the button to stay gone. `goBackToSafety` hides the
    // modal after 500ms, and an iframe rescan can show it again about a second
    // later. iOS keeps the control displayed across that rescan, so a reverse
    // visibility wait fails the tap before the URL assertion can re-dismiss.
  }

  async tapReturnHomeButton(): Promise<void> {
    await Gestures.waitAndTap(this.returnHomeButton, {
      elemDescription: 'Return home button',
    });
  }

  async tapDappInFavorites(): Promise<void> {
    if (PlatformDetector.isIOS()) {
      await Gestures.tap(this.testDappURLInFavouritesTab, {
        elemDescription: 'Test dapp URL in favorites tab',
      });
    } else {
      await Gestures.tap(this.homePageFavouritesTab, {
        elemDescription: 'Home page favorites tab',
      });
      await Gestures.tap(this.testDappURLInFavouritesTab, {
        elemDescription: 'Test dapp URL in favorites tab',
      });
    }
  }

  async expectUrlNotEqualTo(text: string, description?: string): Promise<void> {
    // Unfocused URL bar hides TextInput (`browser-modal-url-input`); Appium must
    // read the visible display Text (`browser-url-display-text`). The `url-input`
    // wrapper View often returns empty getText(), which would falsely pass a
    // not-equal assertion. After a WebView load/tap the driver stays in WEBVIEW
    // context; getText() there hits LavaMoat scuttling (ShadowRoot).
    //
    // `goBackToSafety` hides the phishing modal about 500ms after tap. An iframe
    // rescan can cover the URL bar again about a second later. While the modal
    // is up, display text may be empty or may still show the blocked origin.
    // Read text when the node exists. A URL that no longer shows the blocked
    // origin passes. Otherwise, if Back to safety is visible, re-dismiss
    // (bounded) and re-read. Create each locator inside a 300ms
    // implicit wait so a missing Cancel does not burn the 3.5s session wait.
    await AppiumContextHelpers.switchToNativeContext();
    const assertionDescription =
      description ?? `URL input box text is not "${text}"`;
    // Same budget as AppiumAssertions poll probes.
    const probeImplicitWaitMs = 300;
    // Cap re-dismisses so a stuck phishing modal fails with a clear error.
    let phishingReDismisses = 0;
    const maxPhishingReDismisses = 2;

    await Utilities.executeWithRetry(
      async () => {
        const urlText = await withImplicitWait(
          probeImplicitWaitMs,
          async () => {
            const display = await this.urlBarDisplayText;
            if (!(await display.unwrap().isExisting())) {
              return '';
            }
            return (await display.textContent()).trim();
          },
        );

        // A safe URL satisfies this assertion. Do not re-dismiss after that,
        // or a leftover overlay can exhaust the re-tap cap and fail a pass.
        if (urlText && !urlText.includes(text)) {
          return;
        }

        // The URL is still empty or still shows the blocked origin. Re-tap
        // whenever Back to safety is visible, then re-read the URL.
        const phishingVisible = await withImplicitWait(
          probeImplicitWaitMs,
          async () => {
            const back = await this.backToSafetyButton;
            return (
              (await back.unwrap().isExisting()) && (await back.isVisible())
            );
          },
        );
        if (phishingVisible) {
          if (phishingReDismisses >= maxPhishingReDismisses) {
            throw new Error(
              'Phishing modal still visible after re-dismiss limit',
            );
          }
          phishingReDismisses += 1;
          await Gestures.waitAndTap(this.backToSafetyButton, {
            elemDescription: `Back to safety re-dismiss (${phishingReDismisses})`,
            timeout: 5_000,
          });
          throw new Error(
            `Phishing modal reappeared (re-dismiss ${phishingReDismisses})`,
          );
        }

        // Display text is opacity 0 while the editor is focused. Dismiss only
        // when Cancel is already up; a missing Cancel must not wait 3.5s.
        if (!urlText) {
          const editorOpen = await withImplicitWait(
            probeImplicitWaitMs,
            async () => {
              const cancel = await this.cancelUrlInputButton;
              return (
                (await cancel.unwrap().isExisting()) &&
                (await cancel.isVisible())
              );
            },
          );
          if (editorOpen) {
            await Gestures.waitAndTap(this.cancelUrlInputButton, {
              elemDescription: 'Cancel URL input (dismiss URL editor)',
              timeout: 2_000,
            });
          }
        }

        throw new Error(
          `URL bar still shows the blocked page (got "${urlText}")`,
        );
      },
      {
        // Product delay (500ms) + modal out + possible iframe re-warning cycle.
        timeout: 20_000,
        interval: 200,
        description: assertionDescription,
        elemDescription: 'browser URL bar',
      },
    );
  }

  /**
   * Assert the unfocused URL bar contains `text`.
   * Display text is origin + pathname + query, so callers typically pass an origin.
   */
  async expectUrlToContain(text: string, description?: string): Promise<void> {
    await AppiumContextHelpers.switchToNativeContext();
    // Display text is opacity:0 while the editor is focused; dismiss so we
    // read the committed URL, not leftover inputValue.
    if (await Utilities.isElementVisible(this.cancelUrlInputButton, 1000)) {
      await Gestures.waitAndTap(this.cancelUrlInputButton, {
        elemDescription: 'Cancel URL input (dismiss URL editor)',
      });
    }
    await Assertions.expectElementToContainText(this.urlBarDisplayText, text, {
      description: description ?? `URL bar contains "${text}"`,
      timeout: 30_000,
    });
  }

  async navigateToURL(
    url: string,
    options: {
      skipUrlEditorDismissal?: boolean;
      closeAllTabsIfOpen?: boolean;
    } = {},
  ): Promise<void> {
    // Android Appium accumulates stale WebView tabs that confuse Chromedriver /
    // native resource-id lookups. Opt in from callers (e.g. Test Snaps).
    if (options.closeAllTabsIfOpen && PlatformDetector.isAndroidAppium()) {
      await this.closeAllBrowserTabsIfOpen();
    }

    // Pass skip through `typeUrlAppium` so the http:// URL-bar path honors it.
    // Previously only the post-`typeUrlAppium` dismiss below was gated, while
    // `navigateToUrlViaUrlBarAppium` always called `dismissUrlEditorIfOpen`
    // (phishing redirect races Cancel under the modal and burns suite budget).
    await this.typeUrlAppium(url, {
      skipUrlEditorDismissal: options.skipUrlEditorDismissal,
    });

    // After URL-bar navigation, `onSubmitEditing` may leave the URL editor
    // focused so top-bar actions stay hidden. Deeplink navigation does not
    // dismiss. Callers can opt out via `skipUrlEditorDismissal: true` when
    // dismissal would race with concurrent app work.
    if (!options.skipUrlEditorDismissal) {
      if (await Utilities.isElementVisible(this.cancelUrlInputButton, 1000)) {
        await Gestures.waitAndTap(this.cancelUrlInputButton, {
          elemDescription: 'Cancel URL input (dismiss URL editor)',
        });
      }
    }
  }

  /**
   * @deprecated - please migrate to the new  Framework
   * @returns {Promise<void>}
   */
  async waitForBrowserPageToLoad(): Promise<void> {
    await Assertions.expectElementToBeVisible(this.browserScreenID, {
      elemDescription: 'Browser screen',
    });
  }

  async navigateToTestDApp(): Promise<void> {
    await this.tapUrlInputBox();
    // Keep URL-bar dismissal: `skipUrlEditorDismissal` now also skips the
    // post-submit dismiss in `navigateToUrlViaUrlBarAppium`, which would leave
    // the editor open and hide `navbar-account-button`.
    await this.navigateToURL(getDappUrl(0));
  }

  async navigateToSecondTestDApp(): Promise<void> {
    await this.tapUrlInputBox();
    await this.navigateToURL(getDappUrl(1));
  }

  async navigateToTestDAppTransaction({
    transactionParams,
  }: {
    transactionParams: TransactionParams;
  }): Promise<void> {
    // Intentionally open the test dapp first to avoid flakiness
    await this.navigateToTestDApp();
    await this.tapUrlInputBox();
    const encodedParams = encodeURIComponent(JSON.stringify(transactionParams));
    await this.navigateToURL(
      `${getDappUrl(0)}/request?method=eth_sendTransaction&params=${encodedParams}`,
    );
  }

  async reloadTab() {
    await this.tapUrlInputBox();
    // Re-submit the already-focused URL (do not clear/retype).
    await Gestures.tapKeyboardReturnKey('Go');
  }
}

export default new Browser();
