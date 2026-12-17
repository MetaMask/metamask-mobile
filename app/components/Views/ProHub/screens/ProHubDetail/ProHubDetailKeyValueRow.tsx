import React from 'react';
import { Pressable } from 'react-native';
import {
  FontWeight,
  Icon,
  IconColor,
  IconName,
  IconSize,
  KeyValueRow,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';

interface ProHubDetailKeyValueRowProps {
  label: string;
  value: string;
  /** Grey text after the value, such as the allowance in `$120.00 / $500.00`. */
  secondaryValue?: string;
  /** Icon after the value. */
  trailingIconName?: IconName;
  /** Makes the row a button. */
  onPress?: () => void;
  /** Cuts a long value in the middle, such as an ID, to keep one line. */
  truncateValue?: boolean;
  testID?: string;
  valueTestID?: string;
}

/**
 * 40px row with a grey label on the left and a white value on the right.
 * Built on the design system `KeyValueRow`. The screen body already has side
 * padding, so the row drops its own horizontal padding.
 */
const ProHubDetailKeyValueRow = ({
  label,
  value,
  secondaryValue,
  trailingIconName,
  onPress,
  truncateValue = false,
  testID,
  valueTestID,
}: ProHubDetailKeyValueRowProps) => {
  const valueContent = (
    <Text
      variant={TextVariant.BodyMd}
      fontWeight={FontWeight.Medium}
      color={TextColor.TextDefault}
      className="shrink"
      numberOfLines={1}
      ellipsizeMode={truncateValue ? 'middle' : 'tail'}
      testID={valueTestID}
    >
      {value}
      {secondaryValue ? (
        <Text
          variant={TextVariant.BodyMd}
          fontWeight={FontWeight.Medium}
          color={TextColor.TextAlternative}
        >
          {` / ${secondaryValue}`}
        </Text>
      ) : null}
    </Text>
  );

  const row = (
    <KeyValueRow
      className="px-0"
      keyLabel={label}
      keyTextProps={{
        variant: TextVariant.BodySm,
        fontWeight: FontWeight.Medium,
      }}
      value={valueContent}
      valueEndAccessory={
        trailingIconName ? (
          <Icon
            name={trailingIconName}
            size={IconSize.Md}
            color={IconColor.IconDefault}
          />
        ) : undefined
      }
      testID={onPress ? undefined : testID}
    />
  );

  if (!onPress) {
    return row;
  }

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${value}`}
      testID={testID}
    >
      {row}
    </Pressable>
  );
};

export default ProHubDetailKeyValueRow;
