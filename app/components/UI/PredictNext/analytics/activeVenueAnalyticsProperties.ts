import { createSelector } from 'reselect';
import { selectActiveVenue } from '../implementation/activeVenue';
import { getVenueImplementation } from '../implementation/venueImplementations';
import type {
  PredictConfiguredVenue,
  PredictImplementation,
} from '../implementation/types';

/**
 * The venue an event is about and the implementation serving it. `Venue`
 * defaults to a string because a served Venue ID is reported as served.
 */
export interface PredictVenueAnalyticsProperties<
  Venue extends string = string,
> {
  venue?: Venue;
  predict_implementation?: PredictImplementation;
}

export type PredictActiveVenueAnalyticsProperties =
  PredictVenueAnalyticsProperties<PredictConfiguredVenue>;

/**
 * The Active Venue and the implementation serving it, for an event about
 * Predict content whose own venue is not known. Empty while the Active
 * Venue resolves.
 */
export const selectPredictActiveVenueAnalyticsProperties = createSelector(
  selectActiveVenue,
  (activeVenue): PredictActiveVenueAnalyticsProperties =>
    activeVenue.status === 'ready'
      ? {
          venue: activeVenue.venue,
          predict_implementation: getVenueImplementation(activeVenue.venue),
        }
      : {},
);
