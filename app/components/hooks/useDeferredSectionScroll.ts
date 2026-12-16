import { useCallback, useEffect, useRef, type RefObject } from 'react';
import { type ScrollView, type View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { useScreenTransitionComplete } from './useScreenTransitionComplete';

interface DeferredSectionScrollOptions {
  scrollViewRef: RefObject<Pick<
    ScrollView,
    'scrollTo' | 'getNativeScrollRef'
  > | null>;
  sectionRef: RefObject<Pick<View, 'measureLayout'> | null>;
  enabled: boolean;
}

/**
 * Scroll once per focused visit, retrying from layout while the target settles.
 */
export function useDeferredSectionScroll({
  scrollViewRef,
  sectionRef,
  enabled,
}: DeferredSectionScrollOptions): { onSectionLayout: () => void } {
  const isTransitionComplete = useScreenTransitionComplete();
  const isFocused = useIsFocused();
  const pendingMeasure = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!isFocused || !isTransitionComplete || !enabled) {
      return undefined;
    }

    const measure = (): void => {
      const host = scrollViewRef.current?.getNativeScrollRef();
      if (!host) {
        return;
      }
      sectionRef.current?.measureLayout(
        host,
        (_x, y) => {
          // Each visit and target has its own callback, even on refocus.
          if (pendingMeasure.current !== measure) {
            return;
          }
          pendingMeasure.current = null;
          scrollViewRef.current?.scrollTo({ y, animated: true });
        },
        () => undefined,
      );
    };

    pendingMeasure.current = measure;
    measure();
    return (): void => {
      pendingMeasure.current = null;
    };
  }, [enabled, isFocused, isTransitionComplete, scrollViewRef, sectionRef]);

  const onSectionLayout = useCallback(() => pendingMeasure.current?.(), []);
  return { onSectionLayout };
}
