import { useCallback, useRef } from 'react';
import {
  Easing,
  runOnJS,
  useSharedValue,
  withSequence,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import {
  SLAB_REVEAL_DURATION_MS,
  SLAB_REVEAL_LAUNCH_EASING,
  SLAB_REVEAL_OVERSHOOT_DEG,
  SLAB_REVEAL_SETTLE_EASING,
  SLAB_REVEAL_START_DEG,
} from '../constants/collectiblesSlab.constants';

const segmentDurationMs = SLAB_REVEAL_DURATION_MS / 2;

interface UseSlabRevealFlipOptions {
  enabled: boolean;
  onComplete?: () => void;
}

export function useSlabRevealFlip({
  enabled,
  onComplete,
}: UseSlabRevealFlipOptions) {
  const hasStartedRef = useRef(false);
  const revealRotateY = useSharedValue(enabled ? SLAB_REVEAL_START_DEG : 0);

  const startReveal = useCallback(() => {
    if (!enabled || hasStartedRef.current) return;
    hasStartedRef.current = true;
    revealRotateY.value = SLAB_REVEAL_START_DEG;

    const finish = () => {
      onComplete?.();
    };

    revealRotateY.value = withSequence(
      withTiming(SLAB_REVEAL_OVERSHOOT_DEG, {
        duration: segmentDurationMs,
        easing: Easing.bezier(
          SLAB_REVEAL_LAUNCH_EASING[0],
          SLAB_REVEAL_LAUNCH_EASING[1],
          SLAB_REVEAL_LAUNCH_EASING[2],
          SLAB_REVEAL_LAUNCH_EASING[3],
        ),
      }),
      withTiming(
        0,
        {
          duration: segmentDurationMs,
          easing: Easing.bezier(
            SLAB_REVEAL_SETTLE_EASING[0],
            SLAB_REVEAL_SETTLE_EASING[1],
            SLAB_REVEAL_SETTLE_EASING[2],
            SLAB_REVEAL_SETTLE_EASING[3],
          ),
        },
        (finished) => {
          if (finished && onComplete) {
            runOnJS(finish)();
          }
        },
      ),
    );
  }, [enabled, onComplete, revealRotateY]);

  const resetReveal = useCallback(() => {
    hasStartedRef.current = false;
    revealRotateY.value = enabled ? SLAB_REVEAL_START_DEG : 0;
  }, [enabled, revealRotateY]);

  return {
    revealRotateY,
    startReveal,
    resetReveal,
  };
}

export type SlabRevealRotateY = SharedValue<number>;
