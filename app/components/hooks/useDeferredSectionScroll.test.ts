import { useIsFocused } from '@react-navigation/native';
import { act, renderHook } from '@testing-library/react-native';
import type { HostInstance, View } from 'react-native';
import { useDeferredSectionScroll } from './useDeferredSectionScroll';
import { useScreenTransitionComplete } from './useScreenTransitionComplete';

jest.mock('@react-navigation/native', () => ({ useIsFocused: jest.fn() }));
jest.mock('./useScreenTransitionComplete');

describe('useDeferredSectionScroll', () => {
  const scrollTo = jest.fn();
  const measureLayout = jest.fn<void, Parameters<View['measureLayout']>>();

  const scrollViewRef = {
    current: { getNativeScrollRef: () => ({}) as HostInstance, scrollTo },
  };
  const sectionRef = { current: { measureLayout } };
  const renderScroll = () =>
    renderHook(() =>
      useDeferredSectionScroll({ scrollViewRef, sectionRef, enabled: true }),
    );

  beforeEach(() => {
    scrollTo.mockClear();
    measureLayout.mockReset();
    jest.mocked(useIsFocused).mockReturnValue(true);
    jest.mocked(useScreenTransitionComplete).mockReturnValue(true);
  });

  it('retries a failed measurement on section layout and scrolls once', () => {
    measureLayout
      .mockImplementationOnce((_host, _success, fail) => fail?.())
      .mockImplementation((_host, success) => success(0, 80, 0, 0));
    const { result } = renderScroll();
    expect(measureLayout).toHaveBeenCalledTimes(1);
    expect(scrollTo).not.toHaveBeenCalled();

    act(() => result.current.onSectionLayout());

    expect(measureLayout).toHaveBeenCalledTimes(2);
    expect(scrollTo).toHaveBeenCalledWith({ y: 80, animated: true });
    act(() => result.current.onSectionLayout());
    expect(scrollTo).toHaveBeenCalledTimes(1);
  });

  it('ignores a stale measurement even after refocus', () => {
    const { rerender } = renderScroll();
    const [, beforeBlur] = measureLayout.mock.calls[0];

    jest.mocked(useIsFocused).mockReturnValue(false);
    rerender(undefined);
    jest.mocked(useIsFocused).mockReturnValue(true);
    rerender(undefined);
    act(() => beforeBlur(0, 80, 0, 0));
    expect(scrollTo).not.toHaveBeenCalled();

    const [, afterFocus] = measureLayout.mock.calls[1];
    act(() => afterFocus(0, 120, 0, 0));
    expect(scrollTo).toHaveBeenCalledWith({ y: 120, animated: true });
    expect(scrollTo).toHaveBeenCalledTimes(1);
  });

  it('waits until the push transition ends', () => {
    jest.mocked(useScreenTransitionComplete).mockReturnValue(false);

    const { result, rerender } = renderScroll();
    act(() => result.current.onSectionLayout());

    expect(measureLayout).not.toHaveBeenCalled();
    jest.mocked(useScreenTransitionComplete).mockReturnValue(true);
    rerender(undefined);
    expect(measureLayout).toHaveBeenCalledTimes(1);
  });
});
