import React, { useCallback } from 'react';
import { Linking } from 'react-native';
import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  Button,
  ButtonIcon,
  ButtonIconSize,
  ButtonSize,
  ButtonVariant,
  FontWeight,
  IconName,
  IconSize,
  Spinner,
  Text,
  TextButton,
  TextColor,
  TextVariant,
  ToastSeverity,
  toast,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../locales/i18n';
import Routes from '../../../../constants/navigation/Routes';
import NavigationService from '../../../../core/NavigationService';
import { BASIC_FUNCTIONALITY_MIGRATION_BLOG_POST_LINK } from '../../../UI/BasicFunctionality/BasicFunctionalityMigrationBottomSheet/BasicFunctionalityMigrationBottomSheet';

interface ToastPreset {
  label: string;
  onPress: () => void;
}

const ToastDeveloperOptionsSection: React.FC = () => {
  const presets: ToastPreset[] = [
    {
      label: 'Accounts',
      onPress: () =>
        toast({
          title: 'Address copied',
          description: 'Multichain account address copied to clipboard.',
          severity: ToastSeverity.Success,
          hasNoTimeout: false,
          showCloseButton: false,
        }),
    },
    {
      label: 'Assets',
      onPress: () =>
        toast({
          title: 'Price alert saved',
          description: 'We will notify you when ETH crosses $4,000.',
          severity: ToastSeverity.Success,
          hasNoTimeout: false,
          showCloseButton: false,
        }),
    },
    {
      label: 'Basic Functionality Migration',
      onPress: () =>
        toast({
          hasNoTimeout: true,
          showCloseButton: false,
          title: (
            <Box
              flexDirection={BoxFlexDirection.Row}
              alignItems={BoxAlignItems.Center}
              gap={2}
            >
              <Text
                variant={TextVariant.BodyMd}
                fontWeight={FontWeight.Medium}
                className="flex-1"
              >
                {strings('basic_functionality_migration.title')}
              </Text>
              <ButtonIcon
                iconName={IconName.Close}
                size={ButtonIconSize.Md}
                accessibilityLabel={strings('navigation.close')}
                className="-my-1 -mr-2"
                onPress={() => {
                  toast.dismiss();
                }}
              />
            </Box>
          ),
          description: (
            <Text
              variant={TextVariant.BodySm}
              color={TextColor.TextAlternative}
            >
              {strings('basic_functionality_migration.toast_description')}{' '}
              <TextButton
                variant={TextVariant.BodySm}
                onPress={() => {
                  toast.dismiss();
                  NavigationService.navigation.navigate(Routes.SETTINGS_VIEW, {
                    screen: Routes.SETTINGS.SECURITY_SETTINGS,
                  });
                }}
              >
                {strings('basic_functionality_migration.settings_link')}
              </TextButton>
              <TextButton
                variant={TextVariant.BodySm}
                onPress={() => {
                  void Linking.openURL(
                    BASIC_FUNCTIONALITY_MIGRATION_BLOG_POST_LINK,
                  );
                }}
              >
                {strings('basic_functionality_migration.learn_more_link')}
              </TextButton>
            </Text>
          ),
        }),
    },
    {
      label: 'Card',
      onPress: () =>
        toast({
          title: 'Card details revealed',
          description: 'Card number copied to clipboard.',
          severity: ToastSeverity.Info,
          hasNoTimeout: false,
          showCloseButton: true,
        }),
    },
    {
      label: 'Confirmations',
      onPress: () =>
        toast({
          title: 'Gas fee token updated',
          description: 'Paying network fee with USDC.',
          severity: ToastSeverity.Info,
          hasNoTimeout: false,
          showCloseButton: false,
        }),
    },
    {
      label: 'Engagement',
      onPress: () =>
        toast({
          title: 'Notification received',
          description: 'You received 0.5 ETH on Ethereum Mainnet.',
          severity: ToastSeverity.Info,
          hasNoTimeout: false,
          showCloseButton: true,
        }),
    },
    {
      label: 'MFA',
      onPress: () =>
        toast({
          title: 'Passkey added',
          description: 'Two-step verification method saved.',
          severity: ToastSeverity.Success,
          hasNoTimeout: false,
          showCloseButton: false,
        }),
    },
    {
      label: 'Mobile Core UX',
      onPress: () =>
        toast({
          title: 'Transaction submitted',
          description: 'Waiting for confirmation on Ethereum.',
          startAccessory: <Spinner spinnerIconProps={{ size: IconSize.Lg }} />,
          hasNoTimeout: false,
          showCloseButton: false,
        }),
    },
    {
      label: 'Mobile Platform',
      onPress: () =>
        toast({
          title: 'Connected to dApp',
          description: 'Session restored successfully.',
          severity: ToastSeverity.Success,
          hasNoTimeout: false,
          showCloseButton: false,
        }),
    },
    {
      label: 'Money',
      onPress: () =>
        toast({
          title: 'Money transfer failed',
          description: 'Something went wrong. Please try again.',
          severity: ToastSeverity.Danger,
          hasNoTimeout: false,
          showCloseButton: true,
        }),
    },
    {
      label: 'Money Movement',
      onPress: () =>
        toast({
          title: 'Order processing',
          description: 'Your bank transfer is on the way.',
          severity: ToastSeverity.Info,
          hasNoTimeout: false,
          showCloseButton: true,
        }),
    },
    {
      label: 'Perps',
      onPress: () =>
        toast({
          title: strings('perps.withdrawal.toast_completed_title'),
          description: '100 USDC withdrawn from Perps',
          severity: ToastSeverity.Success,
          hasNoTimeout: false,
          showCloseButton: false,
        }),
    },
    {
      label: 'Predict',
      onPress: () =>
        toast({
          title: 'Predict order pending',
          description: 'Placing your prediction order...',
          startAccessory: <Spinner spinnerIconProps={{ size: IconSize.Lg }} />,
          hasNoTimeout: false,
          showCloseButton: false,
        }),
    },
    {
      label: 'Rewards',
      onPress: () =>
        toast({
          title: 'Rewards claimed',
          description: 'Your points have been added to your balance.',
          severity: ToastSeverity.Success,
          hasNoTimeout: false,
          showCloseButton: false,
        }),
    },
    {
      label: 'Social AI',
      onPress: () =>
        toast({
          title: 'Post reported',
          description: 'Thanks for helping keep the feed safe.',
          severity: ToastSeverity.Info,
          hasNoTimeout: false,
          showCloseButton: false,
        }),
    },
    {
      label: 'Swaps',
      onPress: () =>
        toast({
          title: 'Limit order cancelled',
          description: 'Your open limit order has been cancelled.',
          severity: ToastSeverity.Warning,
          hasNoTimeout: false,
          showCloseButton: true,
        }),
    },
    {
      label: 'Web3Auth',
      onPress: () =>
        toast({
          title: 'Recovery phrase copied',
          description: 'Keep your Secret Recovery Phrase private.',
          severity: ToastSeverity.Warning,
          hasNoTimeout: false,
          showCloseButton: false,
        }),
    },
  ];

  const handlePress = useCallback((fn: () => void) => () => fn(), []);

  return (
    <Box className="gap-3 py-4">
      <Text color={TextColor.TextDefault} variant={TextVariant.HeadingLg}>
        Toast Preview
      </Text>
      <Text color={TextColor.TextAlternative} variant={TextVariant.BodyMd}>
        Trigger one representative design-system toast per CODEOWNER team.
      </Text>
      {presets.map((preset) => (
        <Button
          key={preset.label}
          variant={ButtonVariant.Secondary}
          size={ButtonSize.Md}
          onPress={handlePress(preset.onPress)}
        >
          {preset.label}
        </Button>
      ))}
    </Box>
  );
};

export default ToastDeveloperOptionsSection;
