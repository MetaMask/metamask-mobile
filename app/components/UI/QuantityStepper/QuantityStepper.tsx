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
  isDisabled?: boolean;
  formatLabel: (value: number) => string;
  onChange: (value: number) => void;
}

const labelTextStyle = { fontVariant: ['tabular-nums' as const] };

export function QuantityStepper({
  value,
  min,
  max,
  formatLabel,
  isDisabled,
  onChange,
}: Props) {
  // Zero-height copies of the widest labels size the
  // slot, so the buttons stay put as the label changes
  const sizingValues = [...new Set([min, min + 1, max])];

  return (
    <View className="flex-row items-center gap-4">
      <ButtonIcon
        accessibilityLabel="Decrease quantity"
        iconName={IconName.Minus}
        hitSlop={8}
        isDisabled={isDisabled === true || value <= min}
        onPress={() => onChange(Math.max(min, value - 1))}
      />

      <View className="items-center justify-center">
        <Text variant={TextVariant.BodyMd} style={labelTextStyle}>
          {formatLabel(value)}
        </Text>
        <View
          className="h-0 overflow-hidden opacity-0"
          accessible={false}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          {sizingValues.map((sizingValue) => (
            <Text key={sizingValue} style={labelTextStyle}>
              {formatLabel(sizingValue)}
            </Text>
          ))}
        </View>
      </View>

      <ButtonIcon
        accessibilityLabel="Increase quantity"
        iconName={IconName.Add}
        hitSlop={8}
        isDisabled={isDisabled === true || value >= max}
        onPress={() => onChange(Math.min(max, value + 1))}
      />
    </View>
  );
}
