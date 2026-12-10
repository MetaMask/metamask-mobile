import StorageWrapper from '../../../../../../store/storage-wrapper';
import Logger from '../../../../../../util/Logger';
import type { PredictTrackerSnapshot } from '../../../analytics/usePredictAnalytics';
import type { PredictErrorCode } from '../../../errors';
import type { PredictOrderOutcome } from '../../../services/PredictOrderService';
import type { PredictOrderReceipt } from '../../../types';
import {
  FINAL_ORDER_STATUSES,
  getFailureProperties,
  getReceiptProperties,
  isPreviewRefusalCode,
  type PredictOrderFinalStatus,
  type PredictOrderProperties,
  type PredictOrderStatus,
} from './orderAnalytics';

const STORAGE_KEY = 'predict-next:order-analytics:v1';
/** An order still unreported after this long is forgotten. */
const MAX_PENDING_AGE_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * A submitted order whose result is not reported yet. Holds what the result
 * must carry: the visit, Event details and entry point captured when the
 * sheet opened, and the quote it was submitted with. No identity, token or
 * wallet data: these are the same values the events already send.
 */
export interface PendingOrderReport {
  previewId: string;
  submittedAt: number;
  tracker: PredictTrackerSnapshot;
  /** The order's properties at submit: subject, IDs and the quote. */
  properties: PredictOrderProperties;
  /** Where the retry key of a failed attempt is filed. */
  retryKey: string;
  /** The order's lost reply was reported, so a later result follows it. */
  hasReportedUnknown?: boolean;
  hasReportedReconciliation?: boolean;
}

export type SendOrderEvent = (
  tracker: PredictTrackerSnapshot,
  properties: PredictOrderProperties,
  receipt?: PredictOrderReceipt,
) => void;

const pending = new Map<string, PendingOrderReport>();
/** The last failed attempt per Market and side, for
 * `retry_of_order_attempt_id`. Kept for the process only. */
const failedAttempts = new Map<string, string>();
let loaded: Promise<void> | undefined;

const RETRY_STATUSES: readonly PredictOrderStatus[] = [
  'not_filled',
  'rejected',
  'not_placed',
];

export const getOrderRetryKey = (
  venue: string,
  marketId: string,
  side: string,
): string => `${venue}:${marketId}:${side}`;

/** The attempt to name as `retry_of_order_attempt_id` when the sheet opens
 * again for the same Market and side; read once. */
export const takeFailedOrderAttempt = (
  retryKey: string,
): string | undefined => {
  const attempt = failedAttempts.get(retryKey);
  failedAttempts.delete(retryKey);
  return attempt;
};

const writePending = (): void => {
  const entries = [...pending.values()];
  const write =
    entries.length === 0
      ? StorageWrapper.removeItem(STORAGE_KEY)
      : StorageWrapper.setItem(STORAGE_KEY, JSON.stringify(entries));
  Promise.resolve(write).catch((error: unknown) => {
    Logger.log('PredictNext: could not save pending order analytics', error);
  });
};

const isPendingReport = (value: unknown): value is PendingOrderReport => {
  const entry = value as Partial<PendingOrderReport> | null;
  return (
    typeof entry === 'object' &&
    entry !== null &&
    typeof entry.previewId === 'string' &&
    typeof entry.submittedAt === 'number' &&
    typeof entry.retryKey === 'string' &&
    typeof entry.tracker === 'object' &&
    entry.tracker !== null &&
    typeof entry.properties === 'object' &&
    entry.properties !== null
  );
};

/** Reads the orders a previous process submitted and never reported. */
export const loadPendingOrderReports = async (): Promise<void> => {
  loaded ??= (async () => {
    try {
      const raw = await StorageWrapper.getItem(STORAGE_KEY);
      const entries: unknown = raw ? JSON.parse(raw) : [];
      const now = Date.now();
      if (Array.isArray(entries)) {
        for (const entry of entries) {
          if (
            isPendingReport(entry) &&
            now - entry.submittedAt < MAX_PENDING_AGE_MS &&
            !pending.has(entry.previewId)
          ) {
            pending.set(entry.previewId, entry);
          }
        }
      }
    } catch (error) {
      Logger.log('PredictNext: could not read pending order analytics', error);
    }
  })();
  return loaded;
};

/** Saves the pending reports, only once the previous process's are read, so
 * an order submitted early never overwrites them. */
const persist = (): void => {
  loadPendingOrderReports()
    .then(writePending)
    .catch(() => undefined);
};

/** Files a submitted order, so its result is reported exactly once. A
 * re-approval of the same quote starts a new report. */
