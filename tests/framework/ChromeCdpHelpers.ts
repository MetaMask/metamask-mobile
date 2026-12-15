// eslint-disable-next-line import-x/no-nodejs-modules
import { execFileSync } from 'child_process';
import { WebSocket as WsClient } from 'ws';
import type { Context } from '@wdio/protocols';
import type { AndroidDetailedContext } from 'webdriverio';
import { APP_PACKAGE_IDS } from './Constants.ts';
import { getDriver, executeMobileDeepLink } from './AppiumUtilities';
import { PlatformDetector } from './PlatformLocator';
import AppiumContextHelpers from './AppiumContextHelpers';
import { tapWebIdFallingBackToDomClick } from './IosWebViewTap.ts';
import { createAppiumLogger } from './appiumLogger.ts';
import {
  adbDeviceArgs,
  chromeCdpForwardPort,
  metamaskWebViewCdpForwardPort,
} from './e2eWorkerPorts.ts';

const logger = createAppiumLogger('ChromeCdpHelpers');
const CDP_READY_TIMEOUT_MS = 20_000;
const DAPP_PAGE_TIMEOUT_MS = 30_000;
/** SDK opens metamask:// only after transport `session_request` (can take several seconds). */
const DEEPLINK_CAPTURE_TIMEOUT_MS = 30_000;
/** Wait this long after a stringify guess before accepting it over a late real URL. */
const RECONSTRUCTED_DEEPLINK_GRACE_MS = 3_000;
const POLL_MS = 500;

interface ChromeContextInfo {
  webSocketDebuggerUrl?: string;
}

interface AndroidContextWithInfo extends AndroidDetailedContext {
  info?: ChromeContextInfo;
}

interface CdpTarget {
  id?: string;
  type?: string;
  url?: string;
  title?: string;
  webSocketDebuggerUrl?: string;
}

interface RawAppiumContext {
  webviewName?: string;
  webview?: string;
  info?: ChromeContextInfo;
}

interface CdpEvaluateResult {
  result?: { value?: unknown; type?: string };
  exceptionDetails?: { text?: string; exception?: { description?: string } };
}

type CdpEventHandler = (params: Record<string, unknown>) => void;

class CdpSession {
  private readonly ws: WsClient;
  private nextId = 1;
  private readonly pending = new Map<
    number,
    { resolve: (value: unknown) => void; reject: (error: Error) => void }
  >();
  private readonly eventHandlers = new Map<string, Set<CdpEventHandler>>();

  private constructor(ws: WsClient) {
    this.ws = ws;
    this.ws.on('message', (data) => {
      try {
        const msg = JSON.parse(String(data)) as {
          id?: number;
          method?: string;
          params?: Record<string, unknown>;
          result?: unknown;
          error?: { message?: string };
        };
        if (msg.method) {
          const handlers = this.eventHandlers.get(msg.method);
          if (handlers) {
            for (const handler of handlers) {
              handler(msg.params ?? {});
            }
          }
          return;
        }
        if (msg.id == null) return;
        const waiter = this.pending.get(msg.id);
        if (!waiter) return;
        this.pending.delete(msg.id);
        if (msg.error) {
          waiter.reject(new Error(msg.error.message ?? 'CDP error'));
        } else {
          waiter.resolve(msg.result);
        }
      } catch {
        // Ignore malformed CDP frames
      }
    });
  }

  static connect(wsUrl: string): Promise<CdpSession> {
    return new Promise((resolve, reject) => {
      const ws = new WsClient(wsUrl);
      const session = new CdpSession(ws);
      ws.once('open', () => resolve(session));
      ws.once('error', (err) => reject(err));
    });
  }

  on(method: string, handler: CdpEventHandler): void {
    let handlers = this.eventHandlers.get(method);
    if (!handlers) {
      handlers = new Set();
      this.eventHandlers.set(method, handlers);
    }
    handlers.add(handler);
  }

