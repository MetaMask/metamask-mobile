import { act, renderHook } from '@testing-library/react-native';
import { useIdleTimeout } from './useIdleTimeout';

const TIMEOUT_MS = 10_000;

describe('useIdleTimeout', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('goes idle once the timeout passes with no activity', () => {
    const { result } = renderHook(() => useIdleTimeout(TIMEOUT_MS, true));

    act(() => {
      jest.advanceTimersByTime(TIMEOUT_MS - 1);
    });
    expect(result.current.isIdle).toBe(false);

    act(() => {
      jest.advanceTimersByTime(1);
    });
    expect(result.current.isIdle).toBe(true);
  });

  it('restarts the countdown on each activity', () => {
    const { result } = renderHook(() => useIdleTimeout(TIMEOUT_MS, true));

    act(() => {
      jest.advanceTimersByTime(TIMEOUT_MS - 1_000);
    });
    act(() => {
      result.current.markActivity();
    });
    act(() => {
      jest.advanceTimersByTime(TIMEOUT_MS - 1);
    });
    expect(result.current.isIdle).toBe(false);

    act(() => {
      jest.advanceTimersByTime(1);
    });
    expect(result.current.isIdle).toBe(true);
  });

  it('wakes from idle on the next activity', () => {
    const { result } = renderHook(() => useIdleTimeout(TIMEOUT_MS, true));
    act(() => {
      jest.advanceTimersByTime(TIMEOUT_MS);
    });
    expect(result.current.isIdle).toBe(true);

    act(() => {
      result.current.markActivity();
    });

    expect(result.current.isIdle).toBe(false);
  });

  it('never goes idle while disabled', () => {
    const { result } = renderHook(() => useIdleTimeout(TIMEOUT_MS, false));

    act(() => {
      jest.advanceTimersByTime(TIMEOUT_MS * 2);
    });

    expect(result.current.isIdle).toBe(false);
  });

  it('ignores activity while disabled', () => {
    const { result } = renderHook(() => useIdleTimeout(TIMEOUT_MS, false));

    act(() => {
      result.current.markActivity();
    });
    act(() => {
      jest.advanceTimersByTime(TIMEOUT_MS);
    });

    expect(result.current.isIdle).toBe(false);
  });

  it('clears idle when disabled', () => {
    const { result, rerender } = renderHook(
      ({ enabled }: { enabled: boolean }) =>
        useIdleTimeout(TIMEOUT_MS, enabled),
      { initialProps: { enabled: true } },
    );
    act(() => {
      jest.advanceTimersByTime(TIMEOUT_MS);
    });
    expect(result.current.isIdle).toBe(true);

    rerender({ enabled: false });

    expect(result.current.isIdle).toBe(false);
  });

  it('starts a fresh countdown when re-enabled', () => {
    const { result, rerender } = renderHook(
      ({ enabled }: { enabled: boolean }) =>
        useIdleTimeout(TIMEOUT_MS, enabled),
      { initialProps: { enabled: false } },
    );
    act(() => {
      jest.advanceTimersByTime(TIMEOUT_MS);
    });

    rerender({ enabled: true });
    expect(result.current.isIdle).toBe(false);

    act(() => {
      jest.advanceTimersByTime(TIMEOUT_MS);
    });
    expect(result.current.isIdle).toBe(true);
  });
});
