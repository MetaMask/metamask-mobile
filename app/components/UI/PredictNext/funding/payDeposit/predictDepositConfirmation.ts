import { useEffect, useState, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { useSelector } from 'react-redux';
import { toHex } from '@metamask/controller-utils';
import {
  TransactionStatus,
  type TransactionMeta,
} from '@metamask/transaction-controller';
import type { Hex } from '@metamask/utils';
import { strings } from '../../../../../../locales/i18n';
import type { RootState } from '../../../../../reducers';
import { selectIsMfaKeyringAddress } from '../../../../../selectors/keyringController';
import type { PredictDepositNetwork } from '../../config/depositEnvironment';
import { signatureRefusal } from '../deposit/depositRefusal';
import type { PredictDepositAmountPolicy } from '../../types';
import { formatUsd } from '../../utils/formatUsd';
import {
  createPayDepositContinueDeps,
  findPayDepositTransaction,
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
  payDepositMinimumUsd,
  payDepositPlanCutoff,
  PayDepositContinueError,
  preparePayDepositTransfer,
  readPayableDeposit,
  refusePayDepositPlan,
  type PayDepositFailure,
  type PayDepositSubmitState,
} from './payDepositTransfer';
import {
  findPayDepositVenue,
  isPayDepositTransactionType,
} from './payDepositVenues';

type ShownFailure = Exclude<PayDepositFailure, 'superseded'>;

/** `superseded` has no copy: the later Continue owns the screen. */
const FAILURE_COPY: Record<ShownFailure, string> = {
  account_unsupported: 'predict_next.deposit.pay_errors.account_unsupported',
  minimum: 'predict_next.deposit.pay_errors.minimum',
  precision: 'predict_next.deposit.pay_errors.precision',
  in_progress: 'predict_next.deposit.pay_errors.in_progress',
  amount_rejected: 'predict_next.deposit.pay_errors.amount_rejected',
  address_pending: 'predict_next.deposit.pay_errors.address_pending',
  plan_mismatch: 'predict_next.deposit.plan_mismatch',
  signature_unverified: 'predict_next.deposit.signature_unverified',
  address_expired: 'predict_next.deposit.pay_errors.address_expired',
  verification_unavailable: 'predict_next.deposit.verification_unavailable',
  cancel_failed: 'predict_next.deposit.pay_errors.cancel_failed',
  signing_refused: 'predict_next.deposit.pay_errors.signing_refused',
  unavailable: 'predict_next.deposit.unavailable_error',
  dismissed: 'predict_next.deposit.failed',
  failed: 'predict_next.deposit.failed',
};

const failureMessage = (
  reason: ShownFailure,
  policy?: PredictDepositAmountPolicy,
): string => {
  if (reason === 'minimum') {
    return strings(FAILURE_COPY.minimum, {
      amount: formatUsd(
        payDepositMinimumUsd(policy),
        Math.max(2, policy?.amountDecimals ?? 2),
      ),
    });
  }
  if (reason === 'precision' && policy && policy.amountDecimals < 2) {
    return strings(FAILURE_COPY.amount_rejected);
  }
  return strings(FAILURE_COPY[reason]);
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

/** How many Continues run on each transfer. */
const runningContinues = new Map<string, number>();

/** The Add funds check in flight on each transfer. `continued` turns true
 * when a Continue starts on the transfer while the check reads the deposit. */
const submitChecks = new Map<string, { continued: boolean }>();

/** Marks a Continue as running on the transfer. Answers the call that marks
 * it finished. */
const beginContinue = (transactionId: string): (() => void) => {
  runningContinues.set(
    transactionId,
    (runningContinues.get(transactionId) ?? 0) + 1,
  );
  const check = submitChecks.get(transactionId);
  if (check) {
    check.continued = true;
  }
  return () => {
    const running = (runningContinues.get(transactionId) ?? 1) - 1;
    if (running > 0) {
      runningContinues.set(transactionId, running);
    } else {
      runningContinues.delete(transactionId);
    }
  };
};

/** What a Continue did. `superseded`: a later Continue replaced it and owns
 * the screen, so the caller must commit nothing for this one. */
export interface PredictDepositTransferResult {
  superseded: boolean;
}

/**
 * Continue on the deposit screen, as the `commitAmount` that
 * `PredictNextDepositInfo` passes to `CustomAmountInfo`.
 * Creates the deposit for `amountHuman` USD, checks its Funding Plan and
 * writes the transfer that pays it onto the transaction, with its gas and
 * request ID. Nothing is left for the caller to commit.
 *
 * Signs with the device key: call it only when the user presses Continue.
 * Throws an error whose message is the copy to show. Answers
 * `{ superseded: true }` when a later Continue replaced this one.
 */
export const preparePredictDepositTransfer = async (
  transactionMeta: TransactionMeta,
  amountHuman: string,
): Promise<PredictDepositTransferResult> => {
  const session = findDepositSession(transactionMeta);
  // A refused call must not mark a Continue, or it would expire the Add funds
  // check in flight on the same transfer.
  if (!session) {
    throw new Error(failureMessage('dismissed'));
  }
  const finishContinue = beginContinue(transactionMeta.id);
  try {
    await preparePayDepositTransfer(
      transactionMeta.id,
      amountHuman,
      createPayDepositContinueDeps(session.venueId),
    );
    return { superseded: false };
  } catch (error) {
    const reason =
      error instanceof PayDepositContinueError ? error.reason : 'failed';
    if (reason === 'superseded') {
      return { superseded: true };
    }
    throw new Error(failureMessage(reason, session.amountPolicy));
  } finally {
    finishContinue();
  }
};

const offerExpired = (): Error =>
  new Error(strings('predict_next.deposit.pay_errors.offer_expired'));

/**
 * What Add funds does with the transfer.
 *
 * - `not_predict_deposit`: no PredictNext deposit owns the transaction: no
 * session tracks it and its type is no Venue's deposit type. Submit it as
 * any other confirmation.
 * - `allow`: submit the transfer.
 * - `block`: do not submit, and show nothing.
 */
export type PredictDepositSubmitCheck =
  | 'not_predict_deposit'
  | 'allow'
  | 'block';

/**
 * Add funds on the deposit screen, before it submits the transfer. Reads the
 * deposit again and answers `allow` only while the venue still awaits this
 * transfer and the transfer pays the plan with more than two minutes left.
 *
 * Answers `block`, and reads nothing, for a deposit transfer the launcher no
 * longer tracks (or tracks for a Venue with no MetaMask Pay config), or while
 * another check on the same transfer is in flight, so a double tap submits
 * once. Answers `block` when the screen closed or the wallet no longer holds
 * the transfer unapproved after the read.
 *
 * Throws an error whose message is the copy to show otherwise. When Continue
 * ran during the read, or changed the plan or the transfer, the check throws
 * and leaves the session to that Continue. A deposit that is no longer
 * payable loses its plan and create key. The next Continue re-reads that
 * operation; a failed read leaves the session intact for another submit check.
 */
export const confirmPredictDepositSubmit = async (
  transactionMeta: TransactionMeta,
): Promise<PredictDepositSubmitCheck> => {
  const session = findDepositSession(transactionMeta);
  if (!session) {
    return getPayDepositSession(transactionMeta.id) ||
      isPayDepositTransactionType(transactionMeta.type)
      ? 'block'
      : 'not_predict_deposit';
  }
  if (submitChecks.has(transactionMeta.id)) {
    return 'block';
  }
  if (
    !session.deposit ||
    !session.plan ||
    runningContinues.has(transactionMeta.id)
  ) {
    throw offerExpired();
  }
  const check = { continued: false };
  submitChecks.set(transactionMeta.id, check);
  try {
    return await checkSubmit(transactionMeta, session, check);
  } finally {
    submitChecks.delete(transactionMeta.id);
  }
};

async function checkSubmit(
  transactionMeta: TransactionMeta,
  session: PayDepositSession,
  check: { continued: boolean },
): Promise<Exclude<PredictDepositSubmitCheck, 'not_predict_deposit'>> {
  const { id } = transactionMeta;
  const deps = createPayDepositContinueDeps(session.venueId);
  const payable = await readPayableDeposit(deps, session).catch(
    (error: unknown) => {
      if (!findDepositSession(transactionMeta)) {
        return undefined;
      }
      logPayDepositError(
        error,
        'PredictNext: failed to read the deposit again',
      );
      throw new Error(strings('predict_next.deposit.unavailable_error'));
    },
  );

  // The read takes time: the screen may have closed, or Continue may have
  // replaced the plan or the transfer. Never write over that.
  const latest = findDepositSession(transactionMeta);
  const transfer = findPayDepositTransaction(id);
  if (!latest || transfer?.status !== TransactionStatus.unapproved) {
    return 'block';
  }
  if (
    check.continued ||
    runningContinues.has(id) ||
    !latest.plan ||
    latest.plan !== session.plan ||
    latest.deposit?.operationId !== session.deposit?.operationId ||
    transfer.txParams?.data !== transactionMeta.txParams?.data ||
    transfer.requestId !== transactionMeta.requestId
  ) {
    throw offerExpired();
  }

  if (payable && 'signatureReason' in payable) {
    const gone = await refusePayDepositPlan(deps, id, payable.deposit, true);
    throw new Error(
      failureMessage(
        gone ? signatureRefusal(payable.signatureReason) : 'cancel_failed',
      ),
    );
  }

  if (
    !payable ||
    checkPayDepositSubmit({ ...latest, ...payable }, transfer, Date.now()) !==
      'ready'
  ) {
    updatePayDepositSession(id, {
      plan: undefined,
      planInvalidated: true,
      clientOperation: undefined,
      reopenAmount: false,
    });
    throw offerExpired();
  }
  updatePayDepositSession(id, payable);
  return 'allow';
}

/** The token the deposit transfer delivers: USDC on the deposit chain of the
 * Venue catalog's environment. */
export interface PredictDepositToken {
  chainId: Hex;
  tokenAddress: Hex;
  symbol: string;
  name: string;
  decimals: number;
}

const toDepositToken = ({
  chainId,
  usdc,
}: PredictDepositNetwork): PredictDepositToken => ({
  chainId: toHex(chainId),
  tokenAddress: usdc.address,
  symbol: usdc.symbol,
  name: usdc.name,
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
      reopenAmount?: boolean;
    };

/** `setTimeout` fires at once for a longer delay. */
const MAX_TIMEOUT_MS = 2 ** 31 - 1;

/** Reads the tracked deposit's catalog minimum without tracking the plan cutoff or MFA state. */
export function usePredictDepositMinimumUsd(
  transactionMeta: TransactionMeta | undefined,
): number | undefined {
  return useSyncExternalStore(subscribePayDepositSessions, () => {
    const session = findDepositSession(transactionMeta);
    return session ? payDepositMinimumUsd(session.amountPolicy) : undefined;
  });
}

/**
 * What the deposit screen needs from the deposit: whether the Funding Wallet
 * may deposit, the minimum amount, the token it delivers, and whether the
 * transfer pays a Funding Plan with more than two minutes left. Updates when
 * Continue prepares a plan and when the plan passes that cutoff.
 */
export const usePredictDepositConfirmation = (
  transactionMeta: TransactionMeta | undefined,
): PredictDepositConfirmation => {
  const session = useSyncExternalStore(subscribePayDepositSessions, () =>
    findDepositSession(transactionMeta),
  );
  const requiresMfa = useSelector((state: RootState) =>
    selectIsMfaKeyringAddress(state, session?.from),
  );
  const [tick, setTick] = useState(0);

  // Read the clock once and on every render, so a render after the app was
  // in the background sees a plan that expired while timers were paused.
  const now = Date.now();
  const submit =
    session && transactionMeta
      ? checkPayDepositSubmit(session, transactionMeta, now)
      : undefined;
  const cutoff = payDepositPlanCutoff(session);

  // Re-render at the cutoff, and on return from the background, where timers
  // pause. A timer that fires early changes `tick`, which schedules the rest.
  useEffect(() => {
    if (cutoff === undefined || Number.isNaN(cutoff)) {
      return undefined;
    }
    const refresh = (): void => setTick((count) => count + 1);
    const delay = cutoff - Date.now();
    if (delay <= 0) {
      // The cutoff passed between the render and this effect.
      if (submit === 'ready') {
        refresh();
      }
      return undefined;
    }
    const timer = setTimeout(refresh, Math.min(delay + 1, MAX_TIMEOUT_MS));
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        refresh();
      }
    });
    return (): void => {
      clearTimeout(timer);
      subscription.remove();
    };
  }, [cutoff, submit, tick]);

  if (!session || !submit) {
    return { isPredictDeposit: false };
  }
  return {
    isPredictDeposit: true,
    isAccountSupported: !requiresMfa,
    minimumAmountUsd: payDepositMinimumUsd(session.amountPolicy),
    depositToken: toDepositToken(session.network),
    submit,
    reopenAmount: session.reopenAmount === true,
  };
};
