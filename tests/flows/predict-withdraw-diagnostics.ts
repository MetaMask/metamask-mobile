import test from '@playwright/test';
import {
  ConfirmationFooterSelectorIDs,
  ConfirmationRowComponentIDs,
  TransactionPayComponentIDs,
} from '../../app/components/Views/confirmations/ConfirmationView.testIds';
import { createLogger, LogLevel } from '../framework/logger';
import { getDriver } from '../framework/AppiumUtilities';
import Matchers from '../framework/Matchers';
import type { AppiumElement } from '../framework';

const logger = createLogger({
  name: 'PredictWithdrawDiagnostics',
  level: LogLevel.INFO,
});

const REVIEW_PROBE_IDS = [
  'total-row',
  ConfirmationRowComponentIDs.TOTAL,
  'receive-row',
  ConfirmationRowComponentIDs.RECEIVE,
  'total-row-skeleton',
  'bridge-fee-row-skeleton',
  // Current CustomAmount review container id (older probes used review-rows).
  'custom-amount-info-review-rows',
  'alert-message-banner',
  TransactionPayComponentIDs.KEYBOARD_CONTAINER,
  TransactionPayComponentIDs.KEYBOARD_CONTINUE_BUTTON,
  ConfirmationFooterSelectorIDs.CONFIRM_BUTTON,
] as const;

interface ProbeResult {
  id: string;
  exists: boolean;
  enabled?: boolean;
}

const probeElement = async (testId: string): Promise<ProbeResult> => {
  const matched = await Matchers.getElementByID(testId);
  const raw = matched.unwrap();
  const exists = await raw.isExisting();
  if (!exists) {
    return { id: testId, exists: false };
  }

  if (testId === ConfirmationFooterSelectorIDs.CONFIRM_BUTTON) {
    const enabled = await raw.isEnabled();
    return { id: testId, exists: true, enabled };
  }

  return { id: testId, exists: true };
};

const readAssistiveOrAlertText = async (): Promise<string> => {
  const candidates = [
    'alert-message-banner',
    'custom-amount-assistive',
    'inline-alert',
    ConfirmationRowComponentIDs.AMOUNT,
  ];

  for (const testId of candidates) {
    try {
      const matched: AppiumElement = await Matchers.getElementByID(testId);
      const raw = matched.unwrap();
      if (!(await raw.isExisting())) {
        continue;
      }
      const text = (await raw.getText())?.trim();
      if (text) {
        return `${testId}="${text.slice(0, 120)}"`;
      }
    } catch {
      // best-effort
    }
  }

  return 'alert=none';
};

/**
 * One compact readiness line per review-wait attempt. Callers already set a
 * short implicit wait; keep probes sequential and cheap.
 */
export const logPredictWithdrawReviewAttempt = async (
  attempt: number,
): Promise<void> => {
  const probes: ProbeResult[] = [];
  for (const id of REVIEW_PROBE_IDS) {
    probes.push(await probeElement(id));
  }
  const alertText = await readAssistiveOrAlertText();
  const parts = probes.map((probe) => {
    if (!probe.exists) {
      return `${probe.id}=0`;
    }
    if (probe.enabled === undefined) {
      return `${probe.id}=1`;
    }
    return `${probe.id}=1/en=${probe.enabled ? 1 : 0}`;
  });
  logger.info(
    `review-ready attempt=${attempt} ${parts.join(' ')} ${alertText}`,
  );
};

/**
 * Attach screenshot + page source when the review wait fails. Non-throwing
 * attachment errors must not hide the original failure.
 */
export const attachPredictWithdrawReviewFailureDiagnostics =
  async (): Promise<void> => {
    const appiumDriver = getDriver();
    const info = test.info();

    try {
      const screenshot = await appiumDriver.takeScreenshot();
      await info.attach('predict-withdraw-review-not-ready-screenshot', {
        body: Buffer.from(screenshot, 'base64'),
        contentType: 'image/png',
      });
    } catch (error) {
      logger.warn('Failed to attach review-failure screenshot:', error);
    }

    try {
      const pageSource = await appiumDriver.getPageSource();
      await info.attach('predict-withdraw-review-not-ready-page-source', {
        body: pageSource,
        contentType: 'application/xml',
      });
    } catch (error) {
      logger.warn('Failed to attach review-failure page source:', error);
    }
  };
