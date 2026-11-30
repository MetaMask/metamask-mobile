import React from 'react';
import {
  Box,
  Button,
  ButtonSize,
  ButtonVariant,
  FontWeight,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';

const QUOTE_BUTTON_CLASS_NAME =
  'min-w-[64px] h-[40px] rounded-full border border-success-muted bg-transparent px-3';

export interface QuoteButtonProps {
  /** Formatted quote percentage (for example, `47%`). Shows `-` when absent. */
  label?: string;
  onPress?: () => void;
  accessibilityLabel?: string;
  testID?: string;
}

/**
 * A 64x40 transparent pill with a muted green border for card Outcome quotes.
 * Renders a buy button when given both a label and `onPress`, a non-pressable
 * pill when given only a label, and a disabled `-` button when unpriced.
 */
export const QuoteButton = ({
  label,
  onPress,
  accessibilityLabel,
  testID,
}: QuoteButtonProps) => {
  if (!label) {
    return (
      <Button
        testID={testID}
        variant={ButtonVariant.Secondary}
        size={ButtonSize.Md}
        accessibilityLabel={accessibilityLabel}
        className={QUOTE_BUTTON_CLASS_NAME}
        isDisabled
      >
        <Text
          variant={TextVariant.BodyMd}
          fontWeight={FontWeight.Medium}
          color={TextColor.TextAlternative}
          numberOfLines={1}
        >
          -
        </Text>
      </Button>
    );
  }

  if (!onPress) {
    return (
      <Box
        testID={testID}
        className={`${QUOTE_BUTTON_CLASS_NAME} items-center justify-center`}
        accessible
        accessibilityLabel={accessibilityLabel}
      >
        <Text
          variant={TextVariant.BodyMd}
          fontWeight={FontWeight.Medium}
          color={TextColor.SuccessDefault}
          numberOfLines={1}
        >
          {label}
        </Text>
      </Box>
    );
  }

  return (
    <Button
      testID={testID}
      variant={ButtonVariant.Secondary}
      size={ButtonSize.Md}
      onPress={onPress}
      accessibilityLabel={accessibilityLabel}
      className={QUOTE_BUTTON_CLASS_NAME}
    >
      <Text
        variant={TextVariant.BodyMd}
        fontWeight={FontWeight.Medium}
        color={TextColor.SuccessDefault}
        numberOfLines={1}
      >
        {label}
      </Text>
    </Button>
  );
};
