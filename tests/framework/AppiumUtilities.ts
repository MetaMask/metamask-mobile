import test from '@playwright/test';
import type { DeviceMatrix, LaunchArgs } from './types';
import { getWindowSize } from './DeviceInfoCache.ts';
import { AppiumElement } from './AppiumElement';
import {
  CHROME_PACKAGE,
  DEFAULT_IMPLICIT_WAIT_MS,
  DEFAULT_SNAPSHOT_MAX_DEPTH,
  DEFAULT_SNAPSHOT_MAX_CHILDREN,
  DEFAULT_CUSTOM_SNAPSHOT_TIMEOUT,
  FALLBACK_FIXTURE_SERVER_PORT,
  FALLBACK_COMMAND_QUEUE_SERVER_PORT,
  FALLBACK_MOCKSERVER_PORT,
  resolveE2EWaitTimeoutMs,
  isReleaseE2eArtifactForPlatform,
} from './Constants';
import Utilities from './Utilities';
import { ACCOUNT_ACTIVITY_WS } from '../websocket/constants.ts';
// eslint-disable-next-line import-x/no-nodejs-modules
import { execSync } from 'child_process';
import type { CurrentDeviceDetails } from './fixtures/playwright';
import { createAppiumLogger } from './appiumLogger.ts';
import { PlatformDetector } from './PlatformLocator.ts';
import { withAdbHostLockSync } from './services/appium/adbHostLock.ts';

const logger = createAppiumLogger('AppiumUtilities');

let lastIosLaunchArguments: string[] | undefined;

// eslint-disable-next-line @typescript-eslint/no-var-requires, import-x/no-commonjs, @typescript-eslint/no-require-imports
const deviceMatrix: DeviceMatrix = require('../performance/device-matrix.json');

type AndroidIntentExtra = ['s', string, string];

/** Brief pause after force-stopping Android before startActivity (CI emulators). */
const ANDROID_PRE_LAUNCH_SETTLE_MS = 1500;
/** Brief pause after terminating iOS before relaunch (mirrors Android pre-launch settle). */
const IOS_PRE_LAUNCH_SETTLE_MS = Number.parseInt(
  process.env.IOS_PRE_LAUNCH_SETTLE_MS ?? '1500',
  10,
);
const IOS_PRE_LAUNCH_TERMINATE_RETRY_DELAY_MS = 1000;
const IOS_PRE_LAUNCH_TERMINATE_MAX_ATTEMPTS = 3;
/** Let UiAutomator2 stabilize after Expo dev-client deep link before element queries. */
const ANDROID_POST_DEEPLINK_SETTLE_MS = 3000;
/** Cold Metro bundles can exceed 2 min; pre-warm before deep link to avoid DevLauncherError. */
const METRO_PREWARM_TIMEOUT_MS = process.env.E2E_WAIT_TIMEOUT_MS
  ? 120_000
  : 300_000;
const METRO_STATUS_POLL_MS = 1_000;
const APPIUM_START_ACTIVITY_CONTROL_KEYS = new Set<keyof LaunchArgs>([
  'stop',
  'wait',
]);

const IOS_TERMINATE_TRANSIENT_ERROR_PATTERNS = [
  'Could not proxy command to the remote server',
  'connect ECONNREFUSED 127.0.0.1:8100',
  'socket hang up',
  'The session identified by',
  'invalid session id',
];

const getMetroPort = (): string =>
  process.env.METRO_PORT_E2E || process.env.WATCHER_PORT || '8081';

/**
 * Get the driver instance.
 * @returns The driver instance.
 */
export function getDriver(): WebdriverIO.Browser {
  const drv = globalThis.driver;
  if (!drv) throw new Error('driver is not available');
  return drv;
}

interface AppiumDeepLinkArgs {
  url: string;
  package?: string;
}

type AndroidSessionCapabilities = WebdriverIO.Capabilities & {
  'appium:appPackage'?: string;
  appPackage?: string;
};

function getAndroidSessionPackage(
  drv: WebdriverIO.Browser,
): string | undefined {
  const caps = drv.capabilities as AndroidSessionCapabilities;
  return (caps['appium:appPackage'] ?? caps.appPackage)?.trim();
}

/**
 * Opens a deep link via Appium `mobile: deepLink`.
 * On Android, scopes the intent to the active app package so the system
 * "Open with" chooser is not shown (see launchAppAndroidForDebugBuild).
 */
export async function executeMobileDeepLink(
  url: string,
  options: { package?: string } = {},
): Promise<void> {
  const drv = getDriver();
  const args: AppiumDeepLinkArgs = { url };

  const explicitPackage = options.package?.trim();
  if (explicitPackage) {
    args.package = explicitPackage;
  } else if (PlatformDetector.isAndroid()) {
    const pkg = getAndroidSessionPackage(drv);
    if (!pkg) {
      throw new Error(
        'Android mobile: deepLink requires appium:appPackage or appPackage in session capabilities.',
      );
    }
    args.package = pkg;
  }

  await drv.execute('mobile: deepLink', args);
}

/**
 * Runs a callback under a temporary implicit wait.
 * Restores the previous implicit wait afterward (nest-safe), even if the
 * callback throws. Nested callers must not snap back to
 * {@link DEFAULT_IMPLICIT_WAIT_MS} or an outer short-wait path (e.g. Social
 * Activity open) silently returns to 3.5s mid-attempt.
 * @param timeoutMs - The timeout in milliseconds.
 * @param fn - The callback to run.
 * @returns The result of the callback.
 */
