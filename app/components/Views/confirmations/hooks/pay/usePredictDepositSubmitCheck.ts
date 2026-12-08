import { useCallback, useEffect, useRef } from 'react';
import { toast } from '@metamask/design-system-react-native';
import { confirmPredictDepositSubmit } from '../../../../UI/PredictNext';
import { getAmountUpdateErrorToastOptions } from '../../../../../util/confirmation/transactions';
import { useConfirmationContext } from '../../context/confirmation-context';
import { useTransactionMetadataRequest } from '../transactions/useTransactionMetadataRequest';

/**
 * Checks a PredictNext deposit again before Add funds submits its transfer.
 * `PredictNextDepositInfo` passes `check` to the confirm button as
 * `beforeConfirm`.
 *
 * The deposit screen enables Add funds while the transfer pays a Funding Plan
 * with time left, but the venue can drop or replace the deposit after
 * Continue. `check` reads the deposit again. A thrown error blocks submission
 * and shows the reason in a toast while the confirmation is mounted.
 *
 * One submit per transfer: once a check allows the transfer, later checks
 * block while the confirmation is submitting, so a tap during the submit does
 * not submit again. A failed submit clears the submitting flag, and Add funds
 * may then try again. PredictNext also blocks a check while another runs on
 * the same transfer.
 *
 * @returns `check`, which resolves `true` when the confirmation may submit:
 * there is no confirmation, it is not a PredictNext deposit, or PredictNext
 * allows it and the screen is still mounted. A deposit transfer that
 * PredictNext does not track is blocked.
 */
export function usePredictDepositSubmitCheck(): {
  check: () => Promise<boolean>;
} {
  const transactionMeta = useTransactionMetadataRequest();
  const { isConfirmationSubmittingRef } = useConfirmationContext();
  const isMountedRef = useRef(false);
  // The transfer a check allowed. Its submit may still be running.
  const submittedTransactionIdRef = useRef<string | undefined>(undefined);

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

    if (submittedTransactionIdRef.current === transactionMeta.id) {
      if (isConfirmationSubmittingRef.current) {
        return false;
      }
      submittedTransactionIdRef.current = undefined;
    }

    try {
      const result = await confirmPredictDepositSubmit(transactionMeta);
      // A dismissed screen must never submit after the read.
      if (!isMountedRef.current || result === 'block') {
        return false;
      }
      if (result === 'allow') {
        submittedTransactionIdRef.current = transactionMeta.id;
      }
      return true;
    } catch (error) {
      if (isMountedRef.current) {
        toast(getAmountUpdateErrorToastOptions(error, () => toast.dismiss()));
      }
      return false;
    }
  }, [isConfirmationSubmittingRef, transactionMeta]);

  return { check };
}
