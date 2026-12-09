/**
 * DESIGN PROTOTYPE ONLY: processing fee info icon and sheet, shared by the
 * withdraw review screen and activity details.
 */
import React, { useRef } from 'react';
import {
  BottomSheet,
  BottomSheetHeader,
  type BottomSheetRef,
  Box,
  Button,
  ButtonIcon,
  ButtonIconSize,
  ButtonSize,
  ButtonVariant,
  FontWeight,
  IconColor,
  IconName,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { processingFeeLabel } from './estimateCopy';

const PROCESSING_FEE_INFO =
  'This covers the cost of processing your transfer, charged by MoonPay. MetaMask doesn\u2019t charge this fee.';

export const ProcessingFeeInfoButton = ({
  onPress,
  testID,
}: {
  onPress: () => void;
  testID?: string;
}) => (
  <ButtonIcon
    iconName={IconName.Info}
    size={ButtonIconSize.Sm}
    iconProps={{ color: IconColor.IconAlternative }}
    onPress={onPress}
    accessibilityLabel="About the processing fee"
    testID={testID}
  />
);

/**
 * "Processing fee" label + info icon, shared so review and activity details
 * use the same 4px gap, icon size and alignment.
 */
export const ProcessingFeeLabel = ({
  onInfo,
  testID,
  fontWeight,
  isEstimate = false,
}: {
  onInfo: () => void;
  testID?: string;
  fontWeight?: FontWeight;
  /** True while MoonPay can still change the fee (before settlement). */
  isEstimate?: boolean;
}) => (
  <Box className="flex-row items-center gap-1">
    <Text
      variant={TextVariant.BodyMd}
      fontWeight={fontWeight}
      color={TextColor.TextAlternative}
    >
      {processingFeeLabel(isEstimate)}
    </Text>
    <ProcessingFeeInfoButton onPress={onInfo} testID={testID} />
  </Box>
);

export const ProcessingFeeSheet = ({ onClose }: { onClose: () => void }) => {
  const ref = useRef<BottomSheetRef>(null);
  const close = () => ref.current?.onCloseBottomSheet();
  return (
    <BottomSheet
      ref={ref}
      goBack={onClose}
      testID="bank-withdraw-processing-fee-sheet"
    >
      <BottomSheetHeader onClose={close}>Processing fee</BottomSheetHeader>
      <Box className="gap-6 px-4 pb-4">
        <Text variant={TextVariant.BodyMd}>{PROCESSING_FEE_INFO}</Text>
        <Button
          variant={ButtonVariant.Primary}
          size={ButtonSize.Lg}
          isFullWidth
          onPress={close}
        >
          Got it
        </Button>
      </Box>
    </BottomSheet>
  );
};
