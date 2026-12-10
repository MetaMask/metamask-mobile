import { TOASTER_TOAST_TEST_ID } from '../../../app/components/Nav/App/ToasterOverlay/ToasterOverlay.constants';
import Assertions from '../../framework/Assertions';
import Matchers from '../../framework/Matchers';
import { sleep } from '../../framework/Utilities';
import type { AppiumElement } from '../../framework/AppiumElement';

const DEFAULT_TOAST_DISMISS_TIMEOUT_MS = 15_000;
const DEFAULT_TOAST_APPEAR_TIMEOUT_MS = 5_000;
const TOAST_POLL_INTERVAL_MS = 250;

class ToastModal {
  /** Design-system Toaster (ToasterOverlay). */
  get designSystemContainer(): Promise<AppiumElement> {
    return Matchers.getElementByID(TOASTER_TOAST_TEST_ID);
  }

  /**
   * If a toast is visible, waits for it to disappear. Otherwise returns
   * immediately. Never fails the test when no toast is shown or dismiss is slow.
   * Used before tapping header back controls that top toasts can cover.
   */
  async waitForToastToDismiss(
    options: {
      timeout?: number;
      appearTimeout?: number;
    } = {},
  ): Promise<void> {
    const dismissTimeout = options.timeout ?? DEFAULT_TOAST_DISMISS_TIMEOUT_MS;
    const appearTimeout =
      options.appearTimeout ?? DEFAULT_TOAST_APPEAR_TIMEOUT_MS;

    const isVisible = await this.pollToastVisible(appearTimeout);
    if (!isVisible) {
      return;
    }
    try {
      await Assertions.expectElementToNotBeVisible(this.designSystemContainer, {
        description: 'Toast dismissed',
        timeout: dismissTimeout,
      });
    } catch {
      // Toast still visible — continue without failing the test.
    }
  }

  private async isToastVisible(timeout: number): Promise<boolean> {
    try {
      await Assertions.expectElementToBeVisible(this.designSystemContainer, {
        timeout,
      });
      return true;
    } catch {
      return false;
    }
  }

  private async pollToastVisible(appearTimeout: number): Promise<boolean> {
    const deadline = Date.now() + appearTimeout;
    while (Date.now() < deadline) {
      if (await this.isToastVisible(TOAST_POLL_INTERVAL_MS)) {
        return true;
      }
      await sleep(TOAST_POLL_INTERVAL_MS);
    }
    return false;
  }
}

export default new ToastModal();
