import { useCallback } from 'react';
import { useSelector, useStore } from 'react-redux';
import { useNavigation } from '@react-navigation/native';
import Engine from '../../../../../core/Engine';
import { MetaMetricsEvents } from '../../../../../core/Analytics';
import type { RootState } from '../../../../../reducers';
import Routes from '../../../../../constants/navigation/Routes';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import { usePredictAnalytics, usePredictVisit } from '../../analytics';
import { describePickedVenue } from '../../analytics/venueSelectionChange';
import {
  selectSelectableVenues,
  selectVenueSelectionPreference,
  useActiveVenue,
  type PredictConfiguredVenue,
} from '../../implementation';

export interface VenueSelection {
  /** Venues a Venue Selection Preference may name; empty when there is no choice. */
  selectableVenues: readonly PredictConfiguredVenue[];
  /** The Active Venue, or `undefined` while it is resolving. */
  activeVenue: PredictConfiguredVenue | undefined;
  /** Stores `venue` as the Venue Selection Preference and opens its home. */
  selectVenue: (venue: PredictConfiguredVenue) => void;
}

/**
 * The venue picker's state and its one action. Selecting a Venue only
 * writes the Venue Selection Preference: resolution, availability,
 * eligibility and readiness keep applying unchanged.
 */
export const useVenueSelection = (): VenueSelection => {
  const navigation = useNavigation<AppNavigationProp>();
  const store = useStore<RootState>();
  const { trackEvent } = usePredictAnalytics({ component: 'venue_picker' });
  const visit = usePredictVisit();
  const selectableVenues = useSelector(selectSelectableVenues);
  const activeVenueResolution = useActiveVenue();
  const activeVenue =
    activeVenueResolution.status === 'ready'
      ? activeVenueResolution.venue
      : undefined;

  const selectVenue = useCallback(
    (venue: PredictConfiguredVenue) => {
      // The user's choice, sent as they make it: what resolution then does
      // with the preference is not part of this event.
      const change = describePickedVenue({
        activeVenue,
        selectedVenue: venue,
        storedPreference: selectVenueSelectionPreference(store.getState()),
      });
      if (change) {
        // About the chosen Venue, sent from the home it was chosen on: a
        // switch from a Polymarket home is `predict_implementation: legacy`.
        trackEvent(
          MetaMetricsEvents.PREDICT_VENUE_SELECTION_CHANGED,
          { ...change, venue: change.selected_venue },
          { surfaceVenue: activeVenue },
        );
      }
      // Only re-enter `Routes.PREDICT.ROOT` when hosted inside it. When
      // `PredictRoot` is embedded directly in a tab (e.g. `PrototypeTradeTabScene`),
      // navigating to `Routes.PREDICT.ROOT` pushes a new stack screen with a
      // slide-in transition instead of remounting in place.
      const parentState = navigation.getParent()?.getState();
      const isOnPredictRoot =
        parentState?.routes[parentState.index]?.name === Routes.PREDICT.ROOT;
      if (isOnPredictRoot) {
        // Re-enter the root route at its home, without legacy market-list
        // parameters. Navigate before the preference lands: the change remounts
        // this screen.
        navigation.navigate(Routes.PREDICT.ROOT, {
          screen: Routes.PREDICT.MARKET_LIST,
          // The visit keeps where it came from; only how it reached this
          // Venue's home changes.
          predictEntry: {
            ...(visit?.read().entry ?? { attributionSource: 'organic' }),
            entryPoint: 'venue_picker',
          },
        });
      }
      // The root route remounts on the chosen Venue's home. Order handling
      // reacts to the resolved Active Venue, not to this call.
      Engine.controllerMessenger.call(
        'PredictVenueController:setVenueSelectionPreference',
        venue,
      );
    },
    [activeVenue, navigation, store, trackEvent, visit],
  );

  return { selectableVenues, activeVenue, selectVenue };
};
