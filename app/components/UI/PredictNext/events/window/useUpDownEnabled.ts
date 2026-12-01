import { useSelector } from 'react-redux';
import { KALSHI_VENUE_ID } from '../../adapters/remote/KalshiRemoteAdapter';
import { selectPredictCryptoUpDownEnabled } from '../../selectors/predictConfig';
import type { PredictVenueId } from '../../types';

/**
 * Whether `venueId` may show live Up/Down windows: the Kalshi Venue with the
 * `venues.kalshi.cryptoUpDown.enabled` flag on. Another next Venue never does,
 * even when its catalog serves the key `crypto-up-down-live` (Polymarket's
 * static catalog maps it to its own 5-minute series).
 */
export const useUpDownEnabled = (venueId: PredictVenueId): boolean => {
  const isFlagOn = useSelector(selectPredictCryptoUpDownEnabled);
  return isFlagOn && venueId === KALSHI_VENUE_ID;
};
