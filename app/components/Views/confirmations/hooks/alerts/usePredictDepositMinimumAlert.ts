import { useMemo } from 'react';
import { strings } from '../../../../../../locales/i18n';
import { useFormatters } from '../../../../hooks/useFormatters';
import { RowAlertKey } from '../../components/UI/info-row/alert-row/constants';
import { AlertKeys } from '../../constants/alerts';
import { useConfirmationContext } from '../../context/confirmation-context';
import { Alert, NO_ALERTS, Severity } from '../../types/alerts';

export function usePredictDepositMinimumAlert(
  minimum: number | undefined,
  pendingAmount?: string,
): Alert[] {
  const { pendingFiatAmount } = useConfirmationContext();
  const { formatCurrency } = useFormatters();
  const amount = Number(pendingAmount ?? pendingFiatAmount);
  const isBelowMinimum =
    minimum !== undefined && amount > 0 && amount < minimum;

  return useMemo(() => {
    if (!isBelowMinimum) {
      return NO_ALERTS;
    }
    return [
      {
        key: AlertKeys.PredictDepositMinimum,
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
  }, [isBelowMinimum, minimum, formatCurrency]);
}
