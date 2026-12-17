import { Gesture } from 'react-native-gesture-handler';
import {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { collectiblesTestIds } from '../Collectibles.testIds';

const doubleTapScale = 2.5;
const maxPinchScale = 4;
const zoomThreshold = 1.02;
const zoomAnimationMs = 400;

function clamp(value: number, min: number, max: number) {
  'worklet';

  return Math.min(max, Math.max(min, value));
}

function zoomTiming(reduceMotion: boolean) {
  return reduceMotion ? { duration: 0 } : { duration: zoomAnimationMs };
}

interface FlipGestureState {
  canFlip: boolean;
  animateFlip: boolean;
  slabWidth: number;
  slabHeight: number;
  backSide: SharedValue<boolean>;
  progress: SharedValue<number>;
  direction: SharedValue<number>;
  onFlipDragStart: () => void;
  onFlipSideChange: (showBack: boolean) => void;
}

export function useSlabGestures({
  canFlip,
  animateFlip,
  reduceMotion,
  slabWidth,
  slabHeight,
  backSide,
  progress,
  direction,
  onFlipDragStart,
  onFlipSideChange,
}: FlipGestureState & { reduceMotion: boolean }) {
  const scale = useSharedValue(1);
  const savedScale = useSharedValue(1);
  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);
  const savedTranslateX = useSharedValue(0);
  const savedTranslateY = useSharedValue(0);

  const resetZoom = (animated: boolean) => {
    'worklet';

    const timing = zoomTiming(reduceMotion);
    if (animated && !reduceMotion) {
      scale.value = withTiming(1, timing);
      translateX.value = withTiming(0, timing);
      translateY.value = withTiming(0, timing);
    } else {
      scale.value = 1;
      translateX.value = 0;
      translateY.value = 0;
    }
    savedScale.value = 1;
    savedTranslateX.value = 0;
    savedTranslateY.value = 0;
  };

  const pinch = Gesture.Pinch()
    .onBegin(() => {
      savedScale.value = scale.value;
    })
    .onUpdate((event) => {
      const nextScale = clamp(savedScale.value * event.scale, 1, maxPinchScale);
      scale.value = nextScale;
      if (nextScale <= zoomThreshold) {
        translateX.value = 0;
        translateY.value = 0;
      }
    })
    .onEnd(() => {
      if (scale.value <= zoomThreshold) {
        resetZoom(true);
        return;
      }
      savedScale.value = scale.value;
      savedTranslateX.value = translateX.value;
      savedTranslateY.value = translateY.value;
    });

  const doubleTap = Gesture.Tap()
    .numberOfTaps(2)
    .maxDuration(250)
    .onEnd(() => {
      const timing = zoomTiming(reduceMotion);
      if (scale.value > zoomThreshold) {
        resetZoom(!reduceMotion);
        return;
      }
      scale.value = withTiming(doubleTapScale, timing);
      savedScale.value = doubleTapScale;
    });

  const pan = Gesture.Pan()
    .withTestId(collectiblesTestIds.slabPan)
    .activeOffsetX([-12, 12])
    .failOffsetY([-12, 12])
    .onBegin(() => {
      savedTranslateX.value = translateX.value;
      savedTranslateY.value = translateY.value;
    })
    .onStart(() => {
      if (scale.value > zoomThreshold || !canFlip) return;
      scheduleOnRN(onFlipDragStart);
    })
    .onUpdate(({ translationX, translationY }) => {
      if (scale.value > zoomThreshold) {
        const maxX = (slabWidth * (scale.value - 1)) / 2;
        const maxY = (slabHeight * (scale.value - 1)) / 2;
        translateX.value = clamp(
          savedTranslateX.value + translationX,
          -maxX,
          maxX,
        );
        translateY.value = clamp(
          savedTranslateY.value + translationY,
          -maxY,
          maxY,
        );
        return;
      }

      if (!canFlip || !animateFlip) return;
      const drag = Math.min(Math.abs(translationX) / slabWidth, 1);
      direction.value = (translationX < 0 ? -1 : 1) * (backSide.value ? -1 : 1);
      progress.value = backSide.value ? 1 - drag : drag;
    })
    .onFinalize(({ translationX }, success) => {
      if (scale.value > zoomThreshold) {
        savedTranslateX.value = translateX.value;
        savedTranslateY.value = translateY.value;
        return;
      }

      if (!canFlip) return;

      if (success && Math.abs(translationX) >= slabWidth / 3) {
        const showBack = !backSide.value;
        backSide.value = showBack;
        scheduleOnRN(onFlipSideChange, showBack);
      }
      const target = backSide.value ? 1 : 0;
      progress.value = animateFlip
        ? withTiming(target, { duration: 180 })
        : target;
    });

  const gesture = Gesture.Exclusive(
    doubleTap,
    Gesture.Simultaneous(pinch, pan),
  );

  const zoomStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: translateX.value },
      { translateY: translateY.value },
      { scale: scale.value },
    ],
  }));

  return { gesture, zoomStyle, scale };
}
