import React from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import {
  Icon,
  IconColor,
  IconName,
  IconSize,
} from '@metamask/design-system-react-native';
import { View } from '#app/components/UI/primitives/View';

interface Props {
  className?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export function ArtworkFallback({ className = '', style, testID }: Props) {
  return (
    <View
      className={`items-center justify-center bg-muted ${className}`}
      style={style}
      testID={testID}
    >
      <Icon
        name={IconName.Image}
        size={IconSize.Xl}
        color={IconColor.IconAlternative}
      />
    </View>
  );
}
