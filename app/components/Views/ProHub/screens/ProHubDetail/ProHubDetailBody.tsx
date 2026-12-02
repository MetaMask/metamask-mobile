import React from 'react';
import {
  Box,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { ProHubDetailTestIds } from './ProHubDetail.testIds';

interface ProHubDetailBodyProps {
  /** One block of text for each paragraph. */
  paragraphs: string[];
  /** Test ID of the screen that shows the text. */
  screenTestId: string;
  className?: string;
}

/** Grey explanation text of a detail screen. */
const ProHubDetailBody = ({
  paragraphs,
  screenTestId,
  className,
}: ProHubDetailBodyProps) => (
  <Box
    className={`gap-y-6 ${className ?? ''}`.trim()}
    testID={ProHubDetailTestIds.BODY(screenTestId)}
  >
    {paragraphs.map((paragraph) => (
      <Text
        key={paragraph}
        variant={TextVariant.BodyMd}
        color={TextColor.TextAlternative}
      >
        {paragraph}
      </Text>
    ))}
  </Box>
);

export default ProHubDetailBody;
