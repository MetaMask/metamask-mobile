import { act, cleanup, renderHook } from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';
import { useIsWindowOver } from './useIsWindowOver';

const NOW = Date.parse('2026-11-26T23:10:00.000Z');

describe('useIsWindowOver', () => {
  let appState: AppStateStatus;
  let appStateListeners: ((state: AppStateStatus) => void)[];

  const setAppState = (state: AppStateStatus) =>
    act(() => {
      appState = state;
      appStateListeners.forEach((listener) => listener(state));
    });

  beforeEach(() => {
    jest.useFakeTimers({ now: NOW });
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
  });

  afterEach(() => {
    cleanup();
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('turns true at the close, from one timer', () => {
    const { result } = renderHook(() =>
      useIsWindowOver('2026-11-26T23:15:00.000Z'),
    );

    expect(result.current).toBe(false);
    expect(jest.getTimerCount()).toBe(1);

    act(() => {
      jest.advanceTimersByTime(5 * 60_000 - 1);
    });
    expect(result.current).toBe(false);

    act(() => {
      jest.advanceTimersByTime(1);
    });
    expect(result.current).toBe(true);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('is true at once for a window past its close, with no timer', () => {
    const { result } = renderHook(() =>
      useIsWindowOver('2026-11-26T23:00:00.000Z'),
    );

    expect(result.current).toBe(true);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('never ends for an invalid time', () => {
    const { result } = renderHook(() => useIsWindowOver('not a date'));

    expect(result.current).toBe(false);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('follows a new window', () => {
    const { result, rerender } = renderHook(
      ({ endsAt }: { endsAt: string }) => useIsWindowOver(endsAt),
      { initialProps: { endsAt: '2026-11-26T23:00:00.000Z' } },
    );
    expect(result.current).toBe(true);

    rerender({ endsAt: '2026-11-26T23:15:00.000Z' });

    expect(result.current).toBe(false);
  });

  it('clears its timer while backgrounded and turns true on resume after the close', () => {
    const { result } = renderHook(() =>
      useIsWindowOver('2026-11-26T23:15:00.000Z'),
    );
    expect(jest.getTimerCount()).toBe(1);

    setAppState('background');
    expect(jest.getTimerCount()).toBe(0);
    expect(result.current).toBe(false);

    // The phone slept past the close without firing timers.
    jest.setSystemTime(Date.parse('2026-11-26T23:16:00.000Z'));
    setAppState('active');

    expect(result.current).toBe(true);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('turns true when the close passes between render and effect', () => {
    const closeAt = '2026-11-26T23:10:00.001Z';
    let calls = 0;
    jest.spyOn(Date, 'now').mockImplementation(() => {
      calls += 1;
      // First read during initial render is 1 ms before close; effect reads at close.
      return calls === 1 ? NOW : NOW + 1;
    });

    const { result } = renderHook(() => useIsWindowOver(closeAt));

    expect(result.current).toBe(true);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('clears its timer on unmount', () => {
    const { unmount } = renderHook(() =>
      useIsWindowOver('2026-11-26T23:15:00.000Z'),
    );

    unmount();

    expect(jest.getTimerCount()).toBe(0);
  });
});
