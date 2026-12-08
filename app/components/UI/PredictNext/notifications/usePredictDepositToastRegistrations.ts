import { useCallback, useMemo } from 'react';
import { IconColor } from '@metamask/design-system-react-native';
import ToastService from '../../../../core/ToastService';
import type { ToastRegistration } from '../../../Nav/App/ControllerEventToastBridge';
import type { PredictFundingServiceDepositResolvedEvent } from '../services/PredictFundingService';
import { showDepositCompletedToast } from './depositToasts';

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
    const host = ToastService.toastRef?.current;
    if (!host) {
      return;
    }
    showDepositCompletedToast({
      host,
      amount: deposit.amount,
      iconColor: IconColor.SuccessDefault,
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
