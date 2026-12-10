import { ORIGIN_METAMASK, toHex } from '@metamask/controller-utils';
import { providerErrors } from '@metamask/rpc-errors';
import {
  TransactionStatus,
  TransactionType,
  type Result as AddedTransaction,
  type TransactionMeta,
} from '@metamask/transaction-controller';
import Engine from '../../../../../core/Engine';
import { isUserRejectedError } from '../../../../../util/errorHandling/isUserRejectedError';
import type { PredictDepositNetwork } from '../../config/depositEnvironment';
import {
  classifyPayDepositSubmitError,
  notifyPayDepositFailed,
  notifyPayDepositUnknown,
  notifyPayDepositSigningRefused,
  watchPayDepositSubmission,
  type PayDepositSubmissionObserver,
} from '../../notifications/payDepositToasts';
import type {
  PredictAmount,
  PredictDepositOperation,
  PredictFundingPlan,
  PredictHex,
  PredictVenueId,
} from '../../types';
import {
  depositTransferRequestId,
  type SubmittedDepositTransfer,
} from '../deposit/depositTransferExecutor';
import {
  clearSessionDepositTransfer,
  hasDispatchedPayRoute,
  isValidTxHash,
  recordSessionDepositTransfer,
} from '../deposit/reconcileDepositTransfer';
import { readDepositSigningRefusal } from '../deposit/depositRefusal';
import { cancelQuietly, payDeposit, paysPlan } from '../deposit/runDeposit';
import { encodeUsdcTransfer } from '../deposit/usdcTransfer';
import {
  createEngineDepositFunding,
  createPayDepositSharedDeps,
  findPayDepositNetworkClientId,
  findPayDepositTransaction,
  logPayDepositError,
} from './payDepositEngine';
import {
  addPayDepositSession,
  getPayDepositSession,
  listPayDepositSessions,
  removePayDepositSession,
  type PayDepositSession,
} from './payDepositSessions';
import { findPayDepositVenue, type PayDepositVenue } from './payDepositVenues';

/** Nothing is quoted while the transfer moves no USDC. */
const PLACEHOLDER_AMOUNT = '0.00' as PredictAmount;

/** How many times to look for a transfer's approval request before giving
 * up. The transaction controller adds it a few microtasks after
 * `addTransaction` resolves. */
const APPROVAL_REQUEST_CHECKS = 5;

export interface StartPayDepositOptions {
  venueId: PredictVenueId;
  /** The Funding Wallet, which the placeholder transfer sends nothing. */
  from: PredictHex;
  network: PredictDepositNetwork;
  /** Resolves with the open confirmation, or nothing if navigation was cancelled. */
  presentConfirmation: (
    earlierSessionIds: readonly string[],
  ) => Promise<OpenPayDepositConfirmation | undefined>;
  /** The failure toast starts a fresh navigation attempt when tapped. */
  retry: (isFailedConfirmationOpen: () => boolean) => void;
}

export interface OpenPayDepositConfirmation {
  isOpen: () => boolean;
  dismiss: () => void;
}

/** Set from the screen opening until its transfer has a session, or could
 * not get one. */
let starting = false;

/** Cancels the deposit the screen prepared, if any: the user closed the
 * screen, rejected, or the transfer failed before its route went out. A
 * route that went out may still pay the deposit, so it stays open for the
 * resume path and the Predict API. */
const settleUnpaid = async (
  session: PayDepositSession | undefined,
  transactionId: string,
  error: unknown,
): Promise<void> => {
  if (!isUserRejectedError(error, '')) {
    logPayDepositError(error, 'PredictNext: the deposit transfer failed');
  }
  if (!session?.deposit) {
    return;
  }
  const { transactions } = Engine.context.TransactionController.state;
  const transaction = findPayDepositTransaction(transactionId);
  if (transaction && hasDispatchedPayRoute(transaction, transactions)) {
    return;
  }
  await cancelQuietly(
    {
      funding: createEngineDepositFunding(session.venueId),
      logError: logPayDepositError,
    },
    session.deposit,
  );
};

