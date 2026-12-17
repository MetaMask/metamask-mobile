import { useCallback } from 'react';
import { useSelector, useStore } from 'react-redux';
import { useNavigation } from '@react-navigation/native';
import Engine from '../../../../../core/Engine';
import { MetaMetricsEvents } from '../../../../../core/Analytics';
import type { RootState } from '../../../../../reducers';
import Routes from '../../../../../constants/navigation/Routes';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import {
  readPredictVisitEntry,
  usePredictAnalytics,
  usePredictVisit,
  type PredictAnalyticsComponent,
  type PredictAnalyticsEntryPoint,
  type PredictVisitEntry,
} from '../../analytics';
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

export interface VenueSelectionOptions {
  /** The surface that selected the Venue, sent as `predict_component`. */
  component?: PredictAnalyticsComponent;
  /** The entry point recorded on the new Predict visit. */
  entryPoint?: PredictAnalyticsEntryPoint;
}

const readNavigationVisitEntry = (
  navigation: AppNavigationProp,
): PredictVisitEntry | undefined => {
  let current: AppNavigationProp | undefined = navigation;
  while (current) {
    const route = current
      .getState()
      ?.routes.find(({ name }) => name === Routes.PREDICT.ROOT);
    if (route) {
      return readPredictVisitEntry(route.params);
    }
    current = current.getParent<AppNavigationProp | undefined>();
  }
  return undefined;
};

/**
 * The venue picker's state and its one action. Selecting a Venue only
 * writes the Venue Selection Preference: resolution, availability,
 * eligibility and readiness keep applying unchanged.
 */
export const useVenueSelection = ({
  component = 'venue_picker',
  entryPoint = 'venue_picker',
}: VenueSelectionOptions = {}): VenueSelection => {
  const navigation = useNavigation<AppNavigationProp>();
  const store = useStore<RootState>();
  const { trackEvent } = usePredictAnalytics({ component });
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
      const visitEntry = visit?.read().entry ??
        readNavigationVisitEntry(navigation) ?? {
          attributionSource: 'organic',
        };
      // Re-enter the root route at its home, without legacy market-list
      // parameters. Pop to it in one action so a modal on top closes
      // deterministically; the preference change remounts the branch.
      navigation.navigate(
        Routes.PREDICT.ROOT,
        {
          screen: Routes.PREDICT.MARKET_LIST,
          // The visit keeps where it came from; only how it reached this
          // Venue's home changes.
          predictEntry: {
            ...visitEntry,
            entryPoint,
          },
        },
        { pop: true },
      );
      // The root route remounts on the chosen Venue's home. Order handling
      // reacts to the resolved Active Venue, not to this call.
      Engine.controllerMessenger.call(
        'PredictVenueController:setVenueSelectionPreference',
        venue,
      );
    },
    [activeVenue, entryPoint, navigation, store, trackEvent, visit],
  );

  return { selectableVenues, activeVenue, selectVenue };
};
