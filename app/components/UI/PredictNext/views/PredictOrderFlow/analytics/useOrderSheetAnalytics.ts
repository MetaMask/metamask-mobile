import { useCallback, useEffect, useMemo, useRef } from 'react';
import { MetaMetricsEvents } from '../../../../../../core/Analytics';
import {
  usePredictAnalytics,
  type PredictCapturedTracker,
  type PredictTrackerSnapshot,
} from '../../../analytics/usePredictAnalytics';
import type { PredictErrorCode } from '../../../errors';
import type { PredictOrderPreview, PredictOrderReceipt } from '../../../types';
import {
  getFailureProperties,
  getQuoteProperties,
  ORDER_CONSTANT_PROPERTIES,
  type PredictOrderAmountEntryMethod,
  type PredictOrderDismissalMethod,
  type PredictOrderFailureStage,
  type PredictOrderProperties,
  type PredictOrderRefreshTrigger,
  type PredictOrderSheetInteraction,
  type PredictOrderStatus,
} from './orderAnalytics';
import {
  registerSubmittedOrder,
  reportOrderNotPlaced,
  reportOrderReconciliation,
  reportOrderResultUnknown,
  type SendOrderEvent,
} from './orderResultReporter';

/** What the Order sheet's events carry from the moment it opened. */
export interface OrderSheetAnalytics {
  tracker: PredictCapturedTracker;
  /** Subject, `order_attempt_id`, `retry_of_order_attempt_id` and
   * `has_viewed_event_screen`, as of the opening. */
  properties: PredictOrderProperties;
  retryKey: string;
  heldShareCount?: number;
}

/** Sends one Predict Order status with a tracker kept from the opening. */
export const useSendOrderEvent = (): SendOrderEvent => {
  const { restore } = usePredictAnalytics();
  return useCallback<SendOrderEvent>(
    (snapshot: PredictTrackerSnapshot, properties) => {
      restore(snapshot).trackEvent(MetaMetricsEvents.PREDICT_ORDER, {
        ...ORDER_CONSTANT_PROPERTIES,
        ...properties,
      });
    },
    [restore],
  );
};

interface SheetState {
  openedAt: number;
  /** The quote on screen, as it was shown. */
  quote?: PredictOrderProperties;
  clientOrderId?: string;
  /** The requested quote's key, until the quote shows. */
  pendingClientOrderId?: string;
  hasShownQuote: boolean;
  hasEnteredAmount: boolean;
  hasOpenedPriceDetails: boolean;
  hadVenueChange: boolean;
  amountEntryMethod?: PredictOrderAmountEntryMethod;
  refreshTrigger?: PredictOrderRefreshTrigger;
  /** The quotes already reported expired, so each is reported once. */
  expiredPreviewIds: Set<string>;
  isDismissed: boolean;
}

/**
 * The Predict Order funnel of one Order sheet: every status from
 * `sheet_opened` to the result, joined by `order_attempt_id`, and Predict
 * Order Sheet Interacted for taps inside it. Amounts and fees are the
 * quote's, as shown; the result is reported by `orderResultReporter`.
 */
