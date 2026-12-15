import {
  Box,
  Button,
  ButtonSize,
  ButtonVariant,
  FontFamily,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { typography } from '@metamask/design-tokens';
import {
  RouteProp,
  StackActions,
  useNavigation,
  useRoute,
} from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { useSelector } from 'react-redux';
import { Image } from 'expo-image';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PredictCashOutSelectorsIDs } from '../../Predict.testIds';
import { strings } from '../../../../../../locales/i18n';
import BottomSheetHeader from '../../../../../component-library/components/BottomSheets/BottomSheetHeader';
import { Skeleton } from '../../../../../component-library/components-temp/Skeleton';
import { useStyles } from '../../../../../component-library/hooks/useStyles';
import Engine from '../../../../../core/Engine';
import { TraceName } from '../../../../../util/trace';
import {
  PredictEventValues,
  PredictTradeStatus,
} from '../../constants/eventNames';
import { usePredictMeasurement } from '../../hooks/usePredictMeasurement';
import { usePredictOrderPreview } from '../../hooks/usePredictOrderPreview';
import { usePredictPlaceOrder } from '../../hooks/usePredictPlaceOrder';
import { Side } from '../../types';
import {
  PredictNavigationParamList,
  PredictSellPreviewProps,
} from '../../types/navigation';
import {
  formatCents,
  formatPercentage,
  formatPositionSize,
  formatPrice,
  getCashoutInfoText,
} from '../../utils/format';
import { selectPredictFeeCollectionFlag } from '../../selectors/featureFlags';
import {
  buildPredictFeeBreakdowns,
  estimatePredictSellNetValue,
  getPredictPositionDisplay,
  getPredictSellNetProceeds,
} from '../../utils/orders';
import { getPredictOutcomeVersion } from '../../utils/marketVersion';
import { SLIPPAGE_SELL } from '../../providers/polymarket/constants';
import PredictOrderRetrySheet from '../../components/PredictOrderRetrySheet';
import PredictFeeBreakdownSheet from '../../components/PredictFeeBreakdownSheet';
import { usePredictOrderRetry } from '../../hooks/usePredictOrderRetry';
import { usePredictCashOutSubmit } from '../../hooks/usePredictCashOutSubmit';
import PredictFeeSummary from '../PredictBuyWithAnyToken/components/PredictFeeSummary/PredictFeeSummary';
import styleSheet from './PredictSellPreview.styles';
import { PREDICT_SELL_PREVIEW_TEST_IDS } from './PredictSellPreview.testIds';

