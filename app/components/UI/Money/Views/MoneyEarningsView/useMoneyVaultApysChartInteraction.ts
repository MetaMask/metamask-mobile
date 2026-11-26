import {
  PanResponder,
  type GestureResponderEvent,
  type PanResponderGestureState,
} from 'react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { MoneyVaultApysChartPoint } from './MoneyVaultApysChart.types';

interface UseMoneyVaultApysChartInteractionOptions {
  points: MoneyVaultApysChartPoint[];
  plotWidth: number;
  onActiveIndexChange?: (index: number | null) => void;
  setScrollEnabled?: (enabled: boolean) => void;
}

export interface UseMoneyVaultApysChartInteractionResult {
  activeIndex: number | null;
  panHandlers: ReturnType<typeof PanResponder.create>['panHandlers'];
  resetSelection: () => void;
  selectNext: () => void;
  selectPrevious: () => void;
}

const getLocationX = (
  event: GestureResponderEvent,
  gestureState?: PanResponderGestureState,
): number | undefined => {
  if (Number.isFinite(event.nativeEvent.locationX)) {
    return event.nativeEvent.locationX;
  }

  if (gestureState && Number.isFinite(gestureState.moveX)) {
    return gestureState.moveX;
  }

  return undefined;
};

const useMoneyVaultApysChartInteraction = ({
  points,
  plotWidth,
  onActiveIndexChange,
  setScrollEnabled,
}: UseMoneyVaultApysChartInteractionOptions): UseMoneyVaultApysChartInteractionResult => {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const activeIndexRef = useRef<number | null>(null);
  const isScrubbingRef = useRef(false);

  const updateActiveIndex = useCallback(
    (index: number | null): void => {
      if (activeIndexRef.current === index) {
        return;
      }

      activeIndexRef.current = index;
      setActiveIndex(index);
      onActiveIndexChange?.(index);
    },
    [onActiveIndexChange],
  );

  const selectPointAtX = useCallback(
    (locationX: number): void => {
      if (points.length === 0 || plotWidth <= 0) {
        return;
      }

      const clampedX = Math.max(0, Math.min(locationX, plotWidth));
      const nextIndex = Math.round(
        (clampedX / plotWidth) * (points.length - 1),
      );
      updateActiveIndex(nextIndex);
    },
    [plotWidth, points.length, updateActiveIndex],
  );

  const finishInteraction = useCallback((): void => {
    isScrubbingRef.current = false;
    updateActiveIndex(null);
    setScrollEnabled?.(true);
  }, [setScrollEnabled, updateActiveIndex]);

  const handleResponderGrant = useCallback(
    (
      event: GestureResponderEvent,
      gestureState: PanResponderGestureState,
    ): void => {
      isScrubbingRef.current = true;
      setScrollEnabled?.(false);
      const locationX = getLocationX(event, gestureState);
      if (locationX !== undefined) {
        selectPointAtX(locationX);
      }
    },
    [selectPointAtX, setScrollEnabled],
  );

  const handleResponderMove = useCallback(
    (
      event: GestureResponderEvent,
      gestureState: PanResponderGestureState,
    ): void => {
      if (!isScrubbingRef.current) {
        return;
      }

      const locationX = getLocationX(event, gestureState);
      if (locationX !== undefined) {
        selectPointAtX(locationX);
      }
    },
    [selectPointAtX],
  );

  const resetSelection = useCallback((): void => {
    finishInteraction();
  }, [finishInteraction]);

  const selectNext = useCallback((): void => {
    if (points.length === 0) {
      return;
    }

    const currentIndex = activeIndexRef.current ?? points.length - 1;
    updateActiveIndex(Math.min(currentIndex + 1, points.length - 1));
  }, [points.length, updateActiveIndex]);

  const selectPrevious = useCallback((): void => {
    if (points.length === 0) {
      return;
    }

    const currentIndex = activeIndexRef.current ?? points.length - 1;
    updateActiveIndex(Math.max(currentIndex - 1, 0));
  }, [points.length, updateActiveIndex]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => points.length > 0,
        onPanResponderGrant: handleResponderGrant,
        onPanResponderMove: handleResponderMove,
        onPanResponderRelease: finishInteraction,
        onPanResponderTerminate: finishInteraction,
        onPanResponderTerminationRequest: () => !isScrubbingRef.current,
      }),
    [
      finishInteraction,
      handleResponderGrant,
      handleResponderMove,
      points.length,
    ],
  );

  useEffect(() => {
    finishInteraction();
  }, [finishInteraction, plotWidth, points]);

  useEffect(
    () => () => {
      finishInteraction();
    },
    [finishInteraction],
  );

  return {
    activeIndex,
    panHandlers: panResponder.panHandlers,
    resetSelection,
    selectNext,
    selectPrevious,
  };
};

export default useMoneyVaultApysChartInteraction;
