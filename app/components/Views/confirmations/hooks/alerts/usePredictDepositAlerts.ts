import { useMemo } from 'react';
import {
  TransactionType,
  hasTransactionType,
} from '@metamask/transaction-controller';
import { strings } from '../../../../../../locales/i18n';
import { usePredictDepositConfirmation } from '../../../../UI/PredictNext';
import { useFormatters } from '../../../../hooks/useFormatters';
import { RowAlertKey } from '../../components/UI/info-row/alert-row/constants';
import { AlertKeys } from '../../constants/alerts';
import { useConfirmationContext } from '../../context/confirmation-context';
import { Alert, NO_ALERTS, Severity } from '../../types/alerts';
import { useTransactionMetadataRequest } from '../transactions/useTransactionMetadataRequest';

/**
 * Blocks Continue on the PredictNext deposit below its minimum, before the
 * deposit is signed. Reuses the fiat buy amount limit key and copy, as the
 * Lighter deposit minimum does, so it shows on the keypad like the other
 * amount limits.
 *
 * @param options - Optional overrides.
 * @param options.pendingAmount - USD amount currently on the keypad.
 * @returns A blocking alert while the amount is above 0 and below the minimum.
 */
export function usePredictDepositMinimumAlert({
  pendingAmount,
}: {
  pendingAmount?: string;
} = {}): Alert[] {
  const transactionMeta = useTransactionMetadataRequest();
  const isKalshiDeposit = hasTransactionType(transactionMeta, [
    TransactionType.predictKalshiDeposit,
  ]);
  const deposit = usePredictDepositConfirmation(transactionMeta);
  const { pendingFiatAmount } = useConfirmationContext();
  const { formatCurrency } = useFormatters();

  const minimum =
    isKalshiDeposit && deposit.isPredictDeposit
      ? deposit.minimumAmountUsd
      : undefined;
  const amount = Number(pendingAmount ?? pendingFiatAmount ?? '0');
  const isBelowMinimum =
    minimum !== undefined &&
    Number.isFinite(amount) &&
    amount > 0 &&
    amount < minimum;

  return useMemo(() => {
    if (minimum === undefined || !isBelowMinimum) {
      return NO_ALERTS;
    }

    return [
      {
        key: AlertKeys.FiatBuyAmountLimit,
        field: RowAlertKey.Amount,
        title: strings('alert_system.fiat_buy_amount_limit.title'),
        message: strings('fiat_on_ramp.min_deposit_limit', {
          amount: formatCurrency(minimum, 'USD', {
            currencyDisplay: 'narrowSymbol',
          }),
        }),
        severity: Severity.Danger,
        isBlocking: true,
      },
    ];
  }, [formatCurrency, isBelowMinimum, minimum]);
}

/**
 * Blocks Continue on the PredictNext deposit when the Funding Wallet's
 * signing requires MFA. MetaMask Pay quotes these accounts only non-atomic,
 * and the exact output a Kalshi deposit needs has no non-atomic quote. The
 * user can only fix it by switching accounts.
 *
 * @returns A blocking alert while the Funding Wallet is not supported.
 */
export function usePredictDepositAccountAlert(): Alert[] {
  const transactionMeta = useTransactionMetadataRequest();
  const isKalshiDeposit = hasTransactionType(transactionMeta, [
    TransactionType.predictKalshiDeposit,
  ]);
  const deposit = usePredictDepositConfirmation(transactionMeta);
  const isUnsupported =
    isKalshiDeposit && deposit.isPredictDeposit && !deposit.isAccountSupported;

  return useMemo(() => {
    if (!isUnsupported) {
      return NO_ALERTS;
    }

    return [
      {
        key: AlertKeys.PredictDepositAccountUnsupported,
        title: strings(
          'alert_system.predict_deposit_account_unsupported.title',
        ),
        message: strings(
          'alert_system.predict_deposit_account_unsupported.message',
        ),
        severity: Severity.Danger,
        isBlocking: true,
      },
    ];
  }, [isUnsupported]);
}

/**
 * Blocks Add funds on the PredictNext deposit when two minutes or less remain
 * on its Funding Plan: the transfer might land after the venue stops
 * watching the address. Continue again gets a new plan.
 *
 * @returns A blocking alert while the Funding Plan is about to expire.
 */
export function usePredictDepositPlanExpiringAlert(): Alert[] {
  const transactionMeta = useTransactionMetadataRequest();
  const isKalshiDeposit = hasTransactionType(transactionMeta, [
    TransactionType.predictKalshiDeposit,
  ]);
  const deposit = usePredictDepositConfirmation(transactionMeta);
  const isExpiring =
    isKalshiDeposit &&
    deposit.isPredictDeposit &&
    deposit.submit === 'expiring';

  return useMemo(() => {
    if (!isExpiring) {
      return NO_ALERTS;
    }

    return [
      {
        key: AlertKeys.PredictDepositPlanExpiring,
        field: RowAlertKey.Amount,
        message: strings('alert_system.predict_deposit_plan_expiring.message'),
        severity: Severity.Danger,
        isBlocking: true,
      },
    ];
  }, [isExpiring]);
}
