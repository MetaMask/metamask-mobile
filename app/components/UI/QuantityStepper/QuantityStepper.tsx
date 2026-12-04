import React from 'react';
import {
  ButtonIcon,
  IconName,
  Text,
  TextVariant,
} from '@metamask/design-system-react-native';
import { View } from '../../../components/UI/primitives/View';

export interface Props {
  value: number;
  min: number;
  max: number;
  formatLabel: (value: number) => string;
  onChange: (value: number) => void;
}

export function QuantityStepper({
  value,
  min,
  max,
  formatLabel,
  onChange,
}: Props) {
  return (
    <View className="flex-row items-center gap-4">
      <ButtonIcon
        accessibilityLabel="Decrease quantity"
        iconName={IconName.Minus}
        isDisabled={value <= min}
        onPress={() => onChange(Math.max(min, value - 1))}
      />

      <Text variant={TextVariant.BodyMd}>{formatLabel(value)}</Text>

      <ButtonIcon
        accessibilityLabel="Increase quantity"
        iconName={IconName.Add}
        isDisabled={value >= max}
        onPress={() => onChange(Math.min(max, value + 1))}
      />
    </View>
  );
}