  async send(
    method: string,
    params: Record<string, unknown> = {},
  ): Promise<unknown> {
    const id = this.nextId++;
    return new Promise<unknown>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP ${method} timed out for id=${id}`));
      }, 15_000);
      this.pending.set(id, {
        resolve: (value) => {
          clearTimeout(timer);
          resolve(value);
        },
        reject: (error) => {
          clearTimeout(timer);
          reject(error);
        },
      });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async evaluate<T>(
    expression: string,
    options: { userGesture?: boolean } = {},
  ): Promise<T> {
    const result = (await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
      userGesture: options.userGesture ?? false,
    })) as CdpEvaluateResult;

    if (result.exceptionDetails) {
      const detail =
        result.exceptionDetails.exception?.description ??
        result.exceptionDetails.text ??
        'Runtime.evaluate failed';
      throw new Error(detail);
    }

    return result.result?.value as T;
  }

  /**
   * Like {@link evaluate}, but a destroyed execution context, CDP error, or
   * timeout resolves to `null` so a reload poll can continue until its deadline.
   */
  async evaluateOptional<T>(expression: string): Promise<T | null> {
    if (this.ws.readyState !== WsClient.OPEN) {
      return null;
    }

    const id = this.nextId++;
    return new Promise<T | null>((resolve) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        resolve(null);
      }, 15_000);
      this.pending.set(id, {
        resolve: (value) => {
          clearTimeout(timer);
          const result = value as CdpEvaluateResult;
          if (result.exceptionDetails) {
            resolve(null);
            return;
          }
          resolve((result.result?.value ?? null) as T | null);
        },
        reject: () => {
          clearTimeout(timer);
          resolve(null);
        },
      });
      this.ws.send(
        JSON.stringify({
          id,
          method: 'Runtime.evaluate',
          params: {
            expression,
            returnByValue: true,
            awaitPromise: true,
            userGesture: false,
          },
        }),
      );
    });
  }

  close(): void {
    for (const [, waiter] of this.pending) {
      waiter.reject(new Error('CDP session closed'));
    }
    this.pending.clear();
    this.eventHandlers.clear();
    this.ws.close();
  }
}

/**
 * Drive Android Chrome dapp pages via CDP, bypassing Appium Chromedriver.
 *
 * Emulator Chrome 113 + Appium `switchContext('WEBVIEW_chrome')` hangs during
 * Chromedriver session creation even when `getContexts` already exposes a
 * working `webSocketDebuggerUrl`. CDP uses that debugger channel directly.
 */
export default class ChromeCdpHelpers {
  /**
   * Forward host → device Chrome DevTools abstract socket.
   */
  private static ensureAdbForward(port = chromeCdpForwardPort()): void {
    this.ensureAdbForwardToAbstractSocket(port, 'chrome_devtools_remote');
    logger.debug(`ADB forwarded tcp:${port} → chrome_devtools_remote`);
  }

  /**
   * Replace any existing `adb forward` for `port` so rediscovery cannot leave
   * the host port pointed at a dead abstract socket ("already forwarded").
   */
  private static ensureAdbForwardToAbstractSocket(
    port: number,
    abstractSocket: string,
  ): void {
    try {
      execFileSync(
        'adb',
        [...adbDeviceArgs(), 'forward', '--remove', `tcp:${port}`],
        {
          stdio: 'pipe',
        },
      );
    } catch {
      // No existing forward is fine.
    }
    execFileSync(
      'adb',
      [
        ...adbDeviceArgs(),
        'forward',
        `tcp:${port}`,
        `localabstract:${abstractSocket}`,
      ],
      { stdio: 'pipe' },
    );
  }

  /**
   * Wait until `[data-testid]` is visible in the Chrome tab for `dappUrl`.
   */
  static async waitForTestId(
    dappUrl: string,
    testId: string,
    timeoutMs = 15_000,
  ): Promise<void> {
    await this.withCdpSession(dappUrl, async (session) => {
      await this.waitForTestIdOnSession(session, testId, timeoutMs, dappUrl);
    });
  }

  private static async waitForTestIdOnSession(
    session: CdpSession,
    testId: string,
    timeoutMs = 15_000,
    dappUrlForError = 'page',
  ): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const visible = await session.evaluate<boolean>(
        `(() => {
          const el = document.querySelector('[data-testid=${JSON.stringify(testId)}]');
          if (!el) return false;
          const style = window.getComputedStyle(el);
          return style.visibility !== 'hidden' && style.display !== 'none';
        })()`,
      );
      if (visible) {
        return;
      }
      await new Promise((r) => setTimeout(r, POLL_MS));
    }
    throw new Error(
      `CDP: [data-testid="${testId}"] not visible within ${timeoutMs}ms on ${dappUrlForError}`,
    );
  }

  /**
   * Click `[data-testid]` in the Chrome tab for `dappUrl` via CDP
   * `Runtime.evaluate` with `userGesture: true` (trusted activation for
   * deeplink / `setTimeout` paths that ignore synthetic page clicks).
   */
  static async clickTestId(dappUrl: string, testId: string): Promise<void> {
    await this.withCdpSession(dappUrl, async (session) => {
      await this.dispatchTrustedClick(session, testId);
    });
  }

  /**
   * Wait for visibility then click.
   */
  static async waitAndClickTestId(
    dappUrl: string,
    testId: string,
    timeoutMs = 15_000,
  ): Promise<void> {
    await this.waitForTestId(dappUrl, testId, timeoutMs);
    await this.clickTestId(dappUrl, testId);
  }

  /**
   * Ensure playground network scope checkboxes match `desired`.
   *
   * `@metamask/browser-playground` ≥0.8 defaults to `eip155:1337` when the page
   * is served from `localhost` / `127.0.0.1`. Smoke tests navigate via
   * `http://localhost:…`, so callers must opt into mainnet (or other scopes)
   * before Multichain connect.
   */
  static async ensureScopeCheckboxes(
    dappUrl: string,
    desired: readonly { scope: string; checked: boolean }[],
  ): Promise<void> {
    await this.withCdpSession(dappUrl, async (session) => {
      for (const { scope, checked } of desired) {
        const testId = `dynamic-inputs-checkbox-${scope
          .toLowerCase()
          .replace(/:/g, '-')}`;
        await this.waitForTestIdOnSession(session, testId);
        const needsToggle = await session.evaluate<boolean>(
          `(() => {
            const el = document.querySelector('[data-testid=${JSON.stringify(testId)}]');
            if (!(el instanceof HTMLInputElement)) {
              throw new Error('CDP: scope checkbox is not an input: ${testId}');
            }
            return el.checked !== ${checked ? 'true' : 'false'};
          })()`,
        );
        if (needsToggle) {
          await this.dispatchTrustedClick(session, testId);
        }
      }
    });
  }

  /**
   * Click a connect control that should open MetaMask via deeplink.
   *
   * The Multichain SDK emits `display_uri` / builds `metamask://connect/mwp?…`
   * only after transport `session_request` — not synchronously on click. Chrome
   * often seals `Location.prototype`, so we capture via:
   * - CDP Page navigation events
   * - reconstructing the URL when the SDK JSON.stringifies the session request
   * then open it with Appium `mobile: deepLink`.
   */
  static async waitAndClickTestIdOpeningMetaMask(
    dappUrl: string,
    testId: string,
    timeoutMs = 15_000,
  ): Promise<void> {
    await this.waitForTestId(dappUrl, testId, timeoutMs);
    await this.withCdpSession(dappUrl, async (session) => {
      const captured: string[] = [];
      const remember = (url: unknown) => {
        if (url == null) return;
        const value = String(url);
        if (!value || value === 'about:blank') return;
        if (!captured.includes(value)) {
          captured.push(value);
        }
      };

      await session.send('Page.enable');
      session.on('Page.frameRequestedNavigation', (params) => {
        remember(params.url);
      });
      session.on('Page.windowOpen', (params) => {
        remember(params.url);
      });
      session.on('Page.navigatedWithinDocument', (params) => {
        remember(params.url);
      });

      await this.installDeeplinkCapture(session);
      await this.dispatchTrustedClick(session, testId);

      const deeplink = await this.waitForCapturedDeeplink(session, captured);
      logger.debug(
        `Opening captured MM Connect deeplink via Appium: ${deeplink}`,
      );
      await executeMobileDeepLink(deeplink, {
        package: APP_PACKAGE_IDS.ANDROID,
      });
    });
  }

  private static elementEnabledExpression(elementId: string): string {
    return `(() => {
      const el = document.getElementById(${JSON.stringify(elementId)});
      if (!el) return false;
      if ('disabled' in el && Boolean(el.disabled)) return false;
      if (el.getAttribute('aria-disabled') === 'true') return false;
      return true;
    })()`;
  }

  private static async waitForEnabledInSession(
    session: CdpSession,
    elementId: string,
    timeoutMs: number,
  ): Promise<void> {
    const isEnabledExpression = this.elementEnabledExpression(elementId);
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const ready = await session.evaluate<boolean>(isEnabledExpression);
      if (ready) return;
      await new Promise<void>((r) => setTimeout(r, POLL_MS));
    }
    throw new Error(
      `Timed out after ${timeoutMs}ms waiting for #${elementId} to be enabled`,
    );
  }

