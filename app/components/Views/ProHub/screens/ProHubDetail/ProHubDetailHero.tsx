import React from 'react';
import {
  Box,
  FontFamily,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { formatSignedEarnings, hasPositiveEarnings } from '../../ProHub.utils';
import { ProHubDetailTestIds } from './ProHubDetail.testIds';

interface ProHubDetailHeroProps {
  /** Small label above the amount, such as "Total earned". */
  label: string;
  /** Formatted amount with no leading plus, such as `$182.24`. */
  value: string;
  /** Test ID of the screen that shows the hero. */
  screenTestId: string;
  /** Extra lines under the amount. */
  children?: React.ReactNode;
  /** Spacing classes of the hero. */
  className?: string;
}

/**
 * Label and large amount at the top of a detail screen. An amount above zero
 * is green and has a plus. A zero amount is grey.
 */
const ProHubDetailHero = ({
  label,
  value,
  screenTestId,
  children,
  className = 'gap-y-1',
}: ProHubDetailHeroProps) => (
  <Box className={className}>
    <Text
      variant={TextVariant.BodySm}
      color={TextColor.TextAlternative}
      testID={ProHubDetailTestIds.TOTAL_LABEL(screenTestId)}
    >
      {label}
    </Text>
    <Text
      variant={TextVariant.AmountDisplayLg}
      fontFamily={FontFamily.Hero}
      color={
        hasPositiveEarnings(value)
          ? TextColor.SuccessDefault
          : TextColor.TextAlternative
      }
      testID={ProHubDetailTestIds.TOTAL_VALUE(screenTestId)}
    >
      {formatSignedEarnings(value)}
    </Text>
    {children}
  </Box>
);

export default ProHubDetailHero;
