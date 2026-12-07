import { useMemo } from 'react';
import { useStore } from 'react-redux';
import { useQueryClient } from '@tanstack/react-query';
import DevLogger from '../../../../core/SDKConnect/utils/DevLogger';
import type { RootState } from '../../../../reducers';
import { useAnalytics } from '../../../hooks/useAnalytics/useAnalytics';
import { selectActiveVenue } from '../implementation/activeVenue';
import type { PredictConfiguredVenue } from '../implementation/types';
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

export interface PredictTrackEventOptions {
  /**
   * The Venue of the surface that sent the event, when it differs from the
   * Venue the event is about: a venue switch is about the chosen Venue but
   * is made from the previous one's home. Every shared property except
   * `venue` then describes this Venue.
   */
  surfaceVenue?: PredictConfiguredVenue;
}

export interface PredictEventTracker {
  /**
   * Sends a Predict event with the shared properties. `venue` names the Venue
   * the event is about; without it the Active Venue is used, and nothing is
   * sent while the Active Venue is still resolving.
   */
  trackEvent: (
    event: PredictEventName,
    properties?: PredictEventOwnProperties,
    options?: PredictTrackEventOptions,
  ) => void;
}

export interface PredictAnalytics extends PredictEventTracker {
  /**
   * A tracker that keeps the visit and the Active Venue as they are now
   * (entry point, screen, Venue), for results reported after the surface
   * that started them has closed.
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
    const readActiveVenue = (): PredictConfiguredVenue | undefined => {
      const activeVenue = selectActiveVenue(store.getState());
      return activeVenue.status === 'ready' ? activeVenue.venue : undefined;
    };
    const createTracker = (
      readVisit: () => PredictVisitSnapshot | undefined,
      readVenue: () => PredictConfiguredVenue | undefined,
    ): PredictEventTracker['trackEvent'] =>
      function trackPredictEvent(event, properties = {}, options = {}) {
        const state = store.getState();
        const venue = properties.venue ?? readVenue();
        if (venue === undefined) {
          DevLogger.log(
            '[PredictAnalytics] Dropped event while the Active Venue resolves',
            { event },
          );
          return;
        }
        const sharedVenue = options.surfaceVenue ?? venue;
        const shared = {
          ...resolvePredictSharedProperties({
            venue: sharedVenue,
            state,
            venueCatalog: queryClient.getQueryData(
              marketDataQueries.getVenueCatalog(sharedVenue as PredictVenueId)
                .queryKey,
            ),
            visit: readVisit(),
            component,
          }),
          venue,
        };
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
      trackEvent: createTracker(() => visit?.read(), readActiveVenue),
      capture: () => {
        const snapshot = visit?.read();
        // A result reported after a Venue switch still describes the Venue
        // it started on; the live Venue applies only if none was known yet.
        const capturedVenue = readActiveVenue();
        return {
          trackEvent: createTracker(
            () => snapshot,
            () => capturedVenue ?? readActiveVenue(),
          ),
        };
      },
    };
  }, [analytics, component, queryClient, store, visit]);
};
