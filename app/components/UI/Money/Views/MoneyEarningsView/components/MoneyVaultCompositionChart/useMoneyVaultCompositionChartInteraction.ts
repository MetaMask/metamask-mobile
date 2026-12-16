import {
  PanResponder,
  type GestureResponderEvent,
  type PanResponderGestureState,
} from 'react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getVaultCompositionComponentKeyAtPoint } from './MoneyVaultCompositionChart.utils';
import type {
  ComponentKey,
  VaultCompositionSegment,
} from './MoneyVaultCompositionChart.types';

interface UseMoneyVaultCompositionChartInteractionOptions {
  segments: VaultCompositionSegment[];
  width: number | null;
  barX: number | null;
  setScrollEnabled?: (enabled: boolean) => void;
  onInteraction?: () => void;
}

interface UseMoneyVaultCompositionChartInteractionResult {
  activeKey: ComponentKey | null;
  isInteracting: boolean;
  panHandlers: ReturnType<typeof PanResponder.create>['panHandlers'];
}

const getPointFromEvent = (
  event?: GestureResponderEvent,
  gestureState?: PanResponderGestureState,
  barX?: number | null,
): { x: number; y: number } | null => {
  if (!event) {
    return null;
  }

  const { locationX, locationY, pageX, pageY } = event.nativeEvent;
  const screenX = Number.isFinite(pageX) ? pageX : gestureState?.moveX;
  const screenY = Number.isFinite(pageY) ? pageY : gestureState?.moveY;
  const measuredBarX =
    typeof barX === 'number' && Number.isFinite(barX) ? barX : null;

  if (
    measuredBarX !== null &&
    typeof screenX === 'number' &&
    Number.isFinite(screenX) &&
    typeof screenY === 'number' &&
    Number.isFinite(screenY)
  ) {
    return {
      x: screenX - measuredBarX,
      y: screenY,
    };
  }

  if (Number.isFinite(locationX) && Number.isFinite(locationY)) {
    return { x: locationX, y: locationY };
  }

  return null;
};

const useMoneyVaultCompositionChartInteraction = ({
  segments,
  width,
  barX,
  setScrollEnabled,
  onInteraction,
}: UseMoneyVaultCompositionChartInteractionOptions): UseMoneyVaultCompositionChartInteractionResult => {
  const [activeKey, setActiveKey] = useState<ComponentKey | null>(null);
  const [isInteracting, setIsInteracting] = useState(false);
  const activeKeyRef = useRef<ComponentKey | null>(null);
  const isInteractingRef = useRef(false);
  const segmentKeys = useMemo(
    () => segments.map(({ componentKey }) => componentKey),
    [segments],
  );

  const selectKey = useCallback((nextKey: ComponentKey | null) => {
    activeKeyRef.current = nextKey;
    setActiveKey((currentKey) =>
      currentKey === nextKey ? currentKey : nextKey,
    );
  }, []);

  useEffect(() => {
    if (segmentKeys.length === 0 || width === null || width <= 0) {
      activeKeyRef.current = null;
      setActiveKey(null);
      isInteractingRef.current = false;
      setIsInteracting(false);
      setScrollEnabled?.(true);
      return;
    }

    const currentKey = activeKeyRef.current;
    if (currentKey !== null && !segmentKeys.includes(currentKey)) {
      activeKeyRef.current = null;
      setActiveKey(null);
    }
  }, [segmentKeys, setScrollEnabled, width]);

  useEffect(
    () => () => {
      isInteractingRef.current = false;
      setScrollEnabled?.(true);
    },
    [setScrollEnabled],
  );

  const getKeyAtEvent = useCallback(
    (
      event: GestureResponderEvent,
      gestureState?: PanResponderGestureState,
    ): ComponentKey | null => {
      const point = getPointFromEvent(event, gestureState, barX);

      return point === null
        ? null
        : getVaultCompositionComponentKeyAtPoint(point.x, segments);
    },
    [barX, segments],
  );

  const finishInteraction = useCallback(() => {
    isInteractingRef.current = false;
    setIsInteracting(false);
    activeKeyRef.current = null;
    setActiveKey(null);
    setScrollEnabled?.(true);
  }, [setScrollEnabled]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: (event) => {
          const point = getPointFromEvent(event, undefined, barX);
          return (
            point !== null &&
            width !== null &&
            Number.isFinite(width) &&
            point.x >= 0 &&
            point.x <= width
          );
        },
        onMoveShouldSetPanResponder: () => false,
        onPanResponderGrant: (event, gestureState) => {
          const nextKey = getKeyAtEvent(event, gestureState);

          isInteractingRef.current = true;
          setIsInteracting(true);
          setScrollEnabled?.(false);
          onInteraction?.();
          selectKey(nextKey);
        },
        onPanResponderMove: (event, gestureState) => {
          if (!isInteractingRef.current) {
            return;
          }

          const nextKey = getKeyAtEvent(event, gestureState);
          if (nextKey !== null) {
            selectKey(nextKey);
          }
        },
        onPanResponderRelease: finishInteraction,
        onPanResponderTerminate: finishInteraction,
        onPanResponderTerminationRequest: () => true,
      }),
    [
      barX,
      finishInteraction,
      getKeyAtEvent,
      onInteraction,
      selectKey,
      setScrollEnabled,
      width,
    ],
  );

  return {
    activeKey,
    isInteracting,
    panHandlers: panResponder.panHandlers,
  };
};

export default useMoneyVaultCompositionChartInteraction;
