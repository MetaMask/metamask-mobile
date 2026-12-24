import React, { useMemo, useEffect, useRef } from 'react';
import {
  Button,
  ButtonBaseSize,
  ButtonVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../locales/i18n';
import { BridgeViewSelectorsIDs } from '../../Views/BridgeView/BridgeView.testIds';
import { useSelector, useStore } from 'react-redux';
import {
  selectIsSolanaSourced,
  selectIsSubmittingTx,
  selectIsSlippageUserOverride,
  selectSlippage,
  selectSourceAmount,
  selectSourceToken,
  selectDestToken,
  selectIsStockMarketClosed,
} from '../../../../../core/redux/slices/bridge';
import type { RootState } from '../../../../../reducers';
import { isNegativeSecurityType } from '../../utils/tokenSecurityUtils';
import useIsInsufficientBalance from '../../hooks/useInsufficientBalance';
import { useHasSufficientGas } from '../../hooks/useHasSufficientGas';
import { useBridgeQuoteDataContext } from '../../hooks/useBridgeQuoteData/BridgeQuoteDataContext';
import { selectSourceWalletAddress } from '../../../../../selectors/bridge';
import { selectSelectedInternalAccountFormattedAddress } from '../../../../../selectors/accountsController';
import { isHardwareAccount } from '../../../../../util/address';
import { calcTokenValue } from '../../../../../util/transactions';
import { useBridgeConfirm } from '../../hooks/useBridgeConfirm';
import { MetaMetricsSwapsEventSource } from '@metamask/bridge-controller';
import Routes from '../../../../../constants/navigation/Routes';
import { PriceImpactModalType } from '../PriceImpactModal/constants';
import { useNavigation } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import { hasMissingPriceData } from '../../utils/hasMissingPriceData';
import type { TokenWarningModalParams } from '../TokenWarningModal';
import { TokenWarningModalMode } from '../TokenWarningModal/constants';
import type { TransactionActiveAbTestEntry } from '../../../../../util/transactions/transaction-active-ab-test-attribution-registry';
import { useInsufficientNativeReserveError } from '../../hooks/useInsufficientNativeReserveError';
import { useIsNetworkFeeUnavailable } from '../../hooks/useIsNetworkFeeUnavailable';
import { useStockMarketHours } from '../../hooks/useStockMarketHours';
import { useBridgeSession } from '../../hooks/useBridgeSession';

interface Props {
  /** Optional testID override (e.g. when rendered inside keypad to avoid duplicate IDs in E2E) */
  testID?: string;
  location: MetaMetricsSwapsEventSource;
  transactionActiveAbTests?: TransactionActiveAbTestEntry[];
  /**
   * Requests a fresh quote once the current one has expired. Must be owned by a
   * component that outlives this button: resetting the quotes can unmount it
   * before the new request is sent.
   */
  onGetNewQuote: () => void;
}

const ConfirmButton = ({
  testID,
  location,
  transactionActiveAbTests,
  onGetNewQuote,
}: Props) => {
  const navigation = useNavigation<AppNavigationProp>();
  const store = useStore<RootState>();

  const destToken = useSelector(selectDestToken);
  const sourceAmount = useSelector(selectSourceAmount);
  const sourceToken = useSelector(selectSourceToken);
  const slippage = useSelector(selectSlippage);
  const isSlippageUserOverride = useSelector(selectIsSlippageUserOverride);
  const isSubmittingTx = useSelector(selectIsSubmittingTx);
  const walletAddress = useSelector(selectSourceWalletAddress);
  const selectedAddress = useSelector(
    selectSelectedInternalAccountFormattedAddress,
  );
  const isHardwareAddress = selectedAddress
    ? !!isHardwareAccount(selectedAddress)
    : false;
  const isSolanaSourced = useSelector(selectIsSolanaSourced);
  // Shared one-minute clock. Parent re-renders are not enough: after quotes
  // settle the store stops updating, and a memoized button would keep the
  // last "Market is closed" label until the user changes tokens.
  const { isStockMarketClosed } = useStockMarketHours();

  const { latestSourceBalance } = useBridgeSession();

  const hasInsufficientBalance = useIsInsufficientBalance({
    amount: sourceAmount,
    token: sourceToken,
    latestAtomicBalance: latestSourceBalance?.atomicBalance,
  });

  const {
    activeQuote,
    isLoading,
    needsNewQuote,
    blockaidError,
    quoteFetchError,
    isNoQuotesAvailable,
    isActiveQuoteForCurrentTokenPair,
    shouldShowPriceImpactError,
  } = useBridgeQuoteDataContext();

  const insufficientNativeReserveError = useInsufficientNativeReserveError({
    amount: sourceAmount,
    token: sourceToken,
    latestAtomicBalance: latestSourceBalance?.atomicBalance,
    walletAddress,
    activeQuote,
  });

  const hasInsufficientNativeReserveError = Boolean(
    insufficientNativeReserveError,
  );

  const handleConfirm = useBridgeConfirm({
    activeQuote,
    location,
    transactionActiveAbTests,
  });

  const isNetworkFeeUnavailable = useIsNetworkFeeUnavailable(activeQuote);
  const hasSufficientGas = useHasSufficientGas({ quote: activeQuote });
  const hasInsufficientGas = !isNetworkFeeUnavailable && !hasSufficientGas;

  // Check both the display amount and the atomic amount are non-zero.
  // An amount like 0.000000001 BTC (8 decimals) is non-zero as a number but
  // resolves to 0 satoshis, meaning no quote will be fetched.
  const hasNonZeroSourceAmount = useMemo(() => {
    const nonZeroInputAmount = !!sourceAmount && Number(sourceAmount) !== 0;
    try {
      return (
        nonZeroInputAmount &&
        (sourceToken?.decimals === undefined ||
          calcTokenValue(
            // If user pressed dot as first input character
            // default the value to zero.
            sourceAmount === '.' ? '0' : sourceAmount,
            sourceToken.decimals,
          ).toFixed(0) !== '0')
      );
    } catch {
      // We reach this state when calcTokenValue is unable to calculate the value.
      // This should not happen under normal circumstances, but we implement this
      // guard to defend against unkown conditions.
      return nonZeroInputAmount;
    }
  }, [sourceAmount, sourceToken?.decimals]);

  // Track the sourceAmount that the current quote was settled for.
  // The ref only updates when loading finishes (quote arrived / error)
  // so it stays stale during the debounce window after the user edits.
  const settledAmountRef = useRef(sourceAmount);
  const settledSlippageRef = useRef(slippage);
  const wasLoadingRef = useRef(isLoading);

  const hasError = !!blockaidError || !!quoteFetchError || isNoQuotesAvailable;

  useEffect(() => {
    const loadingJustFinished = wasLoadingRef.current && !isLoading;
    if (loadingJustFinished || hasError || needsNewQuote) {
      settledAmountRef.current = sourceAmount;
      settledSlippageRef.current = slippage;
    }
    wasLoadingRef.current = isLoading;
  }, [isLoading, sourceAmount, slippage, hasError, needsNewQuote]);

  const isSourceAmountChanged = sourceAmount !== settledAmountRef.current;
  const isActiveQuoteSlippageMismatch =
    slippage !== undefined &&
    activeQuote != null &&
    Number(slippage) !== Number(activeQuote.quote.slippage);

  // True when user has entered a valid amount but the quote fetch hasn't
  // started yet (e.g. during the debounce window after typing).
  const isAwaitingQuote =
    hasNonZeroSourceAmount && !activeQuote && !isLoading && !needsNewQuote;

  // True when the sourceAmount changed from what the current quote was
  // fetched for (stale quote during debounce window).
  const isPendingQuoteRefresh = isSourceAmountChanged && hasNonZeroSourceAmount;
  // The ref covers the gap while a refresh has cleared the active quote; once
  // a quote is present, its slippage is the source of truth.
  const isPendingSlippageRefresh =
    Boolean(isSlippageUserOverride) &&
    (isActiveQuoteSlippageMismatch ||
      (!activeQuote && slippage !== settledSlippageRef.current));

  const isSubmitDisabled =
    !hasNonZeroSourceAmount ||
    isAwaitingQuote ||
    (activeQuote && !isActiveQuoteForCurrentTokenPair) ||
    isPendingQuoteRefresh ||
    isPendingSlippageRefresh ||
    (isLoading && !activeQuote) ||
    hasInsufficientBalance ||
    hasInsufficientNativeReserveError ||
    isNetworkFeeUnavailable ||
    isSubmittingTx ||
    // withdraw tx requires delegation, which is not supported for HW accounts
    (isHardwareAddress && sourceToken?.isMoneyToken) ||
    (isHardwareAddress && isSolanaSourced) ||
    hasError ||
    hasInsufficientGas ||
    !walletAddress ||
    isStockMarketClosed;

  const handleContinue = async () => {
    // Re-check at tap time so a stock selected during off-hours cannot be
    // submitted after the window has closed, even if the last poll is stale.
    if (selectIsStockMarketClosed(store.getState(), Date.now())) {
      navigation.navigate(Routes.BRIDGE.MODALS.ROOT, {
        screen: Routes.BRIDGE.MODALS.MARKET_CLOSED_MODAL,
      });
      return;
    }

    const securityData = destToken?.securityData;
    if (isNegativeSecurityType(securityData?.type)) {
      const params: TokenWarningModalParams = {
        warningType: securityData.type,
        features: securityData.metadata?.features ?? [],
        mode: TokenWarningModalMode.Execution,
        location,
        transactionActiveAbTests,
      };
      navigation.navigate(Routes.BRIDGE.MODALS.ROOT, {
        screen: Routes.BRIDGE.MODALS.TOKEN_WARNING_MODAL,
        params,
      });
      return;
    }

    if (hasMissingPriceData(activeQuote)) {
      navigation.navigate(Routes.BRIDGE.MODALS.ROOT, {
        screen: Routes.BRIDGE.MODALS.MISSING_PRICE_MODAL,
        params: {
          location,
          transactionActiveAbTests,
        },
      });
      return;
    }

    if (shouldShowPriceImpactError) {
      navigation.navigate(Routes.BRIDGE.MODALS.ROOT, {
        screen: Routes.BRIDGE.MODALS.PRICE_IMPACT_MODAL,
        params: {
          type: PriceImpactModalType.Execution,
          location,
          transactionActiveAbTests,
        },
      });
      return;
    }

    await handleConfirm();
  };

  const buttonIsInLoadingState =
    !isStockMarketClosed &&
    !needsNewQuote &&
    !hasError &&
    (isLoading ||
      isSubmittingTx ||
      isAwaitingQuote ||
      isPendingQuoteRefresh ||
      isPendingSlippageRefresh) &&
    isSubmitDisabled;

  const label = useMemo(() => {
    if (isStockMarketClosed) {
      return strings('bridge.market_closed.title');
    }

    if (needsNewQuote) {
      return strings('quote_expired_modal.get_new_quote');
    }

    if (!activeQuote || isLoading || !sourceAmount || sourceAmount === '0') {
      return strings('bridge.confirm_swap');
    }

    if (
      hasInsufficientBalance ||
      hasInsufficientNativeReserveError ||
      isNetworkFeeUnavailable
    )
      return strings('bridge.insufficient_funds');
    if (hasInsufficientGas) return strings('bridge.insufficient_gas');
    if (isSubmittingTx) return strings('bridge.submitting_transaction');

    return strings('bridge.confirm_swap');
  }, [
    activeQuote,
    isLoading,
    sourceAmount,
    hasInsufficientBalance,
    hasInsufficientNativeReserveError,
    isNetworkFeeUnavailable,
    hasInsufficientGas,
    isSubmittingTx,
    needsNewQuote,
    isStockMarketClosed,
  ]);

  return (
    <Button
      variant={ButtonVariant.Primary}
      size={ButtonBaseSize.Lg}
      isLoading={buttonIsInLoadingState}
      onPress={needsNewQuote ? onGetNewQuote : handleContinue}
      isFullWidth
      testID={testID ?? BridgeViewSelectorsIDs.CONFIRM_BUTTON}
      isDisabled={
        isStockMarketClosed || (needsNewQuote ? false : isSubmitDisabled)
      }
    >
      {label}
    </Button>
  );
};

/** While `isDeferred`, a disabled loading button that runs none of the checks. */
export const SwapsMarketOrderConfirmButton = ({
  isDeferred,
  ...props
}: Props & { isDeferred?: boolean }) =>
  isDeferred ? (
    <Button
      variant={ButtonVariant.Primary}
      size={ButtonBaseSize.Lg}
      isLoading
      isFullWidth
      testID={props.testID ?? BridgeViewSelectorsIDs.CONFIRM_BUTTON}
      isDisabled
    >
      {strings('bridge.confirm_swap')}
    </Button>
  ) : (
    <ConfirmButton {...props} />
  );
