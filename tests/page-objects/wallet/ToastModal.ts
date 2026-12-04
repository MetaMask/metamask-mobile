import {
  ToastSelectorsIDs,
  ToastSelectorsText,
} from '../../../app/component-library/components/Toast/ToastModal.testIds';
import { TOASTER_TOAST_TEST_ID } from '../../../app/components/Nav/App/ToasterOverlay/ToasterOverlay.constants';
import Assertions from '../../framework/Assertions';
import Gestures from '../../framework/Gestures';
import Matchers from '../../framework/Matchers';
import { sleep } from '../../framework/Utilities';
import type { AppiumElement } from '../../framework/AppiumElement';

const DEFAULT_TOAST_DISMISS_TIMEOUT_MS = 15_000;
const DEFAULT_TOAST_APPEAR_TIMEOUT_MS = 5_000;
const TOAST_POLL_INTERVAL_MS = 250;

class ToastModal {
  /** Legacy component-library toast. */
  get container(): Promise<AppiumElement> {
    return Matchers.getElementByID(ToastSelectorsIDs.CONTAINER);
  }

  /** Design-system Toaster (ToasterOverlay). */
  get designSystemContainer(): Promise<AppiumElement> {
    return Matchers.getElementByID(TOASTER_TOAST_TEST_ID);
  }

  get notificationTitle(): Promise<AppiumElement> {
    return Matchers.getElementByID(ToastSelectorsIDs.NOTIFICATION_TITLE);
  }

  get toastCloseButton(): Promise<AppiumElement> {
    return Matchers.getElementByText(ToastSelectorsText.CLOSE_BUTTON);
  }

  async tapToastCloseButton(): Promise<void> {
    await Gestures.waitAndTap(this.toastCloseButton, {
      elemDescription: 'Toast Modal Close Button',
    });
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

    const visibleToast = await this.pollToastVisible(appearTimeout);
    if (!visibleToast) {
      return;
    }
    try {
      await Assertions.expectElementToNotBeVisible(visibleToast(), {
        description: 'Toast dismissed',
        timeout: dismissTimeout,
      });
    } catch {
      // Toast still visible — continue without failing the test.
    }
  }

  /**
   * Returns a getter for whichever toast (legacy or design-system) is visible,
   * or null. A getter is returned so each assertion gets a fresh element
   * promise instead of reusing one that may be consumed lazily.
   */
  private async findVisibleToast(
    timeout: number,
  ): Promise<(() => Promise<AppiumElement>) | null> {
    const candidates = [() => this.container, () => this.designSystemContainer];
    for (const getToast of candidates) {
      try {
        await Assertions.expectElementToBeVisible(getToast(), { timeout });
        return getToast;
      } catch {
        // try the next one
      }
    }
    return null;
  }

  private async pollToastVisible(
    appearTimeout: number,
  ): Promise<(() => Promise<AppiumElement>) | null> {
    const deadline = Date.now() + appearTimeout;
    while (Date.now() < deadline) {
      const visibleToast = await this.findVisibleToast(TOAST_POLL_INTERVAL_MS);
      if (visibleToast) {
        return visibleToast;
      }
      await sleep(TOAST_POLL_INTERVAL_MS);
    }
    return null;
  }
}

export default new ToastModal();
