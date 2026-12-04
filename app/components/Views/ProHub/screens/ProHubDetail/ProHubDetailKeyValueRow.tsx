import React from 'react';
import { Pressable } from 'react-native';
import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  BoxJustifyContent,
  FontWeight,
  Icon,
  IconColor,
  IconName,
  IconSize,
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

/** 40px row with a grey label on the left and a white value on the right. */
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
  const content = (
    <Box
      flexDirection={BoxFlexDirection.Row}
      alignItems={BoxAlignItems.Center}
      justifyContent={BoxJustifyContent.Between}
      className="h-10 gap-x-4"
    >
      <Text
        variant={TextVariant.BodySm}
        fontWeight={FontWeight.Medium}
        color={TextColor.TextAlternative}
      >
        {label}
      </Text>
      <Box
        flexDirection={BoxFlexDirection.Row}
        alignItems={BoxAlignItems.Center}
        className="min-w-0 shrink gap-x-1"
      >
        <Text
          variant={TextVariant.BodyMd}
          fontWeight={FontWeight.Medium}
          color={TextColor.TextDefault}
          numberOfLines={truncateValue ? 1 : undefined}
          ellipsizeMode={truncateValue ? 'middle' : undefined}
          testID={valueTestID}
          className="shrink"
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
        {trailingIconName ? (
          <Icon
            name={trailingIconName}
            size={IconSize.Md}
            color={IconColor.IconDefault}
          />
        ) : null}
      </Box>
    </Box>
  );

  if (!onPress) {
    return <Box testID={testID}>{content}</Box>;
  }

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${value}`}
      testID={testID}
    >
      {content}
    </Pressable>
  );
};

export default ProHubDetailKeyValueRow;
