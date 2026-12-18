import { PredictErrorCode } from '../../../errors';
import type {
  PredictBuyOrderPreview,
  PredictBuyOrderReceipt,
  PredictSellOrderPreview,
  PredictSellOrderReceipt,
} from '../../../types';
import {
  getFailureProperties,
  getFailureReason,
  getQuoteProperties,
  getReceiptProperties,
} from './orderAnalytics';

const buyPreview = {
  previewId: 'preview-1',
  venueId: 'kalshi',
  marketId: 'M-1',
  side: 'yes',
  action: 'buy',
  estimatedContracts: 41,
  averagePrice: '0.4651',
  limitPrice: '0.47',
  fee: '0.82',
  feeBreakdown: [
    { source: 'venue', amount: '0.41' },
    { source: 'metamask', amount: '0.41' },
  ],
  expiresAt: '2026-12-08T00:00:30.000Z',
  requestedAmount: '20.00',
  orderAmount: '19.07',
  totalDebit: '19.89',
  potentialPayout: '41.00',
  potentialProfit: '21.11',
} as unknown as PredictBuyOrderPreview;

const sellPreview = {
  ...buyPreview,
  action: 'sell',
  estimatedContracts: 25,
  feeBreakdown: [{ source: 'metamask', amount: '0.25' }],
  fee: '0.25',
  requestedContracts: 25,
  estimatedProceeds: '12.50',
  estimatedNetProceeds: '12.25',
} as unknown as PredictSellOrderPreview;

const buyReceipt = {
  operationId: 'op-1',
  previewId: 'preview-1',
  venueId: 'kalshi',
  marketId: 'M-1',
  side: 'yes',
  action: 'buy',
  status: 'filled',
  quotedContracts: 41,
  venueOrderId: 'v-1',
  averageFillPrice: '0.46',
  fee: '0.82',
  chargedFee: '0.41',
  requestedMaxSpend: '20.00',
  filledContracts: '41',
  actualSpend: '19.68',
  payoutExposure: '41.00',
} as unknown as PredictBuyOrderReceipt;

describe('getQuoteProperties', () => {
  it('sends a buy quote as shown, with the fee split the quote returned', () => {
    expect(getQuoteProperties(buyPreview)).toEqual({
      preview_id: 'preview-1',
      share_count: 41,
      share_price: 0.4651,
      limit_price: 0.47,
      quoted_total_fee_usd: 0.82,
      quoted_metamask_fee_usd: 0.41,
      quoted_venue_fee_usd: 0.41,
      amount_usd: 20,
      total_debit_usd: 19.89,
    });
  });

  it('sends a Cash Out as estimated proceeds after fee, not a negative buy', () => {
    const properties = getQuoteProperties(sellPreview, 100);

    expect(properties).toMatchObject({
      share_count: 25,
      amount_usd: 12.25,
      cash_out_fraction: 0.25,
      quoted_total_fee_usd: 0.25,
      quoted_metamask_fee_usd: 0.25,
    });
    expect(properties).not.toHaveProperty('total_debit_usd');
    expect(properties.quoted_venue_fee_usd).toBeUndefined();
  });
});

describe('getReceiptProperties', () => {
  it('carries fills and the total fee on a filled buy', () => {
    expect(getReceiptProperties(buyReceipt)).toEqual({
      operation_id: 'op-1',
      preview_id: 'preview-1',
      total_fee_usd: 0.41,
      filled_share_count: 41,
      average_fill_price: 0.46,
      filled_amount_usd: 19.68,
    });
  });

  it('reports a sell fill as proceeds after fee', () => {
    const receipt = {
      ...buyReceipt,
      action: 'sell',
      status: 'partially_filled',
      filledContracts: '10',
      actualProceeds: '5.00',
      netProceeds: '4.90',
    } as unknown as PredictSellOrderReceipt;

    expect(getReceiptProperties(receipt)).toMatchObject({
      filled_share_count: 10,
      filled_amount_usd: 4.9,
    });
  });

  it.each(['not_filled', 'needs_manual_review'] as const)(
    'sends no fill or failure reason on %s',
    (status) => {
      const properties = getReceiptProperties({ ...buyReceipt, status });

      expect(properties).not.toHaveProperty('filled_share_count');
      expect(properties).not.toHaveProperty('failure_reason');
    },
  );

  it.each([
    ['insufficient_balance', 'insufficient_balance'],
    ['insufficient_position', 'insufficient_position'],
    ['market_closed', 'market_not_tradeable'],
    ['venue_rejected', 'venue_rejected'],
  ] as const)(
    'maps %s to failure_reason %s on a rejected receipt',
    (rejectionCode, failureReason) => {
      const receipt = {
        ...buyReceipt,
        status: 'rejected',
        rejectionCode,
      } as PredictBuyOrderReceipt;

      const properties = getReceiptProperties(receipt);

      expect(properties).toMatchObject({ failure_reason: failureReason });
      expect(properties).not.toHaveProperty('filled_share_count');
    },
  );

  it('sends venue_rejected as failure_reason when a rejected receipt names no reason', () => {
    const receipt = {
      ...buyReceipt,
      status: 'rejected',
    } as PredictBuyOrderReceipt;

    expect(getReceiptProperties(receipt)).toMatchObject({
      failure_reason: 'venue_rejected',
    });
  });
});

describe('failure_reason', () => {
  it.each([
    [PredictErrorCode.INSUFFICIENT_BALANCE, 'insufficient_balance'],
    [PredictErrorCode.ORDER_PREVIEW_MISMATCH, 'preview_mismatch'],
    [PredictErrorCode.VENUE_SIGNING_REFUSED, 'signing_refused'],
    [PredictErrorCode.VENUE_ACCOUNT_NOT_ENABLED, 'account_not_enabled'],
    [PredictErrorCode.MARKET_NOT_TRADEABLE, 'market_not_tradeable'],
    [PredictErrorCode.SERVICE_DEGRADED, 'unknown'],
    [PredictErrorCode.DEPOSIT_FAILED, 'unknown'],
  ])('maps %s to %s', (code, reason) => {
    expect(getFailureReason(code)).toBe(reason);
  });

  it('adds the stage and whether a retry can succeed', () => {
    expect(
      getFailureProperties(PredictErrorCode.NETWORK_ERROR, 'submit'),
    ).toEqual({
      failure_reason: 'network_error',
      failure_stage: 'submit',
      is_retryable: true,
    });
  });
});