export async function withImplicitWait<T>(
  timeoutMs: number,
  fn: () => Promise<T>,
): Promise<T> {
  const drv = getDriver();
  const configureStart = Date.now();
  let previousImplicitMs = DEFAULT_IMPLICIT_WAIT_MS;
  try {
    const timeouts = await drv.getTimeouts();
    if (typeof timeouts.implicit === 'number' && timeouts.implicit >= 0) {
      previousImplicitMs = timeouts.implicit;
    }
  } catch {
    // Session may not support getTimeouts; fall back to the session default.
  }
  await drv.setTimeout({ implicit: timeoutMs });
  if (isOverheadTrackingActive()) {
    recordInfrastructureCommand(Date.now() - configureStart);
  }
  try {
    return await fn();
  } finally {
    const restoreStart = Date.now();
    await drv.setTimeout({ implicit: previousImplicitMs });
    if (isOverheadTrackingActive()) {
      recordInfrastructureCommand(Date.now() - restoreStart);
    }
  }
}

/** Implicit wait for the lookup commands of an optional-element probe. */
const OPTIONAL_PROBE_IMPLICIT_WAIT_MS = 300;
/** Kept out of the budget for the round trip that restores the implicit wait. */
const OPTIONAL_PROBE_RESTORE_RESERVE_MS = 300;
/** A probe always gets this long to see an element that is already there. */
const OPTIONAL_PROBE_MIN_POLL_MS = 300;

/**
 * Probes for UI that may legitimately be absent (optional sheets and modals).
 *
 * A locator resolves as soon as it is created, under the session's 3.5s
 * implicit wait, and the XPath matcher looks twice when nothing matches. An
 * absent element therefore used to cost about 7s no matter what timeout the
 * caller passed to its visibility check. Here the locator is created under a
 * short implicit wait and whatever is left of `maxAbsentMs` is spent polling,
 * so an absent element costs about `maxAbsentMs` plus one round trip.
 *
 * Pass a factory, not an existing promise: a promise has already run its
 * lookup by the time it is handed over.
 *
 * @param locator - Creates the locator, e.g. `() => Matchers.getElementByExactText('Not now')`.
 * @param maxAbsentMs - Rough ceiling on how long an absent element may take.
 * @returns Whether the element became visible within the budget.
 */
export async function isOptionalElementVisible(
  locator: () => Promise<AppiumElement>,
  maxAbsentMs = 2_000,
): Promise<boolean> {
  const start = Date.now();
  return withImplicitWait(OPTIONAL_PROBE_IMPLICIT_WAIT_MS, async () => {
    const located = await locator();
    const remaining =
      maxAbsentMs - (Date.now() - start) - OPTIONAL_PROBE_RESTORE_RESERVE_MS;
    return Utilities.isElementVisible(
      Promise.resolve(located),
      Math.max(remaining, OPTIONAL_PROBE_MIN_POLL_MS),
    );
  });
}

export interface SnapshotSettings {
  snapshotMaxDepth?: number;
  snapshotMaxChildren?: number;
  customSnapshotTimeout?: number;
}

/**
 * Runs a callback with temporarily adjusted WDA snapshot settings.
 * Restores defaults afterward, even if the callback throws.
 * Use this for heavy screens (e.g. token selector lists) where
 * a smaller depth/children limit speeds up element lookups.
 */
export async function withSnapshotSettings<T>(
  settings: SnapshotSettings,
  fn: () => Promise<T>,
): Promise<T> {
  const drv = getDriver();
  await drv.updateSettings(settings);
  try {
    return await fn();
  } finally {
    await drv.updateSettings({
      snapshotMaxDepth: DEFAULT_SNAPSHOT_MAX_DEPTH,
      snapshotMaxChildren: DEFAULT_SNAPSHOT_MAX_CHILDREN,
      customSnapshotTimeout: DEFAULT_CUSTOM_SNAPSHOT_TIMEOUT,
    });
  }
}

/**
 * Run an async step with a timeout. Rejects after ms so callers can catch
 * and continue.
 * @param promise - The promise to run with a timeout
 * @param ms - The timeout in milliseconds
 * @param label - The label of the operation (default: 'operation')
 * @returns The result of the promise
 */
export function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  label = 'operation',
): Promise<T> {
  return Promise.race([
    promise,
    new Promise<never>((_, reject) =>
      setTimeout(
        () => reject(new Error(`${label} timed out after ${ms}ms`)),
        ms,
      ),
    ),
  ]);
}

/**
 * boxedStep - Wraps a function in a Playwright step - Used for the Test Report
 * Used for the Test Report of the Appium framework.
 * @param target - The function to wrap
 * @param context - The context of the function
 * @returns - The wrapped function
 */
