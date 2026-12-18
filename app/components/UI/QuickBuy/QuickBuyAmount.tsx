import React, { useCallback } from 'react';
import { useSelector } from 'react-redux';
import QuickBuyAmountSection from './components/QuickBuyAmountSection';
import { useQuickBuyContext } from './useQuickBuyContext';
import { selectQuickBuyPostTradeShareHintEnabled } from '../../../selectors/featureFlagController/quickBuyPostTradeShareHint';
import { useQuoteTokensQuery } from '../../Views/SocialLeaderboard/PostTradeShareBottomSheet/useQuoteTokensQuery';
import { isUnsupportedPostTradeAsset } from '../../Views/SocialLeaderboard/PostTradeShareBottomSheet/quoteTokens';

/**
 * Amount section primitive — primary amount, balance, hidden input.
 */
const QuickBuyAmount: React.FC = () => {
  const {
    amountDisplayMode,
    fiatAmountLabel,
    fiatAmount,
    currentCurrency,
    target,
    tradeMode,
    hasSourcePrice,
    sourceAmountTokens,
    sourceTokenAmount,
    sourceToken,
    estimatedReceiveAmount,
    hasInsufficientBalance,
    sourceBalanceDisplay,
    sourceBalanceFiat,
    destToken,
    isBlockingQuoteLoad,
    hiddenInputRef,
    handleAmountAreaPress,
    handleAmountChange,
    setIsKeypadOpen,
    isKeypadOpen,
    hasNoPayWithFunds,
    isBelowPostTradeShareMinimum,
    buttonError,
  } = useQuickBuyContext();
  const isPostTradeShareHintEnabled = useSelector(
    selectQuickBuyPostTradeShareHintEnabled,
  );
  // Hidden until the quote-token list loads so tokens that are never posted
  // (e.g. natives) don't flash the hint.
  const { data: quoteTokens } = useQuoteTokensQuery(
    isPostTradeShareHintEnabled,
  );
  const isUnpricedSource = tradeMode === 'sell' && !hasSourcePrice;
  // Unpriced sells have no USD value, so they are never posted.
  const showPostTradeShareHint =
    isPostTradeShareHintEnabled &&
    quoteTokens !== undefined &&
    isBelowPostTradeShareMinimum &&
    !hasNoPayWithFunds &&
    !isUnpricedSource &&
    buttonError !== 'no_quotes' &&
    !isUnsupportedPostTradeAsset(
      target.tokenAddress,
      target.chain,
      quoteTokens,
    );

  // Tapping the headline (re)opens the keypad and aligns the display mode.
  const handleHeadlinePress = useCallback(() => {
    setIsKeypadOpen(true);
    handleAmountAreaPress();
  }, [setIsKeypadOpen, handleAmountAreaPress]);

  // In sell mode (priced), the secondary label should show how much of the
  // source token the user is selling, not how much destination they'll receive.
  // In buy mode (or unpriced sell) keep the existing dest-token display.
  const isSellPriced = tradeMode === 'sell' && hasSourcePrice;
  const cryptoSymbol = isSellPriced
    ? (sourceToken?.symbol ?? target.tokenSymbol)
    : (destToken?.symbol ?? target.tokenSymbol);
  const displayedCryptoAmount = isSellPriced
    ? sourceTokenAmount
    : estimatedReceiveAmount;

  return (
    <QuickBuyAmountSection
      amountDisplayMode={amountDisplayMode}
      fiatAmountLabel={fiatAmountLabel}
      fiatAmount={fiatAmount}
      currency={currentCurrency}
      destSymbol={cryptoSymbol}
      estimatedReceiveAmount={displayedCryptoAmount}
      isQuoteLoading={isBlockingQuoteLoad}
      hasInsufficientBalance={hasInsufficientBalance}
      sourceBalanceDisplay={
        tradeMode === 'sell'
          ? hasSourcePrice
            ? sourceBalanceFiat
            : sourceBalanceDisplay
          : undefined
      }
      isUnpricedSource={isUnpricedSource}
      sourceCryptoAmount={sourceAmountTokens}
      sourceSymbol={sourceToken?.symbol ?? target.tokenSymbol}
      tradeMode={tradeMode}
      showPostTradeShareHint={showPostTradeShareHint}
      // The keypad now stays expanded without funds, so the caret has to be
      // suppressed explicitly — a blinking caret on a dead field would imply
      // typing does something.
      showCursor={isKeypadOpen && !hasNoPayWithFunds}
      hiddenInputRef={hiddenInputRef}
      // Omitting the handler drops the surrounding pressable entirely, so with
      // no funds the headline can neither reopen the keypad nor focus the
      // hidden input — there is no amount to type against (TSA-984).
      onAmountAreaPress={hasNoPayWithFunds ? undefined : handleHeadlinePress}
      onAmountChange={handleAmountChange}
    />
  );
};

export default QuickBuyAmount;
