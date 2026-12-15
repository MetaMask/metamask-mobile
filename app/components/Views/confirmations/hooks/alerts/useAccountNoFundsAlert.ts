import { useMemo } from 'react';
import { hasTransactionType } from '@metamask/transaction-controller';
import { AlertKeys } from '../../constants/alerts';
import { Alert, NO_ALERTS, Severity } from '../../types/alerts';
import { strings } from '../../../../../../locales/i18n';
import { useTransactionMetadataRequest } from '../transactions/useTransactionMetadataRequest';
import { useTransactionPayAvailableTokens } from '../pay/useTransactionPayAvailableTokens';
import { useIsFiatPaymentAvailable } from '../pay/useIsFiatPaymentAvailable';
import { useIsTransactionPayLoading } from '../pay/useTransactionPayData';
import { useTransactionPayAccountLoading } from '../pay/useTransactionPayAccountLoading';
import { MONEY_ACCOUNT_DEPOSIT_TYPES } from '../../constants/confirmations';

export function useAccountNoFundsAlert(): Alert[] {
  const transactionMeta = useTransactionMetadataRequest();
  const { hasTokens } = useTransactionPayAvailableTokens();
  const isFiatAvailable = useIsFiatPaymentAvailable();
  const isLoading = useIsTransactionPayLoading();
  const isPayAccountLoading = useTransactionPayAccountLoading();

  const isMoneyAccountDeposit = hasTransactionType(
    transactionMeta,
    MONEY_ACCOUNT_DEPOSIT_TYPES,
  );

  return useMemo(() => {
    if (
      !isMoneyAccountDeposit ||
      hasTokens ||
      isFiatAvailable ||
      isLoading ||
      isPayAccountLoading
    ) {
      return NO_ALERTS;
    }

    return [
      {
        key: AlertKeys.AccountNoFunds,
        title: strings('alert_system.account_no_funds.title'),
        message: strings('alert_system.account_no_funds.message'),
        severity: Severity.Danger,
        isBlocking: true,
      },
    ];
  }, [
    isMoneyAccountDeposit,
    hasTokens,
    isFiatAvailable,
    isLoading,
    isPayAccountLoading,
  ]);
}
