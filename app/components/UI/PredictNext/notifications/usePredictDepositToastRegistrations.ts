import { useCallback, useMemo } from 'react';
import { strings } from '../../../../../locales/i18n';
import type { ToastRegistration } from '../../../Nav/App/ControllerEventToastBridge';
import { showSuccessToast } from '../../Predict/utils/predictToasts';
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
    showSuccessToast({
      title: strings('predict_next.deposit.notification.completed_title'),
      description: strings(
        'predict_next.deposit.notification.completed_description',
        { amount: formatUsd(deposit.amount) },
      ),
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
