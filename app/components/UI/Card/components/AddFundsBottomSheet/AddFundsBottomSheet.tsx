import React, { useCallback, useRef } from 'react';
import { useSelector } from 'react-redux';
import { useNavigation } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import {
  BottomSheet,
  Box,
  IconName,
  Text,
  TextVariant,
  type BottomSheetRef,
} from '@metamask/design-system-react-native';
import AppConstants from '../../../../../core/AppConstants';
import { isBridgeAllowed } from '../../../Bridge/utils';
import useDepositEnabled from '../../../Ramp/hooks/useDepositEnabled';
import { getDecimalChainId } from '../../../../../util/networks';
import { trace, TraceName } from '../../../../../util/trace';
import { useOpenSwaps } from '../../hooks/useOpenSwaps';
import { useAnalytics } from '../../../../hooks/useAnalytics/useAnalytics';
import { MetaMetricsEvents } from '../../../../../core/Analytics';
import { withCardProvider } from '../../util/metrics';
import { selectCardActiveProviderId } from '../../../../../selectors/cardController';
import { strings } from '../../../../../../locales/i18n';
import { CardHomeSelectors } from '../../Views/CardHome/CardHome.testIds';
import { useRampNavigation } from '../../../Ramp/hooks/useRampNavigation';
import { RAMPS_BUY_CUF_SURFACE } from '../../../Ramp/constants/rampsBuyCufTags';
import { safeFormatChainIdToHex } from '../../util/safeFormatChainIdToHex';
import { getDetectedGeolocation } from '../../../../../reducers/fiatOrders';
import { useRampsButtonClickData } from '../../../Ramp/hooks/useRampsButtonClickData';
import {
  createNavigationDetails,
  useParams,
} from '../../../../../util/navigation/navUtils';
import Routes from '../../../../../constants/navigation/Routes';
import MoneySheetOptionsList, {
  type MoneySheetOption,
} from '../../../Money/components/MoneySheetOptionsList';
import BottomSheetHeaderGlass from '../../../../../component-library/components-temp/BottomSheetHeaderGlass';
import { selectGlassHeadersEnabled } from '../../../../../selectors/featureFlagController/glassHeaders';
import { CardFundingToken } from '../../types';

export interface AddFundsModalNavigationDetails {
  priorityToken?: CardFundingToken;
}

export const createAddFundsModalNavigationDetails =
  createNavigationDetails<AddFundsModalNavigationDetails>(
    Routes.CARD.MODALS.ID,
    Routes.CARD.MODALS.ADD_FUNDS,
  );

const AddFundsBottomSheet: React.FC = () => {
  const sheetRef = useRef<BottomSheetRef>(null);
  const navigation = useNavigation<AppNavigationProp>();
  const { priorityToken } = useParams<AddFundsModalNavigationDetails>();
  const isGlassHeader = useSelector(selectGlassHeadersEnabled);

  const { isDepositEnabled } = useDepositEnabled();
  const { openSwaps } = useOpenSwaps({
    priorityToken,
  });
  const { trackEvent, createEventBuilder } = useAnalytics();
  const activeProviderId = useSelector(selectCardActiveProviderId);
  const rampGeodetectedRegion = useSelector(getDetectedGeolocation);
  const { goToBuy } = useRampNavigation();
  const buttonClickData = useRampsButtonClickData();

  const closeBottomSheetAndNavigate = useCallback(
    (navigateFunc: () => void) => {
      sheetRef.current?.onCloseBottomSheet(navigateFunc);
    },
    [],
  );

  const handleGoBack = useCallback(() => {
    navigation.goBack();
  }, [navigation]);

  const handleOpenSwaps = useCallback(() => {
    if (!priorityToken) return;
    openSwaps({
      beforeNavigate: (nav) => closeBottomSheetAndNavigate(nav),
    });
  }, [priorityToken, openSwaps, closeBottomSheetAndNavigate]);

  const openDeposit = useCallback(() => {
    const assetId =
      priorityToken?.address && priorityToken?.caipChainId
        ? `${priorityToken.caipChainId}/erc20:${priorityToken.address}`
        : undefined;

    closeBottomSheetAndNavigate(() => {
      goToBuy(assetId ? { assetId } : undefined, {
        surface: RAMPS_BUY_CUF_SURFACE.CARD,
      }).catch(() => undefined);
    });
    trackEvent(
      createEventBuilder(MetaMetricsEvents.CARD_ADD_FUNDS_DEPOSIT_CLICKED)
        .addProperties(withCardProvider(activeProviderId))
        .build(),
    );

    trackEvent(
      createEventBuilder(MetaMetricsEvents.RAMPS_BUTTON_CLICKED)
        .addProperties({
          button_text: 'Fund with cash',
          location: 'CardHome',
          chain_id_destination: getDecimalChainId(priorityToken?.caipChainId),
          ramp_type: 'UNIFIED_BUY_2',
          region: rampGeodetectedRegion,
          is_authenticated: buttonClickData.is_authenticated,
          preferred_provider: buttonClickData.preferred_provider,
          order_count: buttonClickData.order_count,
        })
        .build(),
    );

    trace({
      name: TraceName.LoadDepositExperience,
    });
  }, [
    rampGeodetectedRegion,
    closeBottomSheetAndNavigate,
    goToBuy,
    trackEvent,
    createEventBuilder,
    activeProviderId,
    priorityToken,
    buttonClickData,
  ]);

  const swapEnabled =
    AppConstants.BRIDGE.ACTIVE &&
    isBridgeAllowed(safeFormatChainIdToHex(priorityToken?.caipChainId ?? ''));

  const options: MoneySheetOption[] = [
    ...(isDepositEnabled
      ? [
          {
            label: strings('card.add_funds_bottomsheet.deposit'),
            icon: IconName.Bank,
            onPress: openDeposit,
            testID: CardHomeSelectors.ADD_FUNDS_BOTTOM_SHEET_DEPOSIT_OPTION,
          },
        ]
      : []),
    ...(swapEnabled
      ? [
          {
            label: strings('card.add_funds_bottomsheet.swap'),
            icon: IconName.Refresh,
            onPress: handleOpenSwaps,
            testID: CardHomeSelectors.ADD_FUNDS_BOTTOM_SHEET_SWAP_OPTION,
          },
        ]
      : []),
  ];

  return (
    <BottomSheet
      ref={sheetRef}
      goBack={handleGoBack}
      testID={CardHomeSelectors.ADD_FUNDS_BOTTOM_SHEET}
      keyboardAvoidingViewEnabled={false}
    >
      <BottomSheetHeaderGlass
        isGlass={isGlassHeader}
        onClose={() => sheetRef.current?.onCloseBottomSheet()}
      >
        <Text variant={TextVariant.HeadingSm}>
          {strings('card.add_funds_bottomsheet.title')}
        </Text>
      </BottomSheetHeaderGlass>
      <Box className="pb-4">
        <MoneySheetOptionsList options={options} />
      </Box>
    </BottomSheet>
  );
};

export default AddFundsBottomSheet;
