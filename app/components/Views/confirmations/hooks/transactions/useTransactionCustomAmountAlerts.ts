import { ReactElement, useMemo } from 'react';
import { AlertKeys } from '../../constants/alerts';
import { useAlerts } from '../../context/alert-system-context';
import { usePendingAmountAlerts } from '../alerts/usePendingAmountAlerts';
import { Severity } from '../../types/alerts';
import { strings } from '../../../../../../locales/i18n';

const PENDING_AMOUNT_ALERTS: AlertKeys[] = [
  AlertKeys.PredictDepositMinimum,
  AlertKeys.PerpsDepositMinimum,
  AlertKeys.InsufficientPayTokenBalance,
  AlertKeys.FiatBuyAmountLimit,
  AlertKeys.DepositLimit,
];

const KEYBOARD_ALERTS: AlertKeys[] = [
  AlertKeys.DepositLimit,
  AlertKeys.FiatBuyAmountLimit,
  AlertKeys.InsufficientPayTokenBalance,
  AlertKeys.LighterAccountLookupFailed,
  AlertKeys.LighterAccountLookupPending,
  AlertKeys.MMPayHardwareAccount,
  AlertKeys.PayBalanceUnavailable,
  AlertKeys.PerpsDepositMinimum,
  AlertKeys.PredictDepositAccountUnsupported,
  AlertKeys.PredictDepositMinimum,
  AlertKeys.SignedOrSubmitted,
];

const ON_CHANGE_ALERTS = [
  AlertKeys.PredictDepositMinimum,
  AlertKeys.PerpsDepositMinimum,
  AlertKeys.InsufficientPayTokenBalance,
  AlertKeys.FiatBuyAmountLimit,
  AlertKeys.DepositLimit,
];

const PRIORITY_ALERT_KEYS: AlertKeys[] = [
  AlertKeys.MMPayHardwareAccount,
  AlertKeys.PredictDepositAccountUnsupported,
  AlertKeys.LighterAccountLookupFailed,
  AlertKeys.LighterAccountLookupPending,
];

export function useTransactionCustomAmountAlerts({
  isInputChanged,
  isKeyboardVisible,
  pendingFiatAmount,
  isClampCommitPending,
  isClampCommitFailed,
}: {
  isInputChanged: boolean;
  isKeyboardVisible: boolean;
  pendingFiatAmount?: string;
  isClampCommitPending?: boolean;
  isClampCommitFailed?: boolean;
}): {
  alertContent?: ReactElement;
  alertMessage?: string;
} {
  const { alerts: confirmationAlerts } = useAlerts();
  const pendingTokenAlerts = usePendingAmountAlerts({
    pendingFiatAmount,
  });

  const filteredAlerts = useMemo(() => {
    const relevantAlerts = confirmationAlerts.filter((a) => a.isBlocking);

    return relevantAlerts.filter((a) => {
      const isIgnoredAsNoInput =
        !isInputChanged && ON_CHANGE_ALERTS.includes(a.key as AlertKeys);

      const isIgnoredAsKeyboardVisible =
        isKeyboardVisible && !KEYBOARD_ALERTS.includes(a.key as AlertKeys);

      const isIgnoredAsPending =
        isKeyboardVisible && PENDING_AMOUNT_ALERTS.includes(a.key as AlertKeys);

      return (
        !isIgnoredAsNoInput &&
        !isIgnoredAsKeyboardVisible &&
        !isIgnoredAsPending
      );
    });
  }, [confirmationAlerts, isInputChanged, isKeyboardVisible]);

  const firstAlert = useMemo(() => {
    // An alert evaluated from the pending amount can also be registered as a
    // confirmation alert (deposit and fiat buy limits are both), which would
    // otherwise surface the same key twice. Keep the pending copy, which is
    // derived from the amount currently on the keypad.
    const seenKeys = new Set<string>();
    const merged = [...pendingTokenAlerts, ...filteredAlerts].filter((a) => {
      if (seenKeys.has(a.key)) {
        return false;
      }
      seenKeys.add(a.key);
      return true;
    });

    // Inject clamp commit alert when pending or failed
    if (isClampCommitPending || isClampCommitFailed) {
      merged.unshift({
        key: 'clamp-commit-status',
        severity: Severity.Danger,
        isBlocking: true,
        message: isClampCommitFailed
          ? strings('alert_system.clamp_commit_failed.message')
          : strings('alert_system.clamp_commit_pending.message'),
      });
    }

    // Changing the amount cannot fix an unsupported account, and Lighter
    // lookup status owns confirmation blocking while switching into a Lighter
    // deposit, so neither should be hidden by generic route/quote alerts.
    for (const key of PRIORITY_ALERT_KEYS) {
      const priorityAlert = merged.find((a) => a.key === key);
      if (priorityAlert) {
        return priorityAlert;
      }
    }

    return merged[0];
  }, [
    filteredAlerts,
    pendingTokenAlerts,
    isClampCommitPending,
    isClampCommitFailed,
  ]);

  if (!firstAlert) {
    return {};
  }

  const alertMessage =
    (firstAlert.message as string | undefined) ?? firstAlert.title;

  const alertContent = firstAlert.content as ReactElement | undefined;

  return {
    alertContent,
    alertMessage,
  };
}