/** The deposit's Funding Plan when the transfer carries the deposit's request
 * ID and its call data pays the plan. */
const planPaidBy = (
  deposit: PredictDepositOperation,
  transaction: TransactionMeta,
  transfer: SubmittedDepositTransfer,
): PredictFundingPlan | undefined => {
  const { next } = deposit;
  if (
    next?.kind !== 'wallet_transfer' ||
    transaction.requestId !== depositTransferRequestId(deposit.operationId)
  ) {
    return undefined;
  }
  const { kind: _kind, ...plan } = next;
  return paysPlan(transfer, plan) ? plan : undefined;
};

/** Reports the transfer through the deposit workflow, which checks its call
 * data pays the deposit's plan again, records it for the session, then
 * reports the hash. No executor: the confirmation already sent it. */
const reportTransfer = async (
  session: PayDepositSession,
  deposit: PredictDepositOperation,
  plan: PredictFundingPlan,
  transfer: SubmittedDepositTransfer,
  submission: PayDepositSubmissionObserver | undefined,
): Promise<void> => {
  const { venueId } = session;
  await payDeposit(
    {
      ...createPayDepositSharedDeps(venueId),
      network: session.network,
      from: session.from,
      isUserRejection: (error) => isUserRejectedError(error, ''),
      findExistingTransfer: () => ({ kind: 'submitted', transfer }),
      onTransferSubmitted: ({ transfer: submitted, ...key }) => {
        recordSessionDepositTransfer({ ...key, venueId }, submitted);
        submission?.showPending({
          hash: submitted.txHash,
          chainId: toHex(submitted.chainId),
        });
      },
      onTransferReported: (key) => {
        clearSessionDepositTransfer({ ...key, venueId });
      },
    },
    deposit,
    plan.amount,
  );
};

/**
 * Reports a submitted transfer. A report lost in transit leaves the deposit
 * open for the resume path, as on the deposit screen.
 *
 * A transfer the wallet no longer holds leaves the deposit open: it may pay
 * it. Without a checked plan in the session, the transfer is reported only
 * when it carries the deposit's request ID and its call data pays the
 * deposit's plan; otherwise the deposit is cancelled.
 */
const reportPaid = async (
  session: PayDepositSession | undefined,
  transactionId: string,
  txHash: string,
  submission: PayDepositSubmissionObserver | undefined,
): Promise<void> => {
  const deposit = session?.deposit;
  if (!session || !deposit) {
    logPayDepositError(
      new Error('A deposit transfer was submitted with no deposit'),
      'PredictNext: the deposit transfer failed',
    );
    return;
  }
  const submitted = findPayDepositTransaction(transactionId);
  if (!submitted) {
    if (submission && !submission.isResolved()) {
      notifyPayDepositUnknown(transactionId, {
        hash: txHash,
        chainId: toHex(session.network.chainId),
      });
    }
    logPayDepositError(
      new Error('The submitted deposit transfer is not in the wallet'),
      'PredictNext: kept the deposit open for the resume path',
    );
    return;
  }
  const transfer: SubmittedDepositTransfer = {
    txHash: txHash as PredictHex,
    chainId: Number.parseInt(submitted.chainId, 16),
    to: submitted.txParams.to,
    data: submitted.txParams.data,
  };
  const plan = session.plan ?? planPaidBy(deposit, submitted, transfer);
  if (!plan) {
    await settleUnpaid(
      session,
      transactionId,
      new Error('A submitted deposit transfer pays no Funding Plan'),
    );
    return;
  }
  await reportTransfer(session, deposit, plan, transfer, submission);
};

/** Keep Track useful even if the Pay parent is later removed from the wallet. */
const getTransactionTrackingHash = (
  transaction: TransactionMeta | undefined,
) => {
  if (isValidTxHash(transaction?.hash)) {
    return { hash: transaction.hash, chainId: transaction.chainId };
  }
  const { sourceHash, chainId } = transaction?.metamaskPay ?? {};
  return isValidTxHash(sourceHash) && chainId
    ? { hash: sourceHash, chainId }
    : undefined;
};

