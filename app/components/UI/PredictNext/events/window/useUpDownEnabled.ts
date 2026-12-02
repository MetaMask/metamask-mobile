import { KALSHI_VENUE_ID } from '../../adapters/remote/KalshiRemoteAdapter';
import type { PredictVenueId } from '../../types';

/**
 * Whether `venueId` may show live Up/Down windows: only the Kalshi Venue.
 * Another next Venue never does, even when its catalog serves the key
 * `crypto-up-down-live` (Polymarket's static catalog maps it to its own
 * 5-minute series).
 */
export const useUpDownEnabled = (venueId: PredictVenueId): boolean =>
  venueId === KALSHI_VENUE_ID;
