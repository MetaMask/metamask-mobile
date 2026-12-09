import { ReactElement, useMemo } from 'react';
import { AlertKeys } from '../../constants/alerts';
import { useAlerts } from '../../context/alert-system-context';
import { usePendingAmountAlerts } from '../alerts/usePendingAmountAlerts';
import { Alert, NO_ALERTS, Severity } from '../../types/alerts';
import { strings } from '../../../../../../locales/i18n';

const PENDING_AMOUNT_ALERTS: AlertKeys[] = [
  AlertKeys.PerpsDepositMinimum,
  AlertKeys.InsufficientPayTokenBalance,
  AlertKeys.FiatBuyAmountLimit,
  AlertKeys.DepositLimit,
];

const KEYBOARD_ALERTS: AlertKeys[] = [
  AlertKeys.PerpsDepositMinimum,
  AlertKeys.InsufficientPayTokenBalance,
  AlertKeys.SignedOrSubmitted,
  AlertKeys.MMPayHardwareAccount,
  AlertKeys.FiatBuyAmountLimit,
  AlertKeys.DepositLimit,
];

const ON_CHANGE_ALERTS = [
  AlertKeys.PerpsDepositMinimum,
  AlertKeys.InsufficientPayTokenBalance,
  AlertKeys.FiatBuyAmountLimit,
  AlertKeys.DepositLimit,
];

/**
 * Blocking alerts a flow adds to the amount screen for checks the shared
 * alerts do not run. They show in the order given, after the hardware
 * wallet alert and before the screen's other alerts, so a flow lists first
 * an alert that only an account switch can fix. `keypad` alerts show while
 * the keypad is open and disable Done. `review` alerts show once it closes
 * and disable confirm. A flow alert replaces a screen alert with its key.
 */
export interface CustomAmountFlowAlerts {
  keypad?: Alert[];
  review?: Alert[];
}

export function useTransactionCustomAmountAlerts({
  flowAlerts,
  isInputChanged,
  isKeyboardVisible,
  pendingFiatAmount,
  isClampCommitPending,
  isClampCommitFailed,
}: {
  flowAlerts?: CustomAmountFlowAlerts;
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

  const stageFlowAlerts =
    (isKeyboardVisible ? flowAlerts?.keypad : flowAlerts?.review) ?? NO_ALERTS;

  const alerts = useMemo(() => {
    // An alert evaluated from the pending amount can also be registered as a
    // confirmation alert (deposit and fiat buy limits are both), which would
    // otherwise surface the same key twice. Keep the pending copy, which is
    // derived from the amount currently on the keypad. A flow alert with the
    // same key comes first and replaces both.
    const seenKeys = new Set<string>();
    const merged = [
      ...stageFlowAlerts,
      ...pendingTokenAlerts,
      ...filteredAlerts,
    ].filter((a) => {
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

    // The hardware wallet alert can only be fixed by switching accounts, so
    // its message takes priority over amount-level alerts.
    return [
      ...merged.filter((a) => a.key === AlertKeys.MMPayHardwareAccount),
      ...merged.filter((a) => a.key !== AlertKeys.MMPayHardwareAccount),
    ];
  }, [
    filteredAlerts,
    pendingTokenAlerts,
    stageFlowAlerts,
    isClampCommitPending,
    isClampCommitFailed,
  ]);

  const firstAlert = alerts?.[0];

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
