import {
  PredictVenueController,
  type PredictVenueControllerMessenger,
} from '../../../components/UI/PredictNext/implementation/PredictVenueController';
import {
  selectActiveVenue,
  selectVenueSelectionPreference,
} from '../../../components/UI/PredictNext/implementation/activeVenue';
import {
  describeResolvedVenueChange,
  holdResolvedVenueChange,
  takeResolvedVenueChange,
} from '../../../components/UI/PredictNext/analytics/venueSelectionChange';
import { store } from '../../../store';
import type { MessengerClientInitFunction } from '../types';

/**
 * Initialize the PredictVenueController: latch this session's regional
 * default from the Engine-start geolocation fetch, and record every Active
 * Venue `selectActiveVenue` resolves, so the next session can fall back to it
 * whether or not a Predict screen was open.
 *
 * @param request - The request object.
 * @param request.controllerMessenger - The messenger to use for the controller.
 * @param request.persistedState - The persisted state to hydrate from.
 * @param request.getState - Reads the Redux state.
 * @returns The initialized controller.
 */
export const predictVenueControllerInit: MessengerClientInitFunction<
  PredictVenueController,
  PredictVenueControllerMessenger
> = ({ controllerMessenger, persistedState, getState }) => {
  const controller = new PredictVenueController({
    messenger: controllerMessenger,
    state: persistedState.PredictVenueController,
  });
  controller.init();

  // A Venue change the picker did not make (a new session's regional
  // default, a rollout or kill-switch change) is held for the next Predict
  // visit to report. The picker reports its own choice. Compared only once
  // remote flags have loaded: before that `predictConfig` is its default,
  // and its legacy lane is no change anyone made. The held change is module
  // state, so a new Engine starts with none.
  takeResolvedVenueChange();
  let reportedVenue = controller.state.lastActiveVenue;
  let knownPreference = controller.state.venueSelectionPreference;
  const unsubscribe = store.subscribe(() => {
    const state = getState();
    const resolution = selectActiveVenue(state);
    const storedPreference = selectVenueSelectionPreference(state);
    const flagsLoaded =
      (state.engine?.backgroundState?.RemoteFeatureFlagController
        ?.cacheTimestamp ?? 0) > 0;
    if (flagsLoaded && resolution.status === 'ready') {
      const change = describeResolvedVenueChange({
        previousVenue: reportedVenue,
        resolution,
        storedPreference,
        isPreferenceJustChosen: storedPreference !== knownPreference,
      });
      if (change) {
        holdResolvedVenueChange(change);
      }
      reportedVenue = resolution.venue;
      knownPreference = storedPreference;
    }
    controller.recordActiveVenue(resolution);
  });
  controller.setLifecycleCleanup(() => {
    unsubscribe();
    takeResolvedVenueChange();
  });
  // A change held for the person a wallet reset removed is not the next
  // person's. The Venue on screen does not change, so nothing new is held.
  controller.setClearStateHandler(() => {
    takeResolvedVenueChange();
  });

  return { controller };
};
