import { useCallback, useRef } from 'react';
import {
  Easing,
  runOnJS,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

const revealDurationMs = 800;
const revealOvershootDeg = 6;
const revealStartDeg = -180;
const launchEasing = Easing.bezier(0.33, 0.6, 0.3, 1);
const settleEasing = Easing.bezier(0.4, 0, 0.2, 1);
const segmentDurationMs = revealDurationMs / 2;

interface UseSlabRevealFlipOptions {
  enabled: boolean;
  onComplete?: () => void;
}

export function useSlabRevealFlip({
  enabled,
  onComplete,
}: UseSlabRevealFlipOptions) {
  const hasStartedRef = useRef(false);
  const revealRotateY = useSharedValue(enabled ? revealStartDeg : 0);

  const startReveal = useCallback(() => {
    if (!enabled || hasStartedRef.current) return;
    hasStartedRef.current = true;
    revealRotateY.value = revealStartDeg;

    const finish = () => {
      onComplete?.();
    };

    revealRotateY.value = withSequence(
      withTiming(revealOvershootDeg, {
        duration: segmentDurationMs,
        easing: launchEasing,
      }),
      withTiming(
        0,
        { duration: segmentDurationMs, easing: settleEasing },
        (finished) => {
          if (finished && onComplete) {
            runOnJS(finish)();
          }
        },
      ),
    );
  }, [enabled, onComplete, revealRotateY]);

  return { revealRotateY, startReveal };
}
