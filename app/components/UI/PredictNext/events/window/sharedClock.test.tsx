import { act, renderHook } from '@testing-library/react-native';
import { resetSharedClockForTest, useSharedNowMs } from './sharedClock';

const NOW = new Date('2026-11-26T23:07:30.000Z');

describe('sharedClock', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(NOW);
    resetSharedClockForTest();
  });

  afterEach(() => {
    resetSharedClockForTest();
    jest.useRealTimers();
  });

  it('ticks about once per second while a component subscribes', () => {
    const { result } = renderHook(() => useSharedNowMs());
    const first = result.current;

    act(() => {
      jest.advanceTimersByTime(2_100);
    });

    expect(result.current - first).toBeGreaterThanOrEqual(2_000);
  });

  it('stops its timer when the last subscriber unmounts', () => {
    const { unmount } = renderHook(() => useSharedNowMs());
    expect(jest.getTimerCount()).toBe(1);

    unmount();

    expect(jest.getTimerCount()).toBe(0);
  });

  it('shares one timer between subscribers', () => {
    renderHook(() => useSharedNowMs());
    renderHook(() => useSharedNowMs());

    expect(jest.getTimerCount()).toBe(1);
  });

  it('shows the current second on the first render after an idle period', () => {
    const first = renderHook(() => useSharedNowMs());
    first.unmount();
    act(() => {
      jest.advanceTimersByTime(60_000);
    });

    const { result } = renderHook(() => useSharedNowMs());

    expect(result.current).toBe(NOW.getTime() + 60_000);
  });

  it('tells the cards on screen when a new subscriber moves the clock', () => {
    const { result } = renderHook(() => useSharedNowMs());
    expect(result.current).toBe(NOW.getTime());
    // Move the system time without firing the tick timer.
    jest.setSystemTime(NOW.getTime() + 1_000);

    renderHook(() => useSharedNowMs());

    expect(result.current).toBe(NOW.getTime() + 1_000);
  });
});
