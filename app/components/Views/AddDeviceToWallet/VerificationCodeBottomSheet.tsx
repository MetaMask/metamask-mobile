import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { useNavigation } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../core/NavigationService/types';
import { useSelector } from 'react-redux';
import {
  BottomSheet,
  type BottomSheetRef,
  Box,
  Text,
  TextVariant,
  TextColor,
  FontWeight,
  BoxAlignItems,
} from '@metamask/design-system-react-native';
import HeaderStandardGlass from '../../../component-library/components-temp/HeaderStandardGlass';
import { strings } from '../../../../locales/i18n';
import { QrSyncPhases } from '../../../core/QrSync/constants';
import {
  selectQrSyncOtp,
  selectQrSyncPhase,
} from '../../../selectors/qrSyncController';

const VerificationCodeBottomSheet = () => {
  const bottomSheetRef = useRef<BottomSheetRef>(null);
  const navigation = useNavigation<AppNavigationProp>();
  const phase = useSelector(selectQrSyncPhase);
  const otp = useSelector(selectQrSyncOtp) ?? '';
  const groupedOtp = useMemo(
    () => otp.replace(/^(\d{3})(\d{3})$/u, '$1 $2'),
    [otp],
  );
  const accessibleOtp = useMemo(() => otp.split('').join(' '), [otp]);

  const closeSheet = useCallback(() => {
    if (navigation.canGoBack()) {
      navigation.goBack();
    }
  }, [navigation]);

  useEffect(() => {
    if (phase !== QrSyncPhases.DISPLAYING_OTP) {
      closeSheet();
    }
  }, [closeSheet, phase]);

  return (
    <BottomSheet
      ref={bottomSheetRef}
      goBack={closeSheet}
      isInteractable={false}
    >
      <HeaderStandardGlass isFloating={false}>
        {strings('app_settings.add_device.enter_code_on_extension')}
      </HeaderStandardGlass>
      <Box alignItems={BoxAlignItems.Center} className="px-4 pb-6">
        <Text
          variant={TextVariant.BodyMd}
          color={TextColor.TextAlternative}
          className="text-center"
        >
          {strings('app_settings.add_device.enter_code_on_extension_desc')}
        </Text>
        <Text
          variant={TextVariant.DisplayLg}
          fontWeight={FontWeight.Bold}
          color={TextColor.TextDefault}
          className="my-6"
          accessibilityLabel={accessibleOtp}
        >
          {groupedOtp}
        </Text>
      </Box>
    </BottomSheet>
  );
};

export default VerificationCodeBottomSheet;