const PredictSellPreview = (props: PredictSellPreviewProps) => {
  const tw = useTailwind();
  const { styles } = useStyles(styleSheet, {});
  const navigation = useNavigation<AppNavigationProp>();
  const { goBack, dispatch } = navigation;
  const route =
    useRoute<RouteProp<PredictNavigationParamList, 'PredictSellPreview'>>();

  const isSheetMode = props.mode === 'sheet';
  const { market, position, outcome, entryPoint } = isSheetMode
    ? props
    : route.params;
  const onClose = isSheetMode ? props.onClose : undefined;

  const { icon, title, initialValue, size } = position;
  const feeCollection = useSelector(selectPredictFeeCollectionFlag);

  const outcomeGroupTitle = outcome?.groupItemTitle ?? '';
  const outcomeTitle = title;
  const outcomeToken = outcome?.tokens.find(
    (t) => t.id === position.outcomeTokenId,
  );
  const outcomeSideText = outcomeToken?.title ?? position.outcome;

  const analyticsProperties = useMemo(
    () => ({
      marketId: market?.id,
      marketTitle: market?.title,
      marketCategory: market?.category,
      marketTags: market?.tags,
      entryPoint:
        entryPoint || PredictEventValues.ENTRY_POINT.PREDICT_MARKET_DETAILS,
      transactionType: PredictEventValues.TRANSACTION_TYPE.MM_PREDICT_SELL,
      liquidity: market?.liquidity,
      volume: outcome?.volume,
      sharePrice: position?.price,
      marketType:
        market?.outcomes?.length === 1
          ? PredictEventValues.MARKET_TYPE.BINARY
          : PredictEventValues.MARKET_TYPE.MULTI_OUTCOME,
      outcome: position?.outcome?.toLowerCase(),
      outcomeVersion: getPredictOutcomeVersion(outcome),
      marketSlug: market?.slug,
      gameId: market?.game?.id,
      gameStartTime: market?.game?.startTime,
      gameLeague: market?.game?.league,
      gameStatus: market?.game?.status,
      gamePeriod: market?.game?.period,
      gameClock: market?.game?.elapsed,
    }),
    [market, position, outcome, entryPoint],
  );

  const {
    placeOrder,
    isLoading,
    result,
    error: placeOrderError,
    lastSubmittedPreview,
    retryOrderState,
    isOrderNotFilled,
    resetOrderNotFilled,
  } = usePredictPlaceOrder();

  const {
    preview,
    error: previewError,
    isLoading: isPreviewLoading,
    refetchPreview,
  } = usePredictOrderPreview({
    marketId: position.marketId,
    outcomeId: position.outcomeId,
    outcomeTokenId: position.outcomeTokenId,
    side: Side.SELL,
    size: position.amount,
    positionId: position.id,
    autoRefreshTimeout: 1000,
  });

  const {
    retrySheetRef,
    retrySheetVariant,
    retryQuote,
    retryPreviousPrice,
    isRetrying,
    handleRetry,
    handleRetryConfirm,
    cancelRetry,
  } = usePredictOrderRetry({
    preview,
    refetchPreview,
    lastSubmittedPreview,
    placeOrder,
    analyticsProperties,
    isOrderNotFilled,
    resetOrderNotFilled,
    orderState: retryOrderState,
  });

  const {
    cashOut,
    isCheckingPrice,
    sheetRef: cashOutSheetRef,
    sheetVariant: cashOutSheetVariant,
    sheetQuote: cashOutSheetQuote,
    sheetPreviousPrice: cashOutSheetPreviousPrice,
    retryCashOut,
    confirmCashOut,
    dismissCashOut,
  } = usePredictCashOutSubmit({
    preview,
    refetchPreview,
    placeOrder,
    analyticsProperties,
  });

  // Track screen load performance (position data + preview)
  usePredictMeasurement({
    traceName: TraceName.PredictSellPreviewView,
    conditions: [!!position, !!preview, !!market],
    debugContext: {
      marketId: market?.id,
      hasPosition: !!position,
      hasPreview: !!preview,
    },
  });

  // The sell went through; the screen is about to be dismissed. Keep the CTA
  // in its loading state so it cannot be tapped again in the meantime.
  const hasSold = result?.success === true;

  const errorMessage = isOrderNotFilled
    ? undefined
    : (previewError ?? placeOrderError);

  // Track Predict Trade Transaction with initiated status when screen mounts
  useEffect(() => {
    const controller = Engine.context.PredictController;

    controller.trackPredictOrderEvent({
      status: PredictTradeStatus.INITIATED,
      analyticsProperties,
      sharePrice: position?.price,
      amountUsd: position?.amount,
      pnl: position?.percentPnl, // PnL as percentage for sell orders
    });
    // eslint-disable-next-line react-compiler/react-compiler
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (result?.success) {
      if (isSheetMode) {
        onClose?.();
        return;
      }

      // Workaround, not a guarantee that the result has mounted natively:
      // popping inside the commit that carries `result` can make Fabric mount
      // the removal of this screen and its re-render in one batch. On Android
      // that batch can fail with "addViewAt: cannot insert view ... View
      // already has a parent", which destroys the React host. Deferring the pop
      // by one tick avoids it in practice (see PredictBuyPreview).
      //
      // The pop is aimed at this route in its own stack. A bare pop() acts on
      // the stack's current index, so if Back already removed this screen, or
      // another route was pushed meanwhile, it would pop the wrong screen. With
      // `source` and `target` the router removes only this route, and does
      // nothing if it is already gone.
      // No stack state means there is nothing safe to target, so do not pop.
      const stackKey = navigation.getState()?.key;
      if (!stackKey) {
        return;
      }
      const popTimer = setTimeout(() => {
        dispatch({
          ...StackActions.pop(),
          source: route.key,
          target: stackKey,
        });
      }, 0);
      return () => clearTimeout(popTimer);
    }
  }, [dispatch, navigation, route.key, result, isSheetMode, onClose]);

  const [isFeeBreakdownVisible, setIsFeeBreakdownVisible] = useState(false);

  const handleFeesInfoPress = useCallback(
    () => setIsFeeBreakdownVisible(true),
    [],
  );
  const handleFeeBreakdownClose = useCallback(
    () => setIsFeeBreakdownVisible(false),
    [],
  );

  // Close the fee breakdown sheet if the preview refreshes to null while it is open
  useEffect(() => {
    if (!preview && isFeeBreakdownVisible) {
      setIsFeeBreakdownVisible(false);
    }
  }, [preview, isFeeBreakdownVisible]);

  const netValue = preview
    ? getPredictSellNetProceeds(preview)
    : estimatePredictSellNetValue({
        grossValue: position.currentValue,
        feeCollection,
      });
  const {
    value: currentValue,
    cashPnl,
    percentPnl,
  } = getPredictPositionDisplay({
    initialValue,
    value: netValue,
  });
  const currentPrice = preview?.sharePrice ?? 0;
  const { avgPrice } = position;

  const metamaskFee = preview?.fees?.metamaskFee ?? 0;
  const total = currentValue;
  const { feeBreakdown, originalFeeBreakdown } = buildPredictFeeBreakdowns({
    preview,
    side: Side.SELL,
    order: preview?.minAmountReceived ?? 0,
    metamaskFee,
    total,
  });

  const signal = useMemo(() => {
    if (cashPnl === 0) {
      return '';
    }
    return cashPnl > 0 ? '+' : '-';
  }, [cashPnl]);

  const renderCashOutButton = () => (
    <Button
      testID={PredictCashOutSelectorsIDs.SELL_PREVIEW_CASH_OUT_BUTTON}
      variant={ButtonVariant.Primary}
      size={ButtonSize.Lg}
      isFullWidth
      isDisabled={!preview || isLoading || isCheckingPrice || hasSold}
      isLoading={isLoading || isCheckingPrice || hasSold}
      loadingText={strings('predict.order.cashing_out_loading')}
      onPress={cashOut}
    >
      {strings('predict.cash_out')}
    </Button>
  );

  const Wrapper = isSheetMode ? Box : SafeAreaView;
  const wrapperProps = isSheetMode
    ? {}
    : { style: tw.style('flex-1 bg-background-default') };

  return (
    <Wrapper {...wrapperProps}>
      {!isSheetMode && (
        <BottomSheetHeader onClose={() => goBack()}>
          <Text variant={TextVariant.HeadingMd}>
            {strings('predict.cash_out')}
          </Text>
        </BottomSheetHeader>
      )}
      <View
        testID={PredictCashOutSelectorsIDs.CONTAINER}
        style={isSheetMode ? tw.style('flex-col') : styles.container}
      >
        {!isSheetMode && (
          <View style={styles.cashOutContainer}>
            {isPreviewLoading ? (
              <Box className="items-center gap-2">
                <Skeleton
                  width={200}
                  height={74}
                  style={tw.style('rounded-lg')}
                  testID={PREDICT_SELL_PREVIEW_TEST_IDS.VALUE_SKELETON}
                />
                <Skeleton
                  width={180}
                  height={24}
                  style={tw.style('rounded-md')}
                  testID={PREDICT_SELL_PREVIEW_TEST_IDS.PRICE_SKELETON}
                />
                <Skeleton
                  width={150}
                  height={24}
                  style={tw.style('rounded-md')}
                  testID={PREDICT_SELL_PREVIEW_TEST_IDS.PNL_SKELETON}
                />
              </Box>
            ) : (
              <>
                <Text
                  style={styles.currentValue}
                  variant={TextVariant.BodyMd}
                  className="font-medium"
                >
                  {formatPrice(currentValue, { maximumDecimals: 2 })}
                </Text>
                <Text
                  variant={TextVariant.BodyMd}
                  className="font-medium"
                  color={TextColor.TextAlternative}
                >
                  {strings('predict.at_price_per_share', {
                    size: formatPositionSize(size, {
                      minimumDecimals: 2,
                      maximumDecimals: 2,
                    }),
                    price: formatCents(currentPrice),
                  })}
                </Text>
                <Text
                  style={styles.percentPnl}
                  className="font-medium"
                  color={
                    percentPnl >= 0
                      ? TextColor.SuccessDefault
                      : TextColor.ErrorDefault
                  }
                  variant={TextVariant.BodyMd}
                >
                  {`${signal}${formatPrice(Math.abs(cashPnl), {
                    maximumDecimals: 2,
                  })} (${formatPercentage(percentPnl)})`}
                </Text>
              </>
            )}
          </View>
        )}
        <View
          style={[
            styles.bottomContainer,
            isSheetMode && tw.style('border-t-0'),
          ]}
        >
          {errorMessage && (
            <Text
              variant={TextVariant.BodySm}
              color={TextColor.ErrorDefault}
              style={tw.style('text-center')}
            >
              {errorMessage}
            </Text>
          )}
          {!isSheetMode && (
            <Box className="flex-row items-center gap-4">
              <Box className="mt-1 size-10 self-start">
                <Image source={{ uri: icon }} style={styles.positionIcon} />
              </Box>
              <Box className="flex-1 flex-col gap-1">
                <Text variant={TextVariant.HeadingSm}>{outcomeTitle}</Text>
                <Text
                  numberOfLines={1}
                  ellipsizeMode="tail"
                  variant={TextVariant.BodySm}
                  className="font-medium"
                  color={TextColor.TextAlternative}
                >
                  {getCashoutInfoText({
                    initialValue,
                    avgPrice,
                    outcomeSideText,
                    outcomeGroupTitle,
                  })}
                </Text>
              </Box>
            </Box>
          )}
          {isSheetMode && (
            // Fee summary below adds pt-4, so keep more space above than below
            // using spacing-scale tokens.
            <Box className="items-center gap-2 pb-2 pt-6">
              {isPreviewLoading ? (
                <>
                  <Skeleton
                    width={160}
                    height={typography.sAmountDisplayLg.lineHeight}
                    style={tw.style('rounded-lg')}
                  />
                  <Skeleton
                    width={180}
                    height={20}
                    style={tw.style('rounded-md')}
                  />
                  <Skeleton
                    width={120}
                    height={20}
                    style={tw.style('rounded-md')}
                  />
                </>
              ) : (
                <>
                  <Text
                    variant={TextVariant.AmountDisplayLg}
                    fontFamily={FontFamily.Hero}
                  >
                    {formatPrice(currentValue, { maximumDecimals: 2 })}
                  </Text>
                  <Text
                    variant={TextVariant.BodyMd}
                    className="font-medium"
                    color={TextColor.TextAlternative}
                  >
                    {strings('predict.at_price_per_share', {
                      size: formatPositionSize(size, {
                        minimumDecimals: 2,
                        maximumDecimals: 2,
                      }),
                      price: formatCents(currentPrice),
                    })}
                  </Text>
                  <Text
                    variant={TextVariant.BodyLg}
                    className="font-medium"
                    color={
                      percentPnl >= 0
                        ? TextColor.SuccessDefault
                        : TextColor.ErrorDefault
                    }
                  >
                    {`${signal}${formatPrice(Math.abs(cashPnl), {
                      maximumDecimals: 2,
                    })} (${formatPercentage(percentPnl)})`}
                  </Text>
                </>
              )}
            </Box>
          )}
          {/* Grouped so the container gap does not separate them, matching the buy sheet */}
          <Box className="w-full">
            {/* rewardsFeeAmountUsd intentionally omitted: sell orders do not earn rewards points */}
            <PredictFeeSummary
              disabled={!preview}
              loading={isPreviewLoading}
              total={total}
              originalTotal={originalFeeBreakdown?.total}
              feePolicy={preview?.feePolicy}
              handleFeesInfoPress={handleFeesInfoPress}
            />
            <View style={styles.cashOutButtonContainer}>
              {renderCashOutButton()}
              <Text
                variant={TextVariant.BodyXs}
                style={styles.cashOutButtonText}
              >
                {strings('predict.cash_out_info')}
              </Text>
            </View>
          </Box>
        </View>
      </View>
      {isFeeBreakdownVisible && (
        <PredictFeeBreakdownSheet
          providerFee={feeBreakdown.exchangeFee}
          metamaskFee={feeBreakdown.metamaskFee}
          originalTotal={originalFeeBreakdown?.total}
          feePolicy={preview?.feePolicy}
          sharePrice={currentPrice}
          contractCount={preview?.maxAmountSpent ?? 0}
          betAmount={feeBreakdown.order}
          total={feeBreakdown.total}
          slippage={SLIPPAGE_SELL}
          onClose={handleFeeBreakdownClose}
        />
      )}
      <PredictOrderRetrySheet
        ref={retrySheetRef}
        variant={retrySheetVariant}
        preview={retryQuote}
        previousPrice={retryPreviousPrice}
        side={Side.SELL}
        onRetry={handleRetry}
        onConfirm={handleRetryConfirm}
        onDismiss={resetOrderNotFilled}
        onCancel={cancelRetry}
        isRetrying={isRetrying}
      />
      <PredictOrderRetrySheet
        ref={cashOutSheetRef}
        variant={cashOutSheetVariant}
        preview={cashOutSheetQuote}
        previousPrice={cashOutSheetPreviousPrice}
        side={Side.SELL}
        onRetry={retryCashOut}
        onConfirm={confirmCashOut}
        onCancel={dismissCashOut}
        isRetrying={isCheckingPrice}
      />
    </Wrapper>
  );
};

export default PredictSellPreview;
