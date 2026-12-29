import { useCallback, useEffect, useRef } from 'react';
import { useSelector, useStore } from 'react-redux';
import { MetaMetricsEvents } from '../../../../core/Analytics';
import type { RootState } from '../../../../reducers';
import { selectActiveVenue } from '../implementation/activeVenue';
import type { PredictImplementation } from '../implementation/types';
import { getVenueImplementation } from '../implementation/venueImplementations';
import type { PredictVenueId } from '../types';
import type { PredictAnalyticsComponent } from './sharedProperties';
import { usePredictAnalytics } from './usePredictAnalytics';
import {
  describeBlockedAction,
  toPredictAnalyticsVenue,
  type PredictAttemptedAction,
  type PredictResolutionOffered,
  type PredictVenueUnavailableReport,
} from './venueEvents';
import { takeResolvedVenueChange } from './venueSelectionChange';

/**
 * Sends `Predict Venue Unavailable` once per mounted view for each distinct
 * report. Pass the report the screen is rendering, or `undefined` while it
 * renders the Venue: the event follows what the user sees, never a second
 * availability check.
 */
export const useTrackVenueUnavailable = (
  report: PredictVenueUnavailableReport | undefined,
): void => {
  const { trackEvent } = usePredictAnalytics();
  const sent = useRef(new Set<string>());
  const venue = report ? toPredictAnalyticsVenue(report.venueId) : undefined;
  const key = report
    ? [
        report.venueId,
        report.reason,
        report.catalogReason,
        report.attemptedAction,
      ].join(':')
    : undefined;

  useEffect(() => {
    if (!report || !key || !venue || sent.current.has(key)) {
      return;
    }
    sent.current.add(key);
    trackEvent(MetaMetricsEvents.PREDICT_VENUE_UNAVAILABLE, {
      venue,
      unavailable_reason: report.reason,
      catalog_unavailable_reason: report.catalogReason,
      attempted_action: report.attemptedAction,
    });
    // `key` stands for the report's fields.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, trackEvent, venue]);
};

export type ReportBlockedAction = (
  error: unknown,
  attemptedAction: PredictAttemptedAction,
  options?: {
    resolutionOffered?: PredictResolutionOffered;
    /**
     * Groups repeats that are one attempt (a quote refused again as the
     * amount changes). Without it every call is its own attempt.
     */
    attemptKey?: string;
  },
) => void;

/**
 * Reports an error a surface already shows as `Predict Blocked`, when it
 * blocks the action: an action the user tried and was told they cannot do
 * here. Failures that are not refusals send nothing. Call it where the
 * error arrives, not where it renders, so a redraw never sends it again.
 * `resetAttempts` forgets `attemptKey`s when the attempt starts over.
 */
export const useReportBlockedAction = (
  venueId: PredictVenueId,
  component?: PredictAnalyticsComponent,
): { reportBlocked: ReportBlockedAction; resetAttempts: () => void } => {
  const store = useStore<RootState>();
  const { trackEvent } = usePredictAnalytics({ component });
  const reportedAttempts = useRef(new Set<string>());

  const reportBlocked = useCallback<ReportBlockedAction>(
    (error, attemptedAction, { resolutionOffered, attemptKey } = {}) => {
      const venue = toPredictAnalyticsVenue(venueId);
      if (!venue) {
        return;
      }
      const properties = describeBlockedAction({
        error,
        venue,
        state: store.getState(),
        attemptedAction,
        resolutionOffered,
      });
      if (!properties) {
        return;
      }
      if (attemptKey !== undefined) {
        const key = `${attemptKey}:${properties.error_code}`;
        if (reportedAttempts.current.has(key)) {
          return;
        }
        reportedAttempts.current.add(key);
      }
      trackEvent(MetaMetricsEvents.PREDICT_BLOCKED, { ...properties, venue });
    },
    [store, trackEvent, venueId],
  );

  const resetAttempts = useCallback(() => reportedAttempts.current.clear(), []);

  return { reportBlocked, resetAttempts };
};

/**
 * Sends the Venue change the app resolved on its own (a new session's
 * regional default, a rollout change), held by Engine init until a Predict
 * visit. A PredictNext Venue reports it from inside its visit, so the event
 * carries the visit's entry point and attribution; a legacy Venue has no
 * visit and reports it from the root route. `forImplementation` says which
 * of the two this caller covers.
 */
export const useReportResolvedVenueChange = (
  forImplementation: PredictImplementation,
): void => {
  const { trackEvent } = usePredictAnalytics();
  const activeVenue = useSelector(selectActiveVenue);

  useEffect(() => {
    if (
      activeVenue.status !== 'ready' ||
      getVenueImplementation(activeVenue.venue) !== forImplementation
    ) {
      return;
    }
    const change = takeResolvedVenueChange();
    if (change) {
      trackEvent(MetaMetricsEvents.PREDICT_VENUE_SELECTION_CHANGED, {
        ...change,
        venue: change.selected_venue,
      });
    }
  }, [activeVenue, forImplementation, trackEvent]);
};
