import StorageWrapper from '../../../../../../store/storage-wrapper';
import { PredictErrorCode } from '../../../errors';
import type { PredictOrderReceipt } from '../../../types';
import {
  getOrderRetryKey,
  loadPendingOrderReports,
  registerSubmittedOrder,
  reportOrderReconciliation,
  reportOrderResolution,
  reportManualReviewFromRecovery,
  reportOrderResultUnknown,
  resetOrderResultReporterForTesting,
  takeFailedOrderAttempt,
  type PendingOrderReport,
} from './orderResultReporter';

jest.mock('../../../../../../store/storage-wrapper', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(),
    setItem: jest.fn(),
    removeItem: jest.fn(),
  },
}));

const storage = jest.mocked(StorageWrapper);

const RETRY_KEY = getOrderRetryKey('kalshi', 'M-1', 'yes');

const report = (previewId = 'preview-1'): PendingOrderReport => ({
  previewId,
  submittedAt: Date.now(),
  tracker: {
    venue: 'kalshi',
    visit: { entry: { attributionSource: 'organic' } },
  },
  properties: {
    order_action: 'buy',
    order_attempt_id: 'attempt-1',
    market_id: 'M-1',
    share_count: 41,
    share_price: 0.4651,
  },
  retryKey: RETRY_KEY,
});

const receipt = (status: string): PredictOrderReceipt =>
  ({
    operationId: 'op-1',
    previewId: 'preview-1',
    action: 'buy',
    status,
    fee: '0.82',
    filledContracts: '41',
    averageFillPrice: '0.46',
    actualSpend: '19.68',
  }) as unknown as PredictOrderReceipt;

