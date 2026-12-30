import ChromeCdpHelpers from '../../framework/ChromeCdpHelpers.js';
import {
  loginToAppPlaywright,
  dismissPushNotificationExistingUserSheet,
} from '../../flows/wallet.flow.js';
import { navigateToBrowserView } from '../../flows/browser.flow.js';
import BrowserView from './BrowserView.js';
import DappConnectionModal from '../MMConnect/DappConnectionModal.js';
import {
  Gestures,
  Matchers,
  PlatformDetector,
  Utilities,
  type AppiumElement,
} from '../../framework';
import { localDappBrowserUrl } from '../../framework/e2eWorkerPorts.ts';
import { SolanaTestDappSelectorsWebIDs } from '../../selectors/Browser/SolanaTestDapp.selectors.js';
import { dataTestIds } from '@metamask/test-dapp-solana';

export const SOLANA_DAPP_PORT = 8095;

/**
 * Browser URL for the Solana test dapp on this worker.
 * Resolves at call time so iOS N=2 workers hit the shifted host listen port
 * (worker 1 → devicePort + 100), matching {@link startLocalDappServerOnWorker}.
 */
function getSolanaTestDappBaseUrl(
  env: Record<string, string | undefined> = process.env,
): string {
  return localDappBrowserUrl(SOLANA_DAPP_PORT, env);
}

const DAPP_LOAD_TIMEOUT_MS = 30_000;
/**
 * First CDP probe before re-driving URL-bar navigation. Failure screenshots
 * for the Solana load timeout show the fixture health-check (or a prior BTC
 * tab) still loaded — a single URL-bar submit can miss under session reuse.
 */
const DAPP_LOAD_FIRST_PROBE_MS = 12_000;
const CONNECT_TIMEOUT_MS = 30_000;
/**
 * Refresh reconnect budget — align with Bitcoin open-modal (2×30s) so multiple
 * provider-ready remount iterations can fit after a light Connect re-drive.
 */
const RECONNECT_TIMEOUT_MS = 60_000;
/** Minimum gap between provider-ready remount escalations. */
const PROVIDER_REMOUNT_CADENCE_MS = 12_000;
/**
 * Soft floor so a late remount can still run one capped cycle when remaining
 * budget is positive but below a full cadence window (post-#42294 residual).
 */
const PROVIDER_REMOUNT_MIN_BUDGET_MS = 8_000;
const CLICK_TIMEOUT_MS = 15_000;
const POLL_MS = 300;

const { header, signMessage, sendSol } = dataTestIds.testPage;

function sel(testId: string): string {
  return `[data-testid="${testId}"]`;
}

const wait = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

class SolanaTestDApp {
  private async getConnectionStatus(): Promise<string | null> {
    return this.evaluate<string>(
      `document.querySelector(${JSON.stringify(
        sel(header.connectionStatus),
      )})?.textContent?.trim() || null`,
    ).catch(() => null);
  }

