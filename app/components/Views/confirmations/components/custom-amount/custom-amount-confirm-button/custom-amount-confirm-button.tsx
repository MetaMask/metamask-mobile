import React, { useCallback, useLayoutEffect, useRef } from 'react';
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
  useTransactionPayQuotesLastUpdated,
} from '../../../hooks/pay/useTransactionPayData';
import { usePredictWithdrawGasFeeToken } from '../../../hooks/gas/usePredictWithdrawGasFeeToken';
import { useTransactionPayToken } from '../../../hooks/pay/useTransactionPayToken';
import { useTransactionPaySelectedFiatPaymentMethod } from '../../../hooks/pay/useTransactionPaySelectedFiatPaymentMethod';
import { useIsMoneyAccountPaymentOverride } from '../../../hooks/pay/useIsMoneyAccountPaymentOverride';
import { CONVERT_DEPOSIT_TYPES } from '../../../constants/confirmations';

/** What the user reviewed when they pressed confirm. */
interface ReviewedSubmitState {
  isSubmitBlocked: boolean;
  payTokenId: string | undefined;
  quotesLastUpdated: number | undefined;
}

const isSameReviewedState = (
  a: ReviewedSubmitState,
  b: ReviewedSubmitState,
): boolean =>
  a.isSubmitBlocked === b.isSubmitBlocked &&
  a.payTokenId === b.payTokenId &&
  a.quotesLastUpdated === b.quotesLastUpdated;

export function CustomAmountConfirmButton({
  beforeConfirm,
  isDisabled,
  onContinue,
  stage,
}: Readonly<{
  /**
   * Runs on press, before the confirmation submits. Resolve `false` to stop
   * the submit. The submit also stops when the button became blocked, the pay
   * token changed or a new quote arrived while it ran.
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
  // Keep confirm disabled, without an alert, until the Predict withdraw gas
  // fee token check settles, so the insufficient balance alert doesn't flash.
  const {
    isPending: isPredictWithdrawGasFeeTokenPending,
    recheck: recheckPredictWithdrawGasFeeToken,
  } = usePredictWithdrawGasFeeToken();
  const { payToken } = useTransactionPayToken();
  const quotesLastUpdated = useTransactionPayQuotesLastUpdated();

  const disabled =
    isDisabled ||
    stage !== CustomAmountStage.ShowTotals ||
    hasBlockingAlerts ||
    isPayLoading ||
    isPredictWithdrawGasFeeTokenPending ||
    isHeadlessBuyInProgress;

  const reviewedStateRef = useRef<ReviewedSubmitState>({
    isSubmitBlocked: disabled,
    payTokenId: payToken?.assetId,
    quotesLastUpdated,
  });
  useLayoutEffect(() => {
    reviewedStateRef.current = {
      isSubmitBlocked: disabled,
      payTokenId: payToken?.assetId,
      quotesLastUpdated,
    };
  }, [disabled, payToken?.assetId, quotesLastUpdated]);

  const confirm = useCallback(async () => {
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
    onConfirm,
    onContinue,
    recheckPredictWithdrawGasFeeToken,
    setIsConfirmationSubmitting,
  ]);

  const handleConfirm = useCallback(async () => {
    if (!beforeConfirm) {
      await confirm();
      return;
    }

    // Do not set the submitting flag before the check: it stops a dismissal
    // from rejecting the transaction while the check runs.
    const reviewedState = reviewedStateRef.current;
    if (reviewedState.isSubmitBlocked) {
      return;
    }
    if (
      !(await beforeConfirm()) ||
      !isSameReviewedState(reviewedState, reviewedStateRef.current)
    ) {
      return;
    }

    await confirm();
  }, [beforeConfirm, confirm]);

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
