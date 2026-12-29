import React from 'react';
import { act, renderHook } from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import {
  LiveWindowVisibilityProvider,
  useAppActive,
  useLiveWindowVisible,
} from './liveWindowVisibility';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useIsFocused: jest.fn(),
}));

const withSurface =
  (isVisible: boolean) =>
  ({ children }: { children: React.ReactNode }) => (
    <LiveWindowVisibilityProvider isVisible={isVisible}>
      {children}
    </LiveWindowVisibilityProvider>
  );

describe('useLiveWindowVisible', () => {
  beforeEach(() => {
    jest.mocked(useIsFocused).mockReturnValue(true);
  });

  it('is true on a focused route with no surface provider', () => {
    const { result } = renderHook(() => useLiveWindowVisible());

    expect(result.current).toBe(true);
  });

  it('is true on a focused route whose surface shows the cards', () => {
    const { result } = renderHook(() => useLiveWindowVisible(), {
      wrapper: withSurface(true),
    });

    expect(result.current).toBe(true);
  });

  it('is false while the surface hides the cards', () => {
    const { result } = renderHook(() => useLiveWindowVisible(), {
      wrapper: withSurface(false),
    });

    expect(result.current).toBe(false);
  });

  it('is false while the route is blurred, even on a shown surface', () => {
    jest.mocked(useIsFocused).mockReturnValue(false);

    const { result } = renderHook(() => useLiveWindowVisible(), {
      wrapper: withSurface(true),
    });

    expect(result.current).toBe(false);
  });
});

describe('useAppActive', () => {
  let appState: AppStateStatus | null;
  let appStateListeners: ((state: AppStateStatus) => void)[];
  let remove: jest.Mock;

  const setAppState = (state: AppStateStatus) =>
    act(() => {
      appState = state;
      appStateListeners.forEach((listener) => listener(state));
    });

  beforeEach(() => {
    appState = 'active';
    appStateListeners = [];
    remove = jest.fn();
    jest
      .spyOn(AppState, 'addEventListener')
      .mockImplementation((_event, handler) => {
        appStateListeners.push(handler);
        return { remove };
      });
    Object.defineProperty(AppState, 'currentState', {
      configurable: true,
      get: () => appState,
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('is true while the app is in the foreground', () => {
    const { result } = renderHook(() => useAppActive());

    expect(result.current).toBe(true);
  });

  it('is true before the first app state report', () => {
    appState = null;

    const { result } = renderHook(() => useAppActive());

    expect(result.current).toBe(true);
  });

  it('is false when it mounts with the app in the background', () => {
    appState = 'background';

    const { result } = renderHook(() => useAppActive());

    expect(result.current).toBe(false);
  });

  it('follows the app to the background, the inactive state and back', () => {
    const { result } = renderHook(() => useAppActive());

    setAppState('background');
    expect(result.current).toBe(false);

    setAppState('active');
    expect(result.current).toBe(true);

    setAppState('inactive');
    expect(result.current).toBe(false);
  });

  it('stops listening when it unmounts', () => {
    const { unmount } = renderHook(() => useAppActive());

    unmount();

    expect(remove).toHaveBeenCalledTimes(1);
  });
});
