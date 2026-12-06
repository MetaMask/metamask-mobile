import test from '@playwright/test';
import { pageSourceContainsSecrets } from '../framework/ai-locator/ClaudeLocatorRecoveryProvider';
import {
  getDriver,
  isOptionalElementVisible,
} from '../framework/AppiumUtilities';
import type { AppiumElement } from '../framework';
import { createLogger } from '../framework/logger';
import PredictDetailsPage from '../page-objects/Predict/PredictDetailsPage';
import PredictHome from '../page-objects/Predict/PredictHome';
import AccountListBottomSheet from '../page-objects/wallet/AccountListBottomSheet';
import TabBarComponent from '../page-objects/wallet/TabBarComponent';
import ToastModal from '../page-objects/wallet/ToastModal';
import WalletView from '../page-objects/wallet/WalletView';

const logger = createLogger({
  name: 'WalletHomeDiagnostics',
});

export const WALLET_HOME_DIAGNOSTICS_ENV = 'E2E_WALLET_HOME_DIAGNOSTICS';

/** Opt-in diagnostics for wallet-home settle waits (`E2E_WALLET_HOME_DIAGNOSTICS=1`). */
export const isWalletHomeDiagnosticsEnabled = (): boolean =>
  process.env[WALLET_HOME_DIAGNOSTICS_ENV] === '1';

export type ScreenProbeState = readonly [label: string, visible: boolean];

type ScreenProbe = readonly [
  label: string,
  locator: () => Promise<AppiumElement>,
];

/**
 * Screens probed while a wallet-home wait is failing. Built from page-object
 * getters only — a testID change is fixed in the page object, not here.
 */
const SCREEN_PROBES: readonly ScreenProbe[] = [
  ['wallet-header', async () => WalletView.headerRoot],
  ['wallet-container', async () => WalletView.container],
  ['predict-details', async () => PredictDetailsPage.container],
  ['predict-home', async () => PredictHome.container],
  ['tabbar-wallet', async () => TabBarComponent.tabBarWalletButton],
  ['tabbar-activity', async () => TabBarComponent.tabBarActivityButton],
  ['account-list', async () => AccountListBottomSheet.accountList],
  ['toast', async () => ToastModal.container],
];

/** `label=1` for visible, `label=0` for absent — one compact token per screen. */
export const formatScreenProbeLine = (
  states: readonly ScreenProbeState[],
): string =>
  states.map(([label, visible]) => `${label}=${visible ? 1 : 0}`).join(' ');

/**
 * One compact "which screen is visible" line for the current UI state.
 * Probes are sequential Appium round-trips, so callers must keep this behind
 * {@link isWalletHomeDiagnosticsEnabled} — normal CI pays nothing.
 */
export const describeVisibleScreens = async (): Promise<string> => {
  const states: ScreenProbeState[] = [];
  for (const [label, locator] of SCREEN_PROBES) {
    states.push([label, await isOptionalElementVisible(locator, 500)]);
  }
  return formatScreenProbeLine(states);
};

/**
 * Per-attempt diagnostics line for dismiss-to-wallet-home loops. No-op unless
 * E2E_WALLET_HOME_DIAGNOSTICS=1.
 */
export const logWalletHomeAttempt = async (attempt: number): Promise<void> => {
  if (!isWalletHomeDiagnosticsEnabled()) {
    return;
  }
  logger.info(
    `wallet-home attempt=${attempt} ${await describeVisibleScreens()}`,
  );
};

/**
 * Attach screenshot, page source and element states when a wallet-home wait
 * fails. Non-throwing by contract — an attachment failure must not mask the
 * original test failure.
 */
export const attachWalletHomeFailureDiagnostics = async (
  label: string,
): Promise<void> => {
  const appiumDriver = getDriver();
  const info = test.info();

  try {
    const screenshot = await appiumDriver.takeScreenshot();
    await info.attach(`${label}-screenshot`, {
      body: Buffer.from(screenshot, 'base64'),
      contentType: 'image/png',
    });
  } catch (error) {
    logger.warn(`Failed to attach ${label} screenshot:`, error);
  }

  try {
    const pageSource = await appiumDriver.getPageSource();
    if (!pageSourceContainsSecrets(pageSource)) {
      await info.attach(`${label}-page-source`, {
        body: pageSource,
        contentType: 'application/xml',
      });
    }
    await info.attach(`${label}-element-states`, {
      body: await describeVisibleScreens(),
      contentType: 'text/plain',
    });
  } catch (error) {
    logger.warn(`Failed to attach ${label} page source:`, error);
  }
};
