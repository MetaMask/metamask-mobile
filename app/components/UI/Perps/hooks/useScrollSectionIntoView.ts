import { useCallback, useRef, type RefObject } from 'react';
import {
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import type { ScrollView } from 'react-native-gesture-handler';

/** Callback shape RN hands to `measureInWindow` implementations. */
type MeasureInWindowCallback = (
  x: number,
  y: number,
  width: number,
  height: number,
) => void;

/** Anything with an on-screen measurable frame, e.g. a `View`. */
export interface MeasurableSection {
  measureInWindow: (callback: MeasureInWindowCallback) => void;
}

/** Margin kept visible around the section inside the scroll viewport. */
const SCROLL_SECTION_MARGIN = 16;

interface UseScrollSectionIntoViewResult {
  scrollViewRef: RefObject<ScrollView | null>;
  /** Tracks the scroll offset so `scrollToSection` can scroll relatively. */
  onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
  /**
   * Scrolls the given section fully inside the scroll viewport when it is
   * clipped at its bottom or top; a no-op when either frame is unavailable.
   */
  scrollToSection: (section: MeasurableSection | null) => void;
}

/**
 * Keeps a focused section of a scroll view visible above whatever is pinned
 * below it (e.g. a keypad). The scroll viewport shrinks when the keypad
 * mounts, so the section being edited — and anything attached under it, like
 * a validation warning — must be scrolled into what is left.
 */
export function useScrollSectionIntoView(): UseScrollSectionIntoViewResult {
  const scrollViewRef = useRef<ScrollView>(null);
  const scrollOffsetRef = useRef(0);

  const onScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      scrollOffsetRef.current = event.nativeEvent.contentOffset.y;
    },
    [],
  );

  const scrollToSection = useCallback((section: MeasurableSection | null) => {
    const scrollView = scrollViewRef.current;
    if (!section || !scrollView) {
      return;
    }

    section.measureInWindow((_x, sectionY, _width, sectionHeight) => {
      // RN does not type `measureInWindow` on ScrollView even though every
      // measurable node has it.
      (scrollView as unknown as MeasurableSection).measureInWindow(
        (_viewX, viewY, _viewWidth, viewHeight) => {
          const sectionBottom = sectionY + sectionHeight;
          const visibleBottom = viewY + viewHeight - SCROLL_SECTION_MARGIN;
          const visibleTop = viewY + SCROLL_SECTION_MARGIN;

          let delta = 0;
          if (sectionBottom > visibleBottom) {
            delta = sectionBottom - visibleBottom;
          } else if (sectionY < visibleTop) {
            delta = sectionY - visibleTop;
          }

          if (Math.abs(delta) > 1) {
            scrollView.scrollTo({
              y: Math.max(0, scrollOffsetRef.current + delta),
              animated: true,
            });
          }
        },
      );
    });
  }, []);

  return { scrollViewRef, onScroll, scrollToSection };
}
