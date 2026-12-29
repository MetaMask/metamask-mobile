import { useMemo } from 'react';
import { strings } from '../../../../../../locales/i18n';
import type { PredictDepositConfirmation } from '../../../../UI/PredictNext';
import { AlertKeys } from '../../constants/alerts';
import { Alert, NO_ALERTS, Severity } from '../../types/alerts';

export function usePredictDepositAccountAlert(
  deposit: PredictDepositConfirmation,
): Alert[] {
  const unsupported = deposit.isPredictDeposit && !deposit.isAccountSupported;
  return useMemo(() => {
    if (!unsupported) {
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
  }, [unsupported]);
}
