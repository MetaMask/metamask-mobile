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

const labelTextStyle = { fontVariant: ['tabular-nums' as const] };

export function QuantityStepper({
  value,
  min,
  max,
  formatLabel,
  onChange,
}: Props) {
  // Zero-height copies of the widest labels (singular, plural, max) size the
  // slot, so the buttons stay put as the label changes and the slot still
  // scales with the user's font size.
  const sizingValues = [...new Set([min, min + 1, max])];

  return (
    <View className="flex-row items-center gap-4">
      <ButtonIcon
        accessibilityLabel="Decrease quantity"
        iconName={IconName.Minus}
        isDisabled={value <= min}
        onPress={() => onChange(Math.max(min, value - 1))}
      />

      <View className="items-center justify-center">
        <Text variant={TextVariant.BodyMd} style={labelTextStyle}>
          {formatLabel(value)}
        </Text>
        {sizingValues.map((sizingValue) => (
          <Text
            key={sizingValue}
            variant={TextVariant.BodyMd}
            style={labelTextStyle}
            twClassName="h-0 overflow-hidden opacity-0"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          >
            {formatLabel(sizingValue)}
          </Text>
        ))}
      </View>

      <ButtonIcon
        accessibilityLabel="Increase quantity"
        iconName={IconName.Add}
        isDisabled={value >= max}
        onPress={() => onChange(Math.min(max, value + 1))}
      />
    </View>
  );
}
