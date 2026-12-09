import { useMemo } from 'react';
import { strings } from '../../../../../../locales/i18n';
import type { PredictDepositConfirmation } from '../../../../UI/PredictNext';
import { useFormatters } from '../../../../hooks/useFormatters';
import { RowAlertKey } from '../../components/UI/info-row/alert-row/constants';
import { AlertKeys } from '../../constants/alerts';
import { useConfirmationContext } from '../../context/confirmation-context';
import { Alert, NO_ALERTS, Severity } from '../../types/alerts';
import type { CustomAmountFlowAlerts } from '../transactions/useTransactionCustomAmountAlerts';

/**
 * The blocking alerts of the PredictNext deposit screen, which
 * `PredictNextDepositInfo` passes to `CustomAmountInfo` as `flowAlerts`.
 *
 * - The Funding Wallet's signing requires MFA. MetaMask Pay quotes these
 * accounts only non-atomic, and the exact output a deposit needs has no
 * non-atomic quote. Only an account switch fixes it, so it comes first on
 * the keypad and on the review.
 * - The keypad amount is above 0 and below the minimum. It reuses the fiat
 * buy amount limit key and copy, as the other amount limits do.
 * - Two minutes or less remain on the Funding Plan. The review shows it, and
 * the keypad does not: Continue from the keypad gets a new plan.
 *
 * @param deposit - The deposit, from `usePredictDepositConfirmation`.
 * @returns The alerts for the keypad and for the review.
 */
export function usePredictDepositAlerts(
  deposit: PredictDepositConfirmation,
): CustomAmountFlowAlerts {
  const { pendingFiatAmount } = useConfirmationContext();
  const { formatCurrency } = useFormatters();

  const isAccountUnsupported =
    deposit.isPredictDeposit && !deposit.isAccountSupported;
  const minimum = deposit.isPredictDeposit
    ? deposit.minimumAmountUsd
    : undefined;
  const isPlanExpiring =
    deposit.isPredictDeposit && deposit.submit === 'expiring';
  const amount = Number(pendingFiatAmount ?? '0');
  const belowMinimum =
    minimum !== undefined &&
    Number.isFinite(amount) &&
    amount > 0 &&
    amount < minimum
      ? minimum
      : undefined;

  return useMemo(() => {
    const accountAlerts: Alert[] = isAccountUnsupported
      ? [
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
        ]
      : NO_ALERTS;

    const minimumAlerts: Alert[] =
      belowMinimum === undefined
        ? NO_ALERTS
        : [
            {
              key: AlertKeys.FiatBuyAmountLimit,
              field: RowAlertKey.Amount,
              title: strings('alert_system.fiat_buy_amount_limit.title'),
              message: strings('fiat_on_ramp.min_deposit_limit', {
                amount: formatCurrency(belowMinimum, 'USD', {
                  currencyDisplay: 'narrowSymbol',
                }),
              }),
              severity: Severity.Danger,
              isBlocking: true,
            },
          ];

    const planAlerts: Alert[] = isPlanExpiring
      ? [
          {
            key: AlertKeys.PredictDepositPlanExpiring,
            field: RowAlertKey.Amount,
            message: strings(
              'alert_system.predict_deposit_plan_expiring.message',
            ),
            severity: Severity.Danger,
            isBlocking: true,
          },
        ]
      : NO_ALERTS;

    return {
      keypad: [...accountAlerts, ...minimumAlerts],
      review: [...accountAlerts, ...planAlerts],
    };
  }, [belowMinimum, formatCurrency, isAccountUnsupported, isPlanExpiring]);
}