  /** Exact native text match via XPath (name/label/text/content-desc). */
  private getExactTextElement(text: string): Promise<AppiumElement> {
    const escaped = text.replace(/'/g, "\\'");
    if (PlatformDetector.isAndroid()) {
      return Matchers.getElementByNativeXPath(
        `//*[@name='${escaped}' or @label='${escaped}' or @text='${escaped}' or @content-desc='${escaped}']`,
      );
    }
    return Matchers.getElementByNativeXPath(
      `//*[@name='${escaped}' or @label='${escaped}' or @text='${escaped}']`,
    );
  }

  async setupAndNavigate(): Promise<void> {
    ChromeCdpHelpers.resetMetaMaskWebViewCache();
    await loginToAppPlaywright({ scenarioType: 'e2e' });
    await navigateToBrowserView();
    await dismissPushNotificationExistingUserSheet();
    // Android: close stale WebView tabs before the Solana URL (same opt-in as
    // TestSnaps). Then waitForDappLoaded may re-drive the URL bar once.
    await this.navigateToDappInBrowser({ closeAllTabsIfOpen: true });
    await this.waitForDappLoaded(DAPP_LOAD_TIMEOUT_MS, {
      allowUrlRenavigate: true,
    });
  }

  private async navigateToDappInBrowser(
    options: { closeAllTabsIfOpen?: boolean } = {},
  ): Promise<void> {
    if (!options.closeAllTabsIfOpen) {
      await BrowserView.tapUrlInputBox();
    }
    await BrowserView.navigateToURL(getSolanaTestDappBaseUrl(), {
      closeAllTabsIfOpen: options.closeAllTabsIfOpen,
    });
  }

  private async evaluate<T>(expression: string): Promise<T | null> {
    return ChromeCdpHelpers.evaluateInWebView<T>(
      getSolanaTestDappBaseUrl(),
      expression,
    );
  }

  /** True when the Solana dapp header connection status is readable via CDP. */
  private async isDappHeaderReadable(timeoutMs: number): Promise<boolean> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const text = await this.getConnectionStatus();
      if (text) return true;
      await wait(Math.min(POLL_MS, Math.max(0, deadline - Date.now())));
    }
    return false;
  }

  /**
   * Waits until the dapp header has rendered (connection status is readable).
   * When `allowUrlRenavigate` is set (setup path only), re-drives URL-bar
   * navigation once after the first probe misses — reload/reconnect callers
   * keep a pure CDP wait so short budgets are not spent on a second navigate.
   */
  private async waitForDappLoaded(
    timeoutMs = DAPP_LOAD_TIMEOUT_MS,
    options: { allowUrlRenavigate?: boolean } = {},
  ): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    const firstProbeMs = Math.min(DAPP_LOAD_FIRST_PROBE_MS, timeoutMs);
    if (await this.isDappHeaderReadable(firstProbeMs)) {
      return;
    }

    if (options.allowUrlRenavigate) {
      ChromeCdpHelpers.resetMetaMaskWebViewCache();
      await this.navigateToDappInBrowser({ closeAllTabsIfOpen: false });
    }

    const remaining = Math.max(0, deadline - Date.now());
    if (remaining > 0 && (await this.isDappHeaderReadable(remaining))) {
      return;
    }

    throw new Error(
      `Timed out waiting for Solana test dapp to load within ${timeoutMs}ms`,
    );
  }

  private async waitForElement(
    cssSelector: string,
    timeoutMs = 10_000,
  ): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const exists = await this.evaluate<boolean>(
        `Boolean(document.querySelector(${JSON.stringify(cssSelector)}))`,
      );
      if (exists) return;
      await wait(POLL_MS);
    }
    throw new Error(`Timed out waiting for "${cssSelector}" to appear`);
  }

  private async click(
    cssSelector: string,
    timeoutMs = CLICK_TIMEOUT_MS,
  ): Promise<void> {
    await this.waitForElement(cssSelector, timeoutMs);
    const clicked = await this.evaluate<boolean>(
      `(() => {
        const el = document.querySelector(${JSON.stringify(cssSelector)});
        if (!el) return false;
        el.click();
        return true;
      })()`,
    );
    if (!clicked) {
      throw new Error(`Element not found in WebView: ${cssSelector}`);
    }
  }

  private async pollForText(
    cssSelector: string,
    expected: string,
    timeoutMs = 10_000,
  ): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    let actual: string | null = null;
    while (Date.now() < deadline) {
      actual = await this.evaluate<string>(
        `document.querySelector(${JSON.stringify(cssSelector)})?.textContent?.trim() || null`,
      ).catch(() => null);
      if (actual === expected) return;
      await wait(POLL_MS);
    }
    throw new Error(`Timed out: expected "${expected}", got "${actual}"`);
  }

  // Connect button has structure <div data-testid="..."><div><button/></div></div>
  async clickConnectButton(): Promise<void> {
    await this.click(`${sel(header.connect)} button`);
  }

  // MetaMask wallet option is inside the Solana wallet adapter modal (CSS class)
  async selectMetaMaskWallet(): Promise<void> {
    await this.waitForElement(SolanaTestDappSelectorsWebIDs.WALLET_BUTTON);
    await this.click(SolanaTestDappSelectorsWebIDs.WALLET_BUTTON);
  }

  /**
   * Detect whether MetaMask's Solana wallet-standard provider has registered
   * in the page. Wallets answer `wallet-standard:app-ready` synchronously by
   * calling `event.detail.register(wallet)`, so the event must carry that API
   * (same shape as BitcoinTestDapp — a plain Event never sees wallets).
   */
  private async isSolanaWalletRegistered(): Promise<boolean> {
    const count = await this.evaluate<number>(
      `(() => {
        let n = 0;
        const register = (...wallets) => {
          for (const wallet of wallets) {
            const chains = Array.isArray(wallet?.chains) ? wallet.chains : [];
            if (chains.some((chain) => String(chain).startsWith('solana:'))) {
              n += 1;
            }
          }
          return () => {};
        };
        try {
          window.dispatchEvent(
            new CustomEvent('wallet-standard:app-ready', { detail: { register } }),
          );
        } catch (_) {}
        return n;
      })()`,
    ).catch(() => null);
    return (count ?? 0) > 0;
  }

  /**
   * Poll until the Solana wallet-standard provider registers, or the timeout
   * elapses. Returns whether registration was observed (does not throw — the
   * Connect recovery loop still retries after reload).
   */
  private async waitForSolanaWalletRegistered(
    timeoutMs = 10_000,
  ): Promise<boolean> {
    if (timeoutMs <= 0) {
      return false;
    }

    const deadline = Date.now() + timeoutMs;
    let registered = false;
    while (Date.now() < deadline) {
      registered = await this.isSolanaWalletRegistered();
      if (registered) return true;
      await wait(Math.min(POLL_MS, Math.max(0, deadline - Date.now())));
    }
    return registered;
  }

  /**
   * Reload the Solana test dapp and wait for the header. Does not require
   * Connected — used between connect recovery attempts.
   */
  private async reloadDapp(): Promise<void> {
    await this.evaluate('(() => { location.reload(); return true; })()');
    ChromeCdpHelpers.resetMetaMaskWebViewCache();
    await this.waitForDappLoaded();
  }

  /**
   * Single connect attempt: open wallet adapter, pick MetaMask, approve the
   * native permission sheet.
   */
  private async attemptConnect(): Promise<void> {
    await this.clickConnectButton();
    await this.selectMetaMaskWallet();
    await DappConnectionModal.tapConnectButton({ timeout: 15_000 });
  }

  /**
   * Poll for Connected without throwing — used by the connect recovery loop.
   */
  private async isConnectionStatus(
    expected: string,
    timeoutMs: number,
  ): Promise<boolean> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const actual = await this.getConnectionStatus();
      if (actual === expected) {
        return true;
      }
      await wait(POLL_MS);
    }
    return false;
  }

  /** Clicks a dapp element. Returns false when the element is not in the page. */
  private async clickInPage(cssSelector: string): Promise<boolean> {
    const clicked = await this.evaluate<boolean>(
      `(() => {
        const el = document.querySelector(${JSON.stringify(cssSelector)});
        if (!(el instanceof HTMLElement)) return false;
        el.click();
        return true;
      })()`,
    ).catch(() => false);
    return clicked === true;
  }

  /**
   * After reload, auto-reconnect may leave the dapp on "Not connected" without
   * opening the native MetaMask sheet. Poll for Connected, approve the native
   * sheet when it is visible, and otherwise re-drive Connect from the dapp —
   * same recovery shape as BitcoinTestDapp.waitForReconnect (L32).
   *
   * Ownership split (complete-fix gap from #42294):
   * - {@link attemptDappReconnectBestEffort} is a light Connect re-drive only
   * (short register + Connect + wallet wait). Empty/timeout returns immediately
   * so nested register+reload cannot burn the outer deadline.
   * - {@link reconnectWithProviderReadyRemount} owns recovery: loop register →
   * remount → Connect → wallet → native approve (Bitcoin openWalletSelectionModal
   * shape).
   *
   * Native-sheet probes are throttled by advancing `lastNativeConnectAttemptAt`
   * every cadence tick even when the sheet is absent — otherwise a 500ms
   * visibility miss runs on every poll and starves dapp Connect recovery.
   *
   * Remount cadence uses `lastProviderRemountAt`; the remaining-budget gate is a
   * soft floor (`PROVIDER_REMOUNT_MIN_BUDGET_MS`) so a late remount can still run
   * one capped cycle instead of requiring a full cadence window left.
   */
  private async waitForReconnect(
    timeoutMs = RECONNECT_TIMEOUT_MS,
  ): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    let lastNativeConnectAttemptAt = 0;
    let lastDappConnectAttemptAt = 0;
    let lastProviderRemountAt = 0;
    let actual: string | null = null;

    while (Date.now() < deadline) {
      actual = await this.getConnectionStatus();
      if (actual === 'Connected') return;

      // Auto-reconnect may re-open the MetaMask connect sheet after wallets register.
      if (Date.now() - lastNativeConnectAttemptAt >= 3_000) {
        lastNativeConnectAttemptAt = Date.now();
        const lookBudget = Math.min(500, deadline - Date.now());
        if (lookBudget > 0) {
          const connectVisible = await Utilities.isElementVisible(
            DappConnectionModal.connectButton,
            lookBudget,
          );
          const tapBudget = Math.min(5_000, deadline - Date.now());
          if (connectVisible && tapBudget > 0) {
            await this.tapNativeConnectBestEffort(tapBudget);
            continue;
          }
        }
      }

      // Native sheet never appeared — light Connect re-drive from the dapp.
      if (
        actual === 'Not connected' &&
        Date.now() - lastDappConnectAttemptAt >= 4_000 &&
        deadline - Date.now() > 0
      ) {
        lastDappConnectAttemptAt = Date.now();
        await this.attemptDappReconnectBestEffort(deadline);
        actual = await this.getConnectionStatus();
        if (actual === 'Connected') return;
      }

      // Light reconnect still stalled, or Connect is stuck on "Connecting..." —
      // provider-ready remount loop owns recovery (register → remount → Connect).
      const stuckConnecting = await this.isConnectButtonConnecting();
      if (
        (actual === 'Not connected' || stuckConnecting) &&
        Date.now() - lastProviderRemountAt >= PROVIDER_REMOUNT_CADENCE_MS &&
        deadline - Date.now() > PROVIDER_REMOUNT_MIN_BUDGET_MS
      ) {
        lastProviderRemountAt = Date.now();
        await this.reconnectWithProviderReadyRemount(deadline);
        actual = await this.getConnectionStatus();
        if (actual === 'Connected') return;
      }

      await wait(Math.min(POLL_MS, Math.max(0, deadline - Date.now())));
    }

    if (actual === 'Connected') {
      return;
    }

    throw new Error(
      `Timed out waiting for Solana reconnect: expected "Connected", got "${actual}"`,
    );
  }

  /**
   * True when the wallet-adapter Connect control is stuck in a Connecting
   * state (re-click alone cannot recover — remount is required).
   */
  private async isConnectButtonConnecting(): Promise<boolean> {
    const text = await this.evaluate<string>(
      `document.querySelector(${JSON.stringify(
        `${sel(header.connect)} button`,
      )})?.textContent?.trim() || null`,
    ).catch(() => null);
    return Boolean(text && /connecting/i.test(text));
  }

  /**
   * Provider-ready remount loop after light reconnect stalls — mirrors Bitcoin
   * `openWalletSelectionModal`: while budget remains, wait for wallet-standard
   * registration, remount, Connect, wait for wallet option; on wallet click +
   * native approve and return; otherwise close and continue.
   *
   * Each iteration caps waits so multiple remounts fit in the outer deadline.
   * Solana path has no standard button — Connect → wallet option → native approve.
   */
  private async reconnectWithProviderReadyRemount(
    deadline: number,
  ): Promise<void> {
    const remaining = () => Math.max(0, deadline - Date.now());
    const connectSelector = `${sel(header.connect)} button`;
    const walletOptionSelector = SolanaTestDappSelectorsWebIDs.WALLET_BUTTON;
    let attempts = 0;

    while (remaining() > 0) {
      if (attempts > 0) {
        await this.closeWalletSelectionModalBestEffort();
      }
      attempts += 1;

      // Provider must be present before remount so the adapter mount sees
      // MetaMask instead of wallets=[] (same race as Bitcoin L32).
      await this.waitForSolanaWalletRegistered(Math.min(8_000, remaining()));
      if (remaining() <= 0) {
        return;
      }

      const reloaded = await this.reloadDappWithin(
        Math.min(10_000, remaining()),
      );
      if (remaining() <= 0) {
        return;
      }
      if (!reloaded) {
        continue;
      }

      if (!(await this.clickInPage(connectSelector))) {
        continue;
      }

      const walletOutcome = await this.waitForWalletOptionOrEmpty(
        Math.max(POLL_MS, Math.min(6_000, remaining())),
      );
      if (walletOutcome !== 'wallet') {
        continue;
      }

      if (!(await this.clickInPage(walletOptionSelector))) {
        await this.closeWalletSelectionModalBestEffort();
        continue;
      }

      const nativeBudget = Math.min(5_000, remaining());
      if (nativeBudget <= 0) {
        return;
      }
      const nativeConnectVisible = await Utilities.isElementVisible(
        DappConnectionModal.connectButton,
        nativeBudget,
      );
      const tapBudget = Math.min(5_000, remaining());
      if (nativeConnectVisible && tapBudget > 0) {
        await this.tapNativeConnectBestEffort(tapBudget);
      }
      return;
    }
  }

  /**
   * Light Connect re-drive after refresh. Returns without throwing so
   * {@link waitForReconnect} can keep polling. Each wait uses only the time
   * left until `deadline`.
   *
   * Solana wallet-adapter path: short register wait → Connect → wallet option →
   * native approve. On empty modal OR missing modal (timeout), close best-effort
   * and return — do **not** nest register+reload+reclick here; that burned
   * ~39–44s of the outer budget post-#42294 and starved
   * {@link reconnectWithProviderReadyRemount}. Outer remount owns recovery.
   */
  private async attemptDappReconnectBestEffort(
    deadline: number,
  ): Promise<void> {
    const remaining = () => Math.max(0, deadline - Date.now());
    const connectSelector = `${sel(header.connect)} button`;
    const walletOptionSelector = SolanaTestDappSelectorsWebIDs.WALLET_BUTTON;

    // Prefer a short provider registration wait before Connect so the adapter
    // is less likely to open with wallets=[] (same shape as Bitcoin L32).
    await this.waitForSolanaWalletRegistered(Math.min(5_000, remaining()));
    if (remaining() <= 0 || !(await this.clickInPage(connectSelector))) {
      return;
    }

    const walletOutcome = await this.waitForWalletOptionOrEmpty(
      Math.min(6_000, remaining()),
    );

    // Empty or missing modal — hand off to outer remount; do not nest reload.
    if (walletOutcome === 'empty' || walletOutcome === 'timeout') {
      await this.closeWalletSelectionModalBestEffort();
      return;
    }

    if (walletOutcome !== 'wallet') {
      await this.closeWalletSelectionModalBestEffort();
      return;
    }
    if (!(await this.clickInPage(walletOptionSelector))) {
      await this.closeWalletSelectionModalBestEffort();
      return;
    }

    const nativeBudget = Math.min(5_000, remaining());
    if (nativeBudget <= 0) {
      return;
    }
    const nativeConnectVisible = await Utilities.isElementVisible(
      DappConnectionModal.connectButton,
      nativeBudget,
    );
    const tapBudget = Math.min(5_000, remaining());
    if (nativeConnectVisible && tapBudget > 0) {
      await this.tapNativeConnectBestEffort(tapBudget);
    }
  }

  private async tapNativeConnectBestEffort(
    timeoutMs: number,
  ): Promise<boolean> {
    return DappConnectionModal.tapConnectButton({ timeout: timeoutMs }).then(
      () => true,
      () => false,
    );
  }

  private async reloadDappWithin(timeoutMs: number): Promise<boolean> {
    if (timeoutMs <= 0) return false;
    const reloaded = await this.evaluate(
      '(() => { location.reload(); return true; })()',
    ).then(
      (result) => result === true,
      () => false,
    );
    if (!reloaded) return false;
    ChromeCdpHelpers.resetMetaMaskWebViewCache();
    return this.waitForDappLoaded(timeoutMs).then(
      () => true,
      () => false,
    );
  }

  private async waitForWalletOptionOrEmpty(
    timeoutMs: number,
  ): Promise<'wallet' | 'empty' | 'timeout'> {
    if (timeoutMs <= 0) return 'timeout';
    const deadline = Date.now() + timeoutMs;
    const outcome: 'wallet' | 'empty' | 'timeout' = 'timeout';
    while (Date.now() < deadline) {
      const state = await this.evaluate<'wallet' | 'empty' | null>(
        `(() => {
          if (document.querySelector(${JSON.stringify(
            SolanaTestDappSelectorsWebIDs.WALLET_BUTTON,
          )})) return 'wallet';
          if (
            document.body?.innerText?.includes(
              "You'll need a wallet on Solana to continue",
            )
          ) {
            return 'empty';
          }
          return null;
        })()`,
      ).catch(() => null);
      if (state === 'wallet' || state === 'empty') return state;
      await wait(Math.min(POLL_MS, Math.max(0, deadline - Date.now())));
    }
    await this.closeWalletSelectionModalBestEffort();
    return outcome;
  }

  private async closeWalletSelectionModalBestEffort(): Promise<void> {
    await this.evaluate(
      `(() => {
        const closeButton =
          document.querySelector('button.wallet-adapter-modal-button-close') ||
          document.querySelector('[aria-label="Close"]');
        if (closeButton instanceof HTMLElement) {
          closeButton.click();
          return true;
        }
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
        return false;
      })()`,
    ).catch(() => null);
  }

  /**
   * Polls until `cssSelector` is in the page, or `timeoutMs` elapses.
   * Resolves false on timeout instead of throwing, so reconnect can keep polling.
   */
  private async waitForElementWithin(
    cssSelector: string,
    timeoutMs: number,
  ): Promise<boolean> {
    if (timeoutMs <= 0) {
      return false;
    }
    const deadline = Date.now() + timeoutMs;
    let found = false;
    while (Date.now() < deadline) {
      found = Boolean(
        await this.evaluate<boolean>(
          `Boolean(document.querySelector(${JSON.stringify(cssSelector)}))`,
        ).catch(() => false),
      );
      if (found) return true;
      await wait(Math.min(POLL_MS, Math.max(0, deadline - Date.now())));
    }
    return found;
  }

  /**
   * Connect to MetaMask via the Solana wallet adapter.
   *
   * On iOS CI the wallet-standard provider can register after the adapter
   * modal is opened (or the first approve can leave status stuck on
   * "Not connected"). Wait for provider registration, then retry with a dapp
   * reload when Connected is not observed — same recovery shape as BitcoinTestDapp.
   */
  async connect(): Promise<void> {
    const maxAttempts = 3;
    let lastStatus: string | null = null;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      if (attempt > 1) {
        await this.reloadDapp();
        // A slow first-attempt approve or reload auto-reconnect may have
        // already succeeded — exit early before re-opening the adapter.
        if (await this.isConnectionStatus('Connected', 2_000)) {
          return;
        }
      }

      await this.waitForSolanaWalletRegistered(attempt === 1 ? 15_000 : 8_000);
      await this.attemptConnect();

      const waitMs = attempt === maxAttempts ? CONNECT_TIMEOUT_MS : 15_000;
      if (await this.isConnectionStatus('Connected', waitMs)) {
        return;
      }

      lastStatus = await this.getConnectionStatus();
    }

    throw new Error(
      `Timed out: expected "Connected", got "${lastStatus}" after ${maxAttempts} provider-ready connect attempt(s)`,
    );
  }

  async disconnect(): Promise<void> {
    // Disconnect button has structure <div data-testid="..."><button/></div>
    await this.click(`${sel(header.disconnect)} button`);
  }

  async tapCancel(): Promise<void> {
    await Gestures.waitAndTap(this.getExactTextElement('Cancel'), {
      checkForDisplayed: true,
      timeout: 10_000,
      elemDescription: 'SolanaTestDApp Cancel',
    });
  }

  async tapCancelTransaction(): Promise<void> {
    // isDisplayed() returns false for snap footer buttons — bypass display check.
    await Gestures.waitAndTap(
      Matchers.getElementByID(
        SolanaTestDappSelectorsWebIDs.CANCEL_TRANSACTION_BUTTON,
      ),
      {
        checkForDisplayed: false,
        timeout: 30_000,
        elemDescription: 'SolanaTestDApp cancel transaction',
      },
    );
  }

  async connectWithAllAccounts(): Promise<void> {
    await this.waitForSolanaWalletRegistered(15_000);
    await this.clickConnectButton();
    await this.selectMetaMaskWallet();
    // DappConnectionModal.editAccountsButton handles platform differences:
    // Android uses content-desc="Edit accounts" XPath; iOS uses resource ID.
    await Gestures.waitAndTap(DappConnectionModal.editAccountsButton, {
      timeout: 10_000,
      elemDescription: 'SolanaTestDApp edit accounts',
    });
    // Both "Select all" and "multiconnect-connect-button" are found by UiSelector but
    // isDisplayed() returns false for them — bypass with checkForDisplayed: false.
    await Gestures.waitAndTap(this.getExactTextElement('Select all'), {
      checkForDisplayed: false,
      timeout: 10_000,
      elemDescription: 'SolanaTestDApp Select all',
    });
    await Gestures.waitAndTap(
      Matchers.getElementByID('multiconnect-connect-button'),
      {
        checkForDisplayed: false,
        timeout: 10_000,
        elemDescription: 'SolanaTestDApp multiconnect connect',
      },
    );
    await DappConnectionModal.tapConnectButton({ timeout: 15_000 });
    await this.verifyConnectionStatus('Connected', CONNECT_TIMEOUT_MS);
  }

  async signMessage(): Promise<void> {
    await this.click(`button${sel(signMessage.signMessage)}`);
  }

  async confirmSignMessage(): Promise<void> {
    await Gestures.waitAndTap(this.getExactTextElement('Confirm'), {
      checkForDisplayed: false,
      timeout: 30_000,
      elemDescription: 'SolanaTestDApp Confirm',
    });
  }

  async getSignedMessage(timeoutMs = 30_000): Promise<string> {
    const deadline = Date.now() + timeoutMs;
    let text: string | null = null;
    const cssSel = `pre${sel(signMessage.signedMessage)}`;
    while (Date.now() < deadline) {
      text = await this.evaluate<string>(
        `document.querySelector(${JSON.stringify(cssSel)})?.textContent?.trim() || null`,
      ).catch(() => null);
      if (text) return text;
      await wait(POLL_MS);
    }
    throw new Error(`Timed out waiting for signed message`);
  }

  async signTransaction(): Promise<void> {
    await this.click(`button${sel(sendSol.signTransaction)}`);
  }

  async verifyConnectionStatus(
    expected: string,
    timeoutMs = 10_000,
  ): Promise<void> {
    await this.pollForText(sel(header.connectionStatus), expected, timeoutMs);
  }

  async verifyAccount(expected: string, timeoutMs = 10_000): Promise<void> {
    // Account element contains an <a> tag with the address text
    await this.pollForText(`${sel(header.account)} a`, expected, timeoutMs);
  }

  async reload(): Promise<void> {
    await this.reloadDapp();
    await this.waitForReconnect();
  }
}

export default new SolanaTestDApp();
