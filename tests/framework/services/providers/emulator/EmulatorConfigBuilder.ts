import { Platform, type EmulatorConfig } from '../../../types.ts';
import type { ProjectConfig } from '../../common/types.ts';
import { getAppiumHost, getAppiumPort } from '../../appium/AppiumServer.ts';
import { UIAUTOMATOR2_SERVER_REQUEST_TIMEOUT_MS } from '../../../Constants.ts';

function readEnv(name: string): string {
  // `process.env[name]` stays runtime-readable. A direct `process.env.NAME`
  // is inlined by Jest's transform-inline-environment-variables plugin.
  const value = process.env[name];
  return typeof value === 'string' ? value.trim() : '';
}

/**
 * Same path contract as `getDerivedDataPath` in
 * `.github/scripts/qa-automation/appium-runner-prep/wda-derived-data-path.mjs`.
 * CI DerivedData stays inside the workspace so actions/cache can extract it.
 */
function resolveIosWdaDerivedDataPath(): string {
  const override = readEnv('WDA_DERIVED_DATA_PATH');
  if (override) {
    return override;
  }

  const workspace = readEnv('GITHUB_WORKSPACE');
  if (workspace) {
    return `${workspace}/.cache/appium-wda`;
  }

  return `${readEnv('HOME') || '~'}/appium-wda`;
}

function readOptionalPort(envKey: string): number | undefined {
  const raw = process.env[envKey]?.trim();
  if (!raw) {
    return undefined;
  }
  const port = Number(raw);
  if (!Number.isInteger(port) || port <= 0) {
    throw new Error(`Invalid ${envKey} "${raw}". Expected a positive integer.`);
  }
  return port;
}

/**
 * Builder for Emulator WebDriver configuration (local Android/iOS).
 *
 * **App install behavior** (from `use.app.buildPath`):
 * - If set: `globalSetup` runs `adb` / `xcrun simctl` uninstall+install from
 * that path first, then `appium:app` points at the same path for the session.
 * - If unset: `appium:app` is omitted; Android uses package+activity, iOS uses
 * bundleId. The app must already be on the device; install checks run in
 * {@link EmulatorProvider.globalSetup}.
 * - Always `appium:fullReset: false` and `appium:noReset: true` (reset is not
 * done via these caps; see doc). [PLAYWRIGHT_LOCAL_EMULATOR.md](../../../../docs/PLAYWRIGHT_LOCAL_EMULATOR.md)
 */
export class EmulatorConfigBuilder {
  private project: ProjectConfig;

  constructor(project: ProjectConfig) {
    this.project = project;
  }

