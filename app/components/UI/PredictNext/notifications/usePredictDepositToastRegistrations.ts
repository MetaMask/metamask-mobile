import { useCallback, useMemo } from 'react';
import { toast, ToastSeverity } from '@metamask/design-system-react-native';
import { strings } from '../../../../../locales/i18n';
import type { ToastRegistration } from '../../../Nav/App/ControllerEventToastBridge';
import type { PredictFundingServiceDepositResolvedEvent } from '../services/PredictFundingService';
import { formatUsd } from '../utils/formatUsd';

type DepositResolvedPayload =
  PredictFundingServiceDepositResolvedEvent['payload'][0];

/**
 * The PredictNext Deposit completion notification. Mounted unconditionally in
 * `App.tsx` next to `usePredictOrderToastRegistrations`, outside the Predict
 * navigator, so it fires on whichever screen is open when a watched deposit
 * completes. `PredictFundingService` publishes `depositResolved` once per
 * transition; only `completed` raises the completion toast.
 */
export const usePredictDepositToastRegistrations = (): ToastRegistration[] => {
  const handleDepositResolved = useCallback((payload: unknown): void => {
    const { deposit } = payload as DepositResolvedPayload;
    if (deposit.status !== 'completed') {
      return;
    }
    toast({
      title: strings('predict_next.deposit.notification.completed_title'),
      description: strings(
        'predict_next.deposit.notification.completed_description',
        { amount: formatUsd(deposit.amount) },
      ),
      severity: ToastSeverity.Success,
      hasNoTimeout: false,
      showCloseButton: false,
    });
  }, []);

  return useMemo(
    () => [
      {
        eventName: 'PredictFundingService:depositResolved',
        handler: handleDepositResolved,
      },
    ],
    [handleDepositResolved],
  );
};
