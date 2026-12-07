import { createSelector } from 'reselect';
import { selectActiveVenue } from '../implementation/activeVenue';
import { getVenueImplementation } from '../implementation/venueImplementations';
import type { PredictImplementation } from '../implementation/types';

export interface PredictActiveVenueAnalyticsProperties {
  venue?: string;
  predict_implementation?: PredictImplementation;
}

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
