import React, { useCallback, useLayoutEffect, useRef, useState } from 'react';
import {
  TransactionType,
  hasTransactionType,
} from '@metamask/transaction-controller';
import {
  Button,
  ButtonSize,
  ButtonVariant,
} from '@metamask/design-system-react-native';
import { useStyles } from '../../../../../hooks/useStyles';
import styleSheet from '../../info/custom-amount-info/custom-amount-info.styles';
import { strings } from '../../../../../../../locales/i18n';
import { useParams } from '../../../../../../util/navigation/navUtils';
import {
  ConfirmationParams,
  PayWithOption,
} from '../../confirm/confirm-component';
import { useTransactionMetadataRequest } from '../../../hooks/transactions/useTransactionMetadataRequest';
import { useAlerts } from '../../../context/alert-system-context';
import { useConfirmActions } from '../../../hooks/useConfirmActions';
import { useConfirmationContext } from '../../../context/confirmation-context';
import { ConfirmationFooterSelectorIDs } from '../../../ConfirmationView.testIds';
import { CustomAmountStage } from '../../../hooks/custom-amount/useCustomAmountStage';
import {
  useIsTransactionPayLoading,
  useTransactionPayQuoteError,
  useTransactionPayQuotesLastUpdated,
  useTransactionPayQuotesRaw,
} from '../../../hooks/pay/useTransactionPayData';
import { usePredictWithdrawGasFeeToken } from '../../../hooks/gas/usePredictWithdrawGasFeeToken';
import { usePredictDepositSubmitCheck } from '../../../hooks/pay/usePredictDepositSubmitCheck';
import { useTransactionPayToken } from '../../../hooks/pay/useTransactionPayToken';
import { useTransactionPaySelectedFiatPaymentMethod } from '../../../hooks/pay/useTransactionPaySelectedFiatPaymentMethod';
import { useIsMoneyAccountPaymentOverride } from '../../../hooks/pay/useIsMoneyAccountPaymentOverride';
import { CONVERT_DEPOSIT_TYPES } from '../../../constants/confirmations';

