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
  /** Whether the balance read is in flight. A cached balance shown while the
   * screen reads it again is the previous one, so nothing is sent until the
   * read lands. */
  isFetching: boolean;
  /** Whether the user holds an open Position; `undefined` until known. */
  hasOpenPositions: boolean | undefined;
  component?: PredictAnalyticsComponent;
}

/**
 * Sends `Predict Balance Viewed` once per mount of the screen that calls it,
 * when the balance this screen read and the open-Positions answer have both
 * loaded, never from a cached balance still being read again. A refetch,
 * a poll or a redraw sends nothing; leaving and opening the screen again is a
 * new view. Predict Home does not call it: `Predict Home Viewed` carries the
 * balance there.
 */
export const usePredictBalanceViewed = ({
  availableBalance,
  isFetching,
  hasOpenPositions,
  component,
}: UsePredictBalanceViewedOptions): void => {
  const { trackEvent } = usePredictAnalytics({ component });
  const sentRef = useRef(false);

  useEffect(() => {
    if (
      sentRef.current ||
      isFetching ||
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
  }, [availableBalance, hasOpenPositions, isFetching, trackEvent]);
};
