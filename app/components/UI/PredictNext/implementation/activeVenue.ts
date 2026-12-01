import { useSelector } from 'react-redux';
import { createSelector } from 'reselect';
import type { RootState } from '../../../../reducers';
import { selectPredictConfig } from '../selectors/predictConfig';
import type { PredictVenueControllerState } from './PredictVenueController';
import { getSelectableVenues } from './resolveActiveVenue';
import type { ActiveVenueResolution } from './types';

const selectPredictVenueControllerState = (
  state: RootState,
): PredictVenueControllerState | undefined =>
  state.engine?.backgroundState?.PredictVenueController;

/** The stored Venue Selection Preference, honored or not. */
export const selectVenueSelectionPreference = createSelector(
  selectPredictVenueControllerState,
  (venueState) => venueState?.venueSelectionPreference ?? null,
);

/**
 * HARDCODED: Predict always resolves to Kalshi, regardless of geolocation,
 * Venue Selection Preference, or rollout config. The real resolver is
 * `resolveActiveVenue` (see `docs/active-venue.md`); restore it to undo this.
 */
const HARDCODED_ACTIVE_VENUE: ActiveVenueResolution = {
  status: 'ready',
  venue: 'kalshi',
  source: 'rollout',
};

/**
 * The Active Venue: the one resolver behind every public API, the root
 * Predict route and availability. See `docs/active-venue.md`.
 */
export const selectActiveVenue = (_state: RootState): ActiveVenueResolution =>
  HARDCODED_ACTIVE_VENUE;

/**
 * Venues a Venue Selection Preference may name right now; empty when there
 * is no choice to offer.
 */
export const selectSelectableVenues = createSelector(
  selectPredictConfig,
  getSelectableVenues,
);

/** Resolves the Active Venue. Callers below the switch use `useNextVenueId`. */
export const useActiveVenue = (): ActiveVenueResolution =>
  useSelector(selectActiveVenue);
