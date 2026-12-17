import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { toast } from '@metamask/design-system-react-native';
import { confirmPredictDepositSubmit } from '../../../../UI/PredictNext';
import { getAmountUpdateErrorToastOptions } from '../../../../../util/confirmation/transactions';
import { useAlerts } from '../../context/alert-system-context';
import { useConfirmationContext } from '../../context/confirmation-context';
import { useTransactionMetadataRequest } from '../transactions/useTransactionMetadataRequest';
import {
  useIsTransactionPayLoading,
  useTransactionPayQuotesLastUpdated,
} from './useTransactionPayData';
import { useTransactionPayToken } from './useTransactionPayToken';

/** What the user reviewed when they pressed Add funds. */
interface ReviewedSubmitState {
  isSubmitBlocked: boolean;
  payTokenId: string | undefined;
  quotesLastUpdated: number | undefined;
}

const isSameReviewedState = (
  a: ReviewedSubmitState,
  b: ReviewedSubmitState,
): boolean =>
  a.isSubmitBlocked === b.isSubmitBlocked &&
  a.payTokenId === b.payTokenId &&
  a.quotesLastUpdated === b.quotesLastUpdated;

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
 * The read takes time, and the screen can change under it. `check` blocks
 * when submission was blocked at the press, and when, by the end of the read,
 * submission became blocked, the pay token changed or a new quote arrived:
 * the user has not reviewed what would be submitted.
 *
 * One submit per transfer: once a check allows the transfer, later checks
 * block while the confirmation is submitting, so a tap during the submit does
 * not submit again. A failed submit clears the submitting flag, and Add funds
 * may then try again. PredictNext also blocks a check while another runs on
 * the same transfer.
 *
 * @param options - Options bag.
 * @param options.isSubmitBlocked - Whether the caller blocks submission, for
 * example while the deposit is not ready. Blocking alerts, a loading quote and
 * a headless buy also block it.
 * @returns `check`, which resolves `true` when the confirmation may submit:
 * there is no confirmation, it is not a PredictNext deposit, or PredictNext
 * allows it and the screen is still mounted and unchanged. A deposit transfer
 * that PredictNext does not track is blocked.
 */
export function usePredictDepositSubmitCheck({
  isSubmitBlocked = false,
}: { isSubmitBlocked?: boolean } = {}): {
  check: () => Promise<boolean>;
} {
  const transactionMeta = useTransactionMetadataRequest();
  const { isConfirmationSubmittingRef, isHeadlessBuyInProgress } =
    useConfirmationContext();
  const { hasBlockingAlerts } = useAlerts();
  const isPayLoading = useIsTransactionPayLoading();
  const { payToken } = useTransactionPayToken();
  const quotesLastUpdated = useTransactionPayQuotesLastUpdated();
  const isMountedRef = useRef(false);
  // The transfer a check allowed. Its submit may still be running.
  const submittedTransactionIdRef = useRef<string | undefined>(undefined);

  const isReviewedSubmitBlocked =
    isSubmitBlocked ||
    hasBlockingAlerts ||
    isPayLoading ||
    isHeadlessBuyInProgress;
  const payTokenId = payToken?.assetId;
  const reviewedStateRef = useRef<ReviewedSubmitState>({
    isSubmitBlocked: isReviewedSubmitBlocked,
    payTokenId,
    quotesLastUpdated,
  });
  useLayoutEffect(() => {
    reviewedStateRef.current = {
      isSubmitBlocked: isReviewedSubmitBlocked,
      payTokenId,
      quotesLastUpdated,
    };
  }, [isReviewedSubmitBlocked, payTokenId, quotesLastUpdated]);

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

    const reviewedAtPress = reviewedStateRef.current;
    if (reviewedAtPress.isSubmitBlocked) {
      return false;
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
      if (!isSameReviewedState(reviewedAtPress, reviewedStateRef.current)) {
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
