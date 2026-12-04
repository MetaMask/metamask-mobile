import { useCallback } from 'react';
import { toast } from '@metamask/design-system-react-native';
import {
  confirmPredictDepositSubmit,
  isPredictDepositTransaction,
} from '../../../../UI/PredictNext';
import { getAmountUpdateErrorToastOptions } from '../../../../../util/confirmation/transactions';
import { useTransactionMetadataRequest } from '../transactions/useTransactionMetadataRequest';

/**
 * Checks a PredictNext deposit again before Add funds submits its transfer.
 *
 * The deposit screen enables Add funds while the transfer pays a Funding Plan
 * with time left, but the venue can drop or replace the deposit after
 * Continue. `check` asks PredictNext to read the deposit again and shows the
 * reason in a toast when the transfer can no longer pay it.
 *
 * @returns `check`, which resolves `true` when the confirmation may submit.
 * Any confirmation that is not a PredictNext deposit passes.
 */
export function usePredictDepositSubmitCheck(): {
  check: () => Promise<boolean>;
} {
  const transactionMeta = useTransactionMetadataRequest();

  const check = useCallback(async () => {
    if (!transactionMeta || !isPredictDepositTransaction(transactionMeta)) {
      return true;
    }

    try {
      return await confirmPredictDepositSubmit(transactionMeta);
    } catch (error) {
      toast(getAmountUpdateErrorToastOptions(error, () => toast.dismiss()));
      return false;
    }
  }, [transactionMeta]);

  return { check };
}
