import React, { memo } from 'react';
import type { TextStyle } from 'react-native';
import {
  Text,
  TextVariant,
  TextColor,
} from '@metamask/design-system-react-native';
import { useFundingCountdown } from '../../hooks/useFundingCountdown';

interface FundingCountdownProps {
  variant?: TextVariant;
  color?: TextColor;
  style?: TextStyle;
  testID?: string;
  /**
   * Next funding time in milliseconds since epoch (optional, market-specific)
   */
  nextFundingTime?: number;
  /**
   * Funding interval in hours (optional, market-specific)
   */
  fundingIntervalHours?: number;
}

/**
 * Isolated countdown component that updates every second
 * without causing parent re-renders.
 * Supports market-specific funding times when provided.
 */
const FundingCountdown: React.FC<FundingCountdownProps> = ({
  variant = TextVariant.BodySm,
  color = TextColor.TextDefault,
  style,
  testID,
  nextFundingTime,
  fundingIntervalHours,
}) => {
  const countdown = useFundingCountdown({
    nextFundingTime,
    fundingIntervalHours,
  });

  return (
    <Text variant={variant} color={color} style={style} testID={testID}>
      ({countdown})
    </Text>
  );
};

// Memoize to prevent unnecessary re-renders when parent re-renders
export default memo(FundingCountdown);
