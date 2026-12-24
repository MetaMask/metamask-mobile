import React, { useCallback, useMemo, useRef } from 'react';
import { useSelector } from 'react-redux';
import {
  useNavigation,
  useRoute,
  type RouteProp,
} from '@react-navigation/native';
import {
  BottomSheet,
  BottomSheetFooter,
  type BottomSheetRef,
  Box,
  ButtonsAlignment,
  ButtonSize,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import BottomSheetHeaderGlass from '../../../../../component-library/components-temp/BottomSheetHeaderGlass';
import { selectGlassHeadersEnabled } from '../../../../../selectors/featureFlagController/glassHeaders';
import { strings } from '../../../../../../locales/i18n';
import type { BankWithdrawUnavailableReason } from './bankWithdrawReadiness';
import { BankWithdrawUnavailableSheetTestIds } from './BankWithdrawUnavailableSheet.testIds';

export interface BankWithdrawUnavailableSheetParams {
  reason: BankWithdrawUnavailableReason;
}

/**
 * Explains why a user with a VBA cannot withdraw to a bank yet, from MoonPay's
 * payout ability. Never offers to add an account, which would not help.
 */
const BankWithdrawUnavailableSheet = () => {
  const isGlassHeader = useSelector(selectGlassHeadersEnabled);
  const navigation = useNavigation();
  const { params } =
    useRoute<RouteProp<{ sheet: BankWithdrawUnavailableSheetParams }>>();
  const sheetRef = useRef<BottomSheetRef>(null);

  const handleGoBack = useCallback(() => {
    navigation.goBack();
  }, [navigation]);

  const handleClose = useCallback(() => {
    sheetRef.current?.onCloseBottomSheet();
  }, []);

  const primaryButtonProps = useMemo(
    () => ({
      children: strings('bank_withdraw.unavailable.button'),
      onPress: handleClose,
      testID: BankWithdrawUnavailableSheetTestIds.BUTTON,
      size: ButtonSize.Lg,
    }),
    [handleClose],
  );

  return (
    <BottomSheet
      ref={sheetRef}
      testID={BankWithdrawUnavailableSheetTestIds.SHEET}
      goBack={handleGoBack}
    >
      <BottomSheetHeaderGlass
        isGlass={isGlassHeader}
        onClose={handleClose}
        closeButtonProps={{ accessibilityLabel: strings('navigation.close') }}
      >
        {strings('bank_withdraw.unavailable.title')}
      </BottomSheetHeaderGlass>
      <Box className="px-4">
        <Text
          variant={TextVariant.BodyMd}
          color={TextColor.TextAlternative}
          testID={BankWithdrawUnavailableSheetTestIds.BODY}
          className="text-center"
        >
          {strings(`bank_withdraw.unavailable.${params.reason}`)}
        </Text>
      </Box>
      <BottomSheetFooter
        buttonsAlignment={ButtonsAlignment.Horizontal}
        primaryButtonProps={primaryButtonProps}
        className="pt-6"
      />
    </BottomSheet>
  );
};

export default BankWithdrawUnavailableSheet;
