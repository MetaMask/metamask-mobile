import React from 'react';
import { Box } from '@metamask/design-system-react-native';

interface ProHubDetailProgressProps {
  /** Share of the allowance that is used, from 0 to 1. */
  fraction: number;
  /** Spoken name of the bar, such as "Swaps this month". */
  accessibilityLabel: string;
  testID?: string;
}

/** Flat 16px bar. The white part is the share of the allowance that is used. */
const ProHubDetailProgress = ({
  fraction,
  accessibilityLabel,
  testID,
}: ProHubDetailProgressProps) => {
  const safeFraction = Number.isFinite(fraction)
    ? Math.min(Math.max(fraction, 0), 1)
    : 0;
  const percent = Math.round(safeFraction * 100);

  return (
    <Box
      className="h-4 bg-border-muted"
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ min: 0, max: 100, now: percent }}
      testID={testID}
    >
      <Box className="h-4 bg-icon-default" style={{ width: `${percent}%` }} />
    </Box>
  );
};

export default ProHubDetailProgress;