  private static async dispatchTrustedClickById(
    session: CdpSession,
    elementId: string,
  ): Promise<void> {
    const clicked = await session.evaluate<boolean>(
      `(() => {
        const el = document.getElementById(${JSON.stringify(elementId)});
        if (!el || typeof el.click !== 'function') return false;
        // Disabled controls ignore HTMLElement.click(); treat as miss.
        if ('disabled' in el && Boolean(el.disabled)) return false;
        if (el.getAttribute('aria-disabled') === 'true') return false;
        el.scrollIntoView({ block: 'center', inline: 'center' });
        el.click();
        return true;
      })()`,
      { userGesture: true },
    );
    if (!clicked) {
      throw new Error(`CDP: could not click #${elementId}`);
    }
  }

  /**
   * Wait until `#elementId` is DOM-enabled, then trusted-click (same CDP session).
   */
  private static async waitForEnabledAndClickById(
    session: CdpSession,
    elementId: string,
    timeoutMs = DAPP_PAGE_TIMEOUT_MS,
  ): Promise<void> {
    await this.waitForEnabledInSession(session, elementId, timeoutMs);
    await this.dispatchTrustedClickById(session, elementId);
  }

  private static async installDeeplinkCapture(
    session: CdpSession,
  ): Promise<void> {
    // Capture URL when the SDK builds it (createConnectionDeeplink), which
    // happens on session_request — before (and even if) location.href is blocked.
    // Observed URLs (Page events / href / window.open) and reconstructed URLs
    // are kept separate so a guess never outranks a real navigation.
    await session.evaluate(`(() => {
      const w = window;
      w.__mmCdpDeeplinks = [];
      w.__mmCdpReconstructedDeeplinks = [];
      const pushObserved = (url) => {
        if (url == null) return;
        const value = String(url);
        if (!value || value === 'about:blank') return;
        if (!w.__mmCdpDeeplinks.includes(value)) {
          w.__mmCdpDeeplinks.push(value);
        }
      };
      const pushReconstructed = (url) => {
        if (url == null) return;
        const value = String(url);
        if (!value || value === 'about:blank') return;
        if (!w.__mmCdpReconstructedDeeplinks.includes(value)) {
          w.__mmCdpReconstructedDeeplinks.push(value);
        }
      };

      // Wallet parseMwpConnectPayload: c=1 => pako-inflate base64; otherwise
      // treat p as raw JSON. Reconstruct uncompressed so inflate is not invoked.
      const toMwpUrl = (scheme, payloadJson) =>
        scheme + '/mwp?p=' + encodeURIComponent(payloadJson);

      const origStringify = JSON.stringify.bind(JSON);
      JSON.stringify = (value, ...args) => {
        const out = origStringify(value, ...args);
        try {
          if (
            value &&
            typeof value === 'object' &&
            value.sessionRequest &&
            value.metadata &&
            value.metadata.dapp
          ) {
            pushReconstructed(toMwpUrl('metamask://connect', out));
            pushReconstructed(toMwpUrl('https://metamask.app.link/connect', out));
          }
        } catch (_) {}
        return out;
      };

      try {
        const desc = Object.getOwnPropertyDescriptor(Location.prototype, 'href');
        if (desc && desc.set && desc.get) {
          Object.defineProperty(Location.prototype, 'href', {
            configurable: true,
            enumerable: desc.enumerable,
            get() { return desc.get.call(this); },
            set(v) {
              pushObserved(v);
              return desc.set.call(this, v);
            } });
        }
      } catch (_) {}

      try {
        const origOpen = window.open.bind(window);
        window.open = (url, ...args) => {
          pushObserved(url);
          return origOpen(url, ...args);
        };
      } catch (_) {}

      try {
        const origClick = HTMLAnchorElement.prototype.click;
        HTMLAnchorElement.prototype.click = function (...args) {
          pushObserved(this.href);
          return origClick.apply(this, args);
        };
      } catch (_) {}

      return true;
    })()`);
  }

