import { useMemo } from 'react';
import { useStore } from 'react-redux';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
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
import type { PredictVisitEntry } from './visitEntry';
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

/**
 * What a captured tracker keeps: plain data, so a result reported after an
 * app restart can be sent with the visit it started in.
 */
export interface PredictTrackerSnapshot {
  venue?: PredictConfiguredVenue;
  visit?: PredictVisitSnapshot;
  component?: PredictAnalyticsComponent;
}

export interface PredictCapturedTracker extends PredictEventTracker {
  snapshot: PredictTrackerSnapshot;
}

export interface PredictCaptureOptions {
  /** The part of the screen the captured events are about, when it is not
   * the hook's own (an Order sheet opened from a card). */
  component?: PredictAnalyticsComponent;
  /** The entry of a surface outside Predict, used only when there is no
   * visit (wallet homepage, Explore). */
  fallbackEntry?: PredictVisitEntry;
}

export interface PredictAnalytics extends PredictEventTracker {
  /**
   * A tracker that keeps the visit and the Active Venue as they are now
   * (entry point, screen, Venue), for results reported after the surface
   * that started them has closed.
   */
  capture: (options?: PredictCaptureOptions) => PredictCapturedTracker;
  /** A tracker from a captured snapshot, after its surface or process is
   * gone. The shared properties are still resolved when it sends. */
  restore: (snapshot: PredictTrackerSnapshot) => PredictEventTracker;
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
interface PredictTrackerSources {
  getState: () => RootState;
  queryClient: Pick<QueryClient, 'getQueryData'>;
  analytics: Pick<
    ReturnType<typeof useAnalytics>,
    'trackEvent' | 'createEventBuilder'
  >;
}

const readReadyActiveVenue = (
  state: RootState,
): PredictConfiguredVenue | undefined => {
  const activeVenue = selectActiveVenue(state);
  return activeVenue.status === 'ready' ? activeVenue.venue : undefined;
};

/**
 * The one sender behind every Predict event: it adds the shared properties
 * as of now and drops what the seam refuses.
 */
const createTracker = (
  { getState, queryClient, analytics }: PredictTrackerSources,
  readVisit: () => PredictVisitSnapshot | undefined,
  readVenue: () => PredictConfiguredVenue | undefined,
  component: PredictAnalyticsComponent | undefined,
): PredictEventTracker['trackEvent'] =>
  function trackPredictEvent(event, properties = {}, options = {}) {
    const state = getState();
    const venue = properties.venue ?? readVenue();
    if (venue === undefined) {
      DevLogger.log(
        '[PredictAnalytics] Dropped event while the Active Venue resolves',
        { event },
      );
      return;
    }
    // The surface that sends the event is not always the Venue it is about
    // (a switch is about the chosen Venue, made from the previous home), so
    // the shared properties describe `sharedVenue` while `venue` stays the
    // subject. `buildPredictEventProperties` takes `venue` from `shared`.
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

/**
 * A tracker from a captured snapshot, for a sender outside any Predict
 * screen (the app-level Order result reporter). Same shared properties, same
 * checks, as `usePredictAnalytics().restore`.
 */
export const restorePredictTracker = (
  sources: PredictTrackerSources,
  snapshot: PredictTrackerSnapshot,
): PredictEventTracker => ({
  trackEvent: createTracker(
    sources,
    () => snapshot.visit,
    () => snapshot.venue ?? readReadyActiveVenue(sources.getState()),
    snapshot.component,
  ),
});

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
    const sources: PredictTrackerSources = {
      getState: () => store.getState(),
      queryClient,
      analytics,
    };
    const readActiveVenue = () => readReadyActiveVenue(store.getState());

    return {
      trackEvent: createTracker(
        sources,
        () => visit?.read(),
        readActiveVenue,
        component,
      ),
      capture: (options = {}) => {
        const visitSnapshot =
          visit?.read() ??
          (options.fallbackEntry
            ? { entry: options.fallbackEntry }
            : undefined);
        // A result reported after a Venue switch still describes the Venue
        // it started on; the live Venue applies only if none was known yet.
        const capturedVenue = readActiveVenue();
        const capturedComponent = options.component ?? component;
        return {
          trackEvent: createTracker(
            sources,
            () => visitSnapshot,
            () => capturedVenue ?? readActiveVenue(),
            capturedComponent,
          ),
          snapshot: {
            ...(capturedVenue ? { venue: capturedVenue } : {}),
            ...(visitSnapshot ? { visit: visitSnapshot } : {}),
            ...(capturedComponent ? { component: capturedComponent } : {}),
          },
        };
      },
      restore: (snapshot) => restorePredictTracker(sources, snapshot),
    };
  }, [analytics, component, queryClient, store, visit]);
};
