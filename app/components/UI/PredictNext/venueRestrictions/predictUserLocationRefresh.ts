import { useEffect, useRef } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import Engine from '../../../../core/Engine';
import Logger from '../../../../util/Logger';

/** A location this old is fetched again. Matches the legacy Polymarket
 * eligibility debounce. */
export const PREDICT_USER_LOCATION_MAX_AGE_MS = 60_000;

let listenerCount = 0;
let appStateSubscription: { remove: () => void } | null = null;
let previousAppState: AppStateStatus = AppState.currentState;
let refreshInFlight = false;

const isStale = (): boolean => {
  const state = Engine.context?.GeolocationController?.state;
  if (!state) {
    return false;
  }
  const { status, lastFetchedAt } = state;
  return (
    status !== 'loading' &&
    (typeof lastFetchedAt !== 'number' ||
      Date.now() - lastFetchedAt >= PREDICT_USER_LOCATION_MAX_AGE_MS)
  );
};

/**
 * Fetches the location again, bypassing the geolocation cache, unless it was
 * fetched within {@link PREDICT_USER_LOCATION_MAX_AGE_MS} or a fetch is in
 * flight. The controller keeps the last known location while it fetches and
 * when the fetch fails, so a refresh never lifts a block on its own.
 */
export const refreshPredictUserLocationIfStale = (): void => {
  if (refreshInFlight || !isStale()) {
    return;
  }
  refreshInFlight = true;
  Promise.resolve()
    .then(async () => {
      await Engine.context.GeolocationController.refreshGeolocation();
    })
    .catch((error: unknown) => {
      Logger.log('[PredictNext] Location refresh failed', { error });
    })
    .finally(() => {
      refreshInFlight = false;
    });
};

const handleAppStateChange = (next: AppStateStatus): void => {
  if (/inactive|background/u.test(previousAppState) && next === 'active') {
    refreshPredictUserLocationIfStale();
  }
  previousAppState = next;
};

const register = (): void => {
  listenerCount += 1;
  if (listenerCount === 1) {
    previousAppState = AppState.currentState;
    appStateSubscription = AppState.addEventListener(
      'change',
      handleAppStateChange,
    );
    refreshPredictUserLocationIfStale();
  }
};

const unregister = (): void => {
  if (listenerCount === 0) {
    return;
  }
  listenerCount -= 1;
  if (listenerCount === 0) {
    appStateSubscription?.remove();
    appStateSubscription = null;
  }
};

/**
 * Keeps the Predict User's location fresh while a Venue's location rules are
 * read, the way legacy Polymarket keeps its eligibility fresh: when the first
 * reader mounts, when a reader starts reading another Venue's rules, and
 * whenever the app returns to the foreground, at most once a minute. The
 * Engine-start fetch alone would keep a location from before the user
 * travelled or turned a VPN on or off.
 */
export const useRefreshPredictUserLocation = (venueId: string): void => {
  useEffect(() => {
    register();
    return unregister;
  }, []);
  const previousVenueIdRef = useRef(venueId);
  useEffect(() => {
    if (previousVenueIdRef.current !== venueId) {
      previousVenueIdRef.current = venueId;
      refreshPredictUserLocationIfStale();
    }
  }, [venueId]);
};
