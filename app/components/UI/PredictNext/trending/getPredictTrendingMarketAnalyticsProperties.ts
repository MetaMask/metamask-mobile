import { getPredictionMarketProperties } from '../../Predict/trending/getPredictionMarketProperties';
import { getLegacyMarketVenueProperties } from '../../Predict/utils/legacyVenueAnalytics';
import { PredictEventValues } from '../analytics';
import type { PredictEvent } from '../types';
import { toLegacyMarket } from './internal/legacyMarkets';
import { readNextTrendingEvent } from './internal/nextMarkets';
import type {
  PredictTrendingMarket,
  PredictTrendingMarketAnalyticsProperties,
  PredictTrendingMarketVenueProperties,
} from './types';

/**
 * A market's identity for Explore search `result_clicked` events: id, slug,
 * tags and title, each only when present. Legacy markets keep the same keys
 * and values as before the move (`PredictEventProperties.MARKET_*`). A next
 * Venue's Event has no slug or tags, so it reports its id and title.
 */
export const getPredictTrendingMarketAnalyticsProperties = (
  market: PredictTrendingMarket,
): PredictTrendingMarketAnalyticsProperties => {
  const event = readNextTrendingEvent(market);
  if (event) {
    return { market_id: event.id, market_title: event.title };
  }
  return getPredictionMarketProperties(toLegacyMarket(market));
};

/** A next Venue's Event: the Venue it was served from, its id and title. */
export const getNextEventVenueProperties = (
  event: PredictEvent,
): PredictTrendingMarketVenueProperties => ({
  venue: event.venueId,
  predict_implementation: PredictEventValues.PREDICT_IMPLEMENTATION.NEXT,
  event_id: event.id,
  event_title: event.title,
});

/**
 * The venue of a market shown in Explore, for Explore events. A next
 * Venue's Event reports the Venue it was served from; a legacy market the
 * provider that served it.
 */
export const getPredictTrendingMarketVenueProperties = (
  market: PredictTrendingMarket,
): PredictTrendingMarketVenueProperties => {
  const event = readNextTrendingEvent(market);
  if (event) {
    return getNextEventVenueProperties(event);
  }
  return getLegacyMarketVenueProperties(toLegacyMarket(market));
};