describe('orderResultReporter', () => {
  const send = jest.fn();

  beforeEach(async () => {
    // Let writes queued by the previous test settle before resetting.
    await new Promise((resolve) => setTimeout(resolve, 0));
    resetOrderResultReporterForTesting();
    jest.clearAllMocks();
    send.mockReset();
    storage.getItem.mockResolvedValue(null);
    storage.setItem.mockResolvedValue(undefined);
    storage.removeItem.mockResolvedValue(undefined);
  });

  it('reports a final status once, as the API says, with the quote at submit', () => {
    registerSubmittedOrder(report());

    reportOrderResolution(
      'preview-1',
      { status: 'settled', receipt: receipt('filled') },
      false,
      send,
    );
    reportOrderResolution(
      'preview-1',
      { status: 'settled', receipt: receipt('filled') },
      false,
      send,
    );

    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][1]).toMatchObject({
      status: 'filled',
      share_count: 41,
      share_price: 0.4651,
      filled_share_count: 41,
      operation_id: 'op-1',
      is_observed_in_sheet: false,
    });
  });

  it('sends submit_result_unknown once and then the final status', () => {
    registerSubmittedOrder(report());

    reportOrderResultUnknown('preview-1', send);
    reportOrderResultUnknown('preview-1', send);
    reportOrderResolution(
      'preview-1',
      { status: 'settled', receipt: receipt('not_filled') },
      true,
      send,
    );

    expect(send.mock.calls.map(([, properties]) => properties.status)).toEqual([
      'submit_result_unknown',
      'not_filled',
    ]);
    expect(send.mock.calls[0][1]).not.toHaveProperty('failure_reason');
    expect(send.mock.calls[0][1]).not.toHaveProperty('operation_id');
    expect(send.mock.calls[1][1]).not.toHaveProperty('failure_reason');
  });

  it('sends reconciliation_required once before the result', () => {
    registerSubmittedOrder(report());

    reportOrderReconciliation('preview-1', 'op-1', send);
    reportOrderReconciliation('preview-1', 'op-1', send);

    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][1]).toMatchObject({
      status: 'reconciliation_required',
      operation_id: 'op-1',
    });
  });

  it('never sends the API interim statuses', () => {
    registerSubmittedOrder(report());

    const sent = reportOrderResolution(
      'preview-1',
      { status: 'settled', receipt: receipt('submitted') },
      true,
      send,
    );

    expect(sent).toBe(false);
    expect(send).not.toHaveBeenCalled();
  });

  it('reports not_placed with its reason and stage', () => {
    registerSubmittedOrder(report());

    reportOrderResolution(
      'preview-1',
      { status: 'not_placed', code: PredictErrorCode.GEO_BLOCKED },
      false,
      send,
    );

    expect(send.mock.calls[0][1]).toMatchObject({
      status: 'not_placed',
      failure_reason: 'geo_blocked',
      failure_stage: 'submit',
      is_observed_in_sheet: false,
    });
  });

  it('reports a quote refused after the sheet closed as preview_expired', () => {
    registerSubmittedOrder(report());

    reportOrderResolution(
      'preview-1',
      { status: 'not_placed', code: PredictErrorCode.PREVIEW_EXPIRED },
      false,
      send,
    );

    expect(send.mock.calls[0][1]).toMatchObject({
      status: 'preview_expired',
      failure_reason: 'preview_expired',
    });
  });

  it('leaves a quote refused in the sheet to the sheet', () => {
    registerSubmittedOrder(report());

    reportOrderResolution(
      'preview-1',
      { status: 'not_placed', code: PredictErrorCode.ORDER_PREVIEW_MISMATCH },
      true,
      send,
    );

    expect(send).not.toHaveBeenCalled();
  });

  it('offers the failed attempt to the next sheet for the same Market and side, once', () => {
    registerSubmittedOrder(report());
    reportOrderResolution(
      'preview-1',
      { status: 'settled', receipt: receipt('rejected') },
      true,
      send,
    );

    expect(takeFailedOrderAttempt(RETRY_KEY)).toBe('attempt-1');
    expect(takeFailedOrderAttempt(RETRY_KEY)).toBeUndefined();
  });

  it('does not offer a filled attempt as a retry', () => {
    registerSubmittedOrder(report());
    reportOrderResolution(
      'preview-1',
      { status: 'settled', receipt: receipt('filled') },
      true,
      send,
    );

    expect(takeFailedOrderAttempt(RETRY_KEY)).toBeUndefined();
  });

  it('reports a result after a restart with what the sheet captured', async () => {
    storage.getItem.mockResolvedValue(JSON.stringify([report()]));

    await loadPendingOrderReports();
    reportOrderResolution(
      'preview-1',
      { status: 'settled', receipt: receipt('filled') },
      false,
      send,
    );

    expect(send.mock.calls[0][0]).toEqual(report().tracker);
    expect(send.mock.calls[0][1]).toMatchObject({
      status: 'filled',
      order_attempt_id: 'attempt-1',
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(storage.removeItem).toHaveBeenCalled();
  });

  it('reports an order recovery found in manual review, once, without inventing an operation', () => {
    registerSubmittedOrder(report());

    reportManualReviewFromRecovery(['preview-1', 'preview-other'], send);
    reportManualReviewFromRecovery(['preview-1'], send);

    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][1]).toMatchObject({
      status: 'needs_manual_review',
      is_observed_in_sheet: false,
    });
    expect(send.mock.calls[0][1]).not.toHaveProperty('operation_id');
  });

  it('never overwrites the previous process reports with an order submitted before they load', async () => {
    let resolveRead: (value: string) => void = () => undefined;
    storage.getItem.mockReturnValue(
      new Promise((resolve) => {
        resolveRead = resolve;
      }),
    );

    registerSubmittedOrder(report('preview-new'));
    await Promise.resolve();
    expect(storage.setItem).not.toHaveBeenCalled();
    resolveRead(JSON.stringify([report('preview-old')]));
    await new Promise((resolve) => setTimeout(resolve, 0));

    const saved = JSON.parse(
      storage.setItem.mock.calls.at(-1)?.[1] as string,
    ) as PendingOrderReport[];
    expect(saved.map((entry) => entry.previewId).sort()).toEqual([
      'preview-new',
      'preview-old',
    ]);
  });

  it('ignores a resolution it never saw submitted', () => {
    reportOrderResolution(
      'preview-unknown',
      { status: 'settled', receipt: receipt('filled') },
      false,
      send,
    );

    expect(send).not.toHaveBeenCalled();
  });
});
