import React from 'react';
import { Box } from '@metamask/design-system-react-native';
import { ProHubDetailTestIds } from './ProHubDetail.testIds';

interface ProHubDetailPlaceholderProps {
  /** Test ID of the screen that shows the block. */
  screenTestId: string;
  className?: string;
}

/**
 * Empty block that holds the place of the earnings visual. The design has no
 * final content for it yet.
 */
const ProHubDetailPlaceholder = ({
  screenTestId,
  className,
}: ProHubDetailPlaceholderProps) => (
  <Box
    className={`h-[371px] w-full bg-border-muted ${className ?? ''}`.trim()}
    testID={ProHubDetailTestIds.PLACEHOLDER(screenTestId)}
  />
);

export default ProHubDetailPlaceholder;
