import React from 'react';
import { Image as ExpoImage, type ImageProps } from 'expo-image';
import { useTailwind } from '@metamask/design-system-twrnc-preset';

interface Props extends ImageProps {
  className?: string;
}

export function Image({ className, style, transition = 200, ...rest }: Props) {
  const tw = useTailwind();

  return (
    <ExpoImage
      {...rest}
      transition={transition}
      style={className ? [tw.style(className), style] : style}
    />
  );
}
