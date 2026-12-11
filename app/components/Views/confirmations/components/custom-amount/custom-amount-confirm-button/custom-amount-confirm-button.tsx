import React, { useCallback } from 'react';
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
import { useTransactionPayBalance } from '../../../hooks/pay/useTransactionPayBalance';
import { useTransactionPayToken } from '../../../hooks/pay/useTransactionPayToken';
import { useTransactionPaySelectedFiatPaymentMethod } from '../../../hooks/pay/useTransactionPaySelectedFiatPaymentMethod';
import { useIsMoneyAccountPaymentOverride } from '../../../hooks/pay/useIsMoneyAccountPaymentOverride';
import { CONVERT_DEPOSIT_TYPES } from '../../../constants/confirmations';

export function CustomAmountConfirmButton({
  beforeConfirm,
  isDisabled,
  onContinue,
  stage,
}: Readonly<{
  /**
   * Runs on press, before the confirmation submits. Resolve `false` to stop
   * the submit. Without it, the press submits at once.
   */
  beforeConfirm?: () => Promise<boolean>;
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
  const { isLoading: isPayBalanceLoading = false } = useTransactionPayBalance();
  // Keep confirm disabled, without an alert, until the Predict withdraw gas
  // fee token check settles, so the insufficient balance alert doesn't flash.
  const {
    isPending: isPredictWithdrawGasFeeTokenPending,
    recheck: recheckPredictWithdrawGasFeeToken,
  } = usePredictWithdrawGasFeeToken();

  const handleConfirm = useCallback(async () => {
    // Without `beforeConfirm` nothing is awaited before the submitting flag is
    // set. With it, the flag waits for the check, so a dismissal during the
    // check still rejects the transaction.
    if (beforeConfirm && !(await beforeConfirm())) {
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
    beforeConfirm,
    onConfirm,
    onContinue,
    recheckPredictWithdrawGasFeeToken,
    setIsConfirmationSubmitting,
  ]);

  const disabled =
    isDisabled ||
    stage !== CustomAmountStage.ShowTotals ||
    hasBlockingAlerts ||
    isPayLoading ||
    isPayBalanceLoading ||
    isPredictWithdrawGasFeeTokenPending ||
    isHeadlessBuyInProgress;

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