  /**
   * Build WebDriver configuration for local emulator
   */
  build() {
    const platformName = this.project.use.platform;
    const emulatorDevice = this.project.use.device as EmulatorConfig;
    if (platformName === Platform.ANDROID && !emulatorDevice.udid) {
      throw new Error(
        'Android: resolved adb serial (`udid`) is required for Appium. Set `use.device.udid` (e.g. emulator-5554) or `use.device.name` (AVD) and run through the local emulator `EmulatorProvider` so it can resolve before the session is created.',
      );
    }
    const buildPath = this.project.use.app?.buildPath;
    // - `buildPath` set: pass `appium:app` so Appium installs from that path and
    //   runs tests. Never use `fullReset` here — pairing it with `app` was causing
    //   heavy uninstall/reinstall cycles and flaky sims.
    // - No `buildPath`: omit `appium:app` and target the existing install via
    //   bundleId / package+activity. Install presence is enforced in
    //   `EmulatorProvider.globalSetup()`.
    // - iOS CI: globalSetup already simctl-installs from `buildPath`; set
    //   IOS_APPIUM_USE_BUNDLE_ID_ONLY=true to skip a redundant Appium-side install.
    // - Android CI: globalSetup already adb-installs; set
    //   ANDROID_APPIUM_USE_PACKAGE_ONLY=true to avoid a second install at session start.
    const hasLocalApp = Boolean(buildPath);
    const skipIosAppiumAppInstall =
      platformName === Platform.IOS &&
      process.env.IOS_APPIUM_USE_BUNDLE_ID_ONLY === 'true';
    const skipAndroidAppiumAppInstall =
      platformName === Platform.ANDROID &&
      process.env.ANDROID_APPIUM_USE_PACKAGE_ONLY === 'true';
    const usePreinstalledWda =
      platformName === Platform.IOS &&
      process.env.IOS_WDA_PREINSTALLED === 'true';
    const usePrebuiltWda =
      platformName === Platform.IOS &&
      process.env.USE_PREBUILT_WDA === 'true' &&
      !usePreinstalledWda;

    const androidAdbExecTimeoutMs = 120_000;
    const androidTimeout = androidAdbExecTimeoutMs + 30_000;
    const iosTimeout = usePreinstalledWda
      ? 3 * 60 * 1000
      : usePrebuiltWda
        ? 5 * 60 * 1000
        : 12 * 60 * 1000;
    const connectionRetryTimeout =
      platformName === Platform.ANDROID ? androidTimeout : iosTimeout;
    const androidSystemPort = readOptionalPort(
      'ANDROID_UIAUTOMATOR2_SYSTEM_PORT',
    );
    const androidChromedriverPort = readOptionalPort(
      'ANDROID_CHROMEDRIVER_PORT',
    );
    const androidMjpegServerPort = readOptionalPort(
      'ANDROID_MJPEG_SERVER_PORT',
    );
    // Pool workers each run their own adb server. Without this the single
    // Appium process would drive every session through the default 5037
    // server, so one server fault would kill UiAutomator2 on all emulators.
    const androidAdbPort = readOptionalPort('ANDROID_ADB_SERVER_PORT');
    const iosWdaLocalPort =
      platformName === Platform.IOS
        ? readOptionalPort('IOS_WDA_LOCAL_PORT')
        : undefined;
    const iosMjpegServerPort =
      platformName === Platform.IOS
        ? readOptionalPort('IOS_MJPEG_SERVER_PORT')
        : undefined;

    return {
      hostname: getAppiumHost(),
      port: getAppiumPort(),
      connectionRetryTimeout,
      connectionRetryCount: 0,
      capabilities: {
        'appium:deviceName': emulatorDevice.name,
        'appium:udid': emulatorDevice.udid,
        'appium:automationName':
          platformName === Platform.ANDROID ? 'UIAutomator2' : 'XCUITest',
        'appium:platformVersion': emulatorDevice.osVersion,
        ...(platformName === Platform.ANDROID
          ? {
              'appium:appPackage': this.project.use.app?.packageName,
              'appium:appActivity': this.project.use.app?.launchableActivity,
              'appium:adbExecTimeout': androidAdbExecTimeoutMs,
              // Cap each UiAutomator2 RPC so JS action timeouts are real under a
              // degraded instrumentation session (CI: 15–27s findElement stalls
              // on Social Activity open after MM Pay).
              'appium:uiautomator2ServerRequestTimeout':
                UIAUTOMATOR2_SERVER_REQUEST_TIMEOUT_MS,
              // Fail Chromedriver attach faster than the default when WebView is stuck.
              'appium:androidWebviewConnectTimeout': 60_000,
              // ChromeDriver 111+ rejects clients without this; hang looks like a stuck context switch.
              'appium:chromedriverArgs': ['--remote-allow-origins=*'],
              'appium:recreateChromeDriverSessions': true,
              ...(androidSystemPort === undefined
                ? {}
                : { 'appium:systemPort': androidSystemPort }),
              ...(androidChromedriverPort === undefined
                ? {}
                : { 'appium:chromedriverPort': androidChromedriverPort }),
              ...(androidMjpegServerPort === undefined
                ? {}
                : { 'appium:mjpegServerPort': androidMjpegServerPort }),
              ...(androidAdbPort === undefined
                ? {}
                : { 'appium:adbPort': androidAdbPort }),
            }
          : {
              'appium:bundleId': this.project.use.app?.appId,
              ...(iosWdaLocalPort === undefined
                ? {}
                : { 'appium:wdaLocalPort': iosWdaLocalPort }),
              ...(iosMjpegServerPort === undefined
                ? {}
                : { 'appium:mjpegServerPort': iosMjpegServerPort }),
            }),
        platformName,
        'appium:newCommandTimeout': 300,
        'appium:deviceOrientation': emulatorDevice.orientation,
        ...(hasLocalApp &&
        !skipIosAppiumAppInstall &&
        !skipAndroidAppiumAppInstall
          ? { 'appium:app': buildPath }
          : {}),
        'appium:autoGrantPermissions': true,
        'appium:autoAcceptAlerts': true,
        'appium:fullReset': false,
        'appium:noReset': true,
        'appium:settings[snapshotMaxDepth]': 62,
        'appium:waitForQuiescence': false, // Don't wait for app idle
        'appium:animationCoolOffTimeout': 0, // Skip animation wait
        'appium:reduceMotion': true, // Reduce iOS animations
        'appium:settings[waitForIdleTimeout]': 0, // Don't wait for idle
        ...(usePreinstalledWda
          ? {
              // WDA was simctl-installed in prepare-ios-appium-runner; launch only.
              'appium:usePreinstalledWDA': true,
              'appium:updatedWDABundleId':
                process.env.IOS_WDA_BUNDLE_ID?.trim() ||
                'com.facebook.WebDriverAgentRunner',
              // CI evidence shows intermittent WDA launch/proxy timeouts at 60s/10s.
              // Give the preinstalled path more room on loaded runners.
              'appium:wdaLaunchTimeout': 120_000,
              'appium:wdaConnectionTimeout': 30_000,
              'appium:simulatorStartupTimeout': 180_000,
            }
          : usePrebuiltWda
            ? {
                // Prebuilt WDA on CI: xcodebuild test-without-building (~minutes).
                'appium:wdaLaunchTimeout': 120_000,
                'appium:wdaConnectionTimeout': 30_000,
                // Sim is booted in getDriver(); this covers XCUITest attach on loaded CI hosts.
                'appium:simulatorStartupTimeout': 240_000,
              }
            : {
                // Cold WDA build (local dev / cache miss): allow up to 10 min.
                'appium:wdaLaunchTimeout': 10 * 60_000,
                'appium:simulatorStartupTimeout': 10 * 60_000,
              }),
        // Pin WDA's DerivedData to a fixed path so CI can cache and restore it.
        // When USE_PREBUILT_WDA=true (set by CI after prebuild/cache hit), xcuitest-driver
        // skips xcodebuild entirely and installs+launches the cached WDA binary
        // directly — cutting ~8 min off CI per run. Without it, xcodebuild runs
        // even when DerivedData is present because actions/cache restores files
        // with current timestamps, causing a full rebuild.
        ...(platformName === Platform.IOS
          ? {
              'appium:derivedDataPath': resolveIosWdaDerivedDataPath(),
              'appium:skipLogCapture': true,
              ...(usePreinstalledWda
                ? {
                    'appium:useNewWDA': false,
                    'appium:showXcodeLog': false,
                  }
                : usePrebuiltWda
                  ? {
                      'appium:usePrebuiltWDA': true,
                      // Reuse a WDA instance already listening on the sim (retries / multi-test).
                      'appium:useNewWDA': false,
                      'appium:showXcodeLog': false,
                    }
                  : {}),
            }
          : {}),
        'appium:includeSafariInWebviews': true,
        'appium:settings[actionAcknowledgmentTimeout]': 3000,
        'appium:settings[ignoreUnimportantViews]': true,
        'appium:settings[waitForSelectorTimeout]': 1000,
        'appium:chromedriverAutodownload': true,
        'appium:customSnapshotTimeout': 15, // Snapshot timeout in seconds
        'appium:disableWindowAnimation': true, // Disable animations
        'appium:skipDeviceInitialization': true, // Skip init (faster startup)
      },
    };
  }
}
