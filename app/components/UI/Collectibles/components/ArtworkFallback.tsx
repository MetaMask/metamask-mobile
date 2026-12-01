import React from 'react';
import {
  Icon,
  IconColor,
  IconName,
  IconSize,
} from '@metamask/design-system-react-native';
import { View } from '../../primitives/View';

interface Props {
  className?: string;
  showBackground?: boolean;
  testID?: string;
}

export function ArtworkFallback({
  className = '',
  showBackground = true,
  testID,
}: Props) {
  return (
    <View
      className={`items-center justify-center ${showBackground ? 'bg-muted' : ''} ${className}`}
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
