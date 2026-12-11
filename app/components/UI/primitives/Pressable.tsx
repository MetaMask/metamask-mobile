import React from 'react';
import { Pressable as RNPressable, type PressableProps } from 'react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';

interface Props extends Omit<PressableProps, 'style'> {
  className?: string;
  pressedClassName?: string;
}

/**
 * @deprecated Please update your code to use `Pressable` from `react-native` directly.
 */
export function Pressable({ className, pressedClassName, ...rest }: Props) {
  const tw = useTailwind();

  return (
    <RNPressable
      {...rest}
      style={({ pressed }) => tw.style(className, pressed && pressedClassName)}
    />
  );
}
