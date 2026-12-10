import { useMemo } from 'react';
import { Alert } from '../../types/alerts';
import { useInsufficientPayTokenBalanceAlert } from './useInsufficientPayTokenBalanceAlert';
import { useFiatBuyLimitAlert } from './useFiatBuyLimitAlert';
import { useTransactionDepositLimitAlert } from './useTransactionDepositLimitAlert';
import { useAccountNoFundsAlert } from './useAccountNoFundsAlert';
import { useLighterDepositMinimumAlert } from './useLighterDepositMinimumAlert';
import { useLighterWithdrawMinimumAlert } from './useLighterWithdrawMinimumAlert';
import { usePredictDepositConfirmation } from '../../../../UI/PredictNext';
import { useTransactionMetadataRequest } from '../transactions/useTransactionMetadataRequest';
import { usePredictDepositMinimumAlert } from './usePredictDepositMinimumAlert';

export function usePendingAmountAlerts({
  pendingFiatAmount,
}: {
  pendingFiatAmount?: string;
}): Alert[] {
  const insufficientTokenFundsAlert = useInsufficientPayTokenBalanceAlert({
    pendingAmountUsd: pendingFiatAmount ?? '0',
  });

  const fiatBuyLimitAlert = useFiatBuyLimitAlert({
    pendingAmount: pendingFiatAmount,
  });

  const depositLimitAlert = useTransactionDepositLimitAlert({
    pendingAmount: pendingFiatAmount,
  });

  const lighterDepositMinimumAlert = useLighterDepositMinimumAlert({
    pendingAmount: pendingFiatAmount,
  });

  const lighterWithdrawMinimumAlert = useLighterWithdrawMinimumAlert({
    pendingAmount: pendingFiatAmount,
  });

  const accountNoFundsAlert = useAccountNoFundsAlert();
  const transactionMeta = useTransactionMetadataRequest();
  const deposit = usePredictDepositConfirmation(transactionMeta);
  const predictMinimumAlert = usePredictDepositMinimumAlert(
    deposit,
    pendingFiatAmount,
  );

  return useMemo(
    () => [
      ...insufficientTokenFundsAlert,
      ...fiatBuyLimitAlert,
      ...depositLimitAlert,
      ...lighterDepositMinimumAlert,
      ...predictMinimumAlert,
      ...lighterWithdrawMinimumAlert,
      ...accountNoFundsAlert,
    ],
    [
      insufficientTokenFundsAlert,
      fiatBuyLimitAlert,
      depositLimitAlert,
      lighterDepositMinimumAlert,
      predictMinimumAlert,
      lighterWithdrawMinimumAlert,
      accountNoFundsAlert,
    ],
  );
}