  private static pickMetaMaskConnectUrl(urls: string[]): string | undefined {
    // Prefer native scheme for Appium deepLink package scoping.
    const native = urls.find((url) => url.startsWith('metamask://'));
    if (native) {
      return native;
    }
    return urls.find((url) => this.isMetaMaskConnectUrl(url));
  }

  private static async readCapturedDeeplinkLists(session: CdpSession): Promise<{
    observed: string[];
    reconstructed: string[];
  }> {
    return session.evaluate<{
      observed: string[];
      reconstructed: string[];
    }>(
      `({
        observed: Array.isArray(window.__mmCdpDeeplinks)
          ? window.__mmCdpDeeplinks.slice()
          : [],
        reconstructed: Array.isArray(window.__mmCdpReconstructedDeeplinks)
          ? window.__mmCdpReconstructedDeeplinks.slice()
          : [] })`,
    );
  }

  private static async waitForCapturedDeeplink(
    session: CdpSession,
    cdpCaptured: string[],
  ): Promise<string> {
    const deadline = Date.now() + DEEPLINK_CAPTURE_TIMEOUT_MS;
    let reconstructedSeenAt: number | undefined;
    // Observed URLs (CDP Page / href / window.open) always win. Reconstructed
    // stringify guesses appear earlier while the SDK builds the link — only
    // accept them after a short grace period (or at timeout) so a late real
    // navigation is not shadowed.
    while (Date.now() < deadline) {
      const pageUrls = await this.readCapturedDeeplinkLists(session);
      const observed = this.pickMetaMaskConnectUrl([
        ...cdpCaptured,
        ...pageUrls.observed,
      ]);
      if (observed) {
        return observed;
      }
      const reconstructed = this.pickMetaMaskConnectUrl(pageUrls.reconstructed);
      if (reconstructed) {
        reconstructedSeenAt ??= Date.now();
        if (
          Date.now() - reconstructedSeenAt >=
          RECONSTRUCTED_DEEPLINK_GRACE_MS
        ) {
          return reconstructed;
        }
      }
      await new Promise((r) => setTimeout(r, POLL_MS));
    }

    const pageUrls = await this.readCapturedDeeplinkLists(session);
    const observed = this.pickMetaMaskConnectUrl([
      ...cdpCaptured,
      ...pageUrls.observed,
    ]);
    if (observed) {
      return observed;
    }
    const reconstructed = this.pickMetaMaskConnectUrl(pageUrls.reconstructed);
    if (reconstructed) {
      return reconstructed;
    }
    throw new Error(
      `CDP: MetaMask connect deeplink was not captured within ${DEEPLINK_CAPTURE_TIMEOUT_MS}ms` +
        ` (cdp=${JSON.stringify(cdpCaptured)};` +
        ` observed=${JSON.stringify(pageUrls.observed)};` +
        ` reconstructed=${JSON.stringify(pageUrls.reconstructed)})`,
    );
  }