export function boxedStep<This, Args extends unknown[], Return>(
  target: (this: This, ...args: Args) => Return,
  context: ClassMethodDecoratorContext,
): (this: This, ...args: Args) => Return {
  const replacementMethod = function (this: This, ...args: Args): Return {
    const self = this as This & {
      name?: string; // For static methods, `this` is the class constructor which has a `name` property
      constructor: {
        name: string;
      };
      elem?: { selector?: string }; // optional selector for step naming
    };
    const methodName = context.name as string;

    // For static methods, `this` is the class constructor itself, so use `this.name`
    // For instance methods, `this` is the instance, so use `this.constructor.name`
    const className = context.static ? self.name : self.constructor.name;
    let stepName = className + '.' + methodName;

    if (self.elem?.selector) {
      stepName += ` [${self.elem.selector}]`;
    }

    // Add args info for certain methods
    if (args.length > 0 && ['fill', 'type', 'setValue'].includes(methodName)) {
      const argPreview =
        String(args[0]).length > 50
          ? String(args[0]).substring(0, 50) + '...'
          : String(args[0]);
      stepName += ` ("${argPreview}")`;
    }

    return test.step(
      stepName,
      async () => {
        try {
          const result = await target.call(this, ...args);
          return result;
        } catch (error) {
          // Take screenshot on error for better debugging
          try {
            const driver = getDriver();
            const screenshot = await driver.takeScreenshot();
            await test.info().attach(`${methodName}-error-screenshot`, {
              body: Buffer.from(screenshot, 'base64'),
              contentType: 'image/png',
            });
          } catch (screenshotError) {
            // Don't fail if screenshot fails
            logger.warn('Failed to capture error screenshot:', screenshotError);
          }
          throw error;
        }
      },
      { box: true },
    ) as Return;
  };

  return replacementMethod;
}

/**
 * Lightweight Appium overhead accumulator for performance measurements.
 *
 * Problem: every WebDriver HTTP call (findElement, isExisting, click …) adds
 * infrastructure latency — on cloud device farms this can dominate the timer.
 *
 * Conservative model while `TimerHelper.measure()` is active (click stays outside):
 * - Post-detect probe (`isExisting` after visible) — pure Appium/network RTT.
 * - Failed + success poll command durations, each capped at the probe RTT so
 * implicit-wait / app-load time inside those commands stays in app time.
 * - Poll sleeps and element-resolution (`directMs`) stay in app time.
 *
 * When no `measure()` is active all functions are no-ops.
 */
export interface OverheadAccumulatorState {
  directMs: number;
  sleepMs: number;
  infrastructureCommandDurationsMs: number[];
  failedPollDurationsMs: number[];
  successPollMs: number | null;
  probeMs: number | null;
}

export interface OverheadTrackingResult {
  infraMs: number;
  sleepMs: number;
}

/** Minimum poll gap while measuring — still allows snappy local detection. */
export const MEASURING_POLL_INTERVAL_MIN_MS = 50;
/**
 * Upper bound matches the non-measuring poll interval so adaptive backing-off
 * never becomes slower than a normal wait.
 */
export const MEASURING_POLL_INTERVAL_MAX_MS = 300;

let _tracking = false;
let _directMs = 0;
let _sleepMs = 0;
let _infrastructureCommandDurationsMs: number[] = [];
let _failedPollDurationsMs: number[] = [];
let _successPollMs: number | null = null;
let _probeMs: number | null = null;

function resetOverheadState(): void {
  _directMs = 0;
  _sleepMs = 0;
  _infrastructureCommandDurationsMs = [];
  _failedPollDurationsMs = [];
  _successPollMs = null;
  _probeMs = null;
}

/**
 * Computes infra ms to subtract from wall-clock.
 *
 * Uses the post-detect probe as the RTT cap. Each failed/success poll may
 * contribute at most that cap (not its full duration), so implicit-wait time
 * inside `isExisting` is not mistaken for network overhead.
 *
 * `directMs` / `sleepMs` are intentionally excluded — resolution and sleeps
 * are treated as app time. Timeout configuration commands are pure Appium
 * overhead and are subtracted in full.
 *
 * Exported for unit tests.
 */
export function computeAppiumInfraOverheadMs(
  state: OverheadAccumulatorState,
): number {
  const configurationMs = state.infrastructureCommandDurationsMs.reduce(
    (total, durationMs) => total + Math.max(0, durationMs),
    0,
  );

  if (state.probeMs == null || state.probeMs <= 0) {
    return configurationMs;
  }

  const rttCap = state.probeMs;
  let infraMs = configurationMs + rttCap;

  for (const durationMs of state.failedPollDurationsMs) {
    if (durationMs > 0) {
      infraMs += Math.min(durationMs, rttCap);
    }
  }

  if (state.successPollMs != null && state.successPollMs > 0) {
    // Success path may include isExisting + isVisible (~2 commands). Cap at
    // one probe RTT so we under-subtract rather than invent near-zero app time.
    infraMs += Math.min(state.successPollMs, rttCap);
  }

  return infraMs;
}

/**
 * Caps infra subtraction so reported app time cannot collapse to 0ms when the
 * wall-clock wait had real content (poll sleeps, or any positive duration).
 *
 * Exported for unit tests.
 */
export function clampInfraSubtractionMs(
  wallClockMs: number,
  infraMs: number,
  sleepMs: number,
): number {
  if (wallClockMs <= 0) {
    return 0;
  }
  const appFloorMs = Math.max(sleepMs, 1);
  return Math.min(Math.max(0, infraMs), Math.max(0, wallClockMs - appFloorMs));
}

