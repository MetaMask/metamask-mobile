import type { BottomSheetRef } from '@metamask/design-system-react-native';
import {
  PERPS_CONSTANTS,
  PERPS_EVENT_PROPERTY,
  PERPS_EVENT_VALUE,
  type Order,
  type Position,
  type TPSLTrackingData,
} from '@metamask/perps-controller';
import { useNavigation } from '@react-navigation/native';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import PerpsProModalPortal from '../Views/PerpsProMarketView/components/PerpsProModalPortal';
import { useSelector } from 'react-redux';
import Routes from '../../../../constants/navigation/Routes';
import { MetaMetricsEvents } from '../../../../core/Analytics';
import type { AppNavigationProp } from '../../../../core/NavigationService/types';
import { selectSelectedInternalAccountAddress } from '../../../../selectors/accountsController';
import { ensureError } from '../../../../util/errorUtils';
import { ImpactMoment, useHaptics } from '../../../../util/haptics';
import Logger from '../../../../util/Logger';
import { useComplianceGate } from '../../Compliance';
import PerpsBottomSheetTooltip from '../components/PerpsBottomSheetTooltip';
import PerpsFlipPositionConfirmSheet from '../components/PerpsFlipPositionConfirmSheet/PerpsFlipPositionConfirmSheet';
import { PerpsProMarketViewSelectorsIDs } from '../Perps.testIds';
import {
  selectPerpsEligibility,
  selectPerpsNetwork,
  selectPerpsProvider,
} from '../selectors/perpsController';
import { toPerpsEntryAttribution } from '../utils/perpsAnalyticsAttribution';
import {
  getOrderPositionDirection,
  getValidOrderPrice,
  getValidTriggerPrice,
  isSyntheticOrderCancelable,
} from '../utils/orderUtils';
import PerpsCancelAllOrdersView from '../Views/PerpsCancelAllOrdersView/PerpsCancelAllOrdersView';
import PerpsCloseAllPositionsView from '../Views/PerpsCloseAllPositionsView/PerpsCloseAllPositionsView';
import PerpsSelectAdjustMarginActionView from '../Views/PerpsSelectAdjustMarginActionView/PerpsSelectAdjustMarginActionView';
import { usePerpsEventTracking } from './usePerpsEventTracking';
import { usePerpsNavigation } from './usePerpsNavigation';
import { usePerpsProOrderEdit } from './usePerpsProOrderEdit';
import { usePerpsScreenVsBottomSheetAbTest } from './usePerpsScreenVsBottomSheetAbTest';
import { usePerpsSharePosition } from './usePerpsSharePosition';
import { PERPS_SHARE_POSITION_SOURCE } from '../Views/PerpsSharePositionView/PerpsSharePositionView.constants';
import { usePerpsTPSLUpdate } from './usePerpsTPSLUpdate';
import { usePerpsTrading } from './usePerpsTrading';
import usePerpsToasts from './usePerpsToasts';
import { useWatchOnlyGuard } from '../../../hooks/useWatchOnlyGuard';

const PRO_MARKET_SOURCE = PERPS_EVENT_VALUE.SOURCE.PERP_ASSET_SCREEN;
const PRO_MARKET_BUTTON_LOCATION =
  PERPS_EVENT_VALUE.BUTTON_LOCATION.PERP_MARKET_DETAILS;

const getPositionMarkPrice = (position: Position): string => {
  const absoluteSize = Math.abs(parseFloat(position.size));
  if (absoluteSize <= 0) {
    return '0';
  }

  const markPriceNum = parseFloat(position.positionValue) / absoluteSize;
  return Number.isFinite(markPriceNum) ? markPriceNum.toString() : '0';
};