  private static isMetaMaskConnectUrl(url: string): boolean {
    try {
      if (url.startsWith('metamask://')) {
        return true;
      }
      const parsed = new URL(url);
      return (
        parsed.hostname === 'metamask.app.link' ||
        parsed.hostname.endsWith('.metamask.app.link')
      );
    } catch {
      return /metamask:\/\//i.test(url) || /metamask\.app\.link/i.test(url);
    }
  }

  private static async dispatchTrustedClick(
    session: CdpSession,
    testId: string,
  ): Promise<void> {
    // Single activation only — a second click while CONNECTING fails the dapp.
    const clicked = await session.evaluate<boolean>(
      `(() => {
        const el = document.querySelector('[data-testid=${JSON.stringify(testId)}]');
        if (!el || typeof el.click !== 'function') return false;
        el.scrollIntoView({ block: 'center', inline: 'center' });
        el.click();
        return true;
      })()`,
      { userGesture: true },
    );
    if (!clicked) {
      throw new Error(`CDP: could not click [data-testid="${testId}"]`);
    }
  }

  private static async withCdpSession<T>(
    dappUrl: string,
    actionFn: (session: CdpSession) => Promise<T>,
  ): Promise<T> {
    const endpoint = await this.resolveCdpHttpEndpoint();
    const target = await this.waitForCdpTarget(endpoint, dappUrl);
    if (!target.webSocketDebuggerUrl) {
      throw new Error(
        `Chrome CDP target for ${dappUrl} has no webSocketDebuggerUrl`,
      );
    }
    logger.debug(
      `CDP attached to ${target.url ?? target.title ?? target.id} via ${endpoint}`,
    );
    const session = await CdpSession.connect(target.webSocketDebuggerUrl);
    try {
      return await actionFn(session);
    } finally {
      session.close();
    }
  }

  private static async resolveCdpHttpEndpoint(): Promise<string> {
    const fromContexts = await this.tryEndpointFromAppiumContexts();
    if (fromContexts) {
      return fromContexts;
    }

    this.ensureAdbForward();
    const endpoint = `http://127.0.0.1:${chromeCdpForwardPort()}`;
    await this.waitForCdpEndpoint(endpoint);
    return endpoint;
  }

  private static async tryEndpointFromAppiumContexts(): Promise<
    string | undefined
  > {
    try {
      // Raw mobile:getContexts includes Chrome `info.webSocketDebuggerUrl`
      // (WDIO getContexts may omit the nested info object).
      const rawContexts = (await getDriver().execute(
        'mobile: getContexts',
      )) as RawAppiumContext[];
      for (const ctx of rawContexts) {
        const name = ctx.webviewName ?? ctx.webview ?? '';
        const wsUrl = ctx.info?.webSocketDebuggerUrl;
        if (!wsUrl || !/chrome/i.test(name)) continue;
        const http = this.httpEndpointFromWebSocketUrl(wsUrl);
        if (http) {
          await this.waitForCdpEndpoint(http);
          logger.debug(`Using Appium-forwarded Chrome CDP at ${http}`);
          return http;
        }
      }

      const contexts = (await getDriver().getContexts({
        returnDetailedContexts: true,
      })) as (Context | AndroidContextWithInfo)[];
      for (const ctx of contexts) {
        if (typeof ctx === 'string') continue;
        const detailed = ctx as AndroidContextWithInfo;
        const wsUrl = detailed.info?.webSocketDebuggerUrl;
        if (!wsUrl || !/chrome/i.test(detailed.id)) continue;
        const http = this.httpEndpointFromWebSocketUrl(wsUrl);
        if (http) {
          await this.waitForCdpEndpoint(http);
          return http;
        }
      }
    } catch (error) {
      logger.debug(
        'Could not resolve CDP endpoint from Appium contexts:',
        error instanceof Error ? error.message : String(error),
      );
    }
    return undefined;
  }

