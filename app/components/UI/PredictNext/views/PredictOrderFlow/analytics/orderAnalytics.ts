import type { Json } from '@metamask/type-utils';
import { MetaMetricsEvents } from '../../../../../../core/Analytics';
import { PREDICT_TRADE_FUNNEL_PROPERTIES } from '../../../analytics/sharedProperties';
import type { PredictEventTracker } from '../../../analytics/usePredictAnalytics';
import { PredictErrorCode } from '../../../errors';
import { predictErrorRegistry } from '../../../errors/registry';
import type {
  PredictEvent,
  PredictOrderPreview,
  PredictOrderReceipt,
  PredictOrderRejectionCode,
} from '../../../types';

/** `status` of Predict Order: one step from sheet open to the result. */
export type PredictOrderStatus =
  | 'sheet_opened'
  | 'preview_requested'
  | 'preview_viewed'
  | 'preview_failed'
  | 'preview_refreshed'
  | 'preview_expired'
  | 'sheet_dismissed'
  | 'submitted'
  | 'submit_result_unknown'
  | 'not_placed'
  | 'reconciliation_required'
  | 'filled'
  | 'partially_filled'
  | 'not_filled'
  | 'rejected'
  | 'needs_manual_review';

/** Receipt statuses sent as they are, once per order. The API's interim
 * `pending` and `submitted` are never sent. */
export const FINAL_ORDER_STATUSES = [
  'filled',
  'partially_filled',
  'not_filled',
  'rejected',
  'needs_manual_review',
] as const satisfies readonly PredictOrderStatus[];

export type PredictOrderFinalStatus = (typeof FINAL_ORDER_STATUSES)[number];

export type PredictOrderSheetInteraction =
  | 'price_details_opened'
  | 'venue_terms_opened'
  | 'keep_checking_clicked'
  | 'add_funds_clicked';

export type PredictOrderRefreshTrigger =
  | 'amount_changed'
  | 'expired'
  | 'quote_error'
  | 'signing_refused'
  | 'requote_after_receipt';

export type PredictOrderDismissalMethod =
  | 'back_button'
  | 'swipe'
  | 'hardware_back'
  | 'done'
  | 'add_funds';

export type PredictOrderAmountEntryMethod =
  | 'keypad'
  | 'preset_25'
  | 'preset_50'
  | 'preset_usd_10'
  | 'preset_usd_25'
  | 'preset_usd_50'
  | 'max';

export type PredictOrderFailureStage = 'preview' | 'submit';

export type PredictOrderProperties = Record<string, Json | undefined>;

/**
 * What is being traded, captured when the Order sheet opens: Event details,
 * the Market, the Outcome and, on a sell, the held contracts. Results sent
 * after the sheet closes or the app restarts carry these same values.
 */
export interface PredictOrderSubject {
  order_action: 'buy' | 'sell';
  event_id?: string;
  event_title?: string;
  market_count?: number;
  category?: string;
  market_id: string;
  market_title?: string;
  outcome_id?: string;
  outcome_side: 'yes' | 'no';
  outcome_label?: string;
  game_selection?: string;
  sport?: string;
  competition?: string;
  game_status?: string;
  game_start_time?: string;
  /** Sells only: the contracts held when the sheet opened. */
  held_share_count?: number;
}

/** Event details and Sports details of an Event, for a Predict Order. */
export const getOrderEventDetails = (
  event: PredictEvent,
): Pick<
  PredictOrderSubject,
  | 'event_id'
  | 'event_title'
  | 'market_count'
  | 'category'
  | 'sport'
  | 'competition'
  | 'game_status'
  | 'game_start_time'
> => ({
  event_id: event.id,
  event_title: event.title,
  market_count: event.markets.length,
  ...(event.category ? { category: event.category } : {}),
  ...(event.sports
    ? {
        sport: event.sports.sport.id,
        ...(event.sports.competition
          ? { competition: event.sports.competition.id }
          : {}),
        ...(event.sports.game ? { game_status: event.sports.game.status } : {}),
        ...(event.startsAt ? { game_start_time: event.startsAt } : {}),
      }
    : {}),
});

