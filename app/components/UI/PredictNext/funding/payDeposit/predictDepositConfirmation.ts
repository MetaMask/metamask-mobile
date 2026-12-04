import { useEffect, useState, useSyncExternalStore } from 'react';
import { useSelector } from 'react-redux';
import { toHex } from '@metamask/controller-utils';
import type { TransactionMeta } from '@metamask/transaction-controller';
import type { Hex } from '@metamask/utils';
import { strings } from '../../../../../../locales/i18n';
import type { RootState } from '../../../../../reducers';
import { selectIsMfaKeyringAddress } from '../../../../../selectors/keyringController';
import type { PredictDepositNetwork } from '../../config/depositEnvironment';
import { MINIMUM_DEPOSIT_USD } from '../deposit/checkDepositPlan';
import {
  createPayDepositContinueDeps,
  logPayDepositError,
} from './payDepositEngine';
import {
  getPayDepositSession,
  subscribePayDepositSessions,
  updatePayDepositSession,
  type PayDepositSession,
} from './payDepositSessions';
import {
  checkPayDepositSubmit,
  payDepositPlanCutoff,
  PayDepositContinueError,
  preparePayDepositTransfer,
  readPayablePlan,
  type PayDepositFailure,
  type PayDepositSubmitState,
} from './payDepositTransfer';
import { findPayDepositVenue } from './payDepositVenues';

/** `superseded` has no copy: the later Continue owns the screen. */
const FAILURE_COPY: Record<Exclude<PayDepositFailure, 'superseded'>, string> = {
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

/** Whether the transaction has the type the session's Venue gives its
 * MetaMask Pay deposit transfer. */
const isVenueTransfer = (
  transactionMeta: TransactionMeta,
  session: PayDepositSession,
): boolean =>
  transactionMeta.type !== undefined &&
  transactionMeta.type ===
    findPayDepositVenue(session.venueId)?.transactionType;

/** The PredictNext deposit session of a confirmation, when it is one. */
const findDepositSession = (
  transactionMeta: TransactionMeta | undefined,
): PayDepositSession | undefined => {
  const session = getPayDepositSession(transactionMeta?.id);
  return transactionMeta && session && isVenueTransfer(transactionMeta, session)
    ? session
    : undefined;
};

/** Whether a confirmation is a PredictNext deposit paid through MetaMask
 * Pay: a transfer the PredictNext launcher created and still tracks, with
 * the type its Venue's deposit config names. */
export const isPredictDepositTransaction = (
  transactionMeta: TransactionMeta | undefined,
): boolean => findDepositSession(transactionMeta) !== undefined;

/**
 * Continue on the deposit screen, for `getTransactionPayAmountCalls`.
 * Creates the deposit for `amountHuman` USD, checks its Funding Plan and
 * writes the transfer that pays it onto the transaction, with its gas and
 * request ID. Nothing is left for the caller to commit.
 *
 * Signs with the device key: call it only when the user presses Continue.
 * Throws an error whose message is the copy to show. Resolves quietly when a
 * later Continue replaced this one: that Continue owns the screen.
 */
export const preparePredictDepositTransfer = async (
  transactionMeta: TransactionMeta,
  amountHuman: string,
): Promise<void> => {
  const session = findDepositSession(transactionMeta);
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
    if (reason === 'superseded') {
      return;
    }
    throw new Error(strings(FAILURE_COPY[reason]));
  }
};

/**
 * Add funds on the deposit screen, before it submits the transfer. Reads the
 * deposit again and answers true only while the venue still awaits this
 * transfer and the transfer pays the plan with more than two minutes left.
 *
 * Answers false, and checks nothing, for a confirmation that is no PredictNext
 * deposit or whose screen closed while the deposit was read. Throws an error
 * whose message is the copy to show otherwise. A deposit that is no longer
 * payable loses its plan and its Client Operation ID, so the next Continue
 * cancels it and creates a new one; a failed read keeps both, so Add funds may
 * try again.
 */
export const confirmPredictDepositSubmit = async (
  transactionMeta: TransactionMeta,
): Promise<boolean> => {
  const session = findDepositSession(transactionMeta);
  if (!session) {
    return false;
  }
  const plan = await readPayablePlan(
    createPayDepositContinueDeps(session.venueId),
    session,
  ).catch((error: unknown) => {
    logPayDepositError(error, 'PredictNext: failed to read the deposit again');
    throw new Error(strings('predict_next.deposit.unavailable_error'));
  });

  // The read takes time: the screen may have closed, or a newer Continue may
  // have replaced the deposit. Never write over that.
  const latest = findDepositSession(transactionMeta);
  if (!latest) {
    return false;
  }
  if (latest.deposit?.operationId !== session.deposit?.operationId) {
    throw new Error(strings('predict_next.deposit.pay_errors.offer_expired'));
  }

  const next: PayDepositSession = plan ? { ...latest, plan } : latest;
  if (
    !plan ||
    checkPayDepositSubmit(next, transactionMeta, Date.now()) !== 'ready'
  ) {
    updatePayDepositSession(transactionMeta.id, {
      plan: undefined,
      clientOperation: undefined,
    });
    throw new Error(strings('predict_next.deposit.pay_errors.offer_expired'));
  }
  updatePayDepositSession(transactionMeta.id, { plan });
  return true;
};

/** The token the deposit transfer delivers: USDC on the deposit chain of the
 * Venue catalog's environment. */
export interface PredictDepositToken {
  chainId: Hex;
  tokenAddress: Hex;
  symbol: string;
  decimals: number;
}

const toDepositToken = ({
  chainId,
  usdc,
}: PredictDepositNetwork): PredictDepositToken => ({
  chainId: toHex(chainId),
  tokenAddress: usdc.address,
  symbol: usdc.symbol,
  decimals: usdc.decimals,
});

export type PredictDepositConfirmation =
  | { isPredictDeposit: false }
  | {
      isPredictDeposit: true;
      /** False when the Funding Wallet cannot deposit with MetaMask Pay: its
       * signing requires MFA. Continue then refuses to create the deposit. */
      isAccountSupported: boolean;
      /** The smallest deposit, in USD. */
      minimumAmountUsd: number;
      /** What the transfer delivers, from the session's network. */
      depositToken: PredictDepositToken;
      /** Whether Add funds may submit the transfer now. */
      submit: PayDepositSubmitState;
    };

/**
 * What the deposit screen needs from the deposit: whether the Funding Wallet
 * may deposit, the minimum amount, the token it delivers, and whether the
 * transfer pays a Funding Plan with more than two minutes left. Updates when
 * Continue prepares a plan and when the plan passes that cutoff.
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
  const [, setTick] = useState(0);

  useEffect(() => {
    if (cutoff === undefined || Number.isNaN(cutoff)) {
      return undefined;
    }
    const delay = cutoff - Date.now();
    if (delay <= 0) {
      return undefined;
    }
    const timer = setTimeout(() => setTick((tick) => tick + 1), delay + 1);
    return (): void => clearTimeout(timer);
  }, [cutoff]);

  if (
    !transactionMeta ||
    !session ||
    !isVenueTransfer(transactionMeta, session)
  ) {
    return { isPredictDeposit: false };
  }
  return {
    isPredictDeposit: true,
    isAccountSupported: !requiresMfa,
    minimumAmountUsd: MINIMUM_DEPOSIT_USD,
    depositToken: toDepositToken(session.network),
    // Read the clock every render, so a render after the app was in the
    // background sees a plan that expired while timers were paused.
    submit: checkPayDepositSubmit(session, transactionMeta, Date.now()),
  };
};
