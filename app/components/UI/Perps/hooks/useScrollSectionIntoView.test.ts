import { act, renderHook } from '@testing-library/react-native';
import type { NativeScrollEvent, NativeSyntheticEvent } from 'react-native';
import type { ScrollView } from 'react-native-gesture-handler';
import {
  type MeasurableSection,
  useScrollSectionIntoView,
} from './useScrollSectionIntoView';

const createSection = (frame: {
  y: number;
  height: number;
}): MeasurableSection => ({
  measureInWindow: (callback) => callback(0, frame.y, 375, frame.height),
});

const createScrollView = (frame: { y: number; height: number }) => {
  const measureInWindow = jest.fn((callback) =>
    callback(0, frame.y, 375, frame.height),
  );
  const scrollTo = jest.fn();
  return {
    ref: { measureInWindow, scrollTo } as unknown as ScrollView,
    measureInWindow,
    scrollTo,
  };
};

const trackScrollOffset = (
  onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => void,
  y: number,
) => {
  onScroll({
    nativeEvent: { contentOffset: { y } },
  } as NativeSyntheticEvent<NativeScrollEvent>);
};

describe('useScrollSectionIntoView', () => {
  it('scrolls a section clipped at the viewport bottom into view', () => {
    const { result } = renderHook(() => useScrollSectionIntoView());
    const scrollView = createScrollView({ y: 100, height: 300 });
    act(() => {
      result.current.scrollViewRef.current = scrollView.ref;
    });

    act(() => {
      result.current.scrollToSection(createSection({ y: 600, height: 80 }));
    });

    // Viewport bottom is 100 + 300 - 16 = 384; the section ends at 680, so
    // the clipped part is 296.
    expect(scrollView.scrollTo).toHaveBeenCalledWith({
      y: 296,
      animated: true,
    });
  });

  it('scrolls a section above the viewport top back into view', () => {
    const { result } = renderHook(() => useScrollSectionIntoView());
    const scrollView = createScrollView({ y: 100, height: 300 });
    act(() => {
      result.current.scrollViewRef.current = scrollView.ref;
    });

    act(() => {
      result.current.scrollToSection(createSection({ y: 50, height: 40 }));
    });

    // Viewport top is 100 + 16 = 116; the section starts at 50, so it needs
    // 66 up, clamped to the top of the content.
    expect(scrollView.scrollTo).toHaveBeenCalledWith({
      y: 0,
      animated: true,
    });
  });

  it('keeps the scroll position for a fully visible section', () => {
    const { result } = renderHook(() => useScrollSectionIntoView());
    const scrollView = createScrollView({ y: 100, height: 300 });
    act(() => {
      result.current.scrollViewRef.current = scrollView.ref;
    });

    act(() => {
      result.current.scrollToSection(createSection({ y: 200, height: 50 }));
    });

    expect(scrollView.scrollTo).not.toHaveBeenCalled();
  });

  it('ignores a section within the visibility margin', () => {
    const { result } = renderHook(() => useScrollSectionIntoView());
    const scrollView = createScrollView({ y: 100, height: 300 });
    act(() => {
      result.current.scrollViewRef.current = scrollView.ref;
    });

    // One pixel past the viewport bottom is inside the tolerance.
    act(() => {
      result.current.scrollToSection(createSection({ y: 370, height: 15 }));
    });

    expect(scrollView.scrollTo).not.toHaveBeenCalled();
  });

  it('scrolls relative to the position tracked from onScroll', () => {
    const { result } = renderHook(() => useScrollSectionIntoView());
    const scrollView = createScrollView({ y: 100, height: 300 });
    act(() => {
      result.current.scrollViewRef.current = scrollView.ref;
    });

    act(() => {
      trackScrollOffset(result.current.onScroll, 120);
    });
    act(() => {
      result.current.scrollToSection(createSection({ y: 600, height: 80 }));
    });

    expect(scrollView.scrollTo).toHaveBeenCalledWith({
      y: 416,
      animated: true,
    });
  });

  it('does not measure anything without a section', () => {
    const { result } = renderHook(() => useScrollSectionIntoView());
    const scrollView = createScrollView({ y: 100, height: 300 });
    act(() => {
      result.current.scrollViewRef.current = scrollView.ref;
    });

    act(() => {
      result.current.scrollToSection(null);
    });

    expect(scrollView.measureInWindow).not.toHaveBeenCalled();
    expect(scrollView.scrollTo).not.toHaveBeenCalled();
  });

  it('does not measure anything without a scroll view', () => {
    const { result } = renderHook(() => useScrollSectionIntoView());
    const sectionMeasure = jest.fn();

    act(() => {
      result.current.scrollToSection({ measureInWindow: sectionMeasure });
    });

    expect(sectionMeasure).not.toHaveBeenCalled();
  });
});
