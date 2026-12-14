import React from 'react';
import {
  Button,
  ButtonSize,
  ButtonVariant,
} from '@metamask/design-system-react-native';

export function DeveloperButton({
  label,
  onPress,
  testID,
}: Readonly<{
  label: string;
  onPress: () => void;
  testID?: string;
}>) {
  return (
    <Button
      variant={ButtonVariant.Secondary}
      size={ButtonSize.Lg}
      onPress={onPress}
      testID={testID}
      isFullWidth
    >
      {label}
    </Button>
  );
}
