import React, { type Ref } from 'react';
import { ScrollView as RNScrollView, type ScrollViewProps } from 'react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';

interface Props extends ScrollViewProps {
  className?: string;
  contentContainerClassName?: string;
  ref?: Ref<RNScrollView>;
}

export function ScrollView({
  className,
  contentContainerClassName,
  style,
  contentContainerStyle,
  ref,
  ...rest
}: Props) {
  const tw = useTailwind();

  return (
    <RNScrollView
      ref={ref}
      {...rest}
      style={className ? [tw.style(className), style] : style}
      contentContainerStyle={
        contentContainerClassName
          ? [tw.style(contentContainerClassName), contentContainerStyle]
          : contentContainerStyle
      }
    />
  );
}
