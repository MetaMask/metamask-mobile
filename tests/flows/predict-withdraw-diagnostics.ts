import test from '@playwright/test';
import { isMockRequestLogEnabled } from '../api-mocking/mock-request-log';
import { getDriver } from '../framework/AppiumUtilities';
import type { AppiumElement } from '../framework';
import { createLogger, LogLevel } from '../framework/logger';
import AlertSystem from '../page-objects/Browser/Confirmations/AlertSystem';
import FooterActions from '../page-objects/Browser/Confirmations/FooterActions';
import TransactionPayConfirmation from '../page-objects/Confirmation/TransactionPayConfirmation';

const logger = createLogger({
  name: 'PredictWithdrawDiagnostics',
  level: LogLevel.INFO,
});

interface ProbeResult {
  id: string;
  exists: boolean;
  enabled?: boolean;
}

type ReviewProbe = readonly [
  label: string,
  locator: () => Promise<AppiumElement>,
];

/**
 * Review-chrome probes built from page-object getters only — a testID change
 * is fixed in the page object, not here.
 */
const REVIEW_PROBES: readonly ReviewProbe[] = [
  ['total', async () => TransactionPayConfirmation.total],
  ['receive', async () => TransactionPayConfirmation.receive],
  ['keyboard', async () => TransactionPayConfirmation.keyboardContainer],
  [
    'keyboard-continue',
    async () => TransactionPayConfirmation.keyboardContinueButton,
  ],
  ['confirm', async () => FooterActions.confirmButton],
  ['inline-alert', async () => AlertSystem.inlineAlert],
];

const probeElement = async (
  label: string,
  locator: () => Promise<AppiumElement>,
): Promise<ProbeResult> => {
  const probedElement = await locator();
  const raw = probedElement.unwrap();
  if (!(await raw.isExisting())) {
    return { id: label, exists: false };
  }

  if (label === 'confirm') {
    return { id: label, exists: true, enabled: await raw.isEnabled() };
  }

  return { id: label, exists: true };
};

const readAssistiveOrAlertText = async (): Promise<string> => {
  const candidates: readonly ReviewProbe[] = [
    ['inline-alert', async () => AlertSystem.inlineAlert],
    ['amount', async () => TransactionPayConfirmation.amount],
  ];

  for (const [label, locator] of candidates) {
    try {
      const raw = (await locator()).unwrap();
      if (!(await raw.isExisting())) {
        continue;
      }
      const text = (await raw.getText())?.trim();
      if (text) {
        return `${label}="${text.slice(0, 120)}"`;
      }
    } catch {
      // best-effort
    }
  }

  return 'alert=none';
};

/**
 * One compact readiness line per review-wait attempt. Gated behind
 * E2E_MOCK_REQUEST_LOG so normal CI pays no extra Appium round-trips inside
 * the confirm budget. Callers already set a short implicit wait; keep probes
 * sequential and cheap.
 */
export const logPredictWithdrawReviewAttempt = async (
  attempt: number,
): Promise<void> => {
  if (!isMockRequestLogEnabled()) {
    return;
  }

  const probes: ProbeResult[] = [];
  for (const [label, locator] of REVIEW_PROBES) {
    probes.push(await probeElement(label, locator));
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
