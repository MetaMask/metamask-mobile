import {
  Box,
  BoxAlignItems,
  Button,
  ButtonSize,
  ButtonVariant,
  FontWeight,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import React from 'react';

/** Props for {@link SocialMessageState}. */
export interface SocialMessageStateProps {
  /** Heading text for the state. */
  title: string;
  /** Marks the title as an alert, so screen readers announce it when it appears. */
  isAlert?: boolean;
  description: string;
  /** Label of the retry button. The button shows only when `onRetry` is set. */
  retryLabel?: string;
  onRetry?: () => void;
  testID?: string;
  retryTestID?: string;
}

/**
 * Shared Social message state: a centered title and description for screens
 * that have no list to show, such as no matches or a failed load. Add
 * `retryLabel` and `onRetry` to offer a retry button.
 */
const SocialMessageState: React.FC<SocialMessageStateProps> = ({
  title,
  isAlert,
  description,
  retryLabel,
  onRetry,
  testID,
  retryTestID,
}) => (
  <Box
    alignItems={BoxAlignItems.Center}
    className="w-full gap-3 px-6 pt-16"
    testID={testID}
  >
    <Text
      variant={TextVariant.HeadingSm}
      fontWeight={FontWeight.Bold}
      color={TextColor.TextDefault}
      className="text-center"
      accessibilityRole={isAlert ? 'alert' : undefined}
    >
      {title}
    </Text>
    <Text
      variant={TextVariant.BodyMd}
      color={TextColor.TextAlternative}
      className="text-center"
    >
      {description}
    </Text>
    {onRetry && retryLabel ? (
      <Button
        variant={ButtonVariant.Secondary}
        size={ButtonSize.Sm}
        onPress={onRetry}
        className="mt-1 self-center"
        testID={retryTestID}
      >
        {retryLabel}
      </Button>
    ) : null}
  </Box>
);

export default SocialMessageState;
