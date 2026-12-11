import React, { forwardRef, type ReactNode } from 'react';
import {
  BottomSheet,
  Box,
  Text,
  TextColor,
  TextVariant,
  type BottomSheetRef,
} from '@metamask/design-system-react-native';
import BottomSheetHeaderGlass from '../../../../../component-library/components-temp/BottomSheetHeaderGlass';
import { useMoneyAnalytics } from '../../hooks/useMoneyAnalytics';
import useMountEffect from '../../hooks/useMountEffect';
import { BOTTOM_SHEET_NAMES } from '../../constants/moneyEvents';

interface MoneyMfaInfoSheetProps {
  icon: ReactNode;
  title: string;
  description: string;
  children: ReactNode;
  goBack: () => void;
  onClose: () => void;
  testID: string;
  bottomSheetName: BOTTOM_SHEET_NAMES;
}

const MoneyMfaInfoSheet = forwardRef<BottomSheetRef, MoneyMfaInfoSheetProps>(
  (
    {
      icon,
      title,
      description,
      children,
      goBack,
      onClose,
      testID,
      bottomSheetName,
    },
    ref,
  ) => {
    const { trackBottomSheetViewed } = useMoneyAnalytics({
      bottom_sheet_name: bottomSheetName,
    });

    useMountEffect(trackBottomSheetViewed);

    return (
      <BottomSheet
        ref={ref}
        goBack={goBack}
        testID={testID}
        keyboardAvoidingViewEnabled={false}
      >
        <BottomSheetHeaderGlass onClose={onClose} />
        <Box className="gap-6 px-4 pb-4">
          <Box className="items-center gap-3">
            {icon}
            <Text variant={TextVariant.HeadingMd} className="text-center">
              {title}
            </Text>
            <Text
              variant={TextVariant.BodyMd}
              color={TextColor.TextAlternative}
            >
              {description}
            </Text>
          </Box>
          <Box className="gap-3">{children}</Box>
        </Box>
      </BottomSheet>
    );
  },
);

export default MoneyMfaInfoSheet;
