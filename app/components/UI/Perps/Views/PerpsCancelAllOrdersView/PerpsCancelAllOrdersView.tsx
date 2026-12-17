import { useNavigation } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';

import React, { useCallback, useMemo, useRef, useState } from 'react';
import { strings } from '../../../../../../locales/i18n';
import {
  BottomSheet,
  BottomSheetFooter,
  type BottomSheetRef,
  Box,
  ButtonSize,
  ButtonsAlignment,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { usePerpsLiveOrders, usePerpsCancelAllOrders } from '../../hooks';
import usePerpsToasts from '../../hooks/usePerpsToasts';
import { MetaMetricsEvents } from '../../../../../core/Analytics';
import { usePerpsEventTracking } from '../../hooks/usePerpsEventTracking';
import {
  PERPS_EVENT_PROPERTY,
  PERPS_EVENT_VALUE,
  type CancelOrdersResult,
  type Order,
  type PerpsProviderType,
} from '@metamask/perps-controller';
import { PerpsCancelAllOrdersViewSelectorsIDs } from '../../Perps.testIds';
import {
  resolveCancelAllErrorMessage,
  resolveCancelAllSuccessFeedback,
} from './resolveCancelAllOrdersFeedback';
import BottomSheetHeaderGlass from '../../../../../component-library/components-temp/BottomSheetHeaderGlass';
import { useSelector } from 'react-redux';
import { selectGlassHeadersEnabled } from '../../../../../selectors/featureFlagController/glassHeaders';
import PerpsExchangeSelector from '../../components/PerpsExchangeSelector';
import {
  PERPS_EXCHANGE_LABELS,
  groupRowsByExchange,
} from '../../utils/perpsExchangeGroups';
import { selectPerpsProvider } from '../../selectors/perpsController';

interface PerpsCancelAllOrdersViewProps {
  sheetRef?: React.RefObject<BottomSheetRef | null>;
  onClose?: () => void;
  /** When provided, only these orders are described and cancelled. */
  orders?: Order[];
  /** Scopes cancellation to `orders` instead of the whole book. */
  isFiltered?: boolean;
}

const PerpsCancelAllOrdersView: React.FC<PerpsCancelAllOrdersViewProps> = ({
  sheetRef: externalSheetRef,
  onClose: onExternalClose,
  orders: propOrders,
  isFiltered = false,
}) => {
  const isGlassHeader = useSelector(selectGlassHeadersEnabled) === true;
  const navigation = useNavigation<AppNavigationProp>();
  const internalSheetRef = useRef<BottomSheetRef>(null);
  const sheetRef = externalSheetRef || internalSheetRef;
  const { showToast, PerpsToastOptions } = usePerpsToasts();

  // The live stream is the fallback for call sites that do not scope the sheet
  // themselves (the Lite home screen); a Pro panel passes its filtered list in.
  const { orders: liveOrders } = usePerpsLiveOrders({
    throttleMs: 1000,
    hideTpSl: true,
  });
  const orders = propOrders ?? liveOrders;

  const [selectedExchange, setSelectedExchange] = useState<
    PerpsProviderType | undefined
  >(undefined);
  const activeProvider = useSelector(selectPerpsProvider);
  const fallbackProviderId: PerpsProviderType =
    activeProvider === 'lighter' ? 'lighter' : 'hyperliquid';

  const exchangeGroups = useMemo(
    () => groupRowsByExchange(orders || [], fallbackProviderId),
    [orders, fallbackProviderId],
  );
  const selectedProviderId =
    exchangeGroups.find((group) => group.providerId === selectedExchange)
      ?.providerId ?? exchangeGroups[0]?.providerId;
  const scopedOrders = useMemo(
    () =>
      exchangeGroups.find((group) => group.providerId === selectedProviderId)
        ?.items ?? [],
    [exchangeGroups, selectedProviderId],
  );
  const hasSeveralExchanges = exchangeGroups.length > 1;
  const selectedExchangeLabel = selectedProviderId
    ? PERPS_EXCHANGE_LABELS[selectedProviderId]
    : undefined;

  const orderCount = scopedOrders.length;
  const hasOrders = orderCount > 0;
  const exchangeOptions = exchangeGroups.map((group) => ({
    providerId: group.providerId,
    count: group.items.length,
  }));

  usePerpsEventTracking({
    eventName: MetaMetricsEvents.PERPS_SCREEN_VIEWED,
    conditions: [true],
    properties: {
      [PERPS_EVENT_PROPERTY.SCREEN_TYPE]:
        PERPS_EVENT_VALUE.SCREEN_TYPE.CANCEL_ALL_ORDERS,
      [PERPS_EVENT_PROPERTY.OPEN_POSITION]: orderCount,
      [PERPS_EVENT_PROPERTY.SOURCE]:
        PERPS_EVENT_VALUE.SOURCE.CANCEL_ALL_ORDERS_BUTTON,
    },
  });

  const closeSheetIfOverlay = useCallback(() => {
    if (!externalSheetRef) {
      return;
    }
    sheetRef.current?.onCloseBottomSheet(() => {
      onExternalClose?.();
    });
  }, [externalSheetRef, sheetRef, onExternalClose]);

  const handleSuccess = useCallback(
    (result: CancelOrdersResult) => {
      const feedback = resolveCancelAllSuccessFeedback(result);
      const { shared } = PerpsToastOptions.orderManagement;

      if (feedback.action === 'success') {
        showToast(shared.cancelAllSuccess(feedback.successCount));
        if (feedback.shouldCloseOverlay) {
          closeSheetIfOverlay();
        }
        return;
      }

      if (feedback.action === 'partial') {
        showToast(
          shared.cancelAllPartialSuccess(
            feedback.successCount,
            feedback.totalCount,
          ),
        );
      }
    },
    [showToast, PerpsToastOptions, closeSheetIfOverlay],
  );

  const handleError = useCallback(
    (error: Error) => {
      showToast(
        PerpsToastOptions.orderManagement.shared.cancelAllFailed(
          resolveCancelAllErrorMessage(error),
        ),
      );
    },
    [showToast, PerpsToastOptions],
  );

  // A caller-supplied list is the exact set the sheet counted for the user, and
  // it may hold orders the provider-side `cancelAll` refuses to touch (TP/SL
  // triggers). Scope by orderId whenever we were given one, so confirming
  // cancels what was listed instead of silently matching nothing.
  const { isCanceling, handleCancelAll, handleKeepOrders } =
    usePerpsCancelAllOrders(scopedOrders, {
      onSuccess: handleSuccess,
      onError: handleError,
      navigateBackOnSuccess: !externalSheetRef,
      isFiltered: isFiltered || Boolean(propOrders),
    });

  const handleClose = useCallback(() => {
    if (externalSheetRef) {
      closeSheetIfOverlay();
    } else {
      navigation.goBack();
    }
  }, [navigation, externalSheetRef, closeSheetIfOverlay]);

  const handleKeepButtonPress = useCallback(() => {
    if (externalSheetRef) {
      handleClose();
    } else {
      handleKeepOrders();
    }
  }, [externalSheetRef, handleClose, handleKeepOrders]);

  const secondaryButtonProps = useMemo(
    () => ({
      children: strings('perps.cancel_all_modal.keep_orders'),
      onPress: handleKeepButtonPress,
      size: ButtonSize.Lg,
      isDisabled: isCanceling,
      testID: PerpsCancelAllOrdersViewSelectorsIDs.KEEP_BUTTON,
    }),
    [handleKeepButtonPress, isCanceling],
  );

  const primaryButtonProps = useMemo(
    () => ({
      children: strings('perps.cancel_all_modal.confirm'),
      onPress: handleCancelAll,
      size: ButtonSize.Lg,
      isLoading: isCanceling,
      isDisabled: isCanceling,
      testID: PerpsCancelAllOrdersViewSelectorsIDs.CANCEL_ALL_BUTTON,
    }),
    [handleCancelAll, isCanceling],
  );

  // One title and one count-based body in both states: the count already names
  // the scope; with two exchanges the selector names the one being cancelled.
  const title = strings('perps.cancel_all_modal.title');
  const description = hasSeveralExchanges
    ? strings('perps.cancel_all_modal.description_all_exchanges')
    : selectedExchangeLabel
      ? strings('perps.cancel_all_modal.description_exchange', {
          count: orderCount,
          exchange: selectedExchangeLabel,
        })
      : strings('perps.cancel_all_modal.description', {
          count: orderCount,
        });

  return (
    <BottomSheet
      ref={sheetRef}
      goBack={!externalSheetRef ? () => navigation.goBack() : undefined}
      onClose={externalSheetRef ? onExternalClose : undefined}
      testID={PerpsCancelAllOrdersViewSelectorsIDs.SHEET}
    >
      <BottomSheetHeaderGlass
        isGlass={isGlassHeader}
        onClose={handleClose}
        closeButtonProps={{ testID: 'header-close' }}
        testID={PerpsCancelAllOrdersViewSelectorsIDs.TITLE}
      >
        {title}
      </BottomSheetHeaderGlass>

      <Box paddingHorizontal={4}>
        <Text
          variant={TextVariant.BodyMd}
          color={TextColor.TextAlternative}
          testID={PerpsCancelAllOrdersViewSelectorsIDs.DESCRIPTION}
        >
          {hasOrders ? description : strings('perps.order.no_orders')}
        </Text>
      </Box>

      {hasOrders && hasSeveralExchanges && selectedProviderId ? (
        <Box paddingHorizontal={4} className="mt-4">
          <PerpsExchangeSelector
            options={exchangeOptions}
            value={selectedProviderId}
            onChange={setSelectedExchange}
            testID={PerpsCancelAllOrdersViewSelectorsIDs.EXCHANGE_SELECTOR}
          />
        </Box>
      ) : null}

      {hasOrders ? (
        <BottomSheetFooter
          buttonsAlignment={ButtonsAlignment.Horizontal}
          secondaryButtonProps={secondaryButtonProps}
          primaryButtonProps={primaryButtonProps}
          className="pt-6"
        />
      ) : null}
    </BottomSheet>
  );
};

export default PerpsCancelAllOrdersView;