/**
 * Adaptive poll gap while measuring: never poll faster than the last command
 * took (cloud RTT), and never slower than a normal non-measuring wait.
 *
 * Exported for unit tests.
 */
export function nextMeasuringPollIntervalMs(
  lastCommandDurationMs: number,
): number {
  if (!Number.isFinite(lastCommandDurationMs) || lastCommandDurationMs <= 0) {
    return MEASURING_POLL_INTERVAL_MIN_MS;
  }
  return Math.min(
    MEASURING_POLL_INTERVAL_MAX_MS,
    Math.max(MEASURING_POLL_INTERVAL_MIN_MS, Math.ceil(lastCommandDurationMs)),
  );
}

export function startOverheadTracking(): void {
  if (_tracking) {
    logger.warn(
      'TimerHelper: startOverheadTracking() called while already active — nested measure() calls are not supported; inner call ignored',
    );
    return;
  }
  resetOverheadState();
  _tracking = true;
}

export function addOverhead(ms: number): void {
  if (_tracking) _directMs += ms;
}

export function addOverheadSleep(ms: number): void {
  if (_tracking && ms > 0) _sleepMs += ms;
}

export function recordInfrastructureCommand(durationMs: number): void {
  if (_tracking && durationMs >= 0) {
    _infrastructureCommandDurationsMs.push(durationMs);
  }
}

export function recordFailedPollCommand(durationMs: number): void {
  if (_tracking && durationMs >= 0) {
    _failedPollDurationsMs.push(durationMs);
  }
}

export function recordSuccessPollCommand(durationMs: number): void {
  if (_tracking && durationMs >= 0) {
    _successPollMs = durationMs;
  }
}

export function recordOverheadProbe(durationMs: number): void {
  if (_tracking && durationMs >= 0) {
    _probeMs = durationMs;
  }
}

export function stopOverheadTracking(): OverheadTrackingResult {
  _tracking = false;
  const infraMs = computeAppiumInfraOverheadMs({
    directMs: _directMs,
    sleepMs: _sleepMs,
    infrastructureCommandDurationsMs: _infrastructureCommandDurationsMs,
    failedPollDurationsMs: _failedPollDurationsMs,
    successPollMs: _successPollMs,
    probeMs: _probeMs,
  });
  const sleepMs = _sleepMs;
  resetOverheadState();
  return { infraMs, sleepMs };
}

export function isOverheadTrackingActive(): boolean {
  return _tracking;
}

/**
 * Runs `fn` without feeding its Appium commands into the active overhead
 * accumulator. Use for harness work whose whole duration is excluded from
 * running timers separately (see `TimerStore.excludeFromActiveTimers`), so
 * its polls are not subtracted a second time.
 */
export async function withOverheadTrackingSuspended<TResult>(
  fn: () => Promise<TResult>,
): Promise<TResult> {
  const wasTracking = _tracking;
  _tracking = false;
  try {
    return await fn();
  } finally {
    _tracking = wasTracking;
  }
}

class AppiumUtilities {
  private static isTransientIosTerminateError(error: unknown): boolean {
    const message = error instanceof Error ? error.message : String(error);
    return IOS_TERMINATE_TRANSIENT_ERROR_PATTERNS.some((pattern) =>
      message.includes(pattern),
    );
  }

  /**
   * iOS `terminateApp` intermittently fails in CI when WDA briefly drops the
   * transport. We retry transient connection/session errors before launch so we
   * do not fail the whole spec during fixture bootstrap.
   */
  private static async terminateIosAppBeforeLaunch(
    bundleId: string,
  ): Promise<void> {
    const drv = getDriver();
    if (!drv) throw new Error('Driver is not available');

    for (
      let attempt = 1;
      attempt <= IOS_PRE_LAUNCH_TERMINATE_MAX_ATTEMPTS;
      attempt++
    ) {
      try {
        await drv.terminateApp(bundleId);
        return;
      } catch (error) {
        const isTransient = this.isTransientIosTerminateError(error);
        const message = error instanceof Error ? error.message : String(error);

        if (isTransient && attempt < IOS_PRE_LAUNCH_TERMINATE_MAX_ATTEMPTS) {
          logger.warn(
            `terminateApp(${bundleId}) transient failure ` +
              `(attempt ${attempt}/${IOS_PRE_LAUNCH_TERMINATE_MAX_ATTEMPTS}); ` +
              `retrying: ${message}`,
          );
          await new Promise((resolve) =>
            setTimeout(resolve, IOS_PRE_LAUNCH_TERMINATE_RETRY_DELAY_MS),
          );
          continue;
        }

        if (isTransient) {
          logger.warn(
            `terminateApp(${bundleId}) still failing after ` +
              `${IOS_PRE_LAUNCH_TERMINATE_MAX_ATTEMPTS} transient attempts; ` +
              `continuing with launch: ${message}`,
          );
          return;
        }

        throw error;
      }
    }
  }

  /**
   * Get the device screen size.
   * @returns The device screen size.
   */
  static async getDeviceScreenSize(): Promise<{
    width: number;
    height: number;
  }> {
    const screenSize = getWindowSize();
    return { width: screenSize.width, height: screenSize.height };
  }

