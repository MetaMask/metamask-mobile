import { useEffect, useState, useSyncExternalStore } from 'react';
import { useSelector } from 'react-redux';
import {
  TransactionType,
  type TransactionMeta,
} from '@metamask/transaction-controller';
import { strings } from '../../../../../../locales/i18n';
import type { RootState } from '../../../../../reducers';
import { selectIsMfaKeyringAddress } from '../../../../../selectors/keyringController';
import { MINIMUM_DEPOSIT_USD } from '../deposit/checkDepositPlan';
import { createPayDepositContinueDeps } from './payDepositEngine';
import {
  getPayDepositSession,
  subscribePayDepositSessions,
} from './payDepositSessions';
import {
  checkPayDepositSubmit,
  payDepositPlanCutoff,
  PayDepositContinueError,
  preparePayDepositTransfer,
  type PayDepositFailure,
  type PayDepositSubmitState,
} from './payDepositTransfer';

const FAILURE_COPY: Record<PayDepositFailure, string> = {
  account_unsupported: 'predict_next.deposit.pay_errors.account_unsupported',
  minimum: 'predict_next.deposit.pay_errors.minimum',
  in_progress: 'predict_next.deposit.pay_errors.in_progress',
  amount_rejected: 'predict_next.deposit.pay_errors.amount_rejected',
  address_pending: 'predict_next.deposit.pay_errors.address_pending',
  plan_mismatch: 'predict_next.deposit.plan_mismatch',
  signing_refused: 'predict_next.deposit.pay_errors.signing_refused',
  unavailable: 'predict_next.deposit.unavailable_error',
  dismissed: 'predict_next.deposit.failed',
  failed: 'predict_next.deposit.failed',
};

/** Whether a confirmation is a PredictNext deposit paid through MetaMask
 * Pay: a `predictKalshiDeposit` transfer the PredictNext launcher created and
 * still tracks. */
export const isPredictDepositTransaction = (
  transactionMeta: TransactionMeta | undefined,
): boolean =>
  transactionMeta?.type === TransactionType.predictKalshiDeposit &&
  getPayDepositSession(transactionMeta.id) !== undefined;

/**
 * Continue on the deposit screen, for `getTransactionPayAmountCalls`.
 * Creates the deposit for `amountHuman` USD, checks its Funding Plan and
 * writes the transfer that pays it onto the transaction, with its gas and
 * request ID. Nothing is left for the caller to commit.
 *
 * Signs with the device key: call it only when the user presses Continue.
 * Throws an error whose message is the copy to show.
 */
export const preparePredictDepositTransfer = async (
  transactionMeta: TransactionMeta,
  amountHuman: string,
): Promise<void> => {
  const session = getPayDepositSession(transactionMeta.id);
  try {
    if (!session) {
      throw new PayDepositContinueError('dismissed');
    }
    await preparePayDepositTransfer(
      transactionMeta.id,
      amountHuman,
      createPayDepositContinueDeps(session.venueId),
    );
  } catch (error) {
    const reason =
      error instanceof PayDepositContinueError ? error.reason : 'failed';
    throw new Error(strings(FAILURE_COPY[reason]));
  }
};

export type PredictDepositConfirmation =
  | { isPredictDeposit: false }
  | {
      isPredictDeposit: true;
      /** False when the Funding Wallet cannot deposit with MetaMask Pay: its
       * signing requires MFA. Continue then refuses to create the deposit. */
      isAccountSupported: boolean;
      /** The smallest deposit, in USD. */
      minimumAmountUsd: number;
      /** Whether Add funds may submit the transfer now. */
      submit: PayDepositSubmitState;
    };

/**
 * What the deposit screen needs from the deposit: whether the Funding Wallet
 * may deposit, the minimum amount, and whether the transfer pays a Funding
 * Plan with more than two minutes left. Updates when Continue prepares a
 * plan and when the plan passes that cutoff.
 */
export const usePredictDepositConfirmation = (
  transactionMeta: TransactionMeta | undefined,
): PredictDepositConfirmation => {
  const transactionId = transactionMeta?.id;
  const session = useSyncExternalStore(subscribePayDepositSessions, () =>
    getPayDepositSession(transactionId),
  );
  const requiresMfa = useSelector((state: RootState) =>
    selectIsMfaKeyringAddress(state, session?.from),
  );
  const cutoff = payDepositPlanCutoff(session);
  const [now, setNow] = useState(Date.now);

  useEffect(() => {
    if (cutoff === undefined) {
      return undefined;
    }
    const delay = Number.isNaN(cutoff) ? 0 : Math.max(cutoff - Date.now(), 0);
    const timer = setTimeout(() => setNow(Date.now()), delay + 1);
    return () => clearTimeout(timer);
  }, [cutoff]);

  if (
    transactionMeta?.type !== TransactionType.predictKalshiDeposit ||
    !session
  ) {
    return { isPredictDeposit: false };
  }
  return {
    isPredictDeposit: true,
    isAccountSupported: !requiresMfa,
    minimumAmountUsd: MINIMUM_DEPOSIT_USD,
    submit: checkPayDepositSubmit(session, transactionMeta, now),
  };
};
