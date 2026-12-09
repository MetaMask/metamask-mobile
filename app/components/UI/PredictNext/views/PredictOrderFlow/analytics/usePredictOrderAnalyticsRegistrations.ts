import { useCallback, useEffect, useMemo } from 'react';
import type { ToastRegistration } from '../../../../../Nav/App/ControllerEventToastBridge';
import { MetaMetricsEvents } from '../../../../../../core/Analytics';
import reactQueryService from '../../../../../../core/ReactQueryService';
import { useStore } from 'react-redux';
import type { RootState } from '../../../../../../reducers';
import { analytics } from '../../../../../../util/analytics/analytics';
import { AnalyticsEventBuilder } from '../../../../../../util/analytics/AnalyticsEventBuilder';
import { restorePredictTracker } from '../../../analytics/usePredictAnalytics';
import type {
  PredictOrderServiceOrderResolvedEvent,
  PredictOrderServiceRecoveryChangedEvent,
} from '../../../services/PredictOrderService';
import { ORDER_CONSTANT_PROPERTIES } from './orderAnalytics';
import {
  loadPendingOrderReports,
  reportManualReviewFromRecovery,
  reportOrderResolution,
  type SendOrderEvent,
} from './orderResultReporter';

type OrderResolvedPayload = PredictOrderServiceOrderResolvedEvent['payload'][0];
type RecoveryChangedPayload =
  PredictOrderServiceRecoveryChangedEvent['payload'][0];

/** Sends a Predict Order status from outside any Predict screen. */
const createSendOrderEvent =
  (getState: () => RootState): SendOrderEvent =>
  (snapshot, properties) => {
    restorePredictTracker(
      {
        getState,
        queryClient: reactQueryService.queryClient,
        analytics: {
          trackEvent: (event) => analytics.trackEvent(event),
          createEventBuilder: AnalyticsEventBuilder.createEventBuilder,
        },
      },
      snapshot,
    ).trackEvent(MetaMetricsEvents.PREDICT_ORDER, {
      ...ORDER_CONSTANT_PROPERTIES,
      ...properties,
    });
  };

/**
 * Reports every submitted PredictNext order's result once, wherever it
 * lands: in the sheet, after the sheet closed, or after a restart. Mounted
 * next to the Order notification, outside the Predict navigator, on the same
 * `orderResolved` event: one per operation. After a restart the service
 * restores journaled orders and resolves them through the same event; the one
 * path that does not, an order discovery finds already in manual review,
 * arrives through `recoveryChanged`.
 */
export const usePredictOrderAnalyticsRegistrations =
  (): ToastRegistration[] => {
    const reduxStore = useStore<RootState>();
    const getState = useCallback(() => reduxStore.getState(), [reduxStore]);
    useEffect(() => {
      loadPendingOrderReports().catch(() => undefined);
    }, []);

    const handleOrderResolved = useCallback(
      (payload: unknown): void => {
        const sendOrderEvent = createSendOrderEvent(getState);
        const { previewId, outcome, presented } =
          payload as OrderResolvedPayload;
        loadPendingOrderReports()
          .then(() => {
            reportOrderResolution(
              previewId,
              outcome,
              presented,
              sendOrderEvent,
            );
          })
          .catch(() => undefined);
      },
      [getState],
    );

    const handleRecoveryChanged = useCallback(
      (payload: unknown): void => {
        const { operations } = payload as RecoveryChangedPayload;
        const manualReview = operations
          .filter((operation) => operation.status === 'needs_manual_review')
          .map((operation) => operation.previewId);
        if (manualReview.length === 0) {
          return;
        }
        const sendOrderEvent = createSendOrderEvent(getState);
        loadPendingOrderReports()
          .then(() => {
            reportManualReviewFromRecovery(manualReview, sendOrderEvent);
          })
          .catch(() => undefined);
      },
      [getState],
    );

    return useMemo(
      () => [
        {
          eventName: 'PredictOrderService:orderResolved',
          handler: handleOrderResolved,
        },
        {
          eventName: 'PredictOrderService:recoveryChanged',
          handler: handleRecoveryChanged,
        },
      ],
      [handleOrderResolved, handleRecoveryChanged],
    );
  };
