import type { PredictVenueRestriction } from '../types';

/** Where the Predict User is, in the catalog's codes. */
export interface PredictUserLocation {
  /** ISO 3166-1 alpha-2, upper case: `US`. */
  country: string;
  /** ISO 3166-2, upper case: `US-UT`. Absent when only the country is known. */
  region?: string;
}

/**
 * Whether a Venue can be traded here. `venue` blocks every Market of the
 * Venue; `category` blocks only Markets of the Event Category asked about.
 */
export type VenueRestrictionResult =
  | { status: 'allowed' }
  | { status: 'blocked'; scope: 'venue' | 'category' };

const ALLOWED: VenueRestrictionResult = { status: 'allowed' };

const matchesLocation = (
  rule: PredictVenueRestriction,
  location: PredictUserLocation,
): boolean =>
  rule.country === location.country &&
  (rule.effect === 'allow' ||
    rule.region === undefined ||
    rule.region === location.region);

/**
 * Applies a Venue catalog's location rules to one location and one Market's
 * Event Category. With at least one allow rule, a location no allow rule
 * matches is blocked for the whole Venue; without allow rules every location
 * passes. A matching deny rule without categories blocks the whole Venue, and
 * one that lists `category` blocks that Category. Deny wins over allow.
 *
 * An unknown location blocks nothing, and neither does an unknown Category
 * against category rules.
 */
export const evaluateVenueRestrictions = (
  restrictions: readonly PredictVenueRestriction[],
  location: PredictUserLocation | undefined,
  category?: string,
): VenueRestrictionResult => {
  if (!location) {
    return ALLOWED;
  }
  const allowRules = restrictions.filter(({ effect }) => effect === 'allow');
  const isAllowed =
    allowRules.length === 0 ||
    allowRules.some((rule) => matchesLocation(rule, location));
  let isCategoryDenied = false;
  for (const rule of restrictions) {
    if (rule.effect !== 'deny' || !matchesLocation(rule, location)) {
      continue;
    }
    if (rule.categories === undefined) {
      return { status: 'blocked', scope: 'venue' };
    }
    if (category !== undefined && rule.categories.includes(category)) {
      isCategoryDenied = true;
    }
  }
  if (!isAllowed) {
    return { status: 'blocked', scope: 'venue' };
  }
  return isCategoryDenied ? { status: 'blocked', scope: 'category' } : ALLOWED;
};
