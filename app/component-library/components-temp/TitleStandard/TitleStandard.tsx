// Third party dependencies.
import React from 'react';

// External dependencies.
import {
  Box,
  BoxFlexDirection,
  BoxAlignItems,
  Text,
  TextVariant,
  TextColor,
  FontWeight,
} from '@metamask/design-system-react-native';

// Internal dependencies.
import { TitleStandardProps } from './TitleStandard.types';

/**
 * TitleStandard is a component that displays a title with optional accessories
 * in a left-aligned layout.
 *
 * @deprecated Please update your code to use `TitleStandard` from `@metamask/design-system-react-native`.
 *
 * @example
 * ```tsx
 * <TitleStandard
 *   topLabel="Send"
 *   title="$4.42"
 *   titleAccessory={<Icon name={IconName.Info} />}
 * />
 * ```
 */
const TitleStandard: React.FC<TitleStandardProps> = ({
  title,
  titleAccessory,
  topAccessory,
  topLabel,
  bottomAccessory,
  bottomLabel,
  titleProps,
  topLabelProps,
  bottomLabelProps,
  testID,
  className,
  twClassName,
}) => {
  const hasTopContent = topAccessory || topLabel;
  const hasBottomContent = bottomAccessory || bottomLabel;

  return (
    <Box
      className={[twClassName, className].filter(Boolean).join(' ')}
      testID={testID}
    >
      {hasTopContent && (
        <Box>
          {topLabel ? (
            <Text
              variant={TextVariant.BodySm}
              fontWeight={FontWeight.Medium}
              color={TextColor.TextAlternative}
              {...topLabelProps}
            >
              {topLabel}
            </Text>
          ) : (
            topAccessory
          )}
        </Box>
      )}

      <Box
        flexDirection={BoxFlexDirection.Row}
        alignItems={BoxAlignItems.Center}
      >
        {title && (
          <Text variant={TextVariant.HeadingLg} {...titleProps}>
            {title}
          </Text>
        )}
        {titleAccessory}
      </Box>

      {hasBottomContent && (
        <Box>
          {bottomLabel ? (
            <Text
              variant={TextVariant.BodySm}
              fontWeight={FontWeight.Medium}
              color={TextColor.TextAlternative}
              {...bottomLabelProps}
            >
              {bottomLabel}
            </Text>
          ) : (
            bottomAccessory
          )}
        </Box>
      )}
    </Box>
  );
};

export default TitleStandard;
