import React, { useEffect, useRef } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import {
  REMOVAL_STEP_MS,
  type RemovalSlotMode,
} from '../SocialV1View/feed/hooks/useOrderedRemovalMotion';

interface ProfilesToFollowRemovalRowProps {
  mode: RemovalSlotMode;
  onFinished: () => void;
  children: React.ReactNode;
}

/**
 * One Profiles to follow row. Exit fades and scales the row in place, slide
 * collapses its height so the rows below move up, and enter fades the
 * replacement in.
 */
const ProfilesToFollowRemovalRow: React.FC<ProfilesToFollowRemovalRowProps> = ({
  mode,
  onFinished,
  children,
}) => {
  const height = useSharedValue(0);
  const opacity = useSharedValue(mode === 'enter' ? 0 : 1);
  const scale = useSharedValue(1);
  const onFinishedRef = useRef(onFinished);
  onFinishedRef.current = onFinished;

  const handleLayout = (event: LayoutChangeEvent): void => {
    const nextHeight = event.nativeEvent.layout.height;
    if (
      nextHeight > 0 &&
      height.value === 0 &&
      (mode === 'steady' || mode === 'enter')
    ) {
      height.value = nextHeight;
    }
  };

  useEffect(() => {
    if (mode === 'steady') {
      opacity.value = 1;
      scale.value = 1;
      return undefined;
    }

    let cancelled = false;
    const finish = (finished?: boolean): void => {
      if (cancelled || finished === false) {
        return;
      }
      scheduleOnRN(onFinishedRef.current);
    };

    if (mode === 'exit') {
      opacity.value = withTiming(0, { duration: REMOVAL_STEP_MS }, finish);
      scale.value = withTiming(0.8, { duration: REMOVAL_STEP_MS });
    } else if (mode === 'slide') {
      height.value = withTiming(0, { duration: REMOVAL_STEP_MS }, finish);
    } else {
      scale.value = 1;
      opacity.value = 0;
      opacity.value = withTiming(1, { duration: REMOVAL_STEP_MS }, finish);
    }

    return (): void => {
      cancelled = true;
    };
  }, [height, mode, opacity, scale]);

  const animatedStyle = useAnimatedStyle(() => ({
    height: height.value === 0 ? undefined : height.value,
    opacity: opacity.value,
    overflow: 'hidden',
    transform: [{ scale: scale.value }],
  }));

  return (
    <Animated.View
      style={animatedStyle}
      pointerEvents={mode === 'exit' || mode === 'slide' ? 'none' : 'auto'}
    >
      <View onLayout={handleLayout}>{children}</View>
    </Animated.View>
  );
};

export default ProfilesToFollowRemovalRow;
