import { Box, TagSeverity } from '@metamask/design-system-react-native';
import {
  PERPS_EVENT_PROPERTY,
  PERPS_EVENT_VALUE,
} from '@metamask/perps-controller/constants';
import {
  getPerpsDisplaySymbol,
  type OrderType,
  type PerpsMarketData,
  type PerpsProviderType,
  type TriggerOrderType,
} from '@metamask/perps-controller';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { ScrollView } from 'react-native';
import { useSelector } from 'react-redux';
import { strings } from '../../../../../../../locales/i18n';
import { useStyles } from '../../../../../../component-library/hooks';
import { selectPrivacyMode } from '../../../../../../selectors/preferencesController';
import { usePerpsOrderContext } from '../../../contexts/PerpsOrderContext';
import { PerpsProMarketViewSelectorsIDs } from '../../../Perps.testIds';
import PerpsBottomSheetTooltip from '../../../components/PerpsBottomSheetTooltip';
import PerpsLeverageBottomSheet from '../../../components/PerpsLeverageBottomSheet';
import PerpsMarginModeBottomSheet from '../../../components/PerpsMarginModeBottomSheet';
import PerpsCrossMarginConfirmBottomSheet from '../../../components/PerpsCrossMarginConfirmBottomSheet';
import { usePerpsCrossMarginSummary } from '../../../hooks/usePerpsCrossMarginSummary';
import { usePerpsEventTracking } from '../../../hooks/usePerpsEventTracking';
import { MetaMetricsEvents } from '../../../../../../core/Analytics';
import {
  getCrossMarginRatioAlert,
  getCrossMarginRatioAlertLabel,
} from '../../../utils/crossMarginSummary';
import PerpsOrderTypeBottomSheet from '../../../components/PerpsOrderTypeBottomSheet';
import PerpsSlippageBottomSheet from '../../../components/PerpsSlippageBottomSheet';
import { PROVIDER_CONFIG } from '../../../constants/perpsConfig';
import {
  selectPerpsCrossMarginEnabledFlag,
  selectPerpsMobileScaleEnabledFlag,
  selectPerpsMobileChaseEnabledFlag,
  selectPerpsProTriggeredOrdersEnabledFlag,
  selectPerpsProTwapEnabledFlag,
} from '../../../selectors/featureFlags';
import { selectPerpsProvider } from '../../../selectors/perpsController';
import { usePerpsProvider } from '../../../hooks/usePerpsProvider';
import { useIsPerpsProModeActive } from '../../../utils/perpsModeSwitch';
import PerpsProModalPortal from './PerpsProModalPortal';
import PerpsProOrderForm from './PerpsProOrderForm/PerpsProOrderForm';
import PerpsProTwapDurationBottomSheet from './PerpsProOrderForm/PerpsProTwapDurationBottomSheet';
import { createStyles } from './PerpsProOrderFormPanel.styles';
import { usePerpsProOrderForm } from './PerpsProOrderForm/usePerpsProOrderForm';
import { usePerpsProCrossMarginConfirm } from './PerpsProOrderForm/usePerpsProCrossMarginConfirm';
import { usePerpsProKeyboardScroll } from './PerpsProOrderForm/usePerpsProKeyboardScroll';

const BASIC_ORDER_TYPES: readonly OrderType[] = ['market', 'limit'];
const TRIGGERED_ORDER_TYPES: readonly TriggerOrderType[] = [
  'stop_limit',
  'stop_market',
  'take_profit_limit',
  'take_profit_market',
];
const TWAP_ORDER_TYPES: readonly OrderType[] = ['twap'];
const SCALE_ORDER_TYPES: readonly OrderType[] = ['scale'];
const TWAP_SUPPORTED_PROVIDER: PerpsProviderType =
  PROVIDER_CONFIG.DefaultProvider;
