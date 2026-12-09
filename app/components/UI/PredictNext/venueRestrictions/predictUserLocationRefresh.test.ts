import { AppState, type AppStateStatus } from 'react-native';
import { renderHook, waitFor } from '@testing-library/react-native';
import Engine from '../../../../core/Engine';
import {
  PREDICT_USER_LOCATION_MAX_AGE_MS,
  useRefreshPredictUserLocation,
} from './predictUserLocationRefresh';

jest.mock('../../../../core/Engine', () => ({
  __esModule: true,
  default: {
    context: {
      GeolocationController: {
        state: { status: 'complete', lastFetchedAt: null },
        refreshGeolocation: jest.fn(),
      },
    },
  },
}));

jest.mock('../../../../util/Logger', () => ({
  __esModule: true,
  default: { log: jest.fn(), error: jest.fn() },
}));

const geolocation = Engine.context.GeolocationController as unknown as {
  state: { status: string; lastFetchedAt: number | null };
  refreshGeolocation: jest.Mock;
};

let appStateListener: ((state: AppStateStatus) => void) | undefined;
const removeAppStateListener = jest.fn();

const goToForeground = () => {
  appStateListener?.('background');
  appStateListener?.('active');
};

describe('useRefreshPredictUserLocation', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    geolocation.refreshGeolocation.mockReset().mockResolvedValue('US-UT');
    geolocation.state = { status: 'complete', lastFetchedAt: null };
    removeAppStateListener.mockClear();
    jest
      .spyOn(AppState, 'addEventListener')
      .mockImplementation((_, listener) => {
        appStateListener = listener;
        return { remove: removeAppStateListener };
      });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('fetches the location again when the first reader mounts and it was never fetched', async () => {
    const { unmount } = renderHook(() =>
      useRefreshPredictUserLocation('kalshi'),
    );

    await waitFor(() =>
      expect(geolocation.refreshGeolocation).toHaveBeenCalledTimes(1),
    );
    unmount();
  });

  it('keeps a location fetched within the last minute', async () => {
    geolocation.state.lastFetchedAt =
      Date.now() - PREDICT_USER_LOCATION_MAX_AGE_MS / 2;

    const { unmount } = renderHook(() =>
      useRefreshPredictUserLocation('kalshi'),
    );
    await Promise.resolve();

    expect(geolocation.refreshGeolocation).not.toHaveBeenCalled();
    unmount();
  });

  it('does not start a fetch while one is in flight', async () => {
    geolocation.state.status = 'loading';

    const { unmount } = renderHook(() =>
      useRefreshPredictUserLocation('kalshi'),
    );
    await Promise.resolve();

    expect(geolocation.refreshGeolocation).not.toHaveBeenCalled();
    unmount();
  });

  it('fetches again when the app returns to the foreground with an old location', async () => {
    geolocation.state.lastFetchedAt = Date.now();
    const { unmount } = renderHook(() =>
      useRefreshPredictUserLocation('kalshi'),
    );
    await Promise.resolve();
    expect(geolocation.refreshGeolocation).not.toHaveBeenCalled();

    geolocation.state.lastFetchedAt =
      Date.now() - PREDICT_USER_LOCATION_MAX_AGE_MS;
    goToForeground();

    await waitFor(() =>
      expect(geolocation.refreshGeolocation).toHaveBeenCalledTimes(1),
    );
    unmount();
  });

  it('shares one app-state listener across readers and removes it with the last', () => {
    const first = renderHook(() => useRefreshPredictUserLocation('kalshi'));
    const second = renderHook(() => useRefreshPredictUserLocation('kalshi'));

    expect(AppState.addEventListener).toHaveBeenCalledTimes(1);
    first.unmount();
    expect(removeAppStateListener).not.toHaveBeenCalled();
    second.unmount();
    expect(removeAppStateListener).toHaveBeenCalledTimes(1);
  });

  it('swallows a failed fetch', async () => {
    geolocation.refreshGeolocation.mockRejectedValue(new Error('offline'));

    const { unmount } = renderHook(() =>
      useRefreshPredictUserLocation('kalshi'),
    );

    await waitFor(() =>
      expect(geolocation.refreshGeolocation).toHaveBeenCalled(),
    );
    unmount();
  });

  it('treats a missing lastFetchedAt as stale', async () => {
    geolocation.state = {
      status: 'complete',
      lastFetchedAt: undefined as unknown as null,
    };

    const { unmount } = renderHook(() =>
      useRefreshPredictUserLocation('kalshi'),
    );

    await waitFor(() =>
      expect(geolocation.refreshGeolocation).toHaveBeenCalledTimes(1),
    );
    unmount();
  });

  it('coalesces concurrent refreshes while one is already in flight', async () => {
    let resolveRefresh: (value: string) => void = () => undefined;
    geolocation.refreshGeolocation.mockImplementation(
      async () =>
        new Promise<string>((resolve) => {
          resolveRefresh = resolve;
        }),
    );

    const { unmount } = renderHook(() =>
      useRefreshPredictUserLocation('kalshi'),
    );
    goToForeground();

    await waitFor(() =>
      expect(geolocation.refreshGeolocation).toHaveBeenCalledTimes(1),
    );
    resolveRefresh('US-UT');
    unmount();
  });

  it('fetches again when a mounted reader switches to another Venue with an old location', async () => {
    geolocation.state.lastFetchedAt = Date.now();
    const { rerender, unmount } = renderHook(
      ({ venueId }) => useRefreshPredictUserLocation(venueId),
      { initialProps: { venueId: 'kalshi' } },
    );
    await Promise.resolve();
    expect(geolocation.refreshGeolocation).not.toHaveBeenCalled();

    geolocation.state.lastFetchedAt =
      Date.now() - PREDICT_USER_LOCATION_MAX_AGE_MS;
    rerender({ venueId: 'polymarket' });

    await waitFor(() =>
      expect(geolocation.refreshGeolocation).toHaveBeenCalledTimes(1),
    );
    unmount();
  });

  it('resets the tracked AppState when a new reader mounts after all unmounted', async () => {
    geolocation.state.lastFetchedAt = Date.now();
    const first = renderHook(() => useRefreshPredictUserLocation('kalshi'));
    appStateListener?.('background');
    first.unmount();

    // While no reader is mounted the app returned to active; remounting
    // should not treat the stale background state as a foreground transition.
    geolocation.state.lastFetchedAt = Date.now();
    const second = renderHook(() => useRefreshPredictUserLocation('kalshi'));
    geolocation.state.lastFetchedAt =
      Date.now() - PREDICT_USER_LOCATION_MAX_AGE_MS;
    appStateListener?.('active');
    await Promise.resolve();

    expect(geolocation.refreshGeolocation).not.toHaveBeenCalled();
    second.unmount();
  });
});
