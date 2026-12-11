import React from 'react';
import { Box } from '@metamask/design-system-react-native';

interface ProHubDetailProgressProps {
  /** Share of the allowance that is used, from 0 to 100. */
  percent: number;
  /** Spoken name of the bar, such as "Swaps this month". */
  accessibilityLabel: string;
  testID?: string;
}

/** Flat 16px bar. The white part is the share of the allowance that is used. */
const ProHubDetailProgress = ({
  percent,
  accessibilityLabel,
  testID,
}: ProHubDetailProgressProps) => {
  const safePercent = Number.isFinite(percent)
    ? Math.min(Math.max(percent, 0), 100)
    : 0;

  return (
    <Box
      className="h-4 bg-border-muted"
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ min: 0, max: 100, now: safePercent }}
      testID={testID}
    >
      <Box
        className="h-4 bg-icon-default"
        style={{ width: `${safePercent}%` }}
      />
    </Box>
  );
};

export default ProHubDetailProgress;
