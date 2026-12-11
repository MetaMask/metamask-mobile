import React, { useCallback } from 'react';
import {
  Box,
  Button,
  ButtonSize,
  ButtonVariant,
  IconSize,
  Spinner,
  Text,
  TextColor,
  TextVariant,
  ToastSeverity,
  toast,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../locales/i18n';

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
