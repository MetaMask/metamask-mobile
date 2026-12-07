import { useEffect } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import Engine from '../../../../core/Engine';
import Logger from '../../../../util/Logger';

/** A location this old is fetched again. Matches the legacy Polymarket
 * eligibility debounce. */
export const PREDICT_USER_LOCATION_MAX_AGE_MS = 60_000;

let listenerCount = 0;
let appStateSubscription: { remove: () => void } | null = null;

const isStale = (): boolean => {
  const { status, lastFetchedAt } = Engine.context.GeolocationController.state;
  return (
    status !== 'loading' &&
    (lastFetchedAt === null ||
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
  Promise.resolve()
    .then(async () => {
      if (isStale()) {
        await Engine.context.GeolocationController.refreshGeolocation();
      }
    })
    .catch((error: unknown) => {
      Logger.log('[PredictNext] Location refresh failed', { error });
    });
};

const handleAppStateChange = (() => {
  let previous: AppStateStatus = AppState.currentState;
  return (next: AppStateStatus) => {
    if (/inactive|background/u.test(previous) && next === 'active') {
      refreshPredictUserLocationIfStale();
    }
    previous = next;
  };
})();

const register = (): void => {
  listenerCount += 1;
  if (listenerCount === 1) {
    appStateSubscription = AppState.addEventListener(
      'change',
      handleAppStateChange,
    );
    refreshPredictUserLocationIfStale();
  }
};

const unregister = (): void => {
  listenerCount -= 1;
  if (listenerCount === 0) {
    appStateSubscription?.remove();
    appStateSubscription = null;
  }
};

/**
 * Keeps the Predict User's location fresh while a Venue's location rules are
 * read, the way legacy Polymarket keeps its eligibility fresh: once when the
 * first reader mounts and whenever the app returns to the foreground, at most
 * once a minute. The Engine-start fetch alone would keep a location from
 * before the user travelled or turned a VPN on or off.
 */
export const useRefreshPredictUserLocation = (): void => {
  useEffect(() => {
    register();
    return unregister;
  }, []);
};
