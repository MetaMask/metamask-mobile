import { useMemo } from 'react';
import { strings } from '../../../../../../locales/i18n';
import type { PredictDepositConfirmation } from '../../../../UI/PredictNext';
import { RowAlertKey } from '../../components/UI/info-row/alert-row/constants';
import { AlertKeys } from '../../constants/alerts';
import { Alert, NO_ALERTS, Severity } from '../../types/alerts';

export function usePredictDepositPlanAlert(
  deposit: PredictDepositConfirmation,
): Alert[] {
  const expiring = deposit.isPredictDeposit && deposit.submit === 'expiring';
  return useMemo(() => {
    if (!expiring) {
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
  }, [expiring]);
}