export interface UsePerpsProPositionsPanelActionsReturn {
  handleClosePosition: (position: Position) => void;
  handleReversePosition: (position: Position) => void;
  handleSharePosition: (position: Position) => void;
  handleEditPositionTpSl: (position: Position) => void;
  handleEditPositionMargin: (position: Position) => void;
  isPositionMarginEditable: (position: Position) => boolean;
  handleCancelOrder: (
    order: Order,
    onOrderCanceled?: (order: Order) => void | Promise<void>,
  ) => Promise<void>;
  handleEditOrderPrice: (order: Order) => void;
  handleEditOrderSize: (order: Order) => void;
  handleCloseAllPress: () => void;
  handleCancelAllPress: () => void;
  cancelingOrderId: string | null;
  editingOrderId: string | null;
  isOrderCancelable: (order: Order) => boolean;
  isOrderEditable: (order: Order) => boolean;
  isOrderSizeEditable: (order: Order) => boolean;
  renderActionSheets: (
    filteredPositions?: Position[],
    isFiltered?: boolean,
    filteredOrders?: Order[],
    areOrdersFiltered?: boolean,
  ) => React.ReactNode;
}

/**
 * Wires Pro positions/orders panel actions to existing Perps flows.
 */
export const usePerpsProPositionsPanelActions =
  (): UsePerpsProPositionsPanelActionsReturn => {
    const navigation = useNavigation<AppNavigationProp>();
    const { navigateToClosePosition, navigateToAdjustMargin } =
      usePerpsNavigation();
    const { sharePosition } = usePerpsSharePosition();
    const isEligible = useSelector(selectPerpsEligibility);
    const selectedAddress = useSelector(selectSelectedInternalAccountAddress);
    const activeProvider = useSelector(selectPerpsProvider);
    const perpsNetwork = useSelector(selectPerpsNetwork);
    const { gate } = useComplianceGate(selectedAddress ?? '');
    const { track } = usePerpsEventTracking();
    const { cancelOrder } = usePerpsTrading();
    const { handleUpdateTPSL } = usePerpsTPSLUpdate();
    const { showToast, PerpsToastOptions } = usePerpsToasts();
    const { guard: guardWatchOnly } = useWatchOnlyGuard();
    const { playImpact } = useHaptics();
    const { useBottomSheet } = usePerpsScreenVsBottomSheetAbTest();

    const [showCloseAllSheet, setShowCloseAllSheet] = useState(false);
    const [showCancelAllSheet, setShowCancelAllSheet] = useState(false);
    const [reversePosition, setReversePosition] = useState<Position | null>(
      null,
    );
    const [adjustMarginPosition, setAdjustMarginPosition] =
      useState<Position | null>(null);
    const [isGeoBlockVisible, setIsGeoBlockVisible] = useState(false);
    const [cancelingOrderId, setCancelingOrderId] = useState<string | null>(
      null,
    );

    const closeAllSheetRef = useRef<BottomSheetRef>(null);
    const cancelAllSheetRef = useRef<BottomSheetRef>(null);
    const reversePositionSheetRef = useRef<BottomSheetRef>(null);
    const adjustMarginSheetRef = useRef<BottomSheetRef>(null);

    const closeGeoBlockModal = useCallback(() => {
      setIsGeoBlockVisible(false);
    }, []);

    const showGeoBlockForSource = useCallback(
      (source: string) => {
        track(MetaMetricsEvents.PERPS_SCREEN_VIEWED, {
          [PERPS_EVENT_PROPERTY.SCREEN_TYPE]:
            PERPS_EVENT_VALUE.SCREEN_TYPE.GEO_BLOCK_NOTIF,
          [PERPS_EVENT_PROPERTY.SOURCE]: source,
        });
        setIsGeoBlockVisible(true);
      },
      [track],
    );

    const runGatedEligibleAction = useCallback(
      (source: string, action: () => void | Promise<void>) => {
        void gate(async () => {
          if (!isEligible) {
            showGeoBlockForSource(source);
            return;
          }

          await action();
        }).catch((error) => {
          Logger.error(
            ensureError(
              error,
              'usePerpsProPositionsPanelActions.runGatedEligibleAction',
            ),
            {
              tags: {
                feature: PERPS_CONSTANTS.FeatureName,
                ...(activeProvider ? { provider: activeProvider } : {}),
                network: perpsNetwork,
              },
              context: {
                name: 'usePerpsProPositionsPanelActions.runGatedEligibleAction',
                data: {
                  source,
                  provider: activeProvider,
                  network: perpsNetwork,
                },
              },
            },
          );
        });
      },
      [activeProvider, gate, isEligible, perpsNetwork, showGeoBlockForSource],
    );

    const {
      editingOrderId,
      isOrderEditable,
      isOrderSizeEditable,
      handleEditOrderPrice,
      handleEditOrderSize,
      renderOrderEditSheets,
    } = usePerpsProOrderEdit({
      isMutationBlocked: Boolean(cancelingOrderId),
      runGatedEligibleAction,
    });

    const handleCloseAllSheetClose = useCallback(() => {
      setShowCloseAllSheet(false);
    }, []);

    const handleCancelAllSheetClose = useCallback(() => {
      setShowCancelAllSheet(false);
    }, []);

    const handleReverseSheetClose = useCallback(() => {
      setReversePosition(null);
    }, []);

    const handleAdjustMarginSheetClose = useCallback(() => {
      setAdjustMarginPosition(null);
    }, []);

    useEffect(() => {
      if (showCloseAllSheet) {
        closeAllSheetRef.current?.onOpenBottomSheet();
      }
    }, [showCloseAllSheet]);

    useEffect(() => {
      if (showCancelAllSheet) {
        cancelAllSheetRef.current?.onOpenBottomSheet();
      }
    }, [showCancelAllSheet]);

    useEffect(() => {
      if (reversePosition) {
        reversePositionSheetRef.current?.onOpenBottomSheet();
      }
    }, [reversePosition]);

    useEffect(() => {
      if (adjustMarginPosition) {
        adjustMarginSheetRef.current?.onOpenBottomSheet();
      }
    }, [adjustMarginPosition]);

    const handleClosePosition = useCallback(
      (position: Position) => {
        runGatedEligibleAction(
          PERPS_EVENT_VALUE.SOURCE.CLOSE_POSITION_ACTION,
          () => {
            playImpact(ImpactMoment.PageNavigation).catch(() => undefined);
            navigateToClosePosition(position, PRO_MARKET_SOURCE, {
              buttonClicked: PERPS_EVENT_VALUE.BUTTON_CLICKED.CLOSE,
              buttonLocation: PRO_MARKET_BUTTON_LOCATION,
              enableHaptics: true,
            });
          },
        );
      },
      [navigateToClosePosition, playImpact, runGatedEligibleAction],
    );

    const handleReversePosition = useCallback(
      (position: Position) => {
        runGatedEligibleAction(
          PERPS_EVENT_VALUE.SOURCE.MODIFY_POSITION_ACTION,
          () => {
            playImpact(ImpactMoment.PageNavigation).catch(() => undefined);
            setReversePosition(position);
          },
        );
      },
      [playImpact, runGatedEligibleAction],
    );

    const handleSharePosition = useCallback(
      (position: Position) => {
        playImpact(ImpactMoment.PageNavigation).catch(() => undefined);
        sharePosition(
          position,
          getPositionMarkPrice(position),
          PERPS_SHARE_POSITION_SOURCE.PRO_POSITIONS_PANEL,
        );
      },
      [playImpact, sharePosition],
    );

    const handleEditPositionTpSl = useCallback(
      (position: Position) => {
        runGatedEligibleAction(
          PERPS_EVENT_VALUE.SOURCE.AUTO_CLOSE_ACTION,
          () => {
            playImpact(ImpactMoment.PageNavigation).catch(() => undefined);
            const markPrice = parseFloat(getPositionMarkPrice(position));
            const currentPrice =
              Number.isFinite(markPrice) && markPrice > 0
                ? markPrice
                : parseFloat(position.entryPrice);

            navigation.navigate(Routes.PERPS.TPSL, {
              asset: position.symbol,
              currentPrice,
              position,
              initialTakeProfitPrice: position.takeProfitPrice,
              initialStopLossPrice: position.stopLossPrice,
              leverage: position.leverage.value,
              enableHaptics: true,
              ...(useBottomSheet ? { useBottomSheet: true } : {}),
              onConfirm: async (
                positionFromRoute?: Position,
                takeProfitPrice?: string,
                stopLossPrice?: string,
                trackingData?: TPSLTrackingData,
              ) => {
                const positionToUse = positionFromRoute ?? position;
                return handleUpdateTPSL(
                  positionToUse,
                  takeProfitPrice,
                  stopLossPrice,
                  trackingData,
                );
              },
            });
          },
        );
      },
      [
        handleUpdateTPSL,
        navigation,
        playImpact,
        runGatedEligibleAction,
        useBottomSheet,
      ],
    );

    const isPositionMarginEditable = useCallback(
      (position: Position) => position.leverage.type === 'isolated',
      [],
    );

    const handleEditPositionMargin = useCallback(
      (position: Position) => {
        if (!isPositionMarginEditable(position)) {
          return;
        }

        runGatedEligibleAction(
          PERPS_EVENT_VALUE.SOURCE.ADJUST_MARGIN_ACTION,
          () => {
            playImpact(ImpactMoment.PageNavigation).catch(() => undefined);

            // The bottom sheet treatment carries its own add/remove toggle, so
            // the separate action-choice sheet is redundant there.
            if (useBottomSheet) {
              navigateToAdjustMargin(position, 'add', {
                enableHaptics: true,
                useBottomSheet: true,
              });
              return;
            }

            setAdjustMarginPosition(position);
          },
        );
      },
      [
        isPositionMarginEditable,
        playImpact,
        runGatedEligibleAction,
        navigateToAdjustMargin,
        useBottomSheet,
      ],
    );

    const isOrderCancelable = useCallback(
      (order: Order) => isSyntheticOrderCancelable(order),
      [],
    );

    const handleCancelOrder = useCallback(
      async (
        order: Order,
        onOrderCanceled?: (order: Order) => void | Promise<void>,
      ) => {
        // Mirror openEditSheet: block cancel while another cancel or edit is in flight.
        if (
          !isOrderCancelable(order) ||
          cancelingOrderId ||
          editingOrderId ||
          guardWatchOnly()
        ) {
          return;
        }

        playImpact(ImpactMoment.PrimaryCTA).catch(() => undefined);
        setCancelingOrderId(order.orderId);

        const orderDirection = getOrderPositionDirection(order);
        const effectivePrice =
          getValidOrderPrice(order) ?? getValidTriggerPrice(order);

        showToast(
          PerpsToastOptions.orderManagement.shared.cancellationInProgress(
            orderDirection,
            order.size,
            order.symbol,
            order.orderType,
          ),
        );

        try {
          const result = await cancelOrder({
            orderId: order.orderId,
            symbol: order.symbol,
            providerId: order.providerId,
            trackingData: {
              totalFee: 0,
              marketPrice: effectivePrice ?? 0,
              source: PRO_MARKET_SOURCE,
              ...toPerpsEntryAttribution({
                source: PRO_MARKET_SOURCE,
              }),
            },
          });

          if (result.success) {
            showToast(
              PerpsToastOptions.orderManagement.shared.cancellationSuccess(
                order.reduceOnly,
                order.orderType,
                orderDirection,
                order.size,
                order.symbol,
              ),
            );
            await onOrderCanceled?.(order);
          } else {
            showToast(
              PerpsToastOptions.orderManagement.shared.cancellationFailed,
            );
          }
        } catch {
          showToast(
            PerpsToastOptions.orderManagement.shared.cancellationFailed,
          );
        } finally {
          setCancelingOrderId(null);
        }
      },
      [
        PerpsToastOptions,
        cancelOrder,
        cancelingOrderId,
        editingOrderId,
        guardWatchOnly,
        isOrderCancelable,
        playImpact,
        showToast,
      ],
    );

    const handleCloseAllPress = useCallback(() => {
      runGatedEligibleAction(
        PERPS_EVENT_VALUE.SOURCE.CLOSE_ALL_POSITIONS_BUTTON,
        () => {
          playImpact(ImpactMoment.PageNavigation).catch(() => undefined);
          setShowCloseAllSheet(true);
        },
      );
    }, [playImpact, runGatedEligibleAction]);

    const handleCancelAllPress = useCallback(() => {
      runGatedEligibleAction(
        PERPS_EVENT_VALUE.SOURCE.CANCEL_ALL_ORDERS_BUTTON,
        () => setShowCancelAllSheet(true),
      );
    }, [runGatedEligibleAction]);

    const renderActionSheets = useCallback(
      (
        filteredPositions?: Position[],
        isFiltered?: boolean,
        filteredOrders?: Order[],
        areOrdersFiltered?: boolean,
      ) => (
        <>
          {showCloseAllSheet && (
            <PerpsProModalPortal onRequestClose={handleCloseAllSheetClose}>
              <PerpsCloseAllPositionsView
                sheetRef={closeAllSheetRef}
                onClose={handleCloseAllSheetClose}
                positions={filteredPositions}
                isFiltered={isFiltered}
                enableHaptics
              />
            </PerpsProModalPortal>
          )}

          {showCancelAllSheet && (
            <PerpsProModalPortal onRequestClose={handleCancelAllSheetClose}>
              <PerpsCancelAllOrdersView
                sheetRef={cancelAllSheetRef}
                onClose={handleCancelAllSheetClose}
                orders={filteredOrders}
                isFiltered={areOrdersFiltered}
              />
            </PerpsProModalPortal>
          )}

          {reversePosition && (
            <PerpsProModalPortal onRequestClose={handleReverseSheetClose}>
              <PerpsFlipPositionConfirmSheet
                position={reversePosition}
                sheetRef={reversePositionSheetRef}
                onClose={handleReverseSheetClose}
                onConfirm={handleReverseSheetClose}
                enableHaptics
              />
            </PerpsProModalPortal>
          )}

          {adjustMarginPosition && (
            <PerpsProModalPortal onRequestClose={handleAdjustMarginSheetClose}>
              <PerpsSelectAdjustMarginActionView
                sheetRef={adjustMarginSheetRef}
                position={adjustMarginPosition}
                onClose={handleAdjustMarginSheetClose}
                enableHaptics
                useBottomSheet={useBottomSheet}
              />
            </PerpsProModalPortal>
          )}

          {renderOrderEditSheets()}

          {isGeoBlockVisible && (
            <PerpsProModalPortal onRequestClose={closeGeoBlockModal}>
              <PerpsBottomSheetTooltip
                isVisible
                onClose={closeGeoBlockModal}
                contentKey="geo_block"
                testID={PerpsProMarketViewSelectorsIDs.GEO_BLOCK_TOOLTIP}
              />
            </PerpsProModalPortal>
          )}
        </>
      ),
      [
        adjustMarginPosition,
        closeGeoBlockModal,
        handleAdjustMarginSheetClose,
        handleCancelAllSheetClose,
        handleCloseAllSheetClose,
        handleReverseSheetClose,
        isGeoBlockVisible,
        renderOrderEditSheets,
        reversePosition,
        showCancelAllSheet,
        showCloseAllSheet,
        useBottomSheet,
      ],
    );

    return {
      handleClosePosition,
      handleReversePosition,
      handleSharePosition,
      handleEditPositionTpSl,
      handleEditPositionMargin,
      handleCancelOrder,
      handleEditOrderPrice,
      handleEditOrderSize,
      handleCloseAllPress,
      handleCancelAllPress,
      cancelingOrderId,
      editingOrderId,
      isOrderCancelable,
      isOrderEditable,
      isOrderSizeEditable,
      isPositionMarginEditable,
      renderActionSheets,
    };
  };
