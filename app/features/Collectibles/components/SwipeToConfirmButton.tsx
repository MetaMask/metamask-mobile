import React, { useState } from 'react';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import {
  Icon,
  IconName,
  IconSize,
  Text,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { View } from '#app/components/UI/primitives/View';

const thumbSize = 40;
const inset = 4;

interface Props {
  label: string;
  testID?: string;
  onConfirm: () => void;
}

export function SwipeToConfirmButton({ label, testID, onConfirm }: Props) {
  const { style } = useTailwind();
  const [trackWidth, setTrackWidth] = useState(0);
  const offset = useSharedValue(0);
  const travel = Math.max(0, trackWidth - thumbSize - inset * 2);

  const pan = Gesture.Pan()
    .enabled(travel > 0)
    .activeOffsetX(12)
    .failOffsetY([-16, 16])
    .onUpdate(({ translationX }) => {
      offset.value = Math.max(0, Math.min(translationX, travel));
    })
    .onEnd(({ translationX }, success) => {
      if (success && travel > 0 && translationX >= travel * 0.8) {
        scheduleOnRN(onConfirm);
      }
    })
    .onFinalize(() => {
      offset.value = withTiming(0);
    });

  const thumbStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: offset.value }],
  }));

  const fillStyle = useAnimatedStyle(() => ({
    opacity: Math.min(offset.value / inset, 1),
    transform: [
      { translateX: offset.value + thumbSize + inset * 2 - trackWidth },
    ],
  }));

  return (
    <GestureDetector gesture={pan}>
      <View
        accessible
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityActions={[{ name: 'activate', label }]}
        onAccessibilityAction={({ nativeEvent }) => {
          if (nativeEvent.actionName === 'activate') onConfirm();
        }}
        onLayout={({ nativeEvent }) => setTrackWidth(nativeEvent.layout.width)}
        className="min-h-12 justify-center overflow-hidden rounded-full bg-muted px-12 py-2"
        testID={testID}
      >
        <Animated.View
          pointerEvents="none"
          style={[
            style('absolute inset-0 rounded-full bg-success-default'),
            fillStyle,
          ]}
        />
        <Text
          variant={TextVariant.ButtonLabelMd}
          className="text-center text-default"
        >
          {label}
        </Text>

        <Animated.View
          pointerEvents="none"
          style={[
            style(
              'absolute items-center justify-center rounded-full bg-icon-default',
              {
                left: inset,
                height: thumbSize,
                width: thumbSize,
              },
            ),
            thumbStyle,
          ]}
        >
          <Icon
            name={IconName.ArrowRight}
            size={IconSize.Md}
            className="text-primary-inverse"
          />
        </Animated.View>
      </View>
    </GestureDetector>
  );
}
