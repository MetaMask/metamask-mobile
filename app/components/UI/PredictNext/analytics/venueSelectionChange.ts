import type {
  ActiveVenueResolution,
  ActiveVenueSource,
  IgnoredVenueSelectionPreferenceReason,
  PredictConfiguredVenue,
} from '../implementation/types';

/** Why `Predict Venue Selection Changed` picked the Venue. */
export type PredictVenueSelectionReason =
  | 'preference'
  | 'geolocation'
  | 'last_active_venue'
  | 'fallback'
  | 'rollout'
  | 'legacy_lane';

export type PredictPreferenceIgnoredReason =
  | 'venue_not_enabled'
  | 'venue_selection_disabled';

const SELECTION_REASON_BY_SOURCE: Record<
  ActiveVenueSource,
  PredictVenueSelectionReason
> = {
  preference: 'preference',
  geolocation: 'geolocation',
  lastActiveVenue: 'last_active_venue',
  fallback: 'fallback',
  rollout: 'rollout',
  legacyLane: 'legacy_lane',
};

const PREFERENCE_IGNORED_REASON: Record<
  IgnoredVenueSelectionPreferenceReason,
  PredictPreferenceIgnoredReason
> = {
  venueNotEnabled: 'venue_not_enabled',
  venueSelectionDisabled: 'venue_selection_disabled',
};

export interface PredictVenueSelectionChangedProperties {
  [name: string]: string | boolean | undefined;
  previous_venue?: PredictConfiguredVenue;
  selected_venue: PredictConfiguredVenue;
  selection_reason: PredictVenueSelectionReason;
  preference_ignored_reason?: PredictPreferenceIgnoredReason;
  had_prior_preference: boolean;
}

/** The event for a Venue the user chose in the picker: their intent, sent
 * whether or not resolution then honors it. Re-choosing the Active Venue
 * is no change and sends nothing. */
export const describePickedVenue = ({
  activeVenue,
  selectedVenue,
  storedPreference,
}: {
  activeVenue: PredictConfiguredVenue | undefined;
  selectedVenue: PredictConfiguredVenue;
  storedPreference: PredictConfiguredVenue | null;
}): PredictVenueSelectionChangedProperties | undefined =>
  selectedVenue === activeVenue
    ? undefined
    : {
        previous_venue: activeVenue,
        selected_venue: selectedVenue,
        selection_reason: 'preference',
        had_prior_preference: storedPreference !== null,
      };

/**
 * The event for a Venue the app resolved on its own: a new session's
 * default, a rollout or kill-switch change, a stored choice used again.
 * Nothing when the Venue did not change (an unchanged relaunch), and
 * nothing when the picker caused it, which {@link describePickedVenue}
 * already reported.
 */
export const describeResolvedVenueChange = ({
  previousVenue,
  resolution,
  storedPreference,
  isPreferenceJustChosen,
}: {
  /** The Venue last recorded on this device, `null` on a first run. */
  previousVenue: PredictConfiguredVenue | null;
  resolution: ActiveVenueResolution;
  storedPreference: PredictConfiguredVenue | null;
  /** The stored preference changed in this same update: the picker. */
  isPreferenceJustChosen: boolean;
}): PredictVenueSelectionChangedProperties | undefined => {
  if (resolution.status !== 'ready' || resolution.venue === previousVenue) {
    return undefined;
  }
  if (resolution.source === 'preference' && isPreferenceJustChosen) {
    return undefined;
  }
  return {
    previous_venue: previousVenue ?? undefined,
    selected_venue: resolution.venue,
    selection_reason: SELECTION_REASON_BY_SOURCE[resolution.source],
    preference_ignored_reason: resolution.ignoredPreference
      ? PREFERENCE_IGNORED_REASON[resolution.ignoredPreference.reason]
      : undefined,
    had_prior_preference: storedPreference !== null,
  };
};

/**
 * A Venue change the app resolved on its own, held until a Predict visit
 * reports it. Engine init sees the change whether or not Predict is open;
 * sending it then would count every new install, Predict visitor or not.
 * Several changes before a visit merge into one, from the first Venue to
 * the last, and cancel out when they end where they began.
 */
let pendingChange: PredictVenueSelectionChangedProperties | undefined;

export const holdResolvedVenueChange = (
  change: PredictVenueSelectionChangedProperties,
): void => {
  const merged = pendingChange
    ? { ...change, previous_venue: pendingChange.previous_venue }
    : change;
  pendingChange =
    merged.previous_venue === merged.selected_venue ? undefined : merged;
};

/** Takes the held change, once: the first Predict visit reports it. */
export const takeResolvedVenueChange = ():
  | PredictVenueSelectionChangedProperties
  | undefined => {
  const change = pendingChange;
  pendingChange = undefined;
  return change;
};
