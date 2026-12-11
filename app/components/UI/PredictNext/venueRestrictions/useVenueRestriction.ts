import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import { strings } from '../../../../../locales/i18n';
import { useVenueCapabilities } from '../capabilities';
import { formatEventCategory } from '../events/shared/formatting';
import type { PredictVenueId } from '../types';
import {
  evaluateVenueRestrictions,
  type VenueRestrictionResult,
} from './evaluateVenueRestrictions';
import { selectPredictUserLocation } from './predictUserLocation';
import { useRefreshPredictUserLocation } from './predictUserLocationRefresh';

const ALLOWED: VenueRestrictionResult = { status: 'allowed' };

/**
 * Whether `venueId` can be traded where the Predict User is, by its catalog's
 * `restrictions`. Pass the Market's Event Category to include category rules.
 * Allowed while the catalog is not ready or the location is unknown: nothing
 * is blocked up front, and the backend still authorizes every write. Keeps
 * the location fresh while mounted (`useRefreshPredictUserLocation`).
 */
export const useVenueRestriction = (
  venueId: PredictVenueId,
  category?: string,
): VenueRestrictionResult => {
  useRefreshPredictUserLocation(venueId);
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

/** The Category label the unavailable sheet names: the app's copy, else the
 * catalog's Feed Screen title, else the formatted Event Category. */
export const useVenueCategoryLabel = (
  venueId: PredictVenueId,
  category: string | undefined,
): string | undefined => {
  const capabilities = useVenueCapabilities(venueId);
  const trimmed = category?.trim();
  if (!trimmed) {
    return undefined;
  }
  const screenTitle =
    capabilities.status === 'ready'
      ? capabilities.descriptor.screens.find(({ id }) => id === trimmed)?.title
      : undefined;
  return strings(`predict_next.home_categories.${trimmed}`, {
    defaultValue: screenTitle ?? formatEventCategory(trimmed) ?? trimmed,
  });
};
