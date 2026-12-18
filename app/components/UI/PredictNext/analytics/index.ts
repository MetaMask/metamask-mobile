/** Analytics keys and values for callers outside Predict, including entry point attribution. */
export { PredictEventProperties, PredictEventValues } from './eventVocabulary';

/**
 * The Active Venue and the implementation serving it, for an event about
 * Predict content whose own venue is not known. Read by callers outside
 * PredictNext whenever it is not the Active Venue that decides the venue.
 */
export {
  selectPredictActiveVenueAnalyticsProperties,
  type PredictActiveVenueAnalyticsProperties,
  type PredictVenueAnalyticsProperties,
} from './activeVenueAnalyticsProperties';

/**
 * Inside PredictNext, every Predict event goes through `usePredictAnalytics`,
 * which adds the shared properties (`venue`, `predict_implementation`,
 * readiness, entry and visit).
 */
export {
  usePredictAnalytics,
  type PredictAnalytics,
  type PredictCaptureOptions,
  type PredictCapturedTracker,
  type PredictEventTracker,
  type PredictTrackerSnapshot,
  type UsePredictAnalyticsOptions,
} from './usePredictAnalytics';
export { PredictVisitProvider, usePredictVisit } from './PredictVisitContext';
export {
  trackPredictClaim,
  type PredictClaimFailureReason,
  type PredictClaimProperties,
} from './claimEvent';
export {
  hasPredictVisitEntry,
  readPredictVisitEntry,
  toPredictVisitEntry,
  type PredictLinkAttribution,
  type PredictVisitEntry,
} from './visitEntry';
export type {
  PredictAccountReadiness,
  PredictAnalyticsComponent,
  PredictAnalyticsEntryPoint,
  PredictAnalyticsScreen,
  PredictAttributionSource,
  PredictEventOwnProperties,
  PredictOrderOriginComponent,
  PredictSharedProperties,
} from './sharedProperties';
export {
  hasViewedPredictEvent,
  markPredictEventViewed,
} from './predictSession';
