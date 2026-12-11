import React, { useCallback } from 'react';
import {
  Box,
  Button,
  ButtonSize,
  ButtonVariant,
  Text,
  TextColor,
  TextVariant,
  ToastSeverity,
  toast,
} from '@metamask/design-system-react-native';

const OPEN_SHEET_DELAY_MS = 400;

interface ToastOverlayChecksSectionProps {
  onOpenDesignSystemBottomSheet: () => void;
}

const ToastOverlayChecksSection: React.FC<ToastOverlayChecksSectionProps> = ({
  onOpenDesignSystemBottomSheet,
}) => {
  const handleToastThenDesignSystemSheet = useCallback(() => {
    toast({
      title: 'Persistent toast (DS BottomSheet)',
      description: 'Should stay visible above the sheet opened afterward.',
      severity: ToastSeverity.Info,
      hasNoTimeout: true,
      showCloseButton: true,
    });
    setTimeout(() => {
      onOpenDesignSystemBottomSheet();
    }, OPEN_SHEET_DELAY_MS);
  }, [onOpenDesignSystemBottomSheet]);

  return (
    <Box className="gap-3 py-4">
      <Text color={TextColor.TextDefault} variant={TextVariant.HeadingLg}>
        Toast iOS Overlay Checks
      </Text>
      <Text color={TextColor.TextAlternative} variant={TextVariant.BodyMd}>
        Persistent toast should stay visible above a design-system BottomSheet
        opened afterward.
      </Text>

      <Button
        variant={ButtonVariant.Secondary}
        size={ButtonSize.Md}
        onPress={handleToastThenDesignSystemSheet}
      >
        1. Persistent Toast → Open DS BottomSheet
      </Button>
    </Box>
  );
};

export default ToastOverlayChecksSection;
