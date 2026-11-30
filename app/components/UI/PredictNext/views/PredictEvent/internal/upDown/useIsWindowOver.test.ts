import { act, renderHook } from '@testing-library/react-native';
import { useIsWindowOver } from './useIsWindowOver';

const NOW = Date.parse('2026-11-26T23:10:00.000Z');

describe('useIsWindowOver', () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: NOW });
  });

  afterEach(() => {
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

  it('clears its timer on unmount', () => {
    const { unmount } = renderHook(() =>
      useIsWindowOver('2026-11-26T23:15:00.000Z'),
    );

    unmount();

    expect(jest.getTimerCount()).toBe(0);
  });
});