const CHASE_ORDER_TYPES: readonly OrderType[] = ['chase'];
// Lighter rejects any explicit margin mode; only Hyperliquid places Cross.
const CROSS_MARGIN_SUPPORTED_PROVIDER: PerpsProviderType =
  PROVIDER_CONFIG.DefaultProvider;

export interface PerpsProOrderFormPanelProps {
  market: PerpsMarketData;
  isScreenFocused?: boolean;
  isOrderBookCollapsed?: boolean;
  onExpandOrderBook?: () => void;
  onRequestScrollBy?: (delta: number) => void;
  scrollViewRef?: React.RefObject<ScrollView | null>;
  /** Height covered by a header floating over the scroll view's top edge. */
  scrollViewTopInset?: number;
}

/**
 * Inline Pro order form.
 *
 * Must render within a `PerpsOrderProvider`. The provider is owned by
 * `PerpsProMarketView` so it wraps both this panel and the order book column,
 * letting an order-book row tap prefill the limit price here (TAT-3643).
 */
const PerpsProOrderFormPanel = ({
  market,
  isScreenFocused = true,
  isOrderBookCollapsed,
  onExpandOrderBook,
  onRequestScrollBy,
  scrollViewRef,
  scrollViewTopInset,
}: PerpsProOrderFormPanelProps) => {
  const isProModeActive = useIsPerpsProModeActive();
  const isTriggeredOrdersEnabled = useSelector(
    selectPerpsProTriggeredOrdersEnabledFlag,
  );
  const isTwapFlagEnabled = useSelector(selectPerpsProTwapEnabledFlag);
  const isScaleFlagEnabled = useSelector(selectPerpsMobileScaleEnabledFlag);
  const isChaseFlagEnabled = useSelector(selectPerpsMobileChaseEnabledFlag);
  const isCrossMarginFlagEnabled = useSelector(
    selectPerpsCrossMarginEnabledFlag,
  );
  const activeProvider = useSelector(selectPerpsProvider);
  const selectedProviderId =
    market.providerId ??
    (activeProvider === 'aggregated' ? undefined : activeProvider);
  // Cross eligibility is per market: the form reads each market's venue
  // restrictions (`onlyIsolated`, `marginMode`) from its metadata, so HIP-3
  // (`marketSource`) markets that permit Cross stay selectable.
  const isCrossMarginAvailable =
    isProModeActive &&
    isCrossMarginFlagEnabled &&
    selectedProviderId === CROSS_MARGIN_SUPPORTED_PROVIDER;
  const isScaleBaseEnabled = isProModeActive && isScaleFlagEnabled;
  const isChaseBaseEnabled = isProModeActive && isChaseFlagEnabled;
  const isTwapRolloutEnabled = isProModeActive && isTwapFlagEnabled;
  const areTriggeredOrdersEnabled = isProModeActive && isTriggeredOrdersEnabled;
  const {
    isLoadingOrderCapabilities,
    orderCapabilities,
    supportsTwapOrders,
    supportsScaleOrders,
    supportsChaseOrders,
    checkOrderCapability,
    supportedTriggerOrderTypes,
    checkTriggerOrderSupport,
  } = usePerpsProvider(
    isScaleBaseEnabled ||
      isTwapRolloutEnabled ||
      isChaseBaseEnabled ||
      areTriggeredOrdersEnabled
      ? {
          symbol: market.symbol,
          providerId: selectedProviderId,
        }
      : undefined,
  );
  const resolvedProviderId =
    orderCapabilities?.status === 'ready'
      ? orderCapabilities.providerId
      : undefined;
  // Controller v13 exposes executable TWAP limits for Hyperliquid only.
  // Keep other providers undiscoverable until the capability contract owns
  // each provider's complete placement limits.
  const isTwapEnabled =
    isTwapRolloutEnabled &&
    supportsTwapOrders &&
    resolvedProviderId === TWAP_SUPPORTED_PROVIDER;
  const isTwapAvailabilityPending =
    isTwapRolloutEnabled && isLoadingOrderCapabilities;
  const resolvedScaleProviderId = resolvedProviderId;
  const isScaleOrdersEnabled =
    isScaleBaseEnabled &&
    supportsScaleOrders &&
    resolvedScaleProviderId !== undefined;
  const isScaleOrderSupportPending =
    isScaleBaseEnabled && isLoadingOrderCapabilities;
  const checkScaleOrderSupport = useCallback(
    () =>
      resolvedScaleProviderId
        ? checkOrderCapability('scale', resolvedScaleProviderId)
        : Promise.resolve(false),
    [checkOrderCapability, resolvedScaleProviderId],
  );
  const checkTwapOrderSupport = useCallback(
    () => checkOrderCapability('twap', resolvedProviderId),
    [checkOrderCapability, resolvedProviderId],
  );
  const checkSelectedTriggerOrderSupport = useCallback(
    (type: TriggerOrderType) =>
      resolvedProviderId
        ? checkTriggerOrderSupport(type, resolvedProviderId)
        : Promise.resolve(false),
    [checkTriggerOrderSupport, resolvedProviderId],
  );
  const chaseProviderId =
    isChaseBaseEnabled && supportsChaseOrders
      ? (resolvedProviderId ?? null)
      : null;
  const isChaseOrderEnabled = chaseProviderId !== null;
  const isChaseAvailabilityPending =
    isChaseBaseEnabled && isLoadingOrderCapabilities;
  const refreshChaseCapability = useCallback(async () => {
    if (
      !isChaseBaseEnabled ||
      !resolvedProviderId ||
      !(await checkOrderCapability('chase', resolvedProviderId))
    ) {
      return null;
    }
    return resolvedProviderId;
  }, [checkOrderCapability, isChaseBaseEnabled, resolvedProviderId]);
  const availableOrderTypes = useMemo<readonly OrderType[]>(
    () => [
      ...BASIC_ORDER_TYPES,
      ...(areTriggeredOrdersEnabled
        ? TRIGGERED_ORDER_TYPES.filter((type) =>
            supportedTriggerOrderTypes.includes(type),
          )
        : []),
      ...(isTwapEnabled ? TWAP_ORDER_TYPES : []),
      ...(isScaleOrdersEnabled ? SCALE_ORDER_TYPES : []),
      ...(isChaseOrderEnabled ? CHASE_ORDER_TYPES : []),
    ],
    [
      areTriggeredOrdersEnabled,
      isChaseOrderEnabled,
      isScaleOrdersEnabled,
      isTwapEnabled,
      supportedTriggerOrderTypes,
    ],
  );
  const {
    direction,
    onDirectionChange,
    leverage,
    onLeveragePress,
    orderType,
    activeChaseCount,
    onOrderTypeButtonPress,
    limitPrice,
    chaseMaxDistance,
    chaseMaxDistanceUnit,
    onChaseMaxDistanceUnitChange,
    chaseReferencePrice,
    onChaseMaxDistanceChange,
    onLimitPriceChange,
    onLimitPriceBlur,
    onUseMidPricePress,
    triggerPrice,
    onTriggerPriceChange,
    onTriggerPriceBlur,
    priceCardMessage,
    sizeInput,
    sizeSlider,
    availableBalance,
    onAddFundsPress,
    reduceOnly,
    onReduceOnlyChange,
    twap,
    isTPSLConfigured,
    onTPSLPress,
    notices,
    summary,
    rebateQuote,
    scaleOrder,
    isPlaceOrderDisabled,
    isPlaceOrderLoading,
    onPlaceOrderPress,
    isLeverageVisible,
    minLeverage,
    maxLeverage,
    currentPrice,
    onLeverageConfirm,
    closeLeverage,
    isSlippageVisible,
    maxSlippageBps,
    onSlippageSave,
    closeSlippage,
    isOrderTypeVisible,
    onOrderTypeSelect,
    closeOrderType,
    isEligibilityModalVisible,
    closeEligibilityModal,
    selectedTooltip,
    closeTooltip,
    feeMetamaskFeeRate,
    feeProtocolFeeRate,
    feeOriginalMetamaskFeeRate,
    feeDiscountPercentage,
    feeDiscountKind,
    marginMode,
    positionSize,
    isCrossMarginAvailableForMarket,
    isMarginModeLocked,
    marginModeLockReason,
    refreshMarginModeLock,
    onMarginModeSelect,
    onLockedMarginModePress,
  } = usePerpsProOrderForm({
    market,
    isTriggeredOrdersEnabled: areTriggeredOrdersEnabled,
    isTriggerAvailabilityPending:
      areTriggeredOrdersEnabled && isLoadingOrderCapabilities,
    supportedTriggerOrderTypes,
    resolvedTriggerProviderId: resolvedProviderId,
    checkTriggerOrderSupport: checkSelectedTriggerOrderSupport,
    isTwapEnabled,
    isTwapAvailabilityPending,
    resolvedTwapProviderId: resolvedProviderId,
    checkTwapOrderSupport,
    scaleProviderId: resolvedScaleProviderId,
    isScaleOrdersEnabled,
    isScaleOrderSupportPending,
    checkScaleOrderSupport,
    isChaseEnabled: isChaseOrderEnabled,
    isChaseAvailabilityPending,
    refreshChaseCapability,
    chaseProviderId,
    isScreenFocused,
    isCrossMarginAvailable,
  });

  // The order book and form share one provider, so a focused field can be
  // filled by an order-book tap without switching order type.
  const { setActivePriceField } = usePerpsOrderContext();

  const { styles } = useStyles(createStyles, {});

  const { track } = usePerpsEventTracking();
  const [isMarginModeVisible, setIsMarginModeVisible] = useState(false);
  const openMarginMode = useCallback(() => {
    refreshMarginModeLock();
    setIsMarginModeVisible(true);
    track(MetaMetricsEvents.PERPS_UI_INTERACTION, {
      [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
        PERPS_EVENT_VALUE.INTERACTION_TYPE.MARGIN_MODE_SHEET_OPENED,
      [PERPS_EVENT_PROPERTY.ASSET]: market.symbol,
      [PERPS_EVENT_PROPERTY.MARGIN_TYPE]: marginMode,
    });
  }, [marginMode, market.symbol, refreshMarginModeLock, track]);
  const {
    isCrossConfirmVisible,
    onMarginModeSelect: handleMarginModeSelect,
    onMarginModeSheetClosed,
    closeCrossConfirm,
    confirmCrossMargin,
  } = usePerpsProCrossMarginConfirm({
    marginMode,
    onMarginModeSelect,
    symbol: market.symbol,
  });
  const closeMarginMode = useCallback(() => {
    setIsMarginModeVisible(false);
    onMarginModeSheetClosed();
  }, [onMarginModeSheetClosed]);

  const { accountRatio: crossMarginRatio, tone: crossMarginTone } =
    usePerpsCrossMarginSummary({
      enabled: isCrossMarginAvailableForMarket,
      providerId: market.providerId,
    });
  const privacyMode = useSelector(selectPrivacyMode);
  const crossMarginAlert = getCrossMarginRatioAlert(crossMarginTone);
  const marginModeTag = useMemo(
    () =>
      marginMode === 'cross' &&
      crossMarginRatio !== undefined &&
      crossMarginAlert
        ? {
            label: getCrossMarginRatioAlertLabel(crossMarginRatio, privacyMode),
            severity:
              crossMarginAlert === 'danger'
                ? TagSeverity.Danger
                : TagSeverity.Warning,
          }
        : undefined,
    [crossMarginAlert, crossMarginRatio, marginMode, privacyMode],
  );
  const [isTwapDurationVisible, setIsTwapDurationVisible] = useState(false);
  const openTwapDuration = useCallback(
    () => setIsTwapDurationVisible(true),
    [],
  );
  const closeTwapDuration = useCallback(
    () => setIsTwapDurationVisible(false),
    [],
  );

  useEffect(() => {
    if (orderType !== 'twap') {
      setIsTwapDurationVisible(false);
    }
  }, [orderType]);

  const keyboardScrollOptions = {
    onRequestScrollBy,
    scrollViewRef,
    viewportTopInset: scrollViewTopInset,
  };
  const {
    cardRef: sizeCardRef,
    onFocus: onSizeCardFocus,
    onBlur: onSizeCardBlur,
    realign: onSizeFieldPress,
  } = usePerpsProKeyboardScroll(keyboardScrollOptions);

  // Each Scale row owns its measurement so focus navigation can realign the
  // newly focused row instead of measuring the full four-row card.
  const scaleStartKeyboardScroll = usePerpsProKeyboardScroll(
    keyboardScrollOptions,
  );
  const scaleEndKeyboardScroll = usePerpsProKeyboardScroll(
    keyboardScrollOptions,
  );
  const scaleTotalOrdersKeyboardScroll = usePerpsProKeyboardScroll(
    keyboardScrollOptions,
  );
  const scaleSizeSkewKeyboardScroll = usePerpsProKeyboardScroll(
    keyboardScrollOptions,
  );

  // Limit and trigger share the order-type card because only one is visible.
  const {
    cardRef: orderTypeCardRef,
    onFocus: onPriceCardFocus,
    onBlur: onLimitPriceCardBlur,
    realign: onLimitPriceFieldPress,
  } = usePerpsProKeyboardScroll(keyboardScrollOptions);

  // Each price field records itself as the order-book target. Limit and
  // trigger share one keyboard-scroll instance; stop-limit shows both.
  const onLimitPriceFocus = useCallback(() => {
    setActivePriceField('limit');
    onPriceCardFocus();
  }, [onPriceCardFocus, setActivePriceField]);

  const onTriggerPriceFocus = useCallback(() => {
    setActivePriceField('trigger');
    onPriceCardFocus();
  }, [onPriceCardFocus, setActivePriceField]);

  const onChaseMaxDistanceFocus = useCallback(() => {
    setActivePriceField('chaseMaxDistance');
  }, [setActivePriceField]);

  // Composed, not replaced: the form's own handlers clear the slider preview
  // and drive the focused-size styling.
  const sizeInputWithKeyboardScroll = useMemo(
    () => ({
      ...sizeInput,
      onFocus: () => {
        sizeInput.onFocus();
        onSizeCardFocus();
      },
      onBlur: () => {
        sizeInput.onBlur();
        onSizeCardBlur();
      },
    }),
    [sizeInput, onSizeCardFocus, onSizeCardBlur],
  );

  // Likewise composed: the form's blur finalizes the typed limit price.
  const onLimitPriceBlurWithKeyboardScroll = useCallback(() => {
    onLimitPriceBlur();
    onLimitPriceCardBlur();
  }, [onLimitPriceBlur, onLimitPriceCardBlur]);

  const onTriggerPriceBlurWithKeyboardScroll = useCallback(() => {
    onTriggerPriceBlur();
    onLimitPriceCardBlur();
  }, [onTriggerPriceBlur, onLimitPriceCardBlur]);

  return (
    <Box
      testID={PerpsProMarketViewSelectorsIDs.ORDER_FORM_PANEL}
      collapsable={false}
      style={styles.panel}
    >
      <PerpsProOrderForm
        direction={direction}
        onDirectionChange={onDirectionChange}
        isOrderBookCollapsed={isOrderBookCollapsed}
        onExpandOrderBook={onExpandOrderBook}
        marginModeLabel={strings(
          marginMode === 'cross'
            ? 'perps.margin_mode.cross_title'
            : 'perps.pro_order_form.isolated',
        )}
        marginModeTag={marginModeTag}
        onMarginModePress={openMarginMode}
        leverageLabel={`${leverage}x`}
        onLeveragePress={onLeveragePress}
        orderType={orderType}
        scaleOrder={scaleOrder}
        activeChaseCount={activeChaseCount}
        scaleKeyboardScroll={{
          startPrice: {
            ...scaleStartKeyboardScroll,
            onFocus: () => {
              setActivePriceField('scaleStart');
              scaleStartKeyboardScroll.onFocus();
            },
          },
          endPrice: {
            ...scaleEndKeyboardScroll,
            onFocus: () => {
              setActivePriceField('scaleEnd');
              scaleEndKeyboardScroll.onFocus();
            },
          },
          totalOrders: scaleTotalOrdersKeyboardScroll,
          sizeSkew: scaleSizeSkewKeyboardScroll,
        }}
        onOrderTypeButtonPress={onOrderTypeButtonPress}
        limitPrice={limitPrice}
        chaseMaxDistance={chaseMaxDistance}
        chaseMaxDistanceUnit={chaseMaxDistanceUnit}
        onChaseMaxDistanceUnitChange={onChaseMaxDistanceUnitChange}
        chaseReferencePrice={chaseReferencePrice}
        onChaseMaxDistanceChange={onChaseMaxDistanceChange}
        onChaseMaxDistanceFocus={onChaseMaxDistanceFocus}
        onLimitPriceChange={onLimitPriceChange}
        onLimitPriceFocus={onLimitPriceFocus}
        onLimitPriceBlur={onLimitPriceBlurWithKeyboardScroll}
        orderTypeCardRef={orderTypeCardRef}
        onLimitPriceFieldPress={onLimitPriceFieldPress}
        onUseMidPricePress={onUseMidPricePress}
        triggerPrice={triggerPrice}
        onTriggerPriceChange={onTriggerPriceChange}
        onTriggerPriceFocus={onTriggerPriceFocus}
        onTriggerPriceBlur={onTriggerPriceBlurWithKeyboardScroll}
        onTriggerPriceFieldPress={onLimitPriceFieldPress}
        priceCardMessage={priceCardMessage}
        sizeInput={sizeInputWithKeyboardScroll}
        sizeSlider={sizeSlider}
        sizeCardRef={sizeCardRef}
        onSizeFieldPress={onSizeFieldPress}
        availableBalance={availableBalance}
        onAddFundsPress={onAddFundsPress}
        reduceOnly={reduceOnly}
        onReduceOnlyChange={onReduceOnlyChange}
        twap={twap}
        onTwapDurationPress={openTwapDuration}
        isTPSLConfigured={isTPSLConfigured}
        onTPSLPress={onTPSLPress}
        notices={notices}
        summary={summary}
        rebateQuote={rebateQuote}
        placeOrderLabel={strings('perps.pro_order_form.place_order')}
        placeOrderIntent={direction}
        isPlaceOrderDisabled={isPlaceOrderDisabled}
        isPlaceOrderLoading={isPlaceOrderLoading}
        onPlaceOrderPress={onPlaceOrderPress}
      />
      {/*
        The order form is rendered inside the width-constrained left column of
        PerpsProMarketLayout. The design-system BottomSheet positions itself with
        `absolute inset-0`, so without a Modal it would be clipped to that column
        instead of overlaying the full screen (as it does in lite). Wrapping each
        sheet in PerpsProModalPortal renders it from the root at full width and
        supplies the Android-native gesture hierarchy required by BottomSheet
        and Slider gestures.
      */}
      {isOrderTypeVisible && (
        <PerpsProModalPortal
          animationType="fade"
          onRequestClose={closeOrderType}
        >
          <PerpsOrderTypeBottomSheet
            isVisible
            onClose={closeOrderType}
            onSelect={onOrderTypeSelect}
            currentOrderType={orderType}
            asset={market.symbol}
            direction={direction}
            title={strings('perps.pro_order_form.choose_order_type')}
            showOrderTypeIcons
            availableOrderTypes={availableOrderTypes}
          />
        </PerpsProModalPortal>
      )}
      {isTwapDurationVisible && orderType === 'twap' && (
        <PerpsProModalPortal
          animationType="fade"
          onRequestClose={closeTwapDuration}
        >
          <PerpsProTwapDurationBottomSheet
            twap={twap}
            onClose={closeTwapDuration}
          />
        </PerpsProModalPortal>
      )}
      {isLeverageVisible && (
        <PerpsProModalPortal
          animationType="fade"
          onRequestClose={closeLeverage}
        >
          <PerpsLeverageBottomSheet
            providerId={market.providerId}
            isVisible
            onClose={closeLeverage}
            onConfirm={onLeverageConfirm}
            leverage={leverage}
            marginMode={marginMode}
            orderSize={positionSize}
            minLeverage={minLeverage}
            maxLeverage={maxLeverage}
            currentPrice={currentPrice}
            direction={direction}
            asset={market.symbol}
            limitPrice={limitPrice}
            triggerPrice={triggerPrice}
            orderType={orderType}
            enableConfirmHaptics
          />
        </PerpsProModalPortal>
      )}
      {isSlippageVisible && (
        <PerpsProModalPortal
          animationType="fade"
          onRequestClose={closeSlippage}
        >
          <PerpsSlippageBottomSheet
            isVisible
            currentValueBps={maxSlippageBps}
            onClose={closeSlippage}
            onSave={onSlippageSave}
          />
        </PerpsProModalPortal>
      )}
      {selectedTooltip && (
        <PerpsProModalPortal animationType="fade" onRequestClose={closeTooltip}>
          <PerpsBottomSheetTooltip
            isVisible
            onClose={closeTooltip}
            contentKey={selectedTooltip}
            key={selectedTooltip}
            buttonLocation={
              PERPS_EVENT_VALUE.BUTTON_LOCATION.PERPS_ASSET_SCREEN
            }
            data={
              selectedTooltip === 'fees'
                ? {
                    metamaskFeeRate: feeMetamaskFeeRate,
                    protocolFeeRate: feeProtocolFeeRate,
                    originalMetamaskFeeRate: feeOriginalMetamaskFeeRate,
                    feeDiscountPercentage,
                    feeDiscountKind,
                  }
                : undefined
            }
          />
        </PerpsProModalPortal>
      )}
      {isEligibilityModalVisible && (
        <PerpsProModalPortal onRequestClose={closeEligibilityModal}>
          <PerpsBottomSheetTooltip
            isVisible
            onClose={closeEligibilityModal}
            contentKey={'geo_block'}
          />
        </PerpsProModalPortal>
      )}
      {isMarginModeVisible && (
        <PerpsProModalPortal
          animationType="fade"
          onRequestClose={closeMarginMode}
        >
          <PerpsMarginModeBottomSheet
            isVisible
            marketLabel={`${getPerpsDisplaySymbol(market.symbol)}-USDC`}
            onClose={closeMarginMode}
            selectedMarginMode={marginMode}
            isCrossMarginAvailable={isCrossMarginAvailableForMarket}
            isMarginModeLocked={isMarginModeLocked}
            lockReason={marginModeLockReason}
            onLockedOptionPress={onLockedMarginModePress}
            crossMarginRatio={crossMarginRatio}
            onMarginModeSelect={handleMarginModeSelect}
          />
        </PerpsProModalPortal>
      )}
      {isCrossConfirmVisible && (
        <PerpsProModalPortal
          animationType="fade"
          onRequestClose={closeCrossConfirm}
        >
          <PerpsCrossMarginConfirmBottomSheet
            isVisible
            onClose={closeCrossConfirm}
            onConfirm={confirmCrossMargin}
          />
        </PerpsProModalPortal>
      )}
    </Box>
  );
};

export default PerpsProOrderFormPanel;
