/**
 * Predict analytics vocabulary for callers outside Predict: event properties
 * and values, including the `ENTRY_POINT` attribution values. Re-exported
 * unchanged from the legacy constants so event names, properties and A/B
 * attribution stay exactly as dashboards expect. Venue and implementation
 * stamping belongs to the Predict analytics owners, not callers.
 */
export {
  PredictEventProperties,
  PredictEventValues,
} from '../../Predict/constants/eventNames';

/**
 * Inside PredictNext, every Predict event goes through `usePredictAnalytics`,
 * which adds the shared properties (`venue`, `predict_implementation`,
 * readiness, entry and visit).
 */
export {
  usePredictAnalytics,
  type PredictAnalytics,
  type PredictEventTracker,
  type UsePredictAnalyticsOptions,
} from './usePredictAnalytics';
export { PredictVisitProvider, usePredictVisit } from './PredictVisitContext';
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
  PredictSharedProperties,
} from './sharedProperties';