  private static httpEndpointFromWebSocketUrl(
    wsUrl: string,
  ): string | undefined {
    try {
      const parsed = new URL(wsUrl);
      const protocol = parsed.protocol === 'wss:' ? 'https:' : 'http:';
      return `${protocol}//${parsed.host}`;
    } catch {
      return undefined;
    }
  }

  private static async waitForCdpEndpoint(endpoint: string): Promise<void> {
    const deadline = Date.now() + CDP_READY_TIMEOUT_MS;
    let lastError = '';
    while (Date.now() < deadline) {
      try {
        const response = await fetch(`${endpoint}/json/version`);
        if (response.ok) {
          return;
        }
        lastError = `HTTP ${response.status}`;
      } catch (error) {
        lastError = error instanceof Error ? error.message : String(error);
      }
      await new Promise((r) => setTimeout(r, POLL_MS));
    }
    throw new Error(
      `Chrome CDP endpoint ${endpoint} not ready within ${CDP_READY_TIMEOUT_MS}ms: ${lastError}`,
    );
  }

  private static async waitForCdpTarget(
    endpoint: string,
    dappUrl: string,
    timeoutMs: number = DAPP_PAGE_TIMEOUT_MS,
  ): Promise<CdpTarget> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      try {
        const response = await fetch(`${endpoint}/json/list`);
        if (response.ok) {
          const targets = (await response.json()) as CdpTarget[];
          const match = targets.find(
            (t) =>
              (t.type === 'page' || !t.type) &&
              this.targetMatchesDapp(t, dappUrl),
          );
          if (match?.webSocketDebuggerUrl) {
            return match;
          }
        }
      } catch {
        // Keep polling
      }
      await new Promise((r) => setTimeout(r, POLL_MS));
    }
    throw new Error(
      `No Chrome CDP target matched ${dappUrl} within ${timeoutMs}ms`,
    );
  }

  private static targetMatchesDapp(
    target: CdpTarget,
    dappUrl: string,
  ): boolean {
    if (target.url && this.urlsReferToSameDapp(target.url, dappUrl)) {
      return true;
    }
    return (
      Boolean(target.title) &&
      /multichain api test dapp/i.test(target.title ?? '') &&
      dappUrl.includes('localhost')
    );
  }

  private static urlsReferToSameDapp(
    candidateUrl: string,
    dappUrl: string,
  ): boolean {
    if (!candidateUrl || candidateUrl === 'about:blank') {
      return false;
    }
    if (candidateUrl.includes(dappUrl)) {
      return true;
    }
    try {
      const target = new URL(dappUrl);
      const candidate = new URL(candidateUrl);
      const loopbackAliases = new Set(['10.0.2.2', 'localhost', '127.0.0.1']);
      const sameHostFamily =
        target.hostname === candidate.hostname ||
        (loopbackAliases.has(target.hostname) &&
          loopbackAliases.has(candidate.hostname));
      const samePort =
        (candidate.port || defaultPort(candidate.protocol)) ===
        (target.port || defaultPort(target.protocol));
      const samePath =
        candidate.pathname.replace(/\/$/, '') ===
        target.pathname.replace(/\/$/, '');
      return sameHostFamily && samePort && samePath;
    } catch {
      const port = dappUrl.match(/:(\d+)/)?.[1];
      return Boolean(port && candidateUrl.includes(`:${port}`));
    }

    function defaultPort(protocol: string): string {
      return protocol === 'https:' ? '443' : '80';
    }
  }

  // ── MetaMask in-app WebView CDP support ────────────────────────────────────
  //
  // The MetaMask in-app browser uses `webview_devtools_remote_<pid>` instead
  // of `chrome_devtools_remote`. These methods mirror the Chrome helpers above
  // but resolve the WebView socket via `mobile: getContexts`. The socket name
  // is cached so `mobile: getContexts` (which can be slow) is called at most
  // once per test — call `resetMetaMaskWebViewCache()` between tests.

  private static cachedMmWebViewSocket: string | null = null;

  /** Clear the WebView socket cache — call at the start of each test. */
  static resetMetaMaskWebViewCache(): void {
    this.cachedMmWebViewSocket = null;
  }

  private static async resolveMetaMaskWebViewEndpoint(): Promise<string> {
    if (this.cachedMmWebViewSocket) {
      try {
        this.ensureAdbForwardToAbstractSocket(
          metamaskWebViewCdpForwardPort(),
          this.cachedMmWebViewSocket,
        );
        const endpoint = `http://127.0.0.1:${metamaskWebViewCdpForwardPort()}`;
        // adb forward succeeds even when the abstract socket is gone — probe CDP.
        const response = await fetch(`${endpoint}/json/version`);
        if (response.ok) {
          return endpoint;
        }
        this.cachedMmWebViewSocket = null;
      } catch {
        this.cachedMmWebViewSocket = null;
      }
    }

    const rawContexts = (await getDriver().execute('mobile: getContexts')) as {
      proc?: string;
      webviewName?: string;
    }[];
    const mmCtx = rawContexts.find(
      (ctx) =>
        ctx.webviewName === 'WEBVIEW_io.metamask' ||
        ctx.proc?.includes('webview_devtools_remote'),
    );
    if (!mmCtx?.proc) throw new Error('MetaMask WebView CDP context not found');

    const socketName = mmCtx.proc.replace(/^@/, '');
    this.ensureAdbForwardToAbstractSocket(
      metamaskWebViewCdpForwardPort(),
      socketName,
    );
    this.cachedMmWebViewSocket = socketName;
    return `http://127.0.0.1:${metamaskWebViewCdpForwardPort()}`;
  }

  private static async withMetaMaskWebViewSession<T>(
    dappUrl: string,
    fn: (session: CdpSession) => Promise<T>,
    options: { targetTimeoutMs?: number } = {},
  ): Promise<T> {
    try {
      const endpoint = await this.resolveMetaMaskWebViewEndpoint();
      const target = await this.waitForCdpTarget(
        endpoint,
        dappUrl,
        options.targetTimeoutMs ?? DAPP_PAGE_TIMEOUT_MS,
      );
      if (!target.webSocketDebuggerUrl) {
        throw new Error(
          `MetaMask WebView CDP target for ${dappUrl} has no webSocketDebuggerUrl`,
        );
      }
      const session = await CdpSession.connect(target.webSocketDebuggerUrl);
      try {
        return await fn(session);
      } finally {
        session.close();
      }
    } catch (error) {
      // Stale webview_devtools_remote_<pid> after app restart / fixture reuse
      // otherwise burns the full CDP target timeout on a dead socket.
      this.resetMetaMaskWebViewCache();
      throw error;
    }
  }

  /**
   * Evaluate arbitrary JavaScript in the MetaMask in-app WebView page at `dappUrl`.
   * Android: CDP Runtime.evaluate. iOS: Appium WebView context + execute().
   * Note: expression must be synchronous — do not return Promises.
   *
   * @param options.targetTimeoutMs - Cap how long Android waits for a matching
   * CDP page target. Poll loops after `location.reload()` should pass a short
   * value so one missing target cannot consume the caller's full budget.
   */
  static async evaluateInWebView<T>(
    dappUrl: string,
    expression: string,
    options: { targetTimeoutMs?: number } = {},
  ): Promise<T | null> {
    if (PlatformDetector.isAndroid()) {
      try {
        return await this.withMetaMaskWebViewSession(
          dappUrl,
          (session) => session.evaluate<T>(expression),
          options,
        );
      } catch {
        return null;
      }
    }
    // iOS: use Appium WebView context switching
    try {
      await AppiumContextHelpers.switchToWebViewContext(dappUrl);
      const result = (await getDriver().execute(
        `return (${expression})`,
      )) as T | null;
      await AppiumContextHelpers.switchToNativeContext();
      return result ?? null;
    } catch {
      await AppiumContextHelpers.switchToNativeContext().catch(() => undefined);
      return null;
    }
  }

  /**
   * Click an element by HTML `id` in the MetaMask in-app WebView.
   * Waits until the control exists and is not disabled (test-dapp buttons start
   * disabled until connect / contract deploy), then clicks.
   * Android: CDP trusted click. iOS: Appium WebView context, with a page-script
   * click when LavaMoat scuttling blocks the remote-debugger element click.
   */
  static async clickByIdInWebView(
    dappUrl: string,
    elementId: string,
    timeoutMs = DAPP_PAGE_TIMEOUT_MS,
  ): Promise<boolean> {
    if (PlatformDetector.isAndroid()) {
      try {
        await this.withMetaMaskWebViewSession(dappUrl, (session) =>
          this.waitForEnabledAndClickById(session, elementId, timeoutMs),
        );
        return true;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        logger.debug(`clickByIdInWebView failed for #${elementId}: ${message}`);
        // Surface enable timeouts — native UiAutomator fallback cannot fix a
        // control that never becomes DOM-enabled.
        if (
          message.includes('Timed out after') &&
          message.includes('to be enabled')
        ) {
          throw error;
        }
        return false;
      }
    }
    // iOS
    try {
      await AppiumContextHelpers.switchToWebViewContext(dappUrl);
      const el = getDriver().$(`#${elementId}`);
      await el.waitForExist({ timeout: timeoutMs });
      await el.waitForEnabled({ timeout: timeoutMs });
      await el.scrollIntoView();
      await tapWebIdFallingBackToDomClick(elementId, async () => {
        await el.click();
      });
      await AppiumContextHelpers.switchToNativeContext();
      return true;
    } catch {
      await AppiumContextHelpers.switchToNativeContext().catch(() => undefined);
      return false;
    }
  }

  /**
   * Read `textContent` of an element by HTML `id` (single attempt).
   * Android: CDP. iOS: Appium WebView context.
   */
  static async readTextByIdInWebView(
    dappUrl: string,
    elementId: string,
  ): Promise<string | null> {
    if (PlatformDetector.isAndroid()) {
      try {
        return await this.withMetaMaskWebViewSession(dappUrl, (session) =>
          session.evaluate<string | null>(
            `(() => {
              const el = document.getElementById(${JSON.stringify(elementId)});
              return el ? (el.textContent ?? null) : null;
            })()`,
          ),
        );
      } catch {
        return null;
      }
    }
    // iOS
    try {
      await AppiumContextHelpers.switchToWebViewContext(dappUrl);
      const text = (await getDriver().execute(
        `return document.getElementById(${JSON.stringify(elementId)})?.textContent ?? null`,
      )) as string | null;
      await AppiumContextHelpers.switchToNativeContext();
      return text || null;
    } catch {
      await AppiumContextHelpers.switchToNativeContext().catch(() => undefined);
      return null;
    }
  }

  /**
   * Poll until `#elementId` exists and is not disabled / aria-disabled.
   * Android: CDP. iOS: Appium WebView context.
   */
  static async waitForElementEnabledByIdInWebView(
    dappUrl: string,
    elementId: string,
    timeoutMs = DAPP_PAGE_TIMEOUT_MS,
  ): Promise<void> {
    const isEnabledExpression = this.elementEnabledExpression(elementId);
    const deadline = Date.now() + timeoutMs;

    if (PlatformDetector.isAndroid()) {
      await this.withMetaMaskWebViewSession(dappUrl, (session) =>
        this.waitForEnabledInSession(session, elementId, timeoutMs),
      );
      return;
    }

    try {
      await AppiumContextHelpers.switchToWebViewContext(dappUrl);
      while (Date.now() < deadline) {
        const ready = (await getDriver().execute(
          `return (${isEnabledExpression})`,
        )) as boolean;
        if (ready) {
          await AppiumContextHelpers.switchToNativeContext();
          return;
        }
        await new Promise<void>((r) => setTimeout(r, POLL_MS));
      }
      await AppiumContextHelpers.switchToNativeContext();
    } catch (error) {
      await AppiumContextHelpers.switchToNativeContext().catch(() => undefined);
      throw error;
    }

    throw new Error(
      `Timed out after ${timeoutMs}ms waiting for #${elementId} to be enabled`,
    );
  }

  /**
   * Poll until the element's `textContent` is non-empty (truthy), optionally
   * requiring `includes` as a substring (trimmed).
   * Android: single CDP session held open for the full duration.
   * iOS: Appium WebView context held open for the full duration.
   */
  static async waitForElementTextInWebView(
    dappUrl: string,
    elementId: string,
    timeoutMs = 10_000,
    options?: { includes?: string },
  ): Promise<string | null> {
    const textMatches = (text: string | null): boolean => {
      if (!text) {
        return false;
      }
      if (!options?.includes) {
        return true;
      }
      return text.trim().includes(options.includes);
    };

    if (PlatformDetector.isAndroid()) {
      try {
        return await this.withMetaMaskWebViewSession(
          dappUrl,
          async (session) => {
            const deadline = Date.now() + timeoutMs;
            while (Date.now() < deadline) {
              const text = await session.evaluateOptional<string>(
                `(() => {
                const el = document.getElementById(${JSON.stringify(elementId)});
                return el ? (el.textContent ?? null) : null;
              })()`,
              );
              if (textMatches(text)) return text;
              await new Promise<void>((r) => setTimeout(r, POLL_MS));
            }
            return null;
          },
        );
      } catch {
        return null;
      }
    }
    // iOS: hold WebView context open for the full polling duration
    try {
      await AppiumContextHelpers.switchToWebViewContext(dappUrl);
      const deadline = Date.now() + timeoutMs;
      while (Date.now() < deadline) {
        try {
          const text = (await getDriver().execute(
            `return document.getElementById(${JSON.stringify(elementId)})?.textContent ?? null`,
          )) as string | null;
          if (textMatches(text)) {
            await AppiumContextHelpers.switchToNativeContext();
            return text;
          }
        } catch {
          // element not yet in DOM
        }
        await new Promise<void>((r) => setTimeout(r, POLL_MS));
      }
      await AppiumContextHelpers.switchToNativeContext();
      return null;
    } catch {
      await AppiumContextHelpers.switchToNativeContext().catch(() => undefined);
      return null;
    }
  }
}