export function CustomAmountConfirmButton({
  isDisabled,
  onContinue,
  stage,
}: Readonly<{
  isDisabled: boolean;
  onContinue?: () => void;
  stage: CustomAmountStage;
}>) {
  const { styles } = useStyles(styleSheet, {});
  const { hasBlockingAlerts } = useAlerts();
  const { isHeadlessBuyInProgress, setIsConfirmationSubmitting } =
    useConfirmationContext();
  const { onConfirm } = useConfirmActions();
  const isPayLoading = useIsTransactionPayLoading();
  // Keep confirm disabled, without an alert, until the Predict withdraw gas
  // fee token check settles, so the insufficient balance alert doesn't flash.
  const {
    isPending: isPredictWithdrawGasFeeTokenPending,
    recheck: recheckPredictWithdrawGasFeeToken,
  } = usePredictWithdrawGasFeeToken();
  const { check: checkPredictDepositSubmit } = usePredictDepositSubmitCheck();
  const transactionMeta = useTransactionMetadataRequest();
  const isPredictNextDeposit = hasTransactionType(transactionMeta, [
    TransactionType.predictKalshiDeposit,
  ]);
  const { payToken } = useTransactionPayToken();
  const payTokenId = payToken?.assetId;
  const quotes = useTransactionPayQuotesRaw();
  const quotesLastUpdated = useTransactionPayQuotesLastUpdated();
  const quoteError = useTransactionPayQuoteError();
  const transactionId = transactionMeta?.id;
  const isSubmitBlocked =
    isDisabled ||
    stage !== CustomAmountStage.ShowTotals ||
    hasBlockingAlerts ||
    isPayLoading ||
    isPredictWithdrawGasFeeTokenPending ||
    isHeadlessBuyInProgress;

  // Invalidate the attempt if the reviewed payment changes, even if the
  // button is enabled again by the time Predict finishes checking the deposit.
  const submitStateRef = useRef<{ isBlocked: boolean } | null>(null);
  useLayoutEffect(() => {
    submitStateRef.current = {
      isBlocked: !isPredictNextDeposit || isSubmitBlocked,
    };
    return () => {
      submitStateRef.current = null;
    };
  }, [
    isPredictNextDeposit,
    isSubmitBlocked,
    payTokenId,
    quoteError,
    quotes,
    quotesLastUpdated,
    transactionId,
  ]);

  // One PredictNext deposit press at a time. Its checks before submit await,
  // so a second tap would otherwise run them and confirm again. The ref stops
  // a tap in the same frame, before the disabled state renders.
  const isConfirmingRef = useRef(false);
  const [isConfirming, setIsConfirming] = useState(false);

  const confirm = useCallback(async () => {
    setIsConfirmationSubmitting(true);

    // The cached check can be stale by now. Check again so a withdraw pUSD
    // can no longer pay shows the alert instead of failing after signing.
    if (!isPredictNextDeposit && !(await recheckPredictWithdrawGasFeeToken())) {
      setIsConfirmationSubmitting(false);
      return;
    }

    onContinue?.();

    try {
      await onConfirm();
    } catch (error) {
      setIsConfirmationSubmitting(false);
      throw error;
    }
  }, [
    isPredictNextDeposit,
    onConfirm,
    onContinue,
    recheckPredictWithdrawGasFeeToken,
    setIsConfirmationSubmitting,
  ]);

  const confirmOnce = useCallback(async () => {
    const reviewedState = submitStateRef.current;
    if (!reviewedState || reviewedState.isBlocked || isConfirmingRef.current) {
      return;
    }
    isConfirmingRef.current = true;
    setIsConfirming(true);

    try {
      // Do not set the submitting flag yet: it prevents dismissal from
      // rejecting the transaction. Dismissal clears the reviewed state.
      if (
        (await checkPredictDepositSubmit()) &&
        submitStateRef.current === reviewedState
      ) {
        await confirm();
      }
    } finally {
      isConfirmingRef.current = false;
      if (submitStateRef.current) {
        setIsConfirming(false);
      }
    }
  }, [checkPredictDepositSubmit, confirm]);

  const handleConfirm = isPredictNextDeposit ? confirmOnce : confirm;

  const disabled = isSubmitBlocked || (isPredictNextDeposit && isConfirming);

  const buttonLabel = useButtonLabel(payToken?.symbol);

  return (
    <Button
      style={[disabled && styles.disabledButton]}
      size={ButtonSize.Lg}
      variant={ButtonVariant.Primary}
      isFullWidth
      isDisabled={disabled}
      isLoading={isHeadlessBuyInProgress}
      loadingText={strings('confirm.preparing_order')}
      onPress={handleConfirm}
      testID={ConfirmationFooterSelectorIDs.CONFIRM_BUTTON}
    >
      {buttonLabel}
    </Button>
  );
}

function useButtonLabel(payTokenSymbol: string | undefined) {
  const transaction = useTransactionMetadataRequest();
  const { payWithOption } = useParams<ConfirmationParams>({});
  const selectedFiatPaymentMethod =
    useTransactionPaySelectedFiatPaymentMethod();
  const isMoneyAccountOverride = useIsMoneyAccountPaymentOverride();

  if (hasTransactionType(transaction, [TransactionType.moneyAccountWithdraw])) {
    return strings('confirm.deposit_edit_amount_money_account_move');
  }

  if (
    payWithOption === PayWithOption.MoneyAccount &&
    hasTransactionType(transaction, [
      TransactionType.perpsDeposit,
      TransactionType.perpsLighterDeposit,
      TransactionType.predictDeposit,
    ])
  ) {
    return strings('confirm.deposit_edit_amount_money_account_move');
  }

  if (
    hasTransactionType(transaction, CONVERT_DEPOSIT_TYPES) &&
    !selectedFiatPaymentMethod &&
    !isMoneyAccountOverride &&
    payTokenSymbol
  ) {
    return strings('confirm.deposit_edit_amount_convert_token', {
      symbol: payTokenSymbol,
    });
  }

  if (
    hasTransactionType(transaction, [
      TransactionType.predictWithdraw,
      TransactionType.perpsWithdraw,
      TransactionType.perpsLighterWithdraw,
    ])
  ) {
    return strings('confirm.deposit_edit_amount_predict_withdraw');
  }

  return strings('confirm.deposit_edit_amount_done');
}