/** Properties every Predict Order status carries. */
export const ORDER_CONSTANT_PROPERTIES = {
  time_in_force: 'immediate_or_cancel',
  payment_method: 'predict_balance',
} as const;

const toNumber = (value: string | number | null | undefined) => {
  if (value === null || value === undefined) {
    return undefined;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
};

/**
 * The quote as it was shown: contracts, price, amount and fees, exactly as
 * the quote returned them. The fee split is never calculated here; without a
 * reported breakdown only the total is sent.
 */
export const getQuoteProperties = (
  preview: PredictOrderPreview,
  heldShareCount?: number,
): PredictOrderProperties => {
  const venueFee = preview.feeBreakdown.find(
    (component) => component.source === 'venue',
  );
  const metamaskFee = preview.feeBreakdown.find(
    (component) => component.source === 'metamask',
  );
  const quoted: PredictOrderProperties = {
    preview_id: preview.previewId,
    share_count: preview.estimatedContracts,
    share_price: toNumber(preview.averagePrice),
    limit_price: toNumber(preview.limitPrice),
    quoted_total_fee_usd: toNumber(preview.fee),
    quoted_metamask_fee_usd: toNumber(metamaskFee?.amount),
    quoted_venue_fee_usd: toNumber(venueFee?.amount),
  };
  if (preview.action === 'buy') {
    return {
      ...quoted,
      amount_usd: toNumber(preview.requestedAmount),
      total_debit_usd: toNumber(preview.totalDebit),
    };
  }
  return {
    ...quoted,
    amount_usd: toNumber(preview.estimatedNetProceeds),
    ...(heldShareCount && heldShareCount > 0
      ? {
          cash_out_fraction:
            Math.round((preview.requestedContracts / heldShareCount) * 1e4) /
            1e4,
        }
      : {}),
  };
};

// Sell receipts don't supply chargedFee yet. The legacy fee can overstate it.
const getChargedFee = (receipt: PredictOrderReceipt): number | undefined =>
  toNumber(receipt.action === 'buy' ? receipt.chargedFee : undefined);

/** A venue rejection reason as the order's `failure_reason`. `market_closed`
 * shares `market_not_tradeable` with the commit refusal, since both mean the
 * market cannot be traded now. */
const REJECTION_FAILURE_REASONS: Record<PredictOrderRejectionCode, string> = {
  insufficient_balance: 'insufficient_balance',
  insufficient_position: 'insufficient_position',
  market_closed: 'market_not_tradeable',
  venue_rejected: 'venue_rejected',
};

/** A receipt's result properties. The fee is the venue charge, when known; a
 * rejected receipt names the venue's reason as `failure_reason`. */
export const getReceiptProperties = (
  receipt: PredictOrderReceipt,
): PredictOrderProperties => {
  const result: PredictOrderProperties = {
    operation_id: receipt.operationId,
    preview_id: receipt.previewId,
    total_fee_usd: getChargedFee(receipt),
  };
  if (receipt.status === 'rejected') {
    return {
      ...result,
      failure_reason:
        REJECTION_FAILURE_REASONS[receipt.rejectionCode ?? 'venue_rejected'],
    };
  }
  if (receipt.status !== 'filled' && receipt.status !== 'partially_filled') {
    return result;
  }
  return {
    ...result,
    filled_share_count: toNumber(receipt.filledContracts),
    average_fill_price: toNumber(receipt.averageFillPrice),
    filled_amount_usd: toNumber(
      receipt.action === 'buy' ? receipt.actualSpend : receipt.netProceeds,
    ),
  };
};

/** Sends the order status and its matching trade-funnel event, if any. */
export const trackOrderEvent = (
  tracker: PredictEventTracker,
  properties: PredictOrderProperties,
  receipt?: PredictOrderReceipt,
): void => {
  tracker.trackEvent(MetaMetricsEvents.PREDICT_ORDER, {
    ...ORDER_CONSTANT_PROPERTIES,
    ...properties,
  });
  if (properties.status === 'sheet_opened') {
    tracker.trackEvent(MetaMetricsEvents.PREDICT_TRADE_CONSIDERED, {
      ...PREDICT_TRADE_FUNNEL_PROPERTIES,
      order_action: properties.order_action,
      order_attempt_id: properties.order_attempt_id,
    });
  }
  if (receipt?.status === 'filled' || receipt?.status === 'partially_filled') {
    tracker.trackEvent(MetaMetricsEvents.PREDICT_TRADE_COMPLETED, {
      ...PREDICT_TRADE_FUNNEL_PROPERTIES,
      order_action: receipt.action,
      operation_id: receipt.operationId,
      preview_id: receipt.previewId,
      usd_trade_value: toNumber(
        receipt.action === 'buy' ? receipt.actualSpend : receipt.actualProceeds,
      ),
      total_fee_usd: getChargedFee(receipt),
    });
  }
};

const FAILURE_REASONS: Partial<Record<PredictErrorCode, string>> = {
  [PredictErrorCode.INSUFFICIENT_BALANCE]: 'insufficient_balance',
  [PredictErrorCode.INSUFFICIENT_LIQUIDITY]: 'insufficient_liquidity',
  [PredictErrorCode.INSUFFICIENT_POSITION]: 'insufficient_position',
  [PredictErrorCode.QUOTE_UNAVAILABLE]: 'quote_unavailable',
  [PredictErrorCode.BALANCE_UNAVAILABLE]: 'balance_unavailable',
  [PredictErrorCode.POSITION_UNAVAILABLE]: 'position_unavailable',
  [PredictErrorCode.PREVIEW_EXPIRED]: 'preview_expired',
  [PredictErrorCode.ORDER_PREVIEW_MISMATCH]: 'preview_mismatch',
  [PredictErrorCode.ORDER_NOT_FOUND]: 'preview_not_found',
  [PredictErrorCode.MARKET_NOT_FOUND]: 'market_not_found',
  [PredictErrorCode.MARKET_NOT_TRADEABLE]: 'market_not_tradeable',
  [PredictErrorCode.VENUE_SIGNING_REFUSED]: 'signing_refused',
  [PredictErrorCode.UNAUTHENTICATED]: 'unauthenticated',
  [PredictErrorCode.VENUE_ACCOUNT_NOT_ENABLED]: 'account_not_enabled',
  [PredictErrorCode.APP_UPDATE_REQUIRED]: 'app_update_required',
  [PredictErrorCode.GEO_BLOCKED]: 'geo_blocked',
  [PredictErrorCode.VENUE_UNAVAILABLE]: 'venue_unavailable',
  [PredictErrorCode.RATE_LIMITED]: 'rate_limited',
  [PredictErrorCode.NETWORK_ERROR]: 'network_error',
  [PredictErrorCode.INVALID_RESPONSE]: 'invalid_response',
};

/** `failure_reason` from the fixed list; any other failure is `unknown`. */
export const getFailureReason = (code: PredictErrorCode): string =>
  FAILURE_REASONS[code] ?? 'unknown';

/** The failure properties of preview_failed, preview_expired and
 * not_placed. */
export const getFailureProperties = (
  code: PredictErrorCode,
  stage: PredictOrderFailureStage,
  reason: string = getFailureReason(code),
): PredictOrderProperties => ({
  failure_reason: reason,
  failure_stage: stage,
  is_retryable: predictErrorRegistry[code]?.recoverable ?? false,
});

/** An expired or changed quote when placing an order is preview_expired,
 * never a failure. */
export const isPreviewRefusalCode = (code: PredictErrorCode): boolean =>
  code === PredictErrorCode.PREVIEW_EXPIRED ||
  code === PredictErrorCode.ORDER_PREVIEW_MISMATCH;
