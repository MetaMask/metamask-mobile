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
import { useParams } from '../../../../../util/navigation/navUtils';
import { strings } from '../../../../../../locales/i18n';
import { BOTTOM_SHEET_NAMES } from '../../constants/moneyEvents';
import useMountEffect from '../../hooks/useMountEffect';
import { useMoneyAnalytics } from '../../hooks/useMoneyAnalytics';
import type {
  MoneyTooltipSheetParams,
  MoneyTooltipSheetVariant,
} from '../../types/navigation';
import { MoneyTooltipSheetTestIds } from './MoneyTooltipSheet.testIds';

const VARIANT_CONFIG: Record<
  MoneyTooltipSheetVariant,
  {
    titleKey: string;
    descriptionKey: string;
    bottomSheetName: BOTTOM_SHEET_NAMES;
  }
> = {
  platform: {
    titleKey: 'money.earnings.allocation_details.platform_fee',
    descriptionKey:
      'money.earnings.allocation_details.platform_fee_description',
    bottomSheetName: BOTTOM_SHEET_NAMES.MONEY_VAULT_PLATFORM_FEE_SHEET,
  },
  performance: {
    titleKey: 'money.earnings.allocation_details.performance_fee',
    descriptionKey:
      'money.earnings.allocation_details.performance_fee_description',
    bottomSheetName: BOTTOM_SHEET_NAMES.MONEY_VAULT_PERFORMANCE_FEE_SHEET,
  },
  incentives: {
    titleKey: 'money.earnings.allocation_details.incentives_rate',
    descriptionKey:
      'money.earnings.allocation_details.incentives_rate_description',
    bottomSheetName: BOTTOM_SHEET_NAMES.MONEY_VAULT_INCENTIVES_RATE_SHEET,
  },
};

/** Generic tooltip sheet for simply displaying a title and description */
const MoneyTooltipSheet = (): React.ReactElement => {
  const sheetRef = useRef<BottomSheetRef>(null);
  const isGlassHeader = useSelector(selectGlassHeadersEnabled);
  const navigation = useNavigation<AppNavigationProp>();
  const { variant } = useParams<MoneyTooltipSheetParams>();
  const config = VARIANT_CONFIG[variant];

  const { trackBottomSheetViewed } = useMoneyAnalytics({
    bottom_sheet_name: config.bottomSheetName,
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
      testID={MoneyTooltipSheetTestIds.CONTAINER}
    >
      <BottomSheetHeaderGlass isGlass={isGlassHeader}>
        <Text
          accessibilityRole="header"
          testID={MoneyTooltipSheetTestIds.TITLE}
          variant={TextVariant.HeadingSm}
        >
          {strings(config.titleKey)}
        </Text>
      </BottomSheetHeaderGlass>
      <Box className="px-4 pb-4">
        <Text
          color={TextColor.TextAlternative}
          testID={MoneyTooltipSheetTestIds.DESCRIPTION}
          variant={TextVariant.BodyMd}
        >
          {strings(config.descriptionKey)}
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
          testID: MoneyTooltipSheetTestIds.GOT_IT_BUTTON,
        }}
      />
    </BottomSheet>
  );
};

export default MoneyTooltipSheet;
