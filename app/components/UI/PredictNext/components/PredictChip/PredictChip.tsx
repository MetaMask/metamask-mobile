import React from 'react';
import { Pressable } from 'react-native';
import {
  FontWeight,
  Icon,
  IconColor,
  IconName,
  IconSize,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';

export interface PredictChipProps {
  label: string;
  onPress: () => void;
  testID: string;
  /** A design-system icon drawn before the label. Omit for a text-only chip. */
  icon?: IconName;
  /** Test ID of the leading icon. Read only when `icon` is set. */
  iconTestID?: string;
  /**
   * Whether this chip is the selected one of a set of tabs. Omit for a plain
   * button, which then carries no selected state.
   */
  selected?: boolean;
}

/**
 * The Predict pill chip, shared by Home's Categories and the Feed Screen's
 * tabs. The outline is the same in every use: a muted border on an elevated1
 * surface, with a muted pressed fill. A selected chip fills with the icon
 * default colour and inverts its label instead.
 */
export const PredictChip = ({
  label,
  onPress,
  testID,
  icon,
  iconTestID,
  selected,
}: PredictChipProps): React.JSX.Element => {
  const tw = useTailwind();
  const isSelected = selected === true;

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={selected === undefined ? undefined : { selected }}
      onPress={onPress}
      style={({ pressed }) =>
        tw.style(
          'min-h-[40px] flex-row items-center gap-1.5 rounded-full border border-muted px-3 py-2',
          isSelected
            ? 'bg-icon-default'
            : pressed
              ? 'bg-muted-pressed'
              : 'bg-elevated1',
        )
      }
    >
      {icon !== undefined && (
        <Icon
          name={icon}
          size={IconSize.Sm}
          color={isSelected ? IconColor.IconInverse : IconColor.IconDefault}
          testID={iconTestID}
        />
      )}
      <Text
        variant={TextVariant.BodySm}
        fontWeight={FontWeight.Regular}
        color={isSelected ? TextColor.InfoInverse : TextColor.TextDefault}
      >
        {label}
      </Text>
    </Pressable>
  );
};
