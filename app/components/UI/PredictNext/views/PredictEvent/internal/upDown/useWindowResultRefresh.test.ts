import { act, cleanup, renderHook } from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { useNetworkTier } from '../../../../../../../hooks/useNetworkTier';
import {
  WINDOW_RESULT_MAX_ATTEMPTS,
  WINDOW_RESULT_REFRESH_MS,
  WINDOW_RESULT_SLOW_REFRESH_MS,
  useWindowResultRefresh,
} from './useWindowResultRefresh';

jest.mock('@react-navigation/native', () => ({
  useIsFocused: jest.fn(() => true),
}));
jest.mock('../../../../../../../hooks/useNetworkTier', () => ({
  useNetworkTier: jest.fn(() => 'WIFI'),
}));

describe('useWindowResultRefresh', () => {
  let appState: AppStateStatus;
  let appStateListeners: ((state: AppStateStatus) => void)[];

  const setAppState = (state: AppStateStatus) =>
    act(() => {
      appState = state;
      appStateListeners.forEach((listener) => listener(state));
    });

  beforeEach(() => {
    jest.useFakeTimers();
    appState = 'active';
    appStateListeners = [];
    jest
      .spyOn(AppState, 'addEventListener')
      .mockImplementation((_event, handler) => {
        appStateListeners.push(handler);
        return { remove: jest.fn() };
      });
    Object.defineProperty(AppState, 'currentState', {
      configurable: true,
      get: () => appState,
    });
    jest.mocked(useIsFocused).mockReturnValue(true);
    jest.mocked(useNetworkTier).mockReturnValue('WIFI');
  });

  afterEach(() => {
    cleanup();
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('reads the Event again every interval while the result is not known', () => {
    const refetch = jest.fn(async () => undefined);
    renderHook(() => useWindowResultRefresh(true, refetch));

    expect(refetch).not.toHaveBeenCalled();
    act(() => {
      jest.advanceTimersByTime(WINDOW_RESULT_REFRESH_MS * 2);
    });

    expect(refetch).toHaveBeenCalledTimes(2);
  });

  it('stops after the most reads', () => {
    const refetch = jest.fn(async () => undefined);
    renderHook(() => useWindowResultRefresh(true, refetch));

    act(() => {
      jest.advanceTimersByTime(
        WINDOW_RESULT_REFRESH_MS * (WINDOW_RESULT_MAX_ATTEMPTS + 5),
      );
    });

    expect(refetch).toHaveBeenCalledTimes(WINDOW_RESULT_MAX_ATTEMPTS);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('stops once the result is known', () => {
    const refetch = jest.fn(async () => undefined);
    const { rerender } = renderHook(
      ({ awaiting }: { awaiting: boolean }) =>
        useWindowResultRefresh(awaiting, refetch),
      { initialProps: { awaiting: true } },
    );

    rerender({ awaiting: false });
    act(() => {
      jest.advanceTimersByTime(WINDOW_RESULT_REFRESH_MS * 3);
    });

    expect(refetch).not.toHaveBeenCalled();
  });

  it('does not read while the screen is not focused', () => {
    jest.mocked(useIsFocused).mockReturnValue(false);
    const refetch = jest.fn(async () => undefined);
    renderHook(() => useWindowResultRefresh(true, refetch));

    act(() => {
      jest.advanceTimersByTime(WINDOW_RESULT_REFRESH_MS * 3);
    });

    expect(refetch).not.toHaveBeenCalled();
  });

  it('pauses while the app is in the background and keeps the attempt count', () => {
    const refetch = jest.fn(async () => undefined);
    renderHook(() => useWindowResultRefresh(true, refetch));

    act(() => {
      jest.advanceTimersByTime(WINDOW_RESULT_REFRESH_MS * 2);
    });
    expect(refetch).toHaveBeenCalledTimes(2);

    setAppState('background');
    act(() => {
      jest.advanceTimersByTime(WINDOW_RESULT_REFRESH_MS * 5);
    });
    expect(refetch).toHaveBeenCalledTimes(2);

    setAppState('active');
    act(() => {
      jest.advanceTimersByTime(
        WINDOW_RESULT_REFRESH_MS * WINDOW_RESULT_MAX_ATTEMPTS,
      );
    });
    expect(refetch).toHaveBeenCalledTimes(WINDOW_RESULT_MAX_ATTEMPTS);
  });

  it('does not read while offline', () => {
    jest.mocked(useNetworkTier).mockReturnValue('NONE');
    const refetch = jest.fn(async () => undefined);
    renderHook(() => useWindowResultRefresh(true, refetch));

    act(() => {
      jest.advanceTimersByTime(WINDOW_RESULT_REFRESH_MS * 5);
    });

    expect(refetch).not.toHaveBeenCalled();
    expect(jest.getTimerCount()).toBe(0);
  });

  it('slows the reads on a slow cellular link', () => {
    jest.mocked(useNetworkTier).mockReturnValue('SLOW_CELLULAR');
    const refetch = jest.fn(async () => undefined);
    renderHook(() => useWindowResultRefresh(true, refetch));

    act(() => {
      jest.advanceTimersByTime(WINDOW_RESULT_SLOW_REFRESH_MS - 1);
    });
    expect(refetch).not.toHaveBeenCalled();

    act(() => {
      jest.advanceTimersByTime(1);
    });
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it('uses the default interval when the network tier is unknown', () => {
    jest.mocked(useNetworkTier).mockReturnValue(null);
    const refetch = jest.fn(async () => undefined);
    renderHook(() => useWindowResultRefresh(true, refetch));

    act(() => {
      jest.advanceTimersByTime(WINDOW_RESULT_REFRESH_MS);
    });

    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it('ignores a failed read', () => {
    const refetch = jest.fn(async () => Promise.reject(new Error('offline')));
    renderHook(() => useWindowResultRefresh(true, refetch));

    expect(() =>
      act(() => {
        jest.advanceTimersByTime(WINDOW_RESULT_REFRESH_MS);
      }),
    ).not.toThrow();
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it('reports that it stopped after the most reads', () => {
    const refetch = jest.fn(async () => undefined);
    const { result } = renderHook(() => useWindowResultRefresh(true, refetch));

    expect(result.current.isExhausted).toBe(false);
    act(() => {
      jest.advanceTimersByTime(
        WINDOW_RESULT_REFRESH_MS * WINDOW_RESULT_MAX_ATTEMPTS,
      );
    });

    expect(result.current.isExhausted).toBe(true);
  });

  it('reads again with a new count after restart', () => {
    const refetch = jest.fn(async () => undefined);
    const { result } = renderHook(() => useWindowResultRefresh(true, refetch));
    act(() => {
      jest.advanceTimersByTime(
        WINDOW_RESULT_REFRESH_MS * (WINDOW_RESULT_MAX_ATTEMPTS + 2),
      );
    });

    act(() => {
      result.current.restart();
    });
    expect(result.current.isExhausted).toBe(false);
    act(() => {
      jest.advanceTimersByTime(WINDOW_RESULT_REFRESH_MS);
    });

    expect(refetch).toHaveBeenCalledTimes(WINDOW_RESULT_MAX_ATTEMPTS + 1);
  });

  it('is not exhausted once nothing is awaited', () => {
    const refetch = jest.fn(async () => undefined);
    const { result, rerender } = renderHook(
      ({ isAwaiting }) => useWindowResultRefresh(isAwaiting, refetch),
      { initialProps: { isAwaiting: true } },
    );
    act(() => {
      jest.advanceTimersByTime(
        WINDOW_RESULT_REFRESH_MS * WINDOW_RESULT_MAX_ATTEMPTS,
      );
    });

    rerender({ isAwaiting: false });

    expect(result.current.isExhausted).toBe(false);
  });
});
