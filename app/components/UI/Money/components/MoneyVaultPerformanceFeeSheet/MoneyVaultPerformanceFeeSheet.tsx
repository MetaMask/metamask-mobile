import React, { useCallback, useRef } from 'react';
import { useNavigation } from '@react-navigation/native';
import { useSelector } from 'react-redux';
import {
  BottomSheet,
  BottomSheetFooter,
  Box,
  ButtonSize,
  Text,
  TextColor,
  TextVariant,
  type BottomSheetRef,
} from '@metamask/design-system-react-native';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import BottomSheetHeaderGlass from '../../../../../component-library/components-temp/BottomSheetHeaderGlass';
import { selectGlassHeadersEnabled } from '../../../../../selectors/featureFlagController/glassHeaders';
import { strings } from '../../../../../../locales/i18n';
import { BOTTOM_SHEET_NAMES } from '../../constants/moneyEvents';
import useMountEffect from '../../hooks/useMountEffect';
import { useMoneyAnalytics } from '../../hooks/useMoneyAnalytics';
import { MoneyVaultPerformanceFeeSheetTestIds } from './MoneyVaultPerformanceFeeSheet.testIds';

const MoneyVaultPerformanceFeeSheet = () => {
  const sheetRef = useRef<BottomSheetRef>(null);
  const isGlassHeader = useSelector(selectGlassHeadersEnabled);
  const navigation = useNavigation<AppNavigationProp>();

  const { trackBottomSheetViewed } = useMoneyAnalytics({
    bottom_sheet_name: BOTTOM_SHEET_NAMES.MONEY_VAULT_PERFORMANCE_FEE_SHEET,
  });

  useMountEffect(trackBottomSheetViewed);

  const handleGoBack = useCallback(() => {
    navigation.goBack();
  }, [navigation]);

  const handleGotItPress = useCallback(() => {
    sheetRef.current?.onCloseBottomSheet();
  }, []);

  return (
    <BottomSheet
      ref={sheetRef}
      goBack={handleGoBack}
      testID={MoneyVaultPerformanceFeeSheetTestIds.CONTAINER}
    >
      <BottomSheetHeaderGlass isGlass={isGlassHeader}>
        <Text
          accessibilityRole="header"
          testID={MoneyVaultPerformanceFeeSheetTestIds.TITLE}
          variant={TextVariant.HeadingSm}
        >
          {strings('money.earnings.allocation_details.performance_fee')}
        </Text>
      </BottomSheetHeaderGlass>
      <Box className="px-4 pb-4">
        <Text
          color={TextColor.TextAlternative}
          testID={MoneyVaultPerformanceFeeSheetTestIds.DESCRIPTION}
          variant={TextVariant.BodyMd}
          className="text-center"
        >
          {strings(
            'money.earnings.allocation_details.performance_fee_description',
          )}
        </Text>
      </Box>
      <BottomSheetFooter
        className="px-4 pb-6 pt-4"
        primaryButtonProps={{
          children: strings(
            'money.earnings.allocation_details.fee_tooltip_got_it',
          ),
          onPress: handleGotItPress,
          size: ButtonSize.Lg,
          testID: MoneyVaultPerformanceFeeSheetTestIds.GOT_IT_BUTTON,
        }}
      />
    </BottomSheet>
  );
};

export default MoneyVaultPerformanceFeeSheet;