const waitForNextTask = async (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, 0));

/** Rejects the transfer's approval request, so its `result` rejects. Waits
 * briefly for a request the transaction controller has not added yet. A
 * transfer left with no request cannot be approved, so it never moves funds. */
const rejectTransaction = async (transactionId: string): Promise<void> => {
  const { ApprovalController } = Engine.context;
  for (let check = 0; check < APPROVAL_REQUEST_CHECKS; check += 1) {
    if (ApprovalController.hasRequest({ id: transactionId })) {
      try {
        ApprovalController.rejectRequest(
          transactionId,
          providerErrors.userRejectedRequest(),
        );
      } catch (error) {
        logPayDepositError(error, 'PredictNext: failed to reject a deposit');
      }
      return;
    }
    await waitForNextTask();
  }
  logPayDepositError(
    new Error('The deposit transfer has no approval request'),
    'PredictNext: failed to reject a deposit',
  );
};

/** Rejects every earlier transfer still waiting for approval, so only one
 * deposit transfer can be approved. Each one's flow cancels its deposit. */
const rejectEarlierTransfers = async (
  unapproved: readonly PayDepositSession[],
): Promise<void> => {
  await Promise.all(
    unapproved.map(async ({ transactionId }) =>
      rejectTransaction(transactionId),
    ),
  );
};

const addPlaceholderTransfer = async (
  { from, network }: StartPayDepositOptions,
  venue: PayDepositVenue,
  networkClientId: string,
): Promise<AddedTransaction | undefined> => {
  try {
    return await Engine.context.TransactionController.addTransaction(
      {
        from,
        to: network.usdc.address,
        data: encodeUsdcTransfer(from, PLACEHOLDER_AMOUNT),
        value: '0x0',
      },
      {
        networkClientId,
        origin: ORIGIN_METAMASK,
        isInternal: true,
        type: venue.transactionType,
      },
    );
  } catch (error) {
    logPayDepositError(error, 'PredictNext: failed to add a deposit transfer');
    return undefined;
  }
};

interface OpenedPayDeposit {
  transactionId: string;
  result: Promise<string>;
  isConfirmationOpen: () => boolean;
}

/** Opens the screen, adds the placeholder transfer and registers its
 * session. Answers the transfer, or nothing after leaving the screen. */
const openPayDeposit = async (
  options: StartPayDepositOptions,
  venue: PayDepositVenue,
  networkClientId: string,
): Promise<OpenedPayDeposit | undefined> => {
  const earlier = listPayDepositSessions().filter(
    ({ transactionId }) =>
      findPayDepositTransaction(transactionId)?.status ===
      TransactionStatus.unapproved,
  );
  const presenting = options.presentConfirmation(
    earlier.map(({ transactionId }) => transactionId),
  );
  // The confirmation may be waiting for these approvals to clear.
  const rejecting = rejectEarlierTransfers(earlier).catch((error) => {
    logPayDepositError(error, 'PredictNext: failed to reject earlier deposits');
  });
  const confirmation = await presenting;
  if (!confirmation) {
    return undefined;
  }
  await rejecting;
  if (!confirmation.isOpen()) {
    confirmation.dismiss();
    return undefined;
  }
  const added = await addPlaceholderTransfer(options, venue, networkClientId);
  if (!added) {
    confirmation.dismiss();
    return undefined;
  }
  const { transactionMeta, result } = added;
  if (!confirmation.isOpen()) {
    // The controller finished adding the transfer after the user left.
    result.catch(() => undefined);
    await rejectTransaction(transactionMeta.id);
    confirmation.dismiss();
    return undefined;
  }
  try {
    Engine.context.TransactionPayController.setTransactionConfig(
      transactionMeta.id,
      (config) => {
        config.isTrueExactOutput = venue.isTrueExactOutput;
      },
    );
  } catch (error) {
    logPayDepositError(error, 'PredictNext: failed to set exact output');
    result.catch(() => undefined);
    await rejectTransaction(transactionMeta.id);
    confirmation.dismiss();
    return undefined;
  }
  const { venueId, from, network } = options;
  addPayDepositSession({
    transactionId: transactionMeta.id,
    venueId,
    from,
    network,
    networkClientId,
  });
  return {
    transactionId: transactionMeta.id,
    result,
    isConfirmationOpen: confirmation.isOpen,
  };
};