export const useOrderSheetAnalytics = (analytics: OrderSheetAnalytics) => {
  const latestSendOrderEvent = useSendOrderEvent();
  const { restore: latestRestore } = usePredictAnalytics();
  // The senders change identity when the visit context does. The tracker
  // returned below must not: the sheet's quote effect depends on it, and a new
  // identity would abort the quote in flight. Events read the latest senders.
  const sendersRef = useRef({
    sendOrderEvent: latestSendOrderEvent,
    restore: latestRestore,
  });
  sendersRef.current = {
    sendOrderEvent: latestSendOrderEvent,
    restore: latestRestore,
  };
  const sendOrderEvent = useCallback<SendOrderEvent>(
    (snapshot, properties) =>
      sendersRef.current.sendOrderEvent(snapshot, properties),
    [],
  );
  const restore = useCallback(
    (snapshot: PredictTrackerSnapshot) => sendersRef.current.restore(snapshot),
    [],
  );
  const stateRef = useRef<SheetState>({
    openedAt: Date.now(),
    hasShownQuote: false,
    hasEnteredAmount: false,
    hasOpenedPriceDetails: false,
    hadVenueChange: false,
    expiredPreviewIds: new Set(),
    isDismissed: false,
  });

  const track = useCallback(
    (status: PredictOrderStatus, extra: PredictOrderProperties = {}) => {
      const state = stateRef.current;
      sendOrderEvent(analytics.tracker.snapshot, {
        ...analytics.properties,
        ...state.quote,
        ...(state.clientOrderId
          ? { client_order_id: state.clientOrderId }
          : {}),
        status,
        ...extra,
      });
    },
    [analytics, sendOrderEvent],
  );

  useEffect(() => {
    track('sheet_opened');
    // Once per opening: the sheet is keyed per opening.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return useMemo(() => {
    const state = stateRef.current;
    return {
      /** The user changed the amount: keypad, a preset or Max. */
      amountEntered: (method: PredictOrderAmountEntryMethod) => {
        state.hasEnteredAmount = true;
        state.amountEntryMethod = method;
        if (state.hasShownQuote) {
          state.refreshTrigger = 'amount_changed';
        }
      },
      /** A new quote after one was shown: Refresh or Requote. */
      refreshRequested: (trigger: PredictOrderRefreshTrigger) => {
        state.refreshTrigger = trigger;
      },
      /** A quote is requested: once per quote, not per keystroke. */
      previewRequested: (clientOrderId: string) => {
        const trigger = state.refreshTrigger;
        state.refreshTrigger = undefined;
        if (trigger && state.hasShownQuote) {
          track('preview_refreshed', { refresh_trigger: trigger });
        }
        // A new quote: the last one's figures and client_order_id no longer
        // apply; this quote's arrive with preview_viewed.
        state.quote = undefined;
        state.clientOrderId = undefined;
        track('preview_requested', {
          ...(state.amountEntryMethod
            ? { amount_entry_method: state.amountEntryMethod }
            : {}),
        });
        state.pendingClientOrderId = clientOrderId;
      },
      /** A quote is shown. */
      previewViewed: (preview: PredictOrderPreview) => {
        state.clientOrderId = state.pendingClientOrderId;
        state.quote = getQuoteProperties(preview, analytics.heldShareCount);
        state.hasShownQuote = true;
        track('preview_viewed', {
          ...(state.amountEntryMethod
            ? { amount_entry_method: state.amountEntryMethod }
            : {}),
        });
      },
      /** The quote failed, or the phone refused to sign it. */
      previewFailed: (code: PredictErrorCode, reason?: string) => {
        state.quote = undefined;
        track('preview_failed', getFailureProperties(code, 'preview', reason));
      },
      /** The quote on screen expired, or the API refused it as expired or
       * changed when the order was sent. Once per quote. */
      previewExpired: (
        previewId: string,
        code: PredictErrorCode,
        stage: PredictOrderFailureStage,
      ) => {
        if (state.expiredPreviewIds.has(previewId)) {
          return;
        }
        state.expiredPreviewIds.add(previewId);
        track('preview_expired', getFailureProperties(code, stage));
      },
      /** Buy or Cash Out pressed and the order sent. Files the order so its
       * result is reported once, wherever it lands. */
      submitted: (previewId: string) => {
        const submittedAt = Date.now();
        const properties: PredictOrderProperties = {
          ...analytics.properties,
          ...state.quote,
          ...(state.clientOrderId
            ? { client_order_id: state.clientOrderId }
            : {}),
          ...(state.amountEntryMethod
            ? { amount_entry_method: state.amountEntryMethod }
            : {}),
          // Fees on results are the receipt's total only.
          quoted_metamask_fee_usd: undefined,
          quoted_venue_fee_usd: undefined,
          quoted_total_fee_usd: undefined,
        };
        registerSubmittedOrder({
          previewId,
          submittedAt,
          tracker: analytics.tracker.snapshot,
          properties,
          retryKey: analytics.retryKey,
        });
        track('submitted', {
          has_opened_price_details: state.hasOpenedPriceDetails,
          ...(state.amountEntryMethod
            ? { amount_entry_method: state.amountEntryMethod }
            : {}),
        });
      },
      /** The reply was lost; the sheet switches to Keep checking. */
      submitResultUnknown: (previewId: string) => {
        reportOrderResultUnknown(previewId, sendOrderEvent);
      },
      /** The submit was proven unsent. */
      notPlaced: (previewId: string, code: PredictErrorCode) => {
        reportOrderNotPlaced(previewId, code, sendOrderEvent);
      },
      /** A receipt the sheet shows. Final statuses arrive through the
       * service's resolution; a still-checking receipt is reported here. */
      receiptShown: (receipt: PredictOrderReceipt) => {
        if (receipt.status === 'reconciliation_required') {
          reportOrderReconciliation(
            receipt.previewId,
            receipt.operationId,
            sendOrderEvent,
          );
        }
      },
      venueChanged: () => {
        state.hadVenueChange = true;
      },
      interacted: (interaction: PredictOrderSheetInteraction) => {
        if (interaction === 'price_details_opened') {
          state.hasOpenedPriceDetails = true;
        }
        const previewId = state.quote?.preview_id;
        restore({
          ...analytics.tracker.snapshot,
          component: 'order_sheet',
        }).trackEvent(MetaMetricsEvents.PREDICT_ORDER_SHEET_INTERACTED, {
          interaction_type: interaction,
          order_attempt_id: analytics.properties.order_attempt_id,
          order_action: analytics.properties.order_action,
          ...(previewId ? { preview_id: previewId } : {}),
        });
      },
      /** Sheet closed. Once per opening. */
      dismissed: (method: PredictOrderDismissalMethod) => {
        if (state.isDismissed) {
          return;
        }
        state.isDismissed = true;
        track('sheet_dismissed', {
          dismissal_method: method,
          had_preview: state.hasShownQuote,
          had_entered_amount: state.hasEnteredAmount,
          had_venue_change: state.hadVenueChange,
          time_on_screen_ms: Date.now() - state.openedAt,
        });
      },
    };
  }, [analytics, restore, sendOrderEvent, track]);
};

export type OrderSheetTracker = ReturnType<typeof useOrderSheetAnalytics>;
