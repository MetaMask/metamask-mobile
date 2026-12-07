import { useEffect, useRef } from 'react';
import { MetaMetricsEvents } from '../../../../core/Analytics';
import type { PredictAmount } from '../types';
import { toUsdNumber } from './fundingEvents';
import type { PredictAnalyticsComponent } from './sharedProperties';
import { usePredictAnalytics } from './usePredictAnalytics';

export interface UsePredictBalanceViewedOptions {
  /** The available balance once it has loaded; `undefined` while it loads,
   * fails, or is not read. */
  availableBalance: PredictAmount | undefined;
  /** Whether the user holds an open Position; `undefined` until known. */
  hasOpenPositions: boolean | undefined;
  component?: PredictAnalyticsComponent;
}

/**
 * Sends `Predict Balance Viewed` once per mount of the screen that calls it,
 * when the balance and the open-Positions answer have both loaded. A refetch,
 * a poll or a redraw sends nothing; leaving and opening the screen again is a
 * new view. Predict Home does not call it: `Predict Home Viewed` carries the
 * balance there.
 */
export const usePredictBalanceViewed = ({
  availableBalance,
  hasOpenPositions,
  component,
}: UsePredictBalanceViewedOptions): void => {
  const { trackEvent } = usePredictAnalytics({ component });
  const sentRef = useRef(false);

  useEffect(() => {
    if (
      sentRef.current ||
      availableBalance === undefined ||
      hasOpenPositions === undefined
    ) {
      return;
    }
    sentRef.current = true;
    trackEvent(MetaMetricsEvents.PREDICT_BALANCE_VIEWED, {
      balance_usd: toUsdNumber(availableBalance),
      has_open_positions: hasOpenPositions,
    });
  }, [availableBalance, hasOpenPositions, trackEvent]);
};
