import PerpsFeeCaption from '../../components/PerpsFeesDisplay/PerpsFeeCaption';
import React, { useCallback, useMemo, useRef, useState } from 'react';
import { useNavigation } from '@react-navigation/native';
import { useSelector } from 'react-redux';
import {
  BottomSheet,
  BottomSheetFooter,
  type BottomSheetRef,
  Box,
  Button,
  ButtonSize,
  ButtonVariant,
  SectionDivider,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import {
  // Locale-independent: PerpsAmountDisplay parses and localizes it once.
  formatPositionSize as formatCanonicalPositionSize,
  type OrdinaryOrderType,
} from '@metamask/perps-controller';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import { strings } from '../../../../../../locales/i18n';
import { ImpactMoment, useHaptics } from '../../../../../util/haptics';
import Keypad from '../../../../Base/Keypad';
import { PerpsClosePositionBottomSheetSelectorsIDs } from '../../Perps.testIds';
import PerpsAmountDisplay from '../../components/PerpsAmountDisplay';
import PerpsSlider from '../../components/PerpsSlider';
import PerpsSwapIcon from '../../components/PerpsSwapIcon';
import PerpsValidationErrors from '../../components/PerpsValidationErrors';
import PerpsRebateBanner from '../../components/PerpsRebateBanner';
import { usePerpsClosePositionForm } from '../../hooks/usePerpsClosePositionForm';
import { usePerpsLimitPriceInput } from '../../hooks/usePerpsLimitPriceInput';
import {
  formatCombinedFeePercentage,
  formatOriginalCombinedFeePercentage,
} from '../../utils/feeDiscount';
import PerpsCloseTotals from './components/PerpsCloseTotals';
import PerpsClosePositionSheetHeader from './components/PerpsClosePositionSheetHeader';
import PerpsLimitPriceRow from './components/PerpsLimitPriceRow';

/** One top-of-book button here, unlike the modal's separate bid and ask. */
const LIMIT_PRESET_TEST_IDS = {
  mid: PerpsClosePositionBottomSheetSelectorsIDs.LIMIT_PRESET_MID,
  bid: PerpsClosePositionBottomSheetSelectorsIDs.LIMIT_PRESET_TOP_OF_BOOK,
  ask: PerpsClosePositionBottomSheetSelectorsIDs.LIMIT_PRESET_TOP_OF_BOOK,
  percentPrefix: PerpsClosePositionBottomSheetSelectorsIDs.LIMIT_PRESET_PERCENT,
};

const PerpsClosePositionBottomSheet: React.FC = () => {
  const navigation = useNavigation<AppNavigationProp>();
  const sheetRef = useRef<BottomSheetRef>(null);
  const { fireImpact } = useHaptics();

  const dismiss = useCallback(() => {
    sheetRef.current?.onCloseBottomSheet();
  }, []);

  const [showTokenAmount, setShowTokenAmount] = useState(false);

  const {
    position,
    livePosition,
    isLong,
    currentPrice,
    szDecimals,
    isClosePositionLimitOrderEnabled,
    effectiveOrderType,
    selectOrderType,
    limitPrice,
    setLimitPrice,
    displayClosePercentage,
    liveCloseAmount,
    closeAmountUSDString,
    displayUSDString,
    amountKeypadValue,
    amountKeypadDecimals,
    isInputFocused,
    handleSliderValueChange,
    handleSliderDragEnd,
    handleSliderDragCancel,
    handleAmountPress,
    handleKeypadChange,
    handlePercentagePress,
    handleMaxPress,
    handleDonePress,
    confirmButtonProps,
    feeResults,
    summaryMarginMode,
    summaryPnl,
    summaryRoePercentage,
    receiveAmount,
    filteredErrors,
    isClosing,
  } = usePerpsClosePositionForm({
    dismiss,
    confirmButtonTestID:
      PerpsClosePositionBottomSheetSelectorsIDs.CONFIRM_BUTTON,
    amountInputUnit: showTokenAmount ? 'asset' : 'usd',
  });

  // The sheet has two modes: reviewing the close (slider, totals, CTA) and
  // editing the limit price (limit row, presets, keypad). The keypad covers
  // the CTA in Figma, so everything below the amount swaps on this one flag.
  const [isLimitPriceKeypadOpen, setIsLimitPriceKeypadOpen] = useState(
    effectiveOrderType === 'limit',
  );
  const isEditingLimitPrice =
    isLimitPriceKeypadOpen && effectiveOrderType === 'limit';

  const handleDisplayToggle = useCallback(
    () => setShowTokenAmount((current) => !current),
    [],
  );

  const limitPriceInput = usePerpsLimitPriceInput({
    asset: position.symbol,
    providerId: position.providerId,
    currentPrice,
    // Closing a long is a sell, so the presets mirror the opposite direction.
    direction: isLong ? 'short' : 'long',
    limitPrice,
    setLimitPrice,
    isClosingPosition: true,
    testIDs: LIMIT_PRESET_TEST_IDS,
  });

  const handleLimitPriceDone = useCallback(() => {
    fireImpact(ImpactMoment.SecondaryCTA);
    limitPriceInput.trackInputMethod();
    setIsLimitPriceKeypadOpen(false);
  }, [limitPriceInput, fireImpact]);

  const handleOrderTypeChange = useCallback(
    (value: string) => {
      const nextOrderType = value as OrdinaryOrderType;
      if (nextOrderType === 'market') {
        limitPriceInput.trackInputMethod();
      }
      selectOrderType(nextOrderType);
      handleDonePress();
      // Each toggle returns that variant's default: market is idle with
      // the slider, limit is the limit-price keypad.
      setIsLimitPriceKeypadOpen(nextOrderType === 'limit');
    },
    [handleDonePress, limitPriceInput, selectOrderType],
  );

  const handleCloseSizePress = useCallback(() => {
    if (isEditingLimitPrice) {
      // Dismiss the limit price keypad and return to slider mode.
      setIsLimitPriceKeypadOpen(false);
    } else {
      handleAmountPress();
    }
  }, [handleAmountPress, isEditingLimitPrice]);

  const handleLimitPriceRowPress = useCallback(() => {
    fireImpact(ImpactMoment.SecondaryCTA);
    handleDonePress();
    setIsLimitPriceKeypadOpen(true);
  }, [handleDonePress, fireImpact]);

  // Two order types, so the header control swaps between them on tap rather
  // than opening a picker.
  const handleOrderTypeToggle = useCallback(() => {
    fireImpact(ImpactMoment.TabChange);
    handleOrderTypeChange(effectiveOrderType === 'market' ? 'limit' : 'market');
  }, [effectiveOrderType, handleOrderTypeChange, fireImpact]);

  const feePercentage = formatCombinedFeePercentage(
    feeResults.protocolFeeRate,
    feeResults.metamaskFeeRate,
  );
  const originalFeePercentage = formatOriginalCombinedFeePercentage(
    feeResults.protocolFeeRate,
    feeResults.metamaskFeeRate,
    feeResults.originalMetamaskFeeRate,
  );

  const displayedErrors = useMemo(
    () =>
      limitPriceInput.error
        ? filteredErrors.filter((error) => error !== limitPriceInput.error)
        : filteredErrors,
    [filteredErrors, limitPriceInput.error],
  );

  // `formattedLimitPrice` is the complete localized draft, currency included
  // (`$1,234.50`, or `1.234,50 $` in German); the row renders it as is.
  const hasLimitPriceValue = Boolean(limitPriceInput.formattedLimitPrice);
  const needsLimitPriceHint =
    effectiveOrderType === 'limit' &&
    !hasLimitPriceValue &&
    !isEditingLimitPrice;

  return (
    <BottomSheet
      ref={sheetRef}
      goBack={navigation.goBack}
      testID={PerpsClosePositionBottomSheetSelectorsIDs.CONTAINER}
    >
      <PerpsClosePositionSheetHeader
        providerId={position.providerId}
        symbol={position.symbol}
        isLong={isLong}
        leverage={livePosition.leverage?.value}
        currentPrice={currentPrice}
        orderType={effectiveOrderType === 'market' ? 'market' : 'limit'}
        isOrderTypeToggleVisible={isClosePositionLimitOrderEnabled}
        isOrderTypeToggleDisabled={isClosing}
        onOrderTypeToggle={handleOrderTypeToggle}
      />

      <PerpsAmountDisplay
        variant="tradeSheet"
        amount={displayUSDString}
        showWarning={false}
        onPress={handleCloseSizePress}
        isActive={isInputFocused}
        accessibilityLabel={strings('perps.close_position.select_amount')}
        showTokenAmount={showTokenAmount}
        tokenAmount={
          showTokenAmount && isInputFocused
            ? amountKeypadValue
            : formatCanonicalPositionSize(liveCloseAmount, szDecimals)
        }
        hasError={displayedErrors.length > 0}
        tokenSymbol={position.symbol}
        onDisplayToggle={handleDisplayToggle}
        displayToggleAccessibilityLabel={strings(
          'perps.close_position.toggle_amount_display',
        )}
        displayToggleTestID={
          PerpsClosePositionBottomSheetSelectorsIDs.AMOUNT_DISPLAY_TOGGLE
        }
        displayToggleIcon={<PerpsSwapIcon direction="vertical" />}
      />

      {!isEditingLimitPrice && !isInputFocused && (
        <Box className="p-4" onTouchCancel={handleSliderDragCancel}>
          <PerpsSlider
            value={displayClosePercentage}
            onValueChange={handleSliderValueChange}
            onDragEnd={handleSliderDragEnd}
            disabled={isClosing}
          />
        </Box>
      )}

      {effectiveOrderType === 'limit' && (
        <PerpsLimitPriceRow
          value={limitPriceInput.formattedLimitPrice}
          hasValue={hasLimitPriceValue}
          error={limitPriceInput.error}
          isEditing={isEditingLimitPrice}
          onPress={handleLimitPriceRowPress}
        />
      )}

      {!isEditingLimitPrice && !isInputFocused && (
        <PerpsCloseTotals
          pnl={summaryPnl}
          roePercentage={summaryRoePercentage}
          receiveAmount={receiveAmount}
          marginMode={summaryMarginMode}
        />
      )}

      {/* Figma puts the keypad over the CTA, so the whole footer hides with it.
          Blocking errors sit with the CTA they are blocking, left aligned
          directly above it, matching the trade sheet. Errors about the limit
          price itself stay on that row, where they are still visible while the
          keypad is open. */}
      {!isEditingLimitPrice && !isInputFocused && (
        <>
          <PerpsRebateBanner
            coin={position.symbol}
            direction={isLong ? 'short' : 'long'}
            notionalUsd={closeAmountUSDString}
            containerClassName="px-4 mb-3"
          />

          <SectionDivider marginVertical={1} className="mx-4" />

          {/* One BodySm line stays reserved so an error appearing while the
              user drags the slider does not resize the sheet under them. */}
          <PerpsValidationErrors
            errors={displayedErrors}
            alignment="start"
            className="min-h-[22px] justify-center px-4"
          />

          <BottomSheetFooter
            primaryButtonProps={{
              ...confirmButtonProps,
              ...(needsLimitPriceHint && {
                accessibilityHint: strings(
                  'perps.order.validation.please_set_a_limit_price',
                ),
              }),
            }}
            className="pt-3"
          />

          {feePercentage ? (
            <PerpsFeeCaption
              feePercentage={feePercentage}
              originalFeePercentage={originalFeePercentage}
              feeDiscountPercentage={feeResults.feeDiscountPercentage}
              feeDiscountKind={feeResults.feeDiscountKind}
              testID={PerpsClosePositionBottomSheetSelectorsIDs.FEE_DISCLAIMER}
              className="pt-2"
            />
          ) : !feeResults.isLoadingMetamaskFee ? (
            // A quote that did not resolve is an unknown fee, not a free
            // one: name the state instead of dropping the caption. While the
            // quote is still loading — including its bounded retries — the
            // line stays blank rather than calling a pending quote a
            // failure.
            <Text
              variant={TextVariant.BodyXs}
              color={TextColor.TextAlternative}
              testID={PerpsClosePositionBottomSheetSelectorsIDs.FEE_DISCLAIMER}
              className="pt-2 text-center"
            >
              {strings('perps.trade_sheet.fee_unavailable')}
            </Text>
          ) : null}
        </>
      )}

      {isInputFocused && (
        <>
          <Box className="mb-3 flex-row gap-2 px-4 pt-3">
            <Button
              variant={ButtonVariant.Secondary}
              size={ButtonSize.Md}
              className="flex-1"
              onPress={() => handlePercentagePress(0.25)}
            >
              25%
            </Button>
            <Button
              variant={ButtonVariant.Secondary}
              size={ButtonSize.Md}
              className="flex-1"
              onPress={() => handlePercentagePress(0.5)}
            >
              50%
            </Button>
            <Button
              variant={ButtonVariant.Secondary}
              size={ButtonSize.Md}
              className="flex-1"
              onPress={handleMaxPress}
            >
              {strings('perps.deposit.max_button')}
            </Button>
            <Button
              variant={ButtonVariant.Secondary}
              size={ButtonSize.Md}
              onPress={handleDonePress}
            >
              {strings('perps.deposit.done_button')}
            </Button>
          </Box>

          <Box className="mb-4 px-4">
            <Keypad
              value={showTokenAmount ? amountKeypadValue : closeAmountUSDString}
              onChange={handleKeypadChange}
              currency={showTokenAmount ? 'ASSET' : 'USD'}
              decimals={showTokenAmount ? amountKeypadDecimals : 2}
            />
          </Box>
        </>
      )}

      {isEditingLimitPrice && (
        <>
          <Box className="mb-3 flex-row gap-2 px-4 pt-3">
            {limitPriceInput.presets.map((preset) => (
              <Button
                key={preset.testID}
                testID={preset.testID}
                variant={ButtonVariant.Secondary}
                size={ButtonSize.Md}
                className="flex-1 rounded-xl"
                onPress={preset.onPress}
              >
                {preset.label}
              </Button>
            ))}
            <Button
              variant={ButtonVariant.Secondary}
              size={ButtonSize.Md}
              className="rounded-xl"
              onPress={handleLimitPriceDone}
            >
              {strings('perps.deposit.done_button')}
            </Button>
          </Box>

          <Box className="mb-4 px-4">
            <Keypad
              value={limitPrice}
              currency="USD_PERPS"
              onChange={limitPriceInput.handleKeypadChange}
              decimals={5}
            />
          </Box>
        </>
      )}
    </BottomSheet>
  );
};

export default PerpsClosePositionBottomSheet;
