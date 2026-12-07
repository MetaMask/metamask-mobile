import { useMemo } from 'react';
import { useStore } from 'react-redux';
import { useQueryClient } from '@tanstack/react-query';
import DevLogger from '../../../../core/SDKConnect/utils/DevLogger';
import type { RootState } from '../../../../reducers';
import { useAnalytics } from '../../../hooks/useAnalytics/useAnalytics';
import { selectActiveVenue } from '../implementation/activeVenue';
import { marketDataQueries } from '../queries/marketDataQueries';
import type { PredictVenueId } from '../types';
import {
  usePredictVisit,
  type PredictVisitSnapshot,
} from './PredictVisitContext';
import { resolvePredictSharedProperties } from './resolveSharedProperties';
import {
  buildPredictEventProperties,
  isValidPredictSharedProperties,
  type PredictAnalyticsComponent,
  type PredictEventOwnProperties,
} from './sharedProperties';

type PredictEventName = Parameters<
  ReturnType<typeof useAnalytics>['createEventBuilder']
>[0];

export interface PredictEventTracker {
  /**
   * Sends a Predict event with the shared properties. `venue` names the Venue
   * the event is about; without it the Active Venue is used, and nothing is
   * sent while the Active Venue is still resolving.
   */
  trackEvent: (
    event: PredictEventName,
    properties?: PredictEventOwnProperties,
  ) => void;
}

export interface PredictAnalytics extends PredictEventTracker {
  /**
   * A tracker that keeps the visit as it is now (entry point, screen), for
   * results reported after the surface that started them has closed.
   */
  capture: () => PredictEventTracker;
}

export interface UsePredictAnalyticsOptions {
  /** The part of the screen that sends the events. */
  component?: PredictAnalyticsComponent;
}

/**
 * The one way a Predict event is sent. It adds the properties every Predict
 * event carries, read when the event is sent, so a new event never re-does
 * them. Outside Predict there is no visit, so `predict_screen` and
 * `entry_point` are absent.
 */
export const usePredictAnalytics = ({
  component,
}: UsePredictAnalyticsOptions = {}): PredictAnalytics => {
  const store = useStore<RootState>();
  const queryClient = useQueryClient();
  const visit = usePredictVisit();
  const analytics = useAnalytics();

  return useMemo(() => {
    const createTracker = (
      readVisit: () => PredictVisitSnapshot | undefined,
    ): PredictEventTracker['trackEvent'] =>
      function trackPredictEvent(event, properties = {}) {
        const state = store.getState();
        const activeVenue = selectActiveVenue(state);
        const venue =
          properties.venue ??
          (activeVenue.status === 'ready' ? activeVenue.venue : undefined);
        if (venue === undefined) {
          return;
        }
        const shared = resolvePredictSharedProperties({
          venue,
          state,
          venueCatalog: queryClient.getQueryData(
            marketDataQueries.getVenueCatalog(venue as PredictVenueId).queryKey,
          ),
          visit: readVisit(),
          component,
        });
        if (!isValidPredictSharedProperties(shared)) {
          DevLogger.log(
            '[PredictAnalytics] Dropped event with invalid shared properties',
            {
              event,
              shared,
            },
          );
          return;
        }
        analytics.trackEvent(
          analytics
            .createEventBuilder(event)
            .addProperties(buildPredictEventProperties(shared, properties))
            .build(),
        );
      };

    return {
      trackEvent: createTracker(() => visit?.read()),
      capture: () => {
        const snapshot = visit?.read();
        return { trackEvent: createTracker(() => snapshot) };
      },
    };
  }, [analytics, component, queryClient, store, visit]);
};
