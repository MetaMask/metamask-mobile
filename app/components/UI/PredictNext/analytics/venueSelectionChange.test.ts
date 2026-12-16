import type { ActiveVenueResolution } from '../implementation/types';
import {
  describePickedVenue,
  describeResolvedVenueChange,
  holdResolvedVenueChange,
  takeResolvedVenueChange,
} from './venueSelectionChange';

describe('describePickedVenue', () => {
  it('reports a different Venue as a preference', () => {
    expect(
      describePickedVenue({
        activeVenue: 'polymarket',
        selectedVenue: 'kalshi',
        storedPreference: null,
      }),
    ).toEqual({
      previous_venue: 'polymarket',
      selected_venue: 'kalshi',
      selection_reason: 'preference',
      had_prior_preference: false,
    });
  });

  it('sends nothing when the Active Venue is chosen again', () => {
    expect(
      describePickedVenue({
        activeVenue: 'kalshi',
        selectedVenue: 'kalshi',
        storedPreference: 'kalshi',
      }),
    ).toBeUndefined();
  });

  it('leaves previous_venue out while the Active Venue resolves', () => {
    expect(
      describePickedVenue({
        activeVenue: undefined,
        selectedVenue: 'kalshi',
        storedPreference: 'polymarket',
      }),
    ).toEqual({
      previous_venue: undefined,
      selected_venue: 'kalshi',
      selection_reason: 'preference',
      had_prior_preference: true,
    });
  });
});

describe('describeResolvedVenueChange', () => {
  const ready = (
    source: Extract<ActiveVenueResolution, { status: 'ready' }>['source'],
    venue: 'kalshi' | 'polymarket' = 'kalshi',
  ): ActiveVenueResolution => ({ status: 'ready', venue, source });

  it.each([
    ['geolocation', 'geolocation'],
    ['lastActiveVenue', 'last_active_venue'],
    ['fallback', 'fallback'],
    ['rollout', 'rollout'],
    ['legacyLane', 'legacy_lane'],
    ['preference', 'preference'],
  ] as const)('maps source %s to %s', (source, reason) => {
    expect(
      describeResolvedVenueChange({
        previousVenue: 'polymarket',
        resolution: ready(source),
        storedPreference: null,
        isPreferenceJustChosen: false,
      }),
    ).toMatchObject({
      previous_venue: 'polymarket',
      selected_venue: 'kalshi',
      selection_reason: reason,
    });
  });

  it('leaves previous_venue out on a first run', () => {
    expect(
      describeResolvedVenueChange({
        previousVenue: null,
        resolution: ready('geolocation'),
        storedPreference: null,
        isPreferenceJustChosen: false,
      }),
    ).toEqual({
      previous_venue: undefined,
      selected_venue: 'kalshi',
      selection_reason: 'geolocation',
      preference_ignored_reason: undefined,
      had_prior_preference: false,
    });
  });

  it('sends nothing for an unchanged relaunch or while resolving', () => {
    expect(
      describeResolvedVenueChange({
        previousVenue: 'kalshi',
        resolution: ready('preference'),
        storedPreference: 'kalshi',
        isPreferenceJustChosen: false,
      }),
    ).toBeUndefined();
    expect(
      describeResolvedVenueChange({
        previousVenue: 'kalshi',
        resolution: { status: 'resolving' },
        storedPreference: null,
        isPreferenceJustChosen: false,
      }),
    ).toBeUndefined();
  });

  it('leaves a picker choice to the picker', () => {
    expect(
      describeResolvedVenueChange({
        previousVenue: 'polymarket',
        resolution: ready('preference'),
        storedPreference: 'kalshi',
        isPreferenceJustChosen: true,
      }),
    ).toBeUndefined();
  });

  it('says why a stored choice was ignored', () => {
    expect(
      describeResolvedVenueChange({
        previousVenue: 'kalshi',
        resolution: {
          status: 'ready',
          venue: 'polymarket',
          source: 'rollout',
          ignoredPreference: { venue: 'kalshi', reason: 'venueNotEnabled' },
        },
        storedPreference: 'kalshi',
        isPreferenceJustChosen: false,
      }),
    ).toEqual({
      previous_venue: 'kalshi',
      selected_venue: 'polymarket',
      selection_reason: 'rollout',
      preference_ignored_reason: 'venue_not_enabled',
      had_prior_preference: true,
    });
  });
});

describe('holdResolvedVenueChange', () => {
  afterEach(() => {
    takeResolvedVenueChange();
  });

  it('is taken once', () => {
    holdResolvedVenueChange({
      selected_venue: 'kalshi',
      selection_reason: 'geolocation',
      had_prior_preference: false,
    });

    expect(takeResolvedVenueChange()).toMatchObject({
      selected_venue: 'kalshi',
    });
    expect(takeResolvedVenueChange()).toBeUndefined();
  });

  it('merges changes before a visit from the first Venue to the last', () => {
    holdResolvedVenueChange({
      previous_venue: 'polymarket',
      selected_venue: 'kalshi',
      selection_reason: 'rollout',
      had_prior_preference: false,
    });
    holdResolvedVenueChange({
      previous_venue: 'kalshi',
      selected_venue: 'polymarket',
      selection_reason: 'rollout',
      had_prior_preference: false,
    });

    expect(takeResolvedVenueChange()).toBeUndefined();
  });
});
