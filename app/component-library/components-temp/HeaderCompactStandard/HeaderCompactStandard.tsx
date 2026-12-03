// Third party dependencies.
import React, { useMemo } from 'react';

// External dependencies.
import {
  Box,
  BoxAlignItems,
  Text,
  TextVariant,
  TextColor,
  FontWeight,
  IconName,
  ButtonIconProps,
} from '@metamask/design-system-react-native';

// Internal dependencies.
import HeaderBase from '../../components/HeaderBase';
import { HeaderCompactStandardProps } from './HeaderCompactStandard.types';

/**
 * @deprecated Please update your code to use `HeaderStandard` from `@metamask/design-system-react-native`.
 * The API may have changed — compare props before migrating.
 * `variant` is inherited from the deprecated mobile `HeaderBase` and is not on MMDS `HeaderStandard`. MMDS `HeaderBase` adds `childrenWrapperProps` and `textProps`.
 * @see {@link https://github.com/MetaMask/metamask-design-system/blob/main/packages/design-system-react-native/src/components/HeaderStandard/README.md}
 * @since @metamask/design-system-react-native@0.14.0
 *
 * HeaderCompactStandard is a header component with centered title and optional back/close buttons.
 * Extends HeaderBase with convenient props for common header patterns.
 *
 * @example
 * ```tsx
 * <HeaderCompactStandard
 *   title="Page Title"
 *   onBack={handleBack}
 *   onClose={handleClose}
 * />
 *
 * // Or with custom button props
 * <HeaderCompactStandard
 *   title="Page Title"
 *   backButtonProps={{ onPress: handleBack, isDisabled: true }}
 *   closeButtonProps={{ onPress: handleClose }}
 * />
 * ```
 */
const HeaderCompactStandard: React.FC<HeaderCompactStandardProps> = ({
  title,
  titleProps,
  subtitle,
  subtitleProps,
  children,
  onBack,
  backButtonProps,
  onClose,
  closeButtonProps,
  endButtonIconProps,
  startButtonIconProps,
  className = '',
  twClassName,
  testID,
  ...headerBaseProps
}) => {
  // Build the startButtonIconProps with back button if needed
  const resolvedStartButtonIconProps = useMemo(() => {
    if (startButtonIconProps) {
      return startButtonIconProps;
    }
    if (onBack || backButtonProps) {
      return {
        iconName: IconName.ArrowLeft,
        ...(backButtonProps || {}),
        onPress: backButtonProps?.onPress ?? onBack,
      } as ButtonIconProps;
    }
    return undefined;
  }, [onBack, backButtonProps, startButtonIconProps]);

  // Build the endButtonIconProps array with close button if needed
  const resolvedEndButtonIconProps = useMemo(() => {
    const props: ButtonIconProps[] = [];

    // Add close button if onClose or closeButtonProps is provided
    if (onClose || closeButtonProps) {
      const closeProps: ButtonIconProps = {
        iconName: IconName.Close,
        ...(closeButtonProps || {}),
        onPress: closeButtonProps?.onPress ?? onClose,
      };
      props.push(closeProps);
    }

    // Add existing endButtonIconProps last
    if (endButtonIconProps) {
      props.push(...endButtonIconProps);
    }
    return props.length > 0 ? props : undefined;
  }, [endButtonIconProps, onClose, closeButtonProps]);

  // Render title if children is not provided
  const renderContent = () => {
    if (children) {
      return children;
    }
    if (title) {
      return (
        <Box alignItems={BoxAlignItems.Center}>
          {typeof title === 'string' ? (
            <Text
              variant={TextVariant.BodyMd}
              fontWeight={FontWeight.Bold}
              className="text-center"
              {...titleProps}
            >
              {title}
            </Text>
          ) : (
            title
          )}
          {subtitle && (
            <Box className="-mt-0.5">
              {typeof subtitle === 'string' ? (
                <Text
                  variant={TextVariant.BodySm}
                  color={TextColor.TextAlternative}
                  className="text-center"
                  {...subtitleProps}
                >
                  {subtitle}
                </Text>
              ) : (
                subtitle
              )}
            </Box>
          )}
        </Box>
      );
    }
    return null;
  };

  return (
    <HeaderBase
      testID={testID}
      startButtonIconProps={resolvedStartButtonIconProps}
      endButtonIconProps={resolvedEndButtonIconProps}
      {...headerBaseProps}
      className={['px-2', twClassName, className].filter(Boolean).join(' ')}
    >
      {renderContent()}
    </HeaderBase>
  );
};

export default HeaderCompactStandard;