export const registerSubmittedOrder = (report: PendingOrderReport): void => {
  pending.set(report.previewId, report);
  persist();
};

const send = (
  entry: PendingOrderReport,
  status: PredictOrderStatus,
  extra: PredictOrderProperties,
  sendEvent: SendOrderEvent,
  receipt?: PredictOrderReceipt,
): void => {
  sendEvent(
    entry.tracker,
    {
      ...entry.properties,
      status,
      time_to_receipt_ms: Date.now() - entry.submittedAt,
      ...extra,
    },
    receipt,
  );
  if (RETRY_STATUSES.includes(status)) {
    const attempt = entry.properties.order_attempt_id;
    if (typeof attempt === 'string') {
      failedAttempts.set(entry.retryKey, attempt);
    }
  }
};

const finish = (previewId: string): void => {
  pending.delete(previewId);
  persist();
};

/**
 * Reports a submitted order's result from the service's resolution: a final
 * receipt status as the API says, or `not_placed`. An expired or changed
 * quote refused at send is `preview_expired`, which the sheet reports
 * itself while it shows the order. Returns whether anything was sent.
 */
export const reportOrderResolution = (
  previewId: string,
  outcome: PredictOrderOutcome,
  isObservedInSheet: boolean,
  sendEvent: SendOrderEvent,
): boolean => {
  const entry = pending.get(previewId);
  if (!entry) {
    return false;
  }
  if (outcome.status === 'settled') {
    const status = outcome.receipt.status as PredictOrderFinalStatus;
    if (!FINAL_ORDER_STATUSES.includes(status)) {
      return false;
    }
    send(
      entry,
      status,
      {
        ...getReceiptProperties(outcome.receipt),
        is_observed_in_sheet: isObservedInSheet,
      },
      sendEvent,
      outcome.receipt,
    );
    finish(previewId);
    return true;
  }
  const refused =
    isPreviewRefusalCode(outcome.code) && !entry.hasReportedUnknown;
  if (refused && isObservedInSheet) {
    // The sheet reports it as preview_expired and re-quotes.
    finish(previewId);
    return false;
  }
  send(
    entry,
    refused ? 'preview_expired' : 'not_placed',
    {
      ...getFailureProperties(outcome.code, 'submit'),
      ...(refused ? {} : { is_observed_in_sheet: isObservedInSheet }),
    },
    sendEvent,
  );
  finish(previewId);
  return true;
};

/**
 * Orders the service's recovery found already in manual review. Discovery
 * resolves those without an `orderResolved` event, so the recovery list is
 * the only signal. No receipt comes with it, so no `operation_id`.
 */
export const reportManualReviewFromRecovery = (
  previewIds: readonly string[],
  sendEvent: SendOrderEvent,
): void => {
  for (const previewId of previewIds) {
    const entry = pending.get(previewId);
    if (entry) {
      send(
        entry,
        'needs_manual_review',
        { is_observed_in_sheet: false },
        sendEvent,
      );
      finish(previewId);
    }
  }
};

/** The sheet proved a submit unsent without the service resolving it. */
export const reportOrderNotPlaced = (
  previewId: string,
  code: PredictErrorCode,
  sendEvent: SendOrderEvent,
): void => {
  const entry = pending.get(previewId);
  if (!entry) {
    return;
  }
  send(
    entry,
    'not_placed',
    { ...getFailureProperties(code, 'submit'), is_observed_in_sheet: true },
    sendEvent,
  );
  finish(previewId);
};

/** The reply was lost: the order may exist. A status, never a failure;
 * a final status follows once known. Sent once per order. */
export const reportOrderResultUnknown = (
  previewId: string,
  sendEvent: SendOrderEvent,
): void => {
  const entry = pending.get(previewId);
  if (!entry || entry.hasReportedUnknown) {
    return;
  }
  entry.hasReportedUnknown = true;
  persist();
  send(entry, 'submit_result_unknown', {}, sendEvent);
};

/** The API is still checking the order, exactly as it says. Once per
 * order; its final status follows. */
export const reportOrderReconciliation = (
  previewId: string,
  operationId: string,
  sendEvent: SendOrderEvent,
): void => {
  const entry = pending.get(previewId);
  if (!entry || entry.hasReportedReconciliation) {
    return;
  }
  entry.hasReportedReconciliation = true;
  persist();
  send(
    entry,
    'reconciliation_required',
    { operation_id: operationId },
    sendEvent,
  );
};

/** For tests. */
export const resetOrderResultReporterForTesting = (): void => {
  pending.clear();
  failedAttempts.clear();
  loaded = undefined;
};
