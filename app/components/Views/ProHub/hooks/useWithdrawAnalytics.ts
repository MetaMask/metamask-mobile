import { useCallback } from 'react';
import { useAnalytics } from '../../../hooks/useAnalytics/useAnalytics';
import { MetaMetricsEvents } from '../../../../core/Analytics/MetaMetrics.events';

export const WITHDRAW_EVENT_TYPES = {
  ROW_VIEWED: 'row_viewed',
  STARTED: 'started',
  REASON_SELECTED: 'reason_selected',
  CONFIRMED: 'confirmed',
  SUCCEEDED: 'succeeded',
  FAILED: 'failed',
  REFERENCE_COPIED: 'reference_copied',
} as const;

export type WithdrawEventType =
  (typeof WITHDRAW_EVENT_TYPES)[keyof typeof WITHDRAW_EVENT_TYPES];

/**
 * Safe properties only. Never pass the consumer name, the address or the
 * full refund ID.
 */
export interface WithdrawEventProperties {
  /** Cancellation reason code, or `skipped`. */
  reason?: string;
  /** Refund amount in the smallest currency unit. */
  amount_unit?: number;
  /** Subscription API error code, for example `E706`. */
  error_code?: string;
  /** Result of a failed withdrawal. */
  result?: string;
  /** Days left in the 14-day window. */
  window_days_left?: number;
}

/**
 * Tracks the Pro withdrawal flow with one event and an `event_type` property.
 *
 * @returns `trackWithdrawEvent`.
 */
export function useWithdrawAnalytics() {
  const analytics = useAnalytics();

  const trackWithdrawEvent = useCallback(
    (
      eventType: WithdrawEventType,
      properties: WithdrawEventProperties = {},
    ) => {
      analytics.trackEvent(
        analytics
          .createEventBuilder(MetaMetricsEvents.PRO_WITHDRAWAL_EVENT)
          .addProperties({ event_type: eventType, ...properties })
          .build(),
      );
    },
    [analytics],
  );

  return { trackWithdrawEvent };
}
