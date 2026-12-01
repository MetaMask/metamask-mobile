import React from 'react';
import {
  Box,
  Text,
  Button,
  Icon,
  TextVariant,
  BoxFlexDirection,
  BoxAlignItems,
  ButtonVariant,
  ButtonSize,
  IconName,
  IconSize,
  FontWeight,
} from '@metamask/design-system-react-native';

interface RewardsInfoBannerProps {
  title: string | React.ReactNode;
  description: string;
  onDismiss?: () => void;
  onConfirm?: () => void;
  confirmButtonLabel?: string;
  onConfirmLoading?: boolean;
  testID?: string;
  showInfoIcon?: boolean;
}

const RewardsInfoBanner: React.FC<RewardsInfoBannerProps> = ({
  title,
  description,
  onDismiss,
  onConfirm,
  confirmButtonLabel,
  onConfirmLoading,
  testID,
  showInfoIcon = true,
}) => (
  <Box
    flexDirection={BoxFlexDirection.Row}
    alignItems={BoxAlignItems.Start}
    className="w-full gap-4 rounded-2xl bg-info-muted p-4"
    testID={testID}
  >
    {/* Column 1: Info Icon */}
    {showInfoIcon && (
      <Icon
        name={IconName.Info}
        size={IconSize.Xl}
        twClassName="text-info-default"
      />
    )}

    {/* Column 2: Content */}
    <Box className="flex-1 gap-4">
      <Box className="gap-1">
        {typeof title === 'string' ? (
          <Text
            variant={TextVariant.BodyMd}
            fontWeight={FontWeight.Bold}
            className="text-default"
          >
            {title}
          </Text>
        ) : (
          title
        )}

        {/* Description */}
        <Text variant={TextVariant.BodyMd} className="text-default">
          {description}
        </Text>
      </Box>

      {/* Button Section */}
      {(onDismiss || onConfirm) && (
        <Box flexDirection={BoxFlexDirection.Row} className="gap-3">
          {onDismiss && (
            <Button
              variant={ButtonVariant.Secondary}
              size={ButtonSize.Md}
              onPress={onDismiss}
            >
              Dismiss
            </Button>
          )}
          {onConfirm && (
            <Button
              variant={ButtonVariant.Primary}
              size={ButtonSize.Md}
              onPress={onConfirm}
              isLoading={onConfirmLoading}
            >
              {confirmButtonLabel || 'Confirm'}
            </Button>
          )}
        </Box>
      )}
    </Box>
  </Box>
);

export default RewardsInfoBanner;