  /**
   * Temporary wait method for the Playwright framework migration to keep the
   * 1:1 to the old Appwright implementation.
   * See: https://github.com/MetaMask/metamask-mobile/blob/dd3323cfabc55c2a3a44509c8b601cb9b218536c/tests/framework/utils/Flows.js#L228
   * @param ms - The time to wait in milliseconds
   * @returns A promise that resolves when the wait is complete
   */
  static async wait(ms: number): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, ms));
  }

  static buildDeviceAccountMapping(): Record<string, string | null> {
    const mapping: Record<string, string | null> = {};

    // Process Android devices
    deviceMatrix.android_devices.forEach((device) => {
      if (device.category === 'high') {
        mapping[device.name] = 'Account 3';
      } else if (device.category === 'low') {
        // Low category Android devices use default Account 1
        mapping[device.name] = 'Account 1';
      }
    });

    // Process iOS devices
    deviceMatrix.ios_devices.forEach((device) => {
      if (device.category === 'high') {
        mapping[device.name] = 'Account 4';
      } else if (device.category === 'low') {
        mapping[device.name] = 'Account 5';
      }
    });

    return mapping;
  }

  /**
   * Account a device uses, looked up by name without its brand. The matrix
   * keeps the BrowserStack name ("Google Pixel 8 Pro") while cloud catalogs and
   * TESTMU_DEVICE often use the short one ("Pixel 8 Pro").
   * Returns `undefined` when the device is not in the matrix.
   */
  static resolveDeviceAccount(deviceName: string): string | null | undefined {
    const withoutBrand = (name: string) =>
      name
        .replace(/^(google|samsung)\s+/i, '')
        .trim()
        .toLowerCase();
    const wanted = withoutBrand(deviceName);

    const match = Object.entries(this.buildDeviceAccountMapping()).find(
      ([name]) => withoutBrand(name) === wanted,
    );
    return match?.[1];
  }

  /**
   * Wait for element to be not visible and throw on failure
   * @param element - The element to wait for
   * @param timeout - The timeout in milliseconds
   */
  static async waitForElementToDisappear(
    element: AppiumElement,
    timeout = 5000,
  ): Promise<void> {
    await element.waitForDisplayed({ reverse: true, timeout });
  }

  static setupChromeDisableFre(): void {
    try {
      execSync(`adb shell am set-debug-app --persistent ${CHROME_PACKAGE}`, {
        stdio: 'pipe',
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      logger.warn(
        `Could not set Chrome as debug app (FRE may show): ${message}`,
      );
    }

    try {
      execSync(
        `adb shell "echo 'chrome --disable-fre --no-default-browser-check --no-first-run' > /data/local/tmp/chrome-command-line"`,
        { stdio: 'pipe' },
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      logger.warn(
        `Could not write Chrome command-line (FRE may show): ${message}`,
      );
    }
  }

  static clearChromeData(): void {
    try {
      execSync(`adb shell pm clear ${CHROME_PACKAGE}`, { stdio: 'pipe' });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      logger.warn(
        `Could not clear Chrome data (Chrome may open with existing tabs): ${message}`,
      );
    }
  }

  /**
   * Force-stop Chrome so the next launch reads `/data/local/tmp/chrome-command-line`.
   */
  static forceStopChrome(): void {
    try {
      execSync(`adb shell am force-stop ${CHROME_PACKAGE}`, { stdio: 'pipe' });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      logger.warn(`Could not force-stop Chrome: ${message}`);
    }
  }

  /**
   * Open a URL in Chrome via VIEW intent (bypasses omnibox UI flakiness on CI).
   * Uses `-p` (package) — a bare trailing package name is treated as a component
   * and fails on google_apis emulator Chrome.
   */
  static openUrlInChrome(url: string): void {
    const escapedUrl = url.replace(/"/g, '\\"');
    const attempts = [
      `adb shell am start -a android.intent.action.VIEW -d "${escapedUrl}" -p ${CHROME_PACKAGE}`,
      `adb shell am start -a android.intent.action.VIEW -d "${escapedUrl}" -n ${CHROME_PACKAGE}/com.google.android.apps.chrome.Main`,
    ];
    let lastMessage = '';
    for (const command of attempts) {
      try {
        execSync(command, { stdio: 'pipe' });
        return;
      } catch (error) {
        lastMessage = error instanceof Error ? error.message : String(error);
      }
    }
    throw new Error(`Failed to open URL in Chrome via intent: ${lastMessage}`);
  }

  /**
   * Grant notification permission so Chrome does not block the NTP with the
   * "Chrome notifications make things easier" dialog on google_apis emulators.
   */
  static grantChromeNotificationPermission(): void {
    try {
      execSync(
        `adb shell pm grant ${CHROME_PACKAGE} android.permission.POST_NOTIFICATIONS`,
        { stdio: 'pipe' },
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      logger.warn(
        `Could not grant Chrome POST_NOTIFICATIONS (dialog may show): ${message}`,
      );
    }
  }

  /**
   * Collapse the status bar so heads-up notifications (e.g. Play services)
   * do not cover Chrome's omnibox on CI emulators.
   */
  static collapseStatusBar(): void {
    AppiumUtilities.dismissAndroidHeadsUpNotifications();
  }

  /**
   * Dismiss visible heads-up notifications on CI google_apis emulators.
   * The persistent "Enable Google Play services" banner covers in-app controls
   * (e.g. Unlock) and makes UiAutomator2 report them as non-interactive.
   */
  static dismissAndroidHeadsUpNotifications(): void {
    const serial = process.env.ANDROID_DEVICE_UDID?.trim();
    const adb = serial ? `adb -s ${serial}` : 'adb';
    const run = (shellCommand: string): void => {
      try {
        execSync(`${adb} shell ${shellCommand}`, { stdio: 'pipe' });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        logger.debug(
          `dismissAndroidHeadsUpNotifications (${shellCommand}) best-effort failed: ${message}`,
        );
      }
    };

    run('cmd statusbar collapse');
    run('settings put global heads_up_notifications_enabled 0');
    run('am broadcast -a android.intent.action.CLOSE_SYSTEM_DIALOGS');
    // Cancel any posted notifications (Play services banner may already be showing).
    run('cmd notification cancel-all');
    // Swipe the typical heads-up position up to dismiss a visible banner.
    run('input swipe 540 200 540 40 150');
    run('cmd statusbar collapse');
  }

  /**
   * Resolves {@link LaunchArgs} defaults for Playwright + Appium (same logical defaults as
   * `FixtureHelper` Detox Android: fallback ports + URL blacklist + account-activity WS fallback).
   * Callers may override or extend via `launchArgs` (e.g. real ports when `withFixtures` is active).
   */
  private static buildResolvedLaunchArgs(
    { launchArgs }: { launchArgs?: Partial<LaunchArgs> } = {
      launchArgs: {} as Partial<LaunchArgs>,
    },
  ): Record<string, string> {
    const e2eDefaults: Record<string, string> = {
      fixtureServerPort: `${FALLBACK_FIXTURE_SERVER_PORT}`,
      commandQueueServerPort: `${FALLBACK_COMMAND_QUEUE_SERVER_PORT}`,
      detoxURLBlacklistRegex: Utilities.BlacklistURLs,
      mockServerPort: `${FALLBACK_MOCKSERVER_PORT}`,
      [ACCOUNT_ACTIVITY_WS.launchArgKey]: `${ACCOUNT_ACTIVITY_WS.fallbackPort}`,
    };

    const resolved: Record<string, string> = { ...e2eDefaults };
    if (launchArgs) {
      for (const [key, value] of Object.entries(launchArgs)) {
        if (
          APPIUM_START_ACTIVITY_CONTROL_KEYS.has(key as keyof LaunchArgs) ||
          value === undefined ||
          value === ''
        ) {
          continue;
        }
        resolved[key] = typeof value === 'boolean' ? String(value) : value;
      }
    }
    return resolved;
  }

  /**
   * Builds Android string intent extras from {@link LaunchArgs}.
   * Each defined string value is passed as a string extra (`--es`) using the
   * same keys as Detox `launchArgs` / `react-native-launch-arguments`.
   */
  private static buildAndroidIntentExtras(
    { launchArgs }: { launchArgs?: Partial<LaunchArgs> } = {
      launchArgs: {} as Partial<LaunchArgs>,
    },
  ): AndroidIntentExtra[] {
    const resolved = AppiumUtilities.buildResolvedLaunchArgs({
      launchArgs,
    });

    const extras: AndroidIntentExtra[] = [];
    for (const [key, value] of Object.entries(resolved)) {
      if (value === undefined || value === '') {
        continue;
      }
      extras.push(['s', key, String(value)]);
    }

    return extras;
  }

  /**
   * Builds XCUITest process `arguments` for `mobile: launchApp`, consumed by
   * `react-native-launch-arguments` on iOS (must terminate the app before relaunch for args to apply).
   */
  private static buildIosLaunchProcessArguments(
    { launchArgs }: { launchArgs?: Partial<LaunchArgs> } = {
      launchArgs: {} as Partial<LaunchArgs>,
    },
  ): string[] {
    const resolved = AppiumUtilities.buildResolvedLaunchArgs({
      launchArgs,
    });
    const argumentsList: string[] = [];
    for (const [key, value] of Object.entries(resolved)) {
      if (value === undefined || value === '') {
        continue;
      }
      argumentsList.push(`-${key}`, String(value));
    }
    return argumentsList;
  }

  private static getDevLauncherPackagerUrl(
    platform: 'android' | 'ios',
  ): string {
    const port = getMetroPort();
    const host = platform === 'android' ? '10.0.2.2' : 'localhost';
    return `http://${host}:${port}/index.bundle?platform=${platform}&dev=true&minify=false&disableOnboarding=1`;
  }

  private static getDeepLinkUrl(bundleUrl: string): string {
    return `expo-metamask://expo-development-client/?url=${encodeURIComponent(
      bundleUrl,
    )}`;
  }

  private static setupAndroidMetroReverse(
    currentDeviceDetails: CurrentDeviceDetails,
  ): void {
    const port = getMetroPort();
    const serial = currentDeviceDetails.udid?.trim();
    const adbFlag = serial ? `-s ${serial}` : '';
    withAdbHostLockSync(() => {
      execSync(`adb ${adbFlag} reverse tcp:${port} tcp:${port}`, {
        stdio: 'ignore',
      });
    });
  }

  /**
   * Ensures Metro is running and the platform bundle is built before the dev-client
   * deep link. Without this, cold bundles (60–160s) can land on DevLauncherErrorActivity
   * while FixtureHelper waits for `/state.json`.
   */
  private static async ensureMetroBundleReady(
    platform: 'android' | 'ios',
  ): Promise<void> {
    const port = getMetroPort();
    const statusUrl = `http://127.0.0.1:${port}/status`;
    const bundleUrl = `http://127.0.0.1:${port}/index.bundle?platform=${platform}&dev=true&minify=false&disableOnboarding=1`;
    const deadline = Date.now() + METRO_PREWARM_TIMEOUT_MS;

    while (Date.now() < deadline) {
      try {
        const statusResponse = await fetch(statusUrl);
        const statusBody = await statusResponse.text();
        if (statusResponse.ok && statusBody.includes('running')) {
          break;
        }
      } catch {
        // Metro not ready yet.
      }
      await new Promise((resolve) => setTimeout(resolve, METRO_STATUS_POLL_MS));
    }

    if (Date.now() >= deadline) {
      throw new Error(
        `Metro is not running on port ${port}. Start Metro before Appium smoke tests.`,
      );
    }

    logger.debug(`Pre-warming Metro bundle: ${bundleUrl}`);
    const controller = new AbortController();
    const abortTimer = setTimeout(
      () => controller.abort(),
      METRO_PREWARM_TIMEOUT_MS,
    );
    try {
      const bundleResponse = await fetch(bundleUrl, {
        signal: controller.signal,
      });
      if (!bundleResponse.ok) {
        throw new Error(
          `Metro bundle pre-warm failed with status ${bundleResponse.status}`,
        );
      }
      await bundleResponse.text();
      logger.debug('Metro bundle pre-warm complete');
    } finally {
      clearTimeout(abortTimer);
    }
  }

  /**
   * Launches a local debug Android build via Expo dev-client deep link (no Metro picker).
   * Two steps mirror Detox `launchApp({ url, launchArgs })` and iOS debug launch:
   * 1. MAIN/LAUNCHER with intent extras (fixture ports)
   * 2. `mobile: deepLink` scoped to the app package (avoids system "Open with" chooser)
   */
  private static async launchAppAndroidForDebugBuild(
    currentDeviceDetails: CurrentDeviceDetails,
    { launchArgs }: { launchArgs?: Partial<LaunchArgs> } = {
      launchArgs: {} as Partial<LaunchArgs>,
    },
  ): Promise<void> {
    const drv = getDriver();
    const pkg = currentDeviceDetails.packageName?.trim();
    const activity = currentDeviceDetails.launchableActivity?.trim();
    if (!pkg || !activity) {
      throw new Error(
        'Android debug launch requires packageName and launchableActivity on currentDeviceDetails.',
      );
    }

    this.setupAndroidMetroReverse(currentDeviceDetails);
    await this.ensureMetroBundleReady('android');
    const deepLinkUrl = this.getDeepLinkUrl(
      this.getDevLauncherPackagerUrl('android'),
    );
    const extras = AppiumUtilities.buildAndroidIntentExtras({
      launchArgs,
    });

    await drv.terminateApp(pkg).catch(() => undefined);
    await new Promise((resolve) =>
      setTimeout(resolve, ANDROID_PRE_LAUNCH_SETTLE_MS),
    );

    logger.debug(
      `Launching Android debug app ${pkg}/${activity} with fixture extras`,
    );
    await drv.execute('mobile: startActivity', {
      component: `${pkg}/${activity}`,
      action: 'android.intent.action.MAIN',
      categories: ['android.intent.category.LAUNCHER'],
      stop: true,
      wait: true,
      ...(extras.length > 0 ? { extras } : {}),
    });

    logger.debug(`Opening Android debug deep link in ${pkg}: ${deepLinkUrl}`);
    await executeMobileDeepLink(deepLinkUrl, { package: pkg });
    await new Promise((resolve) =>
      setTimeout(resolve, ANDROID_POST_DEEPLINK_SETTLE_MS),
    );
  }

  /**
   * Launches a local debug iOS build: XCUITest launchApp then Expo dev-client deep link.
   */
  private static async launchAppIOSForDebugBuild(
    currentDeviceDetails: CurrentDeviceDetails,
    { launchArgs }: { launchArgs?: Partial<LaunchArgs> } = {
      launchArgs: {} as Partial<LaunchArgs>,
    },
  ): Promise<void> {
    await this.launchAppIOS(currentDeviceDetails, { launchArgs });

    const deepLinkUrl = this.getDeepLinkUrl(
      this.getDevLauncherPackagerUrl('ios'),
    );
    logger.debug(`Opening iOS debug deep link: ${deepLinkUrl}`);
    await executeMobileDeepLink(deepLinkUrl);
  }

  /**
   *
   * @param currentDeviceDetails - The current device details
   * @param { launchArgs } - The launch arguments
   * @returns A promise that resolves when the app is launched
   */
  private static async launchAppAndroid(
    currentDeviceDetails: CurrentDeviceDetails,
    { launchArgs }: { launchArgs?: Partial<LaunchArgs> } = {
      launchArgs: {} as Partial<LaunchArgs>,
    },
  ): Promise<void> {
    const drv = getDriver();
    if (!drv) throw new Error('Driver is not available');

    const pkg = currentDeviceDetails.packageName?.trim();
    const activity = currentDeviceDetails.launchableActivity?.trim();
    if (!pkg || !activity) {
      throw new Error(
        `Android launch requires non-empty packageName and launchableActivity on currentDeviceDetails (set tests/playwright.config.ts use.app.packageName and use.app.launchableActivity). Got packageName="${currentDeviceDetails.packageName}", launchableActivity="${currentDeviceDetails.launchableActivity}".`,
      );
    }

    const extras = AppiumUtilities.buildAndroidIntentExtras({
      launchArgs,
    });
    const stop = launchArgs?.stop ?? true;
    const wait = launchArgs?.wait ?? true;

    // Mirror iOS: terminate before launch so `-W -S` startActivity is not stuck on a hung process.
    await drv.terminateApp(pkg).catch(() => undefined);
    await new Promise((resolve) =>
      setTimeout(resolve, ANDROID_PRE_LAUNCH_SETTLE_MS),
    );

    logger.debug(`Launching Android app ${pkg}/${activity}`);
    await drv.execute('mobile: startActivity', {
      component: `${pkg}/${activity}`,
      action: 'android.intent.action.MAIN',
      categories: ['android.intent.category.LAUNCHER'],
      stop,
      wait,
      ...(extras.length > 0 ? { extras } : {}),
    });
  }

  /**
   * Launches the iOS app under test with {@link LaunchArgs} via XCUITest `mobile: launchApp`.
   * Terminates first so process `arguments` are not ignored when the app was already running.
   *
   * @param currentDeviceDetails - The current device details
   * @param { launchArgs } - The launch arguments
   * @returns A promise that resolves when the app is launched
   */
  private static async launchAppIOS(
    currentDeviceDetails: CurrentDeviceDetails,
    { launchArgs }: { launchArgs?: Partial<LaunchArgs> } = {
      launchArgs: {} as Partial<LaunchArgs>,
    },
  ): Promise<void> {
    const bundleId = currentDeviceDetails.appId;
    if (!bundleId) {
      throw new Error('app id is not available for iOS launch');
    }

    const drv = getDriver();
    if (!drv) throw new Error('Driver is not available');

    const argumentsList = AppiumUtilities.buildIosLaunchProcessArguments({
      launchArgs,
    });

    logger.debug(`Launching iOS app ${bundleId}`);
    lastIosLaunchArguments = argumentsList;
    await AppiumUtilities.terminateIosAppBeforeLaunch(bundleId);
    if (IOS_PRE_LAUNCH_SETTLE_MS > 0) {
      await new Promise((resolve) =>
        setTimeout(resolve, IOS_PRE_LAUNCH_SETTLE_MS),
      );
    }

    await drv.execute('mobile: launchApp', {
      bundleId,
      ...(argumentsList.length > 0 ? { arguments: argumentsList } : {}),
    });
  }

  static async relaunchTerminatedApp(
    currentDeviceDetails: CurrentDeviceDetails,
  ): Promise<void> {
    const drv = getDriver();
    if (!drv) throw new Error('Driver is not available');

    if (currentDeviceDetails.platform === 'ios') {
      const bundleId = currentDeviceDetails.appId;
      if (!bundleId) {
        throw new Error('app id is not available for iOS relaunch');
      }
      if (!lastIosLaunchArguments?.length) {
        throw new Error('No iOS fixture launch arguments stored');
      }
      logger.debug(`Relaunching iOS app ${bundleId}`);
      await drv.execute('mobile: launchApp', {
        bundleId,
        arguments: lastIosLaunchArguments,
      });
      return;
    }

    const packageName = currentDeviceDetails.packageName;
    if (!packageName) {
      throw new Error('Package name is not available');
    }
    logger.debug(`Activating app: ${packageName}`);
    await drv.activateApp(packageName);
  }

  /**
   * Launch an app
   * @param currentDeviceDetails - The current device details
   * @param { launchArgs } - The launch arguments
   * @returns A promise that resolves when the app is launched
   */
  static async launchApp(
    currentDeviceDetails: CurrentDeviceDetails,
    { launchArgs }: { launchArgs?: Partial<LaunchArgs> } = {
      launchArgs: {} as Partial<LaunchArgs>,
    },
  ): Promise<void> {
    if (!currentDeviceDetails?.packageName && !currentDeviceDetails?.appId) {
      throw new Error('Package name or app id is not available');
    }

    const platform = currentDeviceDetails.platform as 'android' | 'ios';
    const useDebugDeepLinkLaunch = !isReleaseE2eArtifactForPlatform(platform);

    if (currentDeviceDetails.platform === 'android') {
      if (useDebugDeepLinkLaunch) {
        await this.launchAppAndroidForDebugBuild(currentDeviceDetails, {
          launchArgs,
        });
      } else {
        await this.launchAppAndroid(currentDeviceDetails, {
          launchArgs,
        });
      }
    } else if (currentDeviceDetails.platform === 'ios') {
      if (useDebugDeepLinkLaunch) {
        await this.launchAppIOSForDebugBuild(currentDeviceDetails, {
          launchArgs,
        });
      } else {
        await this.launchAppIOS(currentDeviceDetails, { launchArgs });
      }
    } else {
      throw new Error('Unsupported platform');
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
}

// Change this once we use functions for the AppiumElement Utils
export default AppiumUtilities;
