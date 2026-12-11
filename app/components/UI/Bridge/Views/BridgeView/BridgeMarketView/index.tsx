import React, {
  useEffect,
  useState,
  useRef,
  useMemo,
  useCallback,
} from 'react';
import { strings } from '../../../../../../../locales/i18n';
import { useSelector, useDispatch } from 'react-redux';
import {
  MetaMetricsSwapsEventSource,
  UnifiedSwapBridgeEventName,
} from '@metamask/bridge-controller';
import ScreenView from '../../../../../Base/ScreenView';
import {
  MAX_INPUT_LENGTH,
  TokenInputArea,
  TokenInputAreaRef,
  TokenInputAreaType,
} from '../../../components/TokenInputArea';
import { useStyles } from '../../../../../../component-library/hooks';
import { Box } from '@metamask/design-system-react-native';
import { getNetworkImageSource } from '../../../../../../util/networks';
import {
  selectSourceAmount,
  selectSelectedDestChainId,
  setSourceAmount,
  setSourceAmountAsMax,
  selectDestToken,
  selectSourceToken,
  selectIsEvmNonEvmBridge,
  selectIsSubmittingTx,
  selectDestAddress,
  selectIsSolanaSourced,
  selectBridgeViewMode,
  selectIsNonEvmNonEvmBridge,
  selectBridgeControllerState,
  selectQuoteStreamComplete,
  selectSlippage,
  selectIsSlippageUserOverride,
} from '../../../../../../core/redux/slices/bridge';
import {
  useNavigation,
  useRoute,
  useFocusEffect,
  type RouteProp,
} from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../../../core/NavigationService/types';
import { TokenSelectorType } from '../../../types';
import Routes from '../../../../../../constants/navigation/Routes';
import QuoteDetailsCard from '../../../components/QuoteDetailsCard';
import QuoteDetailsCardSkeleton from '../../../components/QuoteDetailsCard/QuoteDetailsCardSkeleton';
import { useBridgeQuoteRequest } from '../../../hooks/useBridgeQuoteRequest';
import { useBridgeQuoteDataContext } from '../../../hooks/useBridgeQuoteData/BridgeQuoteDataContext';
import Engine from '../../../../../../core/Engine';
import { createStyles } from './BridgeMarketView.styles';
import { useGasFeeEstimates } from '../../../../../Views/confirmations/hooks/gas/useGasFeeEstimates';
import { selectSelectedNetworkClientId } from '../../../../../../selectors/networkController';
import { useIsNetworkEnabled } from '../../../hooks/useIsNetworkEnabled';
import { useSwitchTokens } from '../../../hooks/useSwitchTokens';
import {
  ScrollView,
  type NativeSyntheticEvent,
  type NativeScrollEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import useIsInsufficientBalance from '../../../hooks/useInsufficientBalance';
import { selectSelectedInternalAccountFormattedAddress } from '../../../../../../selectors/accountsController';
import { isHardwareAccount } from '../../../../../../util/address';
import { useInitialSlippage } from '../../../hooks/useInitialSlippage';
import { useHasSufficientGas } from '../../../hooks/useHasSufficientGas/index.ts';
import { useRecipientInitialization } from '../../../hooks/useRecipientInitialization';
import {
  selectGasIncludedQuoteParams,
  selectIsDestAssetRequireActivate,
  selectSourceWalletAddress,
} from '../../../../../../selectors/bridge';
import { Hex } from '@metamask/utils';
import { useBridgeQuoteEvents } from '../../../hooks/useBridgeQuoteEvents/index.ts';
import { useSwapBridgePageLoadTrace } from '../../../hooks/useSwapBridgePageLoadTrace';
import { SwapsKeypad } from '../../../components/SwapsKeypad/index.tsx';
import { getGasFeesSponsoredNetworkEnabled } from '../../../../../../selectors/featureFlagController/gasFeesSponsored';
import { normalizeSourceAmountToMaxLength } from '../../../utils/normalizeSourceAmountToMaxLength.ts';
import { FLipQuoteButton } from '../../../components/FlipQuoteButton/index.tsx';
import { useIsGasIncludedSTXSendBundleSupported } from '../../../hooks/useIsGasIncludedSTXSendBundleSupported/index.ts';
import { useIsGasIncluded7702Supported } from '../../../hooks/useIsGasIncluded7702Supported/index.ts';
import { useIsNativeGasIncludedSupported } from '../../../hooks/useIsNativeGasIncludedSupported';
import { useRefreshSmartTransactionsLiveness } from '../../../../../hooks/useRefreshSmartTransactionsLiveness';
import { BridgeViewSelectorsIDs } from '../BridgeView.testIds';
import { SwapsKeypadRef } from '../../../components/SwapsKeypad/types.ts';
import { GaslessQuickPickOptions } from '../../../components/GaslessQuickPickOptions/index.tsx';
import {
  SwapsMarketOrderConfirmButton,
  SwapsMarketOrderConfirmButtonPlaceholder,
} from '../../../components/SwapsMarketOrderConfirmButton/index.tsx';
import { useBridgeViewOnFocus } from '../../../hooks/useBridgeViewOnFocus/index.ts';
import { type BridgeRouteParams } from '../../../hooks/useSwapBridgeNavigation/index.ts';
import SwapDiscoveryFeed from '../../../components/SwapDiscoveryFeed/SwapDiscoveryFeed';
import {
  RobinhoodBanner,
  RobinhoodBannerSurface,
  useRobinhoodBanner,
} from '../../../../RobinhoodBanner';
import {
  SWAP_DISCOVERY_FEED_REVAMP_AB_KEY,
  SWAP_DISCOVERY_FEED_REVAMP_EXPOSURE_METADATA,
  SWAP_DISCOVERY_FEED_REVAMP_VARIANTS,
} from '../../../components/SwapDiscoveryFeed/abTestConfig';
import { useABTest } from '../../../../../../hooks/useABTest';
import { selectRemoteFeatureFlags } from '../../../../../../selectors/featureFlagController';
import type { RootState } from '../../../../../../reducers';
import { useTrackSwapPageViewed } from '../../../hooks/useTrackSwapPageViewed/index.ts';
import { BridgeMarketViewFooter } from './BridgeMarketViewFooter.tsx';
import RebateBanner from '../../../../shared/RebateBanner';
import { SWAPS_REBATE_BANNER_TEST_ID } from '../../../components/SwapsRebateBanner';
import { useSwapsRebate } from '../../../hooks/useSwapsRebate';
import {
  InsufficientNativeReserveBanner,
  MarketClosedBanner,
  MissingQuotePriceDataBanner,
  OffHoursTradingBanner,
  QuoteErrorBanner,
  DestAssetRequireActivateBanner,
  SwapsBanners,
  TokenWarningBanner,
} from '../../../components/SwapsBanners';
import { useSourceAmountInput } from '../../../hooks/useSourceAmountInput';
import { useInsufficientNativeReserveError } from '../../../hooks/useInsufficientNativeReserveError/index.ts';
import { getQuoteEventWarningState } from './BridgeMarketView.utils';
import { useIsNetworkFeeUnavailable } from '../../../hooks/useIsNetworkFeeUnavailable/index.ts';
import {
  hidePostTradeNotificationSurface,
  showPostTradeNotificationSurface,
} from '../../../utils/postTradeNotifications';
import { useStockMarketHours } from '../../../hooks/useStockMarketHours';
import { getNetworkFeeAsset } from '../../../utils/getNetworkFeeAsset';
import { isGaslessQuote } from '../../../utils/isGaslessQuote';
import { useShouldRenderGasSponsoredBanner } from '../../../hooks/useShouldRenderGasSponsoredBanner';
import { useBridgeSession } from '../../../hooks/useBridgeSession';
import { useProgressiveFirstRender } from '../../../hooks/useProgressiveFirstRender';
import { BridgeTabKey } from '../BridgeView.constants';

const SCROLL_NEAR_BOTTOM_PX = 160;

const BridgeMarketViewContent = ({
  location,
}: {
  location: MetaMetricsSwapsEventSource;
}) => {
  const [isNearBottom, setIsNearBottom] = useState(false);

  const { isStockMarketClosed } = useStockMarketHours();
  const wasStockMarketClosedRef = useRef(isStockMarketClosed);

  const isSubmittingTx = useSelector(selectIsSubmittingTx);

  const isFiatToggleEnabled = useSelector(
    (state: RootState) =>
      selectRemoteFeatureFlags(state).enableFiatToggle === true,
  );

  const { variant: discoveryFeedVariant } = useABTest(
    SWAP_DISCOVERY_FEED_REVAMP_AB_KEY,
    SWAP_DISCOVERY_FEED_REVAMP_VARIANTS,
    SWAP_DISCOVERY_FEED_REVAMP_EXPOSURE_METADATA,
  );
  const {
    dismiss: dismissRobinhoodBanner,
    handlePress: handleRobinhoodBannerPress,
    shouldShow: shouldShowRobinhoodBanner,
  } = useRobinhoodBanner(RobinhoodBannerSurface.Swaps);

  const { styles } = useStyles(createStyles);
  const { bottom: bottomInset } = useSafeAreaInsets();
  const dispatch = useDispatch();
  const navigation = useNavigation<AppNavigationProp>();
  const route = useRoute<RouteProp<{ params: BridgeRouteParams }, 'params'>>();
  const keypadRef = useRef<SwapsKeypadRef>(null);
  const scrollViewRef = useRef<ScrollView>(null);

  // Needed to get gas fee estimates
  const selectedNetworkClientId = useSelector(selectSelectedNetworkClientId);
  useGasFeeEstimates(selectedNetworkClientId);

  const sourceAmount = useSelector(selectSourceAmount);
  const sourceToken = useSelector(selectSourceToken);
  const destToken = useSelector(selectDestToken);
  const destChainId = useSelector(selectSelectedDestChainId);
  const destAddress = useSelector(selectDestAddress);
  const bridgeViewMode = useSelector(selectBridgeViewMode);
  const { handleSwitchTokens } = useSwitchTokens();
  const selectedAddress = useSelector(
    selectSelectedInternalAccountFormattedAddress,
  );
  const isHardwareAddress = selectedAddress
    ? !!isHardwareAccount(selectedAddress)
    : false;

  const walletAddress = useSelector(selectSourceWalletAddress);
  const { gasIncluded, gasIncluded7702 } = useSelector(
    selectGasIncludedQuoteParams,
  );
  const isEvmNonEvmBridge = useSelector(selectIsEvmNonEvmBridge);
  const isNonEvmNonEvmBridge = useSelector(selectIsNonEvmNonEvmBridge);
  const isSolanaSourced = useSelector(selectIsSolanaSourced);
  const isDestNetworkEnabled = useIsNetworkEnabled(destToken?.chainId);
  const handleSourceAmountChange = useCallback(
    (value: string | undefined) => {
      dispatch(setSourceAmount(value));
    },
    [dispatch],
  );
  const sourceAmountInput = useSourceAmountInput({
    isFiatToggleEnabled,
    sourceAmount,
    sourceToken,
    onSourceAmountChange: handleSourceAmountChange,
  });
  const { resetToTokenMode, syncFiatAmountToTokenAmount } = sourceAmountInput;

  const transactionActiveAbTests = route.params?.transactionActiveAbTests;

  // inputRef is used to programmatically blur the input field after a delay
  // This gives users time to type before the keyboard disappears
  // The ref is typed to only expose the blur method we need
  const inputRef = useRef<TokenInputAreaRef>(null);

  // Fetch STX liveness for the source chain
  useRefreshSmartTransactionsLiveness(sourceToken?.chainId);

  // Update isGasIncludedSTXSendBundleSupported state based on source chain capabilities
  useIsGasIncludedSTXSendBundleSupported(sourceToken?.chainId);

  // Update isGasIncluded7702Supported state
  useIsGasIncluded7702Supported(sourceToken?.chainId);

  // Update native fee-inclusive simulation support for the source chain
  useIsNativeGasIncludedSupported(sourceToken?.chainId);

  // Initialize recipient account
  const hasInitializedRecipient = useRef(false);
  useRecipientInitialization(hasInitializedRecipient);

  useBridgeViewOnFocus({
    inputRef,
    keypadRef,
    autoFocusSourceAmountInput: route.params?.autoFocusSourceAmountInput,
  });

  useFocusEffect(
    useCallback(() => {
      showPostTradeNotificationSurface();

      return () => {
        hidePostTradeNotificationSurface();
      };
    }, []),
  );

  // Scroll to top when navigating to the bridge view if requested
  useFocusEffect(
    useCallback(() => {
      if (route.params?.scrollToTopOnNav && scrollViewRef.current) {
        scrollViewRef.current.scrollTo({ y: 0, animated: false });
        navigation.setParams({ scrollToTopOnNav: undefined });
      }
    }, [navigation, route.params?.scrollToTopOnNav]),
  );

  // oxlint-disable-next-line typescript/prefer-nullish-coalescing
  const hasDestinationPicker = isEvmNonEvmBridge || isNonEvmNonEvmBridge;

  const { latestSourceBalance, renderedTab } = useBridgeSession();
  const updateQuoteParams = useBridgeQuoteRequest({
    latestSourceAtomicBalance: latestSourceBalance?.atomicBalance,
  });

  const {
    activeQuote,
    isLoading,
    destTokenAmount,
    isNoQuotesAvailable,
    blockaidError,
    quoteFetchError,
    shouldShowPriceImpactWarning,
    needsNewQuote,
    isActiveQuoteForCurrentTokenPair,
  } = useBridgeQuoteDataContext();

  const isFirstQuoteFrame = useProgressiveFirstRender(
    Boolean(activeQuote && isActiveQuoteForCurrentTokenPair),
  );
  const detailsQuote = isFirstQuoteFrame ? undefined : activeQuote;

  const rebatePercent = useSwapsRebate(detailsQuote?.quote);

  useInitialSlippage(
    activeQuote?.quote.slippage,
    isActiveQuoteForCurrentTokenPair && !needsNewQuote,
  );

  const isValidSourceAmount =
    sourceAmount !== undefined && sourceAmount !== '.' && sourceToken?.decimals;

  const { quotesLastFetched } = useSelector(selectBridgeControllerState);
  const quoteStreamComplete = useSelector(selectQuoteStreamComplete);
  const slippage = useSelector(selectSlippage);
  const isSlippageUserOverride = useSelector(selectIsSlippageUserOverride);

  const isQuoteSurfaceReady = Boolean(
    (activeQuote && isActiveQuoteForCurrentTokenPair) ||
      isNoQuotesAvailable ||
      quoteFetchError ||
      (quoteStreamComplete && !isLoading),
  );

  useSwapBridgePageLoadTrace({
    traceId: route.params?.swapViewTraceId,
    sourceToken,
    destToken,
    latestSourceBalance,
    sourceAmount: route.params?.sourceAmount,
    isQuoteSurfaceReady,
  });
  const previousSlippageRef = useRef(slippage);
  const nonSlippageQuoteRequestKey = JSON.stringify([
    sourceAmount,
    destAddress,
    gasIncluded,
    gasIncluded7702,
  ]);
  const previousNonSlippageQuoteRequestKeyRef = useRef(
    nonSlippageQuoteRequestKey,
  );

  const isFooterVisible = useMemo(() => {
    if (needsNewQuote || (isLoading && !activeQuote)) {
      return true;
    }
    if (!activeQuote) {
      return false;
    }
    return Boolean(isValidSourceAmount && activeQuote && quotesLastFetched);
  }, [
    isLoading,
    activeQuote,
    needsNewQuote,
    isValidSourceAmount,
    quotesLastFetched,
  ]);

  const hasCurrentQuote = Boolean(
    !needsNewQuote && isValidSourceAmount && activeQuote && quotesLastFetched,
  );

  const scrollContentContainerStyle = useMemo(
    () => [
      styles.scrollViewContent,
      { paddingBottom: isFooterVisible ? 0 : bottomInset },
    ],
    [styles.scrollViewContent, isFooterVisible, bottomInset],
  );

  const hasValidBridgeInputs =
    isValidSourceAmount &&
    !!sourceToken &&
    !!destToken &&
    // Prevent quote fetching when destination address is not set
    // Destination address is only needed for EVM <> Non-EVM bridges, or Non-EVM <> Non-EVM bridges (when different)
    (!hasDestinationPicker || (hasDestinationPicker && Boolean(destAddress)));

  const isNetworkFeeUnavailable = useIsNetworkFeeUnavailable(detailsQuote);
  const hasSufficientGas = useHasSufficientGas({ quote: detailsQuote });
  const hasInsufficientGas = !isNetworkFeeUnavailable && !hasSufficientGas;
  const hasInsufficientBalance = useIsInsufficientBalance({
    amount: sourceAmount,
    token: sourceToken,
    latestAtomicBalance: latestSourceBalance?.atomicBalance,
  });

  const insufficientNativeReserveError = useInsufficientNativeReserveError({
    amount: sourceAmount,
    token: sourceToken,
    latestAtomicBalance: latestSourceBalance?.atomicBalance,
    walletAddress,
    activeQuote: detailsQuote,
  });

  const isGasFeesSponsoredNetworkEnabled = useSelector(
    getGasFeesSponsoredNetworkEnabled,
  );

  // Check if quote is sponsored: both tokens must be on the same chain and that chain must be sponsored
  const isQuoteSponsored = useMemo(() => {
    if (!sourceToken?.chainId || !destToken?.chainId) return false;
    // Both tokens must be on the same chain
    if (sourceToken.chainId !== destToken.chainId) return false;
    // Check if the chain is sponsored
    return isGasFeesSponsoredNetworkEnabled(sourceToken.chainId);
  }, [
    sourceToken?.chainId,
    destToken?.chainId,
    isGasFeesSponsoredNetworkEnabled,
  ]);
  const shouldShowGasSponsored = useShouldRenderGasSponsoredBanner({
    quoteGasSponsored: activeQuote?.quote?.gasSponsored ?? false,
    hasInsufficientBalance,
  });

  const hasInsufficientNativeReserveError = Boolean(
    insufficientNativeReserveError,
  );
  const quoteEventWarningState = getQuoteEventWarningState({
    hasInsufficientGas,
    hasInsufficientNativeReserveError,
    sourceToken,
  });

  const isSubmitDisabled =
    (isLoading && !activeQuote) ||
    hasInsufficientBalance ||
    hasInsufficientNativeReserveError ||
    isNetworkFeeUnavailable ||
    isSubmittingTx ||
    (isHardwareAddress && isSolanaSourced) ||
    !!blockaidError ||
    hasInsufficientGas ||
    !walletAddress ||
    isStockMarketClosed;

  const isDestAssetRequireActivate = useSelector(
    selectIsDestAssetRequireActivate,
  );

  useBridgeQuoteEvents({
    enabled: renderedTab === BridgeTabKey.Market,
    eventName: UnifiedSwapBridgeEventName.QuotesReceived,
    hasInsufficientBalance,
    hasInsufficientNativeReserveError:
      quoteEventWarningState.hasInsufficientNativeReserveError,
    hasNoQuotesAvailable: isNoQuotesAvailable,
    hasInsufficientGas: quoteEventWarningState.hasInsufficientGas,
    hasTxAlert: Boolean(blockaidError),
    isNetworkFeeUnavailable,
    isSubmitDisabled,
    isPriceImpactWarningVisible: shouldShowPriceImpactWarning,
    hasDestAssetRequireActivate: isDestAssetRequireActivate,
    hasUsableQuote: Boolean(activeQuote && isActiveQuoteForCurrentTokenPair),
    isQuoteDetailsDeferred: isFirstQuoteFrame,
  });

  const isZeroState = !sourceAmount || !(Number(sourceAmount) > 0);

  // Update quote parameters when relevant state changes
  useEffect(() => {
    const previousSlippage = previousSlippageRef.current;
    const previousNonSlippageQuoteRequestKey =
      previousNonSlippageQuoteRequestKeyRef.current;
    previousSlippageRef.current = slippage;
    previousNonSlippageQuoteRequestKeyRef.current = nonSlippageQuoteRequestKey;

    // Backend hydration alone must not trigger a duplicate quote request.
    const isHydrationOnlySlippageChange =
      !isSlippageUserOverride &&
      previousSlippage === undefined &&
      slippage !== undefined &&
      previousNonSlippageQuoteRequestKey === nonSlippageQuoteRequestKey;

    if (hasValidBridgeInputs && !isHydrationOnlySlippageChange) {
      void updateQuoteParams();
    }
    return () => {
      updateQuoteParams.cancel();
    };
  }, [
    hasValidBridgeInputs,
    updateQuoteParams,
    nonSlippageQuoteRequestKey,
    slippage,
    isSlippageUserOverride,
  ]);

  // Quote stream errors (e.g. RWA_MARKET_UNAVAILABLE) persist until a new
  // request. Re-fetch when the market-hours clock leaves the fully-closed
  // window so the error does not stick until the user changes tokens.
  useEffect(() => {
    const wasClosed = wasStockMarketClosedRef.current;
    wasStockMarketClosedRef.current = isStockMarketClosed;
    if (wasClosed && !isStockMarketClosed && hasValidBridgeInputs) {
      void updateQuoteParams();
    }
  }, [isStockMarketClosed, hasValidBridgeInputs, updateQuoteParams]);

  const handleGetNewQuote = useCallback(() => {
    Engine.context.BridgeController?.resetState?.();
    void updateQuoteParams({ isRefresh: true });
  }, [updateQuoteParams]);

  const handleSourceMaxPress = () => {
    if (latestSourceBalance?.displayBalance) {
      const balance = latestSourceBalance.displayBalance;
      const cleaned = normalizeSourceAmountToMaxLength(
        balance,
        MAX_INPUT_LENGTH,
      );
      syncFiatAmountToTokenAmount(cleaned);
      dispatch(setSourceAmountAsMax(cleaned));
    }
  };

  const handleSourcePresetAmountSelect = useCallback(
    (value: string) => {
      // Quick-pick presets replace the full amount rather than editing at the
      // current cursor position, so clear the cursor state before updating.
      const normalizedValue =
        normalizeSourceAmountToMaxLength(value, MAX_INPUT_LENGTH) || undefined;
      syncFiatAmountToTokenAmount(normalizedValue);
      dispatch(setSourceAmount(normalizedValue));
    },
    [dispatch, syncFiatAmountToTokenAmount],
  );

  const handleSourceTokenPress = () =>
    navigation.navigate(Routes.BRIDGE.TOKEN_SELECTOR, {
      type: TokenSelectorType.Source,
    });

  const handleFlipTokensPress = useCallback(() => {
    resetToTokenMode();
    handleSwitchTokens(destTokenAmount)().catch((error) => {
      console.error('Error switching bridge tokens:', error);
    });
  }, [destTokenAmount, handleSwitchTokens, resetToTokenMode]);

  const handleDestTokenPress = () =>
    navigation.navigate(Routes.BRIDGE.TOKEN_SELECTOR, {
      type: TokenSelectorType.Dest,
    });

  const getContentMode = () => {
    if (isZeroState) return 'zero';
    if (
      !activeQuote &&
      !needsNewQuote &&
      !quoteFetchError &&
      !isNoQuotesAvailable
    ) {
      return 'loading';
    }
    return 'quote';
  };
  const contentMode = getContentMode();
  const networkFeeAsset = getNetworkFeeAsset(
    isGaslessQuote(activeQuote?.quote)
      ? activeQuote?.quote?.feeData?.txFee
      : activeQuote?.quote?.feeData?.network,
  );
  const shouldShowDiscoveryFeed = contentMode === 'zero';
  const hasInteractiveDiscoverySurface =
    shouldShowDiscoveryFeed && discoveryFeedVariant.mode !== 'empty';
  const shouldTrackNearBottom =
    shouldShowDiscoveryFeed && discoveryFeedVariant.mode === 'control';

  const dismissInputAndKeypad = useCallback(() => {
    inputRef.current?.blur();
    keypadRef.current?.close();
  }, []);

  const handleScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { contentOffset, contentSize, layoutMeasurement } =
        event.nativeEvent;
      setIsNearBottom(
        contentOffset.y + layoutMeasurement.height >=
          contentSize.height - SCROLL_NEAR_BOTTOM_PX,
      );
    },
    [],
  );

  return (
    <ScreenView safeAreaEdges={[]} contentContainerStyle={styles.screen}>
      <Box
        style={styles.content}
        onStartShouldSetResponder={() => !hasInteractiveDiscoverySurface}
        onResponderRelease={dismissInputAndKeypad}
      >
        <ScrollView
          ref={scrollViewRef}
          testID={BridgeViewSelectorsIDs.BRIDGE_VIEW_SCROLL}
          style={styles.scrollView}
          contentContainerStyle={scrollContentContainerStyle}
          showsVerticalScrollIndicator={false}
          scrollEventThrottle={16}
          onScrollBeginDrag={
            hasInteractiveDiscoverySurface ? dismissInputAndKeypad : undefined
          }
          onScroll={shouldTrackNearBottom ? handleScroll : undefined}
        >
          <Box style={styles.inputsContainer}>
            <Box style={styles.inputCardsWrapper}>
              <Box style={styles.tokenCard}>
                <TokenInputArea
                  ref={inputRef}
                  amount={sourceAmountInput.amount}
                  selection={sourceAmountInput.selection}
                  token={sourceToken}
                  tokenBalance={latestSourceBalance?.displayBalance}
                  tokenBalanceFiat={latestSourceBalance?.displayFiatBalance}
                  networkImageSource={
                    sourceToken?.chainId
                      ? getNetworkImageSource({
                          chainId: sourceToken?.chainId,
                        })
                      : undefined
                  }
                  testID={BridgeViewSelectorsIDs.SOURCE_TOKEN_AREA}
                  tokenType={TokenInputAreaType.Source}
                  onInputPress={() => keypadRef.current?.open()}
                  onFocus={sourceAmountInput.handleFocus}
                  onSelectionChange={sourceAmountInput.handleSelectionChange}
                  onTokenPress={handleSourceTokenPress}
                  onMaxPress={handleSourceMaxPress}
                  latestAtomicBalance={latestSourceBalance?.atomicBalance}
                  isSourceToken
                  isQuoteSponsored={isQuoteSponsored}
                  inputPrefix={sourceAmountInput.inputPrefix}
                  secondaryValue={sourceAmountInput.secondaryValue}
                  balanceCheckAmount={sourceAmountInput.balanceCheckAmount}
                  onAmountTypeTogglePress={
                    sourceAmountInput.canToggle
                      ? sourceAmountInput.handleToggle
                      : undefined
                  }
                  amountTypeToggleTestID={
                    BridgeViewSelectorsIDs.SOURCE_AMOUNT_TYPE_TOGGLE
                  }
                />
              </Box>
              <FLipQuoteButton
                onPress={handleFlipTokensPress}
                disabled={
                  !destChainId ||
                  !destToken ||
                  !sourceToken ||
                  !isDestNetworkEnabled
                }
              />
              <Box style={styles.tokenCard}>
                <TokenInputArea
                  amount={destTokenAmount}
                  token={destToken}
                  networkImageSource={
                    destToken
                      ? getNetworkImageSource({ chainId: destToken?.chainId })
                      : undefined
                  }
                  testID={BridgeViewSelectorsIDs.DESTINATION_TOKEN_AREA}
                  tokenType={TokenInputAreaType.Destination}
                  onInputPress={() => keypadRef.current?.close()}
                  onTokenPress={handleDestTokenPress}
                  isLoading={!destTokenAmount && isLoading}
                  style={styles.destTokenArea}
                  isQuoteSponsored={isQuoteSponsored}
                  showFiatAmountAsPrimary={
                    // oxlint-disable-next-line typescript/prefer-nullish-coalescing
                    sourceAmountInput.isFiatMode ||
                    // oxlint-disable-next-line typescript/prefer-nullish-coalescing
                    sourceToken?.isMoneyToken ||
                    destToken?.isMoneyToken
                  }
                  secondaryValue={
                    destToken?.apy !== undefined
                      ? strings('money.asset_overview.balance_cta.earn_apy', {
                          apy: destToken.apy,
                        })
                      : undefined
                  }
                  hideFiatValueWhenUnpriced={
                    // oxlint-disable-next-line typescript/prefer-nullish-coalescing
                    destToken?.isMoneyToken || sourceToken?.isMoneyToken
                  }
                />
              </Box>
            </Box>
          </Box>

          <SwapsBanners
            location={location}
            onAdjustSourceAmount={handleSourcePresetAmountSelect}
          >
            <QuoteErrorBanner />
            <TokenWarningBanner />
            <DestAssetRequireActivateBanner />
            <InsufficientNativeReserveBanner />
            <MissingQuotePriceDataBanner />
            <OffHoursTradingBanner />
            <MarketClosedBanner />
          </SwapsBanners>

          <Box
            style={styles.dynamicContent}
            onTouchEnd={
              hasInteractiveDiscoverySurface ? dismissInputAndKeypad : undefined
            }
          >
            {contentMode === 'loading' ? (
              <Box style={styles.loadingContainer}>
                <QuoteDetailsCardSkeleton />
              </Box>
            ) : null}
            {contentMode === 'quote' ? (
              <Box style={styles.quoteContainer}>
                <QuoteDetailsCard
                  location={location}
                  hasInsufficientBalance={hasInsufficientBalance}
                  networkFeeAsset={networkFeeAsset}
                  isNetworkFeeLoading={isFirstQuoteFrame}
                />
              </Box>
            ) : null}
            {shouldShowDiscoveryFeed && shouldShowRobinhoodBanner ? (
              <RobinhoodBanner
                onDismiss={dismissRobinhoodBanner}
                onPress={handleRobinhoodBannerPress}
              />
            ) : null}
            {shouldShowDiscoveryFeed ? (
              <SwapDiscoveryFeed
                mode={discoveryFeedVariant.mode}
                isNearBottom={isNearBottom}
              />
            ) : null}
          </Box>
        </ScrollView>

        <BridgeMarketViewFooter
          location={location}
          transactionActiveAbTests={transactionActiveAbTests}
          rebatePercent={rebatePercent}
          onGetNewQuote={handleGetNewQuote}
          isFirstQuoteFrame={isFirstQuoteFrame}
        />
      </Box>

      <SwapsKeypad
        ref={keypadRef}
        value={sourceAmountInput.keypadValue}
        onChange={sourceAmountInput.handleKeypadChange}
        currency={sourceAmountInput.keypadCurrency}
        decimals={sourceAmountInput.keypadDecimals}
      >
        {sourceAmount && sourceAmount !== '0' ? (
          <>
            {hasCurrentQuote && rebatePercent ? (
              // -mt-3 offsets the sheet's hidden drag-handle area so the top inset matches the sides.
              <RebateBanner
                rebatePercent={rebatePercent}
                testID={SWAPS_REBATE_BANNER_TEST_ID}
                className="-mt-3"
              />
            ) : null}
            {isFirstQuoteFrame ? (
              <SwapsMarketOrderConfirmButtonPlaceholder
                testID={BridgeViewSelectorsIDs.CONFIRM_BUTTON_KEYPAD}
              />
            ) : (
              <SwapsMarketOrderConfirmButton
                location={location}
                transactionActiveAbTests={transactionActiveAbTests}
                testID={BridgeViewSelectorsIDs.CONFIRM_BUTTON_KEYPAD}
                onGetNewQuote={handleGetNewQuote}
              />
            )}
          </>
        ) : (
          <GaslessQuickPickOptions
            token={sourceToken}
            tokenBalance={latestSourceBalance?.displayBalance}
            onMaxPress={handleSourceMaxPress}
            isQuoteSponsored={isQuoteSponsored}
            onAmountSelect={handleSourcePresetAmountSelect}
          />
        )}
      </SwapsKeypad>
    </ScreenView>
  );
};

export default BridgeMarketViewContent;
