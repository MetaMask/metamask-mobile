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

/** Props for {@link TraderSearchMessage}. */
export interface TraderSearchMessageProps {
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
 * Centered title and description for the search states that have no list: no
 * matches, and a failed search (which adds a retry button).
 */
const TraderSearchMessage: React.FC<TraderSearchMessageProps> = ({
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

export default TraderSearchMessage;
