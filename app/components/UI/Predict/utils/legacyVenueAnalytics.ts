import {
  PredictEventProperties,
  PredictEventValues,
} from '../constants/eventNames';
import { POLYMARKET_PROVIDER_ID } from '../providers/polymarket/constants';
import type { PredictMarket } from '../types';

const { VENUE, PREDICT_IMPLEMENTATION } = PredictEventProperties;

/** The venue and implementation of every event the legacy Predict sends. */
export const LEGACY_PREDICT_VENUE_PROPERTIES = {
  [VENUE]: PredictEventValues.VENUE.POLYMARKET,
  [PREDICT_IMPLEMENTATION]: PredictEventValues.PREDICT_IMPLEMENTATION.LEGACY,
} as const;

/**
 * Adds `venue: polymarket` and `predict_implementation: legacy` to a legacy
 * Predict event's properties. Some event names are shared with the new
 * Predict, which sets both itself: properties that already name either one
 * are returned unchanged, so a sent value is never overwritten and the pair
 * is never mixed.
 */
export const withLegacyPredictVenue = <T extends Record<string, unknown>>(
  properties: T,
): T => {
  if (properties[VENUE] != null || properties[PREDICT_IMPLEMENTATION] != null) {
    return properties;
  }
  return { ...properties, ...LEGACY_PREDICT_VENUE_PROPERTIES };
};

/**
 * The venue properties of a legacy market shown outside Predict, read from
 * the provider that served it. Empty for any provider other than Polymarket,
 * because an unstamped event is better than a wrongly stamped one.
 */
export const getLegacyMarketVenueProperties = (
  market: Pick<PredictMarket, 'providerId'>,
): Partial<typeof LEGACY_PREDICT_VENUE_PROPERTIES> =>
  market.providerId === POLYMARKET_PROVIDER_ID
    ? LEGACY_PREDICT_VENUE_PROPERTIES
    : {};
