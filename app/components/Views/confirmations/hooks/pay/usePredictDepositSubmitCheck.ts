import { useCallback, useEffect, useRef } from 'react';
import { toast } from '@metamask/design-system-react-native';
import { confirmPredictDepositSubmit } from '../../../../UI/PredictNext';
import { getAmountUpdateErrorToastOptions } from '../../../../../util/confirmation/transactions';
import { useTransactionMetadataRequest } from '../transactions/useTransactionMetadataRequest';

/**
 * Checks a PredictNext deposit again before Add funds submits its transfer.
 *
 * The deposit screen enables Add funds while the transfer pays a Funding Plan
 * with time left, but the venue can drop or replace the deposit after
 * Continue. `check` asks PredictNext about every confirmation: it reads a
 * deposit again, and shows the reason in a toast when the transfer can no
 * longer pay it.
 *
 * @returns `check`, which resolves `true` when the confirmation may submit:
 * there is no confirmation, it is not a PredictNext deposit, or PredictNext
 * allows it. A deposit transfer that PredictNext does not track is blocked.
 */
export function usePredictDepositSubmitCheck(): {
  check: () => Promise<boolean>;
} {
  const transactionMeta = useTransactionMetadataRequest();
  const isMountedRef = useRef(false);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const check = useCallback(async () => {
    if (!transactionMeta) {
      return true;
    }

    try {
      return (await confirmPredictDepositSubmit(transactionMeta)) !== 'block';
    } catch (error) {
      if (isMountedRef.current) {
        toast(getAmountUpdateErrorToastOptions(error, () => toast.dismiss()));
      }
      return false;
    }
  }, [transactionMeta]);

  return { check };
}
