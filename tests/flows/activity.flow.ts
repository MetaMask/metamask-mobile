import { createLogger, PlatformDetector } from '../framework';
import { resolveE2EWaitTimeoutMs } from '../framework/Constants';
import { recreateSharedSessionNow } from '../framework/services/appium/sessionRecovery';
import TabBarComponent from '../page-objects/wallet/TabBarComponent';
import {
  dismissToWalletHomePlaywright,
  waitForWalletHomePlaywright,
} from './wallet.flow';

const logger = createLogger({
  name: 'ActivityFlow',
});

/**
 * After MM Pay confirm, settle to wallet home and open Activity.
 *
 * On Android under multi-worker CI, the post-confirm UiAutomator2 session is
 * often already wedged: short-implicit Social probes still burn until the
 * Playwright suite timeout, and in-process recreate never runs because fixture
 * teardown clears the handler first. Recreate the shared session while the
 * handler is still live, then open Activity on a fresh UIA2 session.
 */
export const openActivityAfterMmPaySettlePlaywright = async (
  settleTimeoutMs: number = resolveE2EWaitTimeoutMs(30_000),
): Promise<void> => {
  if (PlatformDetector.isAndroid()) {
    await dismissToWalletHomePlaywright(settleTimeoutMs);
    const newDrv = await recreateSharedSessionNow();
    if (newDrv) {
      logger.info('Recreated WebDriver session before MM Pay Activity open');
    } else {
      logger.warn(
        'No shared-session recreate handler before MM Pay Activity open; continuing',
      );
    }
  } else {
    await waitForWalletHomePlaywright(resolveE2EWaitTimeoutMs(20_000));
  }
  await TabBarComponent.tapActivity();
};
