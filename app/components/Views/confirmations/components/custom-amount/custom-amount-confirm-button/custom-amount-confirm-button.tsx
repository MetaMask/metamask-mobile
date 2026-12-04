import React, { useCallback, useEffect, useRef, useState } from 'react';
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
import { useIsTransactionPayLoading } from '../../../hooks/pay/useTransactionPayData';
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
  // One PredictNext deposit press at a time. Its checks before submit await,
  // so a second tap would otherwise run them and confirm again. The ref stops
  // a tap in the same frame, before the disabled state renders.
  const isConfirmingRef = useRef(false);
  const [isConfirming, setIsConfirming] = useState(false);
  const isMountedRef = useRef(false);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const confirm = useCallback(async () => {
    // The submitting flag stops a back swipe from rejecting, so a dismiss
    // during the deposit check must still reject. The dismiss unmounts the
    // button: never confirm then.
    if (!(await checkPredictDepositSubmit()) || !isMountedRef.current) {
      return;
    }

    setIsConfirmationSubmitting(true);

    // The cached check can be stale by now. Check again so a withdraw pUSD
    // can no longer pay shows the alert instead of failing after signing.
    if (!(await recheckPredictWithdrawGasFeeToken())) {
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
    checkPredictDepositSubmit,
    onConfirm,
    onContinue,
    recheckPredictWithdrawGasFeeToken,
    setIsConfirmationSubmitting,
  ]);

  const confirmOnce = useCallback(async () => {
    if (isConfirmingRef.current) {
      return;
    }
    isConfirmingRef.current = true;
    setIsConfirming(true);

    try {
      await confirm();
    } finally {
      isConfirmingRef.current = false;
      if (isMountedRef.current) {
        setIsConfirming(false);
      }
    }
  }, [confirm]);

  const handleConfirm = isPredictNextDeposit ? confirmOnce : confirm;

  const disabled =
    isDisabled ||
    stage !== CustomAmountStage.ShowTotals ||
    hasBlockingAlerts ||
    isPayLoading ||
    isPredictWithdrawGasFeeTokenPending ||
    isHeadlessBuyInProgress ||
    (isPredictNextDeposit && isConfirming);

  const buttonLabel = useButtonLabel();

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

function useButtonLabel() {
  const transaction = useTransactionMetadataRequest();
  const { payWithOption } = useParams<ConfirmationParams>({});
  const { payToken } = useTransactionPayToken();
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
    payToken?.symbol
  ) {
    return strings('confirm.deposit_edit_amount_convert_token', {
      symbol: payToken.symbol,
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
