import React from 'react';
import { Box } from '@metamask/design-system-react-native';
import { PredictEventScreenTestIds } from '../PredictEventScreen.testIds';

/** The Event screen's frame: its header over its content. */
export const EventScreenChrome = ({
  children,
  header,
}: {
  children: React.ReactNode;
  header: React.ReactNode;
}): React.ReactElement => (
  <Box testID={PredictEventScreenTestIds.VIEW} twClassName="flex-1 bg-default">
    {header}
    {children}
  </Box>
);