const runPayDeposit = async (
  options: StartPayDepositOptions,
  venue: PayDepositVenue,
  networkClientId: string,
): Promise<void> => {
  let opened: OpenedPayDeposit | undefined;
  try {
    opened = await openPayDeposit(options, venue, networkClientId);
  } finally {
    starting = false;
  }
  if (!opened) {
    return;
  }
  const { transactionId, result, isConfirmationOpen } = opened;
  let session: PayDepositSession | undefined;
  const submission =
    venue.transactionType === TransactionType.predictKalshiDeposit
      ? watchPayDepositSubmission(
          transactionId,
          () =>
            (session ?? getPayDepositSession(transactionId))?.deposit
              ?.operationId,
        )
      : undefined;
  let txHash: string;
  try {
    try {
      txHash = await result;
    } catch (error) {
      session = getPayDepositSession(transactionId);
      removePayDepositSession(transactionId);
      const transaction = findPayDepositTransaction(transactionId);
      const trackingHash = submission?.getTrackingHash();
      const refusal = readDepositSigningRefusal(error);
      if (refusal) {
        const cancelled =
          !session?.deposit ||
          (await cancelQuietly(
            {
              funding: createEngineDepositFunding(session.venueId),
              logError: logPayDepositError,
            },
            session.deposit,
          ));
        notifyPayDepositSigningRefused(refusal, cancelled, options.from, () =>
          options.retry(isConfirmationOpen),
        );
        return;
      }
      const outcome =
        submission && session?.deposit
          ? classifyPayDepositSubmitError(
              error,
              transaction,
              Engine.context.TransactionController.state.transactions,
              Boolean(trackingHash),
            )
          : undefined;
      if (outcome === 'unknown') {
        if (!submission?.isResolved()) {
          notifyPayDepositUnknown(
            transactionId,
            getTransactionTrackingHash(transaction) ?? trackingHash,
          );
        }
        return;
      }
      await settleUnpaid(session, transactionId, error);
      if (outcome === 'failed') {
        notifyPayDepositFailed(options.from, () =>
          options.retry(isConfirmationOpen),
        );
      }
      return;
    }
    session = getPayDepositSession(transactionId);
    removePayDepositSession(transactionId);
    await reportPaid(session, transactionId, txHash, submission);
  } finally {
    submission?.stop();
  }
};

/**
 * Starts a deposit paid through MetaMask Pay: opens the deposit screen, adds
 * a placeholder `transfer(fundingWallet, 0)` of the environment's USDC with
 * the Venue's transaction type and exact output, and registers it so
 * Continue can put the Funding Plan in. Runs on until the transaction
 * settles: report a submitted transfer, cancel a known unpaid deposit, or
 * leave an uncertain publish open for reconciliation.
 *
 * One deposit transfer at a time. A start while another is still opening
 * does nothing and answers true; its screen is opening. A start
 * after that rejects any earlier transfer still waiting for approval before
 * adding its own.
 *
 * Answers false, and does nothing, for a Venue that takes no MetaMask Pay
 * deposits or without a network client for the chain.
 */
export const startPayDeposit = (options: StartPayDepositOptions): boolean => {
  if (starting) {
    return true;
  }
  const venue = findPayDepositVenue(options.venueId);
  const networkClientId = findPayDepositNetworkClientId(
    options.network.chainId,
  );
  if (!venue || !networkClientId) {
    return false;
  }
  starting = true;
  runPayDeposit(options, venue, networkClientId).catch((error) => {
    logPayDepositError(error, 'PredictNext: the deposit flow threw');
  });
  return true;
};
