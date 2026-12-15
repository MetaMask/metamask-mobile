import type { RootState } from '../../../../reducers';
import {
  getVenueEnvironment,
  resolveVenueCapabilities,
} from '../capabilities/venueCapabilities';
import type { PredictConfiguredVenue } from '../implementation/types';
import { getVenueImplementation } from '../implementation/venueImplementations';
import type { PredictVenueId } from '../types';
import { selectPredictAccountReadiness } from '../accountReadiness';
import { getPredictSessionId } from './predictSession';
import type { PredictVisitSnapshot } from './PredictVisitContext';
import type {
  PredictAnalyticsComponent,
  PredictSharedProperties,
} from './sharedProperties';

export interface PredictSharedPropertiesSource {
  /** The Venue the event is about. */
  venue: PredictConfiguredVenue;
  state: RootState;
  /** The Venue catalog as cached, or `undefined` before it is read. */
  venueCatalog: unknown;
  /** The visit the event belongs to; absent outside Predict. */
  visit?: PredictVisitSnapshot;
  component?: PredictAnalyticsComponent;
}

const noop = () => undefined;

/**
 * The shared properties of an event about `venue`, as of now. A Venue served
 * by legacy Predict gets only `venue` and `predict_implementation`.
 */
export const resolvePredictSharedProperties = ({
  venue,
  state,
  venueCatalog,
  visit,
  component,
}: PredictSharedPropertiesSource): PredictSharedProperties => {
  if (getVenueImplementation(venue) === 'legacy') {
    return { venue, predict_implementation: 'legacy' };
  }
  const entry = visit?.entry;
  const capabilities = resolveVenueCapabilities(venue as PredictVenueId, {
    data: venueCatalog,
    isError: false,
    retry: noop,
  });
  return {
    venue,
    predict_implementation: 'next',
    account_readiness: selectPredictAccountReadiness(state, venue),
    entry_point: entry?.entryPoint,
    attribution_source: entry?.attributionSource ?? 'organic',
    utm_source: entry?.utmSource,
    utm_medium: entry?.utmMedium,
    utm_campaign: entry?.utmCampaign,
    predict_screen: visit?.screen,
    predict_component: component,
    predict_session_id: getPredictSessionId(),
    venue_environment: getVenueEnvironment(capabilities) ?? 'unknown',
  };
};
