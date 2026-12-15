import { createRef } from 'react';
import { act, renderHook } from '@testing-library/react-native';
import type { ScrollView, View } from 'react-native';
import { useDeferredSectionScroll } from './useDeferredSectionScroll';

const mockUseIsFocused = jest.fn(() => true);
const mockUseScreenTransitionComplete = jest.fn(() => true);

jest.mock('@react-navigation/native', () => ({
  useIsFocused: () => mockUseIsFocused(),
}));

jest.mock('./useScreenTransitionComplete', () => ({
  useScreenTransitionComplete: () => mockUseScreenTransitionComplete(),
}));

describe('useDeferredSectionScroll', () => {
  beforeEach(() => {
    mockUseIsFocused.mockReturnValue(true);
    mockUseScreenTransitionComplete.mockReturnValue(true);
  });

  it('scrolls after the section reports its layout', () => {
    const scrollTo = jest.fn();
    const measureLayout = jest.fn(
      (_host: unknown, onSuccess: (x: number, y: number) => void) => {
        onSuccess(0, 80);
      },
    );
    const scrollViewRef = createRef<ScrollView>();
    const sectionRef = createRef<View>();
    scrollViewRef.current = {
      getNativeScrollRef: () => ({}),
      scrollTo,
    } as unknown as ScrollView;
    sectionRef.current = { measureLayout } as unknown as View;

    const { result } = renderHook(() =>
      useDeferredSectionScroll({
        scrollViewRef,
        sectionRef,
        enabled: true,
      }),
    );

    act(() => {
      result.current.onSectionLayout();
    });

    expect(scrollTo).toHaveBeenCalledWith({ y: 80, animated: true });
  });

  it('drops a measurement that finishes after blur', () => {
    let onSuccess: ((x: number, y: number) => void) | undefined;
    const scrollTo = jest.fn();
    const measureLayout = jest.fn(
      (_host: unknown, success: (x: number, y: number) => void) => {
        onSuccess = success;
      },
    );
    const scrollViewRef = createRef<ScrollView>();
    const sectionRef = createRef<View>();
    scrollViewRef.current = {
      getNativeScrollRef: () => ({}),
      scrollTo,
    } as unknown as ScrollView;
    sectionRef.current = { measureLayout } as unknown as View;

    const { rerender } = renderHook(() =>
      useDeferredSectionScroll({
        scrollViewRef,
        sectionRef,
        enabled: true,
      }),
    );

    mockUseIsFocused.mockReturnValue(false);
    rerender(undefined);
    onSuccess?.(0, 80);

    expect(scrollTo).not.toHaveBeenCalled();
  });

  it('waits until the push transition ends', () => {
    mockUseScreenTransitionComplete.mockReturnValue(false);
    const measureLayout = jest.fn();
    const scrollViewRef = createRef<ScrollView>();
    const sectionRef = createRef<View>();
    scrollViewRef.current = {
      getNativeScrollRef: () => ({}),
      scrollTo: jest.fn(),
    } as unknown as ScrollView;
    sectionRef.current = { measureLayout } as unknown as View;

    renderHook(() =>
      useDeferredSectionScroll({
        scrollViewRef,
        sectionRef,
        enabled: true,
      }),
    );

    expect(measureLayout).not.toHaveBeenCalled();
  });
});
