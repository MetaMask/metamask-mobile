import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import { useVenueCapabilities } from '../capabilities';
import type { PredictVenueId } from '../types';
import {
  evaluateVenueRestrictions,
  type VenueRestrictionResult,
} from './evaluateVenueRestrictions';
import { selectPredictUserLocation } from './predictUserLocation';

const ALLOWED: VenueRestrictionResult = { status: 'allowed' };

/**
 * Whether `venueId` can be traded where the Predict User is, by its catalog's
 * `restrictions`. Pass the Market's Event Category to include category rules.
 * Allowed while the catalog is not ready or the location is unknown: nothing
 * is blocked up front, and the backend still authorizes every write.
 */
export const useVenueRestriction = (
  venueId: PredictVenueId,
  category?: string,
): VenueRestrictionResult => {
  const capabilities = useVenueCapabilities(venueId);
  const location = useSelector(selectPredictUserLocation);
  const restrictions =
    capabilities.status === 'ready'
      ? capabilities.descriptor.restrictions
      : undefined;
  return useMemo(
    () =>
      restrictions
        ? evaluateVenueRestrictions(restrictions, location, category)
        : ALLOWED,
    [restrictions, location, category],
  );
};

/** Whether the result blocks every Market of the Venue. */
export const isVenueBlocked = (result: VenueRestrictionResult): boolean =>
  result.status === 'blocked' && result.scope === 'venue';
