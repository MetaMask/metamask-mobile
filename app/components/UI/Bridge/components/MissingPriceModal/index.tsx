import React, { useCallback, useRef, useState } from 'react';
import { useNavigation } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import { MetaMetricsSwapsEventSource } from '@metamask/bridge-controller';
import { strings } from '../../../../../../locales/i18n';
import { useParams } from '../../../../../util/navigation/navUtils';
import { useBridgeConfirm } from '../../hooks/useBridgeConfirm';
import { useBridgeQuoteDataContext } from '../../hooks/useBridgeQuoteData/BridgeQuoteDataContext';
import type { TransactionActiveAbTestEntry } from '../../../../../util/transactions/transaction-active-ab-test-attribution-registry';
import {
  BottomSheet,
  BottomSheetFooter,
  BottomSheetRef,
  Box,
  BoxAlignItems,
  ButtonIconSize,
  ButtonsAlignment,
  Icon,
  IconColor,
  IconName,
  IconSize,
  Text,
  TextVariant,
} from '@metamask/design-system-react-native';
import BottomSheetHeaderGlass from '../../../../../component-library/components-temp/BottomSheetHeaderGlass';
import { useSelector } from 'react-redux';
import { selectGlassHeadersEnabled } from '../../../../../selectors/featureFlagController/glassHeaders';

export interface MissingPriceModalParams {
  location: MetaMetricsSwapsEventSource;
  transactionActiveAbTests?: TransactionActiveAbTestEntry[];
}

export const MissingPriceModal = () => {
  const isGlassHeader = useSelector(selectGlassHeadersEnabled) === true;
  const navigation = useNavigation<AppNavigationProp>();
  const sheetRef = useRef<BottomSheetRef>(null);
  const [loading, setLoading] = useState(false);
  const { location, transactionActiveAbTests } =
    useParams<MissingPriceModalParams>();
  const { activeQuote, needsNewQuote } = useBridgeQuoteDataContext();

  const confirmBridge = useBridgeConfirm({
    activeQuote,
    location,
    transactionActiveAbTests,
  });
  const isProceedDisabled = needsNewQuote || !activeQuote;

  const handleClose = useCallback(() => {
    sheetRef.current?.onCloseBottomSheet();
  }, []);

  const handleProceed = useCallback(async () => {
    setLoading(true);
    if (sheetRef.current?.onCloseBottomSheet) {
      sheetRef.current.onCloseBottomSheet(confirmBridge);
    } else {
      await confirmBridge();
    }
  }, [confirmBridge]);

  return (
    <BottomSheet ref={sheetRef} goBack={navigation.goBack}>
      <BottomSheetHeaderGlass
        isGlass={isGlassHeader}
        onClose={handleClose}
        closeButtonProps={{
          size: ButtonIconSize.Md,
          testID: 'header-close-button',
        }}
      >
        <Icon
          name={IconName.Danger}
          size={IconSize.Xl}
          color={IconColor.ErrorDefault}
        />
      </BottomSheetHeaderGlass>
      <Box
        alignItems={BoxAlignItems.Center}
        paddingBottom={4}
        paddingHorizontal={4}
        gap={2}
      >
        <Text variant={TextVariant.BodyLg} className="text-center">
          {strings('swaps.market_price_unavailable_title')}
        </Text>
        <Text variant={TextVariant.BodyMd} className="text-center">
          {strings('swaps.market_price_unavailable')}
        </Text>
      </Box>
      <BottomSheetFooter
        buttonsAlignment={ButtonsAlignment.Horizontal}
        secondaryButtonProps={{
          children: strings('bridge.proceed'),
          onPress: handleProceed,
          isDisabled: loading || isProceedDisabled,
          isLoading: loading,
          testID: 'footer-secondary-button',
        }}
        primaryButtonProps={{
          children: strings('bridge.cancel'),
          onPress: handleClose,
          isDisabled: loading,
          testID: 'footer-primary-button',
        }}
      />
    </BottomSheet>
  );
};
