import { act, renderHook } from '@testing-library/react-native';
import { useIsFocused } from '@react-navigation/native';
import {
  WINDOW_RESULT_MAX_ATTEMPTS,
  WINDOW_RESULT_REFRESH_MS,
  useWindowResultRefresh,
} from './useWindowResultRefresh';

jest.mock('@react-navigation/native', () => ({
  useIsFocused: jest.fn(() => true),
}));

describe('useWindowResultRefresh', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.mocked(useIsFocused).mockReturnValue(true);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('reads the Event again every interval while the result is not known', () => {
    const refetch = jest.fn(() => Promise.resolve());
    renderHook(() => useWindowResultRefresh(true, refetch));

    expect(refetch).not.toHaveBeenCalled();
    act(() => {
      jest.advanceTimersByTime(WINDOW_RESULT_REFRESH_MS * 2);
    });

    expect(refetch).toHaveBeenCalledTimes(2);
  });

  it('stops after the most reads', () => {
    const refetch = jest.fn(() => Promise.resolve());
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
    const refetch = jest.fn(() => Promise.resolve());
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
    const refetch = jest.fn(() => Promise.resolve());
    renderHook(() => useWindowResultRefresh(true, refetch));

    act(() => {
      jest.advanceTimersByTime(WINDOW_RESULT_REFRESH_MS * 3);
    });

    expect(refetch).not.toHaveBeenCalled();
  });

  it('ignores a failed read', () => {
    const refetch = jest.fn(() => Promise.reject(new Error('offline')));
    renderHook(() => useWindowResultRefresh(true, refetch));

    expect(() =>
      act(() => {
        jest.advanceTimersByTime(WINDOW_RESULT_REFRESH_MS);
      }),
    ).not.toThrow();
    expect(refetch).toHaveBeenCalledTimes(1);
  });
});
