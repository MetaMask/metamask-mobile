import type { PredictConfiguredVenue } from '../implementation';
import type { PredictVenueId } from '../types';
import { useVenueSelection } from '../venueSelection';

/** The other selectable Venue, when the user has a choice to switch to. */
export const getSwitchVenue = (
  venueId: PredictVenueId,
  selectableVenues: readonly PredictConfiguredVenue[],
): PredictConfiguredVenue | undefined =>
  selectableVenues.find((venue) => venue !== (venueId as string));

export interface VenueSwitchOffer {
  switchVenue: PredictConfiguredVenue | undefined;
  selectVenue: (venue: PredictConfiguredVenue) => void;
}

/**
 * Whether a Venue switch is offered, and how to make it. The choice and the
 * switch are the venue picker's own, so both behave the same way.
 */
export const useVenueSwitchOffer = (
  venueId: PredictVenueId,
): VenueSwitchOffer => {
  const { selectableVenues, selectVenue } = useVenueSelection();
  return {
    switchVenue: getSwitchVenue(venueId, selectableVenues),
    selectVenue,
  };
};
