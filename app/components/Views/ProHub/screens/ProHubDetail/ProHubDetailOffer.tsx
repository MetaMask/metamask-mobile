import React from 'react';
import {
  Box,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { ProHubDetailTestIds } from './ProHubDetail.testIds';

interface ProHubDetailOfferProps {
  /** Small grey line above the title, such as "Included with Orange". */
  eyebrow?: string;
  title: string;
  body?: string;
  /** Part of `body` shown in green. Leave empty for a plain body. */
  highlight?: string;
  /** Test ID of the screen that shows the offer. */
  screenTestId: string;
  className?: string;
}

/**
 * Title and short grey explanation of a benefit. One phrase of the body can be
 * green, such as the allowance that is left.
 */
const ProHubDetailOffer = ({
  eyebrow,
  title,
  body,
  highlight,
  screenTestId,
  className,
}: ProHubDetailOfferProps) => {
  const highlightStart =
    body !== undefined && highlight ? body.indexOf(highlight) : -1;
  const hasHighlight =
    body !== undefined && highlight !== undefined && highlightStart >= 0;

  return (
    <Box className={`gap-y-2 ${className ?? ''}`.trim()}>
      {eyebrow ? (
        <Text
          variant={TextVariant.BodySm}
          color={TextColor.TextAlternative}
          testID={ProHubDetailTestIds.TOTAL_LABEL(screenTestId)}
        >
          {eyebrow}
        </Text>
      ) : null}
      <Text
        variant={TextVariant.HeadingLg}
        color={TextColor.TextDefault}
        accessibilityRole="header"
        testID={ProHubDetailTestIds.OFFER_TITLE(screenTestId)}
      >
        {title}
      </Text>
      {body ? (
        <Text
          variant={TextVariant.BodyMd}
          color={TextColor.TextAlternative}
          testID={ProHubDetailTestIds.BODY(screenTestId)}
        >
          {hasHighlight ? body.slice(0, highlightStart) : body}
          {hasHighlight ? (
            <Text variant={TextVariant.BodyMd} color={TextColor.SuccessDefault}>
              {highlight}
            </Text>
          ) : null}
          {hasHighlight
            ? body.slice(highlightStart + (highlight?.length ?? 0))
            : null}
        </Text>
      ) : null}
    </Box>
  );
};

export default ProHubDetailOffer;
