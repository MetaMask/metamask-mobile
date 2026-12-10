import React, { useLayoutEffect } from 'react';
import { Pressable } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { getHardwareTier } from '../../../../util/deviceCapability';

const PRESSED_SCALE = 0.975;
const PRESSED_TILT_DEGREES = 2;
const PERSPECTIVE = 900;
// Both springs are underdamped so they briefly overshoot their target.
const PRESS_SPRING = { mass: 0.55, stiffness: 2000, damping: 20 };
const RELEASE_SPRING = { mass: 0.75, stiffness: 320, damping: 15 };

interface PressablePositionCardProps {
  postId: string;
  testID: string;
  onPress: () => void;
  children: React.ReactNode;
}

const PressablePositionCard: React.FC<PressablePositionCardProps> = ({
  postId,
  testID,
  onPress,
  children,
}) => {
  const reducedMotion = useReducedMotion();
  const tiltEnabled = getHardwareTier() !== 'LOW';
  const progress = useSharedValue(0);

  // FlashList can reuse this view for a different post mid-spring.
  useLayoutEffect(() => {
    progress.set(0);
  }, [postId, progress]);

  const animatedStyle = useAnimatedStyle(() => {
    const depth = progress.get();
    const scale = 1 + (PRESSED_SCALE - 1) * depth;

    return {
      transform: tiltEnabled
        ? [
            { perspective: PERSPECTIVE },
            { rotateX: `${depth * PRESSED_TILT_DEGREES}deg` },
            { scale },
          ]
        : [{ scale }],
    };
  });

  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      onPressIn={
        reducedMotion
          ? undefined
          : (): void => progress.set(withSpring(1, PRESS_SPRING))
      }
      onPressOut={
        reducedMotion
          ? undefined
          : (): void => progress.set(withSpring(0, RELEASE_SPRING))
      }
      testID={testID}
    >
      {/* Keep the press target stationary while the card moves. */}
      <Animated.View style={reducedMotion ? undefined : animatedStyle}>
        {children}
      </Animated.View>
    </Pressable>
  );
};

export default PressablePositionCard;
