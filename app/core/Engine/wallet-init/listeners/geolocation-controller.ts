import { addEventListener } from '@react-native-community/netinfo';
import {
  UNKNOWN_LOCATION,
  type GeolocationController,
} from '@metamask/geolocation-controller';

const hasKnownLocation = (
  geolocationController: GeolocationController,
): boolean => {
  const { location } = geolocationController.state;
  return location !== UNKNOWN_LOCATION && location !== '';
};

/**
 * Eagerly fetch geolocation on Engine start so the value is available to all
 * consumers (Ramp, Perps, Rewards, Card, Money) before they need it.
 *
 * Skipped when the hydrated state already has a known location to avoid
 * overwriting it (all controller state fields are non-persistent, so a known
 * location only exists when hydrated from E2E fixtures or redux).
 *
 * If the initial fetch fails (e.g. the app was opened offline), the lookup is
 * retried once internet connectivity is restored. Without this, consumers that
 * fail closed on an unknown location (such as the Money account geo gate) stay
 * blocked until the app is restarted.
 *
 * @param geolocationController - The wallet-owned GeolocationController.
 * @returns A function that stops listening for connectivity changes.
 */
export function fetchInitialGeolocation(
  geolocationController: GeolocationController,
): () => void {
  if (hasKnownLocation(geolocationController)) {
    return () => undefined;
  }

  let isRetrying = false;
  let isStopped = false;
  let isReachable = false;
  // Set when connectivity returns while a lookup is still in flight. The
  // listener only fires on reachability changes, so without this a lookup that
  // fails after the network is already back would never be retried.
  let hasPendingRetry = false;
  // NetInfo may invoke the listener synchronously during `addEventListener`
  // (when it already has a cached state), so the unsubscribe handle can be
  // undefined on that first call. `isStopped` covers that window.
  const subscription: { remove?: () => void } = {};

  const unsubscribe = () => {
    isStopped = true;
    subscription.remove?.();
  };

  const retryIfNeeded = () => {
    if (isStopped || isRetrying || !isReachable) {
      return;
    }

    if (hasKnownLocation(geolocationController)) {
      unsubscribe();
      return;
    }

    if (geolocationController.state.status !== 'error') {
      // A lookup is still in flight; retry once it settles if it failed.
      hasPendingRetry = true;
      return;
    }

    hasPendingRetry = false;
    isRetrying = true;
    geolocationController
      .refreshGeolocation()
      .catch(() => {
        // Best-effort retry; errors are surfaced via controller state.
      })
      .finally(() => {
        isRetrying = false;
        if (hasKnownLocation(geolocationController)) {
          unsubscribe();
        }
      });
  };

  geolocationController
    .getGeolocation()
    .catch(() => {
      // Best-effort fetch; errors are surfaced via controller state.
    })
    .finally(() => {
      if (hasPendingRetry) {
        retryIfNeeded();
      }
    });

  subscription.remove = addEventListener(({ isInternetReachable }) => {
    if (isStopped) {
      return;
    }

    isReachable = isInternetReachable === true;
    if (!isReachable) {
      hasPendingRetry = false;
      return;
    }

    retryIfNeeded();
  });

  if (isStopped) {
    subscription.remove();
  }

  return unsubscribe;
}
