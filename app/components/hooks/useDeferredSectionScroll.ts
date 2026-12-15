import { useCallback, useEffect, useRef, type RefObject } from 'react';
import { type ScrollView, type View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { useScreenTransitionComplete } from './useScreenTransitionComplete';

interface DeferredSectionScrollOptions {
  scrollViewRef: RefObject<ScrollView | null>;
  sectionRef: RefObject<View | null>;
  /** When false, measurements stay idle. */
  enabled: boolean;
}

/**
 * Scrolls to a section after the push transition, focus, and section layout.
 * Blur or a disabled target invalidates an in-flight measurement.
 */
export function useDeferredSectionScroll({
  scrollViewRef,
  sectionRef,
  enabled,
}: DeferredSectionScrollOptions): { onSectionLayout: () => void } {
  const isTransitionComplete = useScreenTransitionComplete();
  const isFocused = useIsFocused();
  const scrollAttemptRef = useRef(0);
  const needsScrollRef = useRef(false);

  const measureAndScroll = useCallback(() => {
    const attempt = scrollAttemptRef.current;
    if (!needsScrollRef.current) {
      return;
    }

    const scrollHost = scrollViewRef.current?.getNativeScrollRef();
    if (!scrollHost) {
      return;
    }

    sectionRef.current?.measureLayout(
      scrollHost,
      (_x, y) => {
        if (!needsScrollRef.current || attempt !== scrollAttemptRef.current) {
          return;
        }
        needsScrollRef.current = false;
        scrollViewRef.current?.scrollTo({
          y,
          animated: true,
        });
      },
      () => undefined,
    );
  }, [scrollViewRef, sectionRef]);

  useEffect(() => {
    if (!isFocused || !isTransitionComplete || !enabled) {
      return undefined;
    }

    scrollAttemptRef.current += 1;
    needsScrollRef.current = true;
    measureAndScroll();

    return () => {
      needsScrollRef.current = false;
      scrollAttemptRef.current += 1;
    };
  }, [enabled, isFocused, isTransitionComplete, measureAndScroll]);

  const onSectionLayout = useCallback(() => {
    if (!needsScrollRef.current) {
      return;
    }
    measureAndScroll();
  }, [measureAndScroll]);

  return { onSectionLayout };
}
