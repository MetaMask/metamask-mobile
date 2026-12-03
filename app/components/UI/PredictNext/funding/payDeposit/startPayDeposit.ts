import { ORIGIN_METAMASK } from '@metamask/controller-utils';
import { providerErrors } from '@metamask/rpc-errors';
import {
  TransactionType,
  type TransactionMeta,
} from '@metamask/transaction-controller';
import Engine from '../../../../../core/Engine';
import { isUserRejectedError } from '../../../../../util/errorHandling/isUserRejectedError';
import type { PredictDepositNetwork } from '../../config/depositEnvironment';
import type { PredictAmount, PredictHex, PredictVenueId } from '../../types';
import type { SubmittedDepositTransfer } from '../deposit/depositTransferExecutor';
import { hasDispatchedPayRoute } from '../deposit/reconcileDepositTransfer';
import { cancelQuietly, payDeposit } from '../deposit/runDeposit';
import { encodeUsdcTransfer } from '../deposit/usdcTransfer';
import {
  createEngineDepositFunding,
  createPayDepositWorkflowDeps,
  findPayDepositNetworkClientId,
  logPayDepositError,
} from './payDepositEngine';
import {
  addPayDepositSession,
  getPayDepositSession,
  removePayDepositSession,
  type PayDepositSession,
} from './payDepositSessions';

/** Nothing is quoted while the transfer moves no USDC. */
const PLACEHOLDER_AMOUNT = '0.00' as PredictAmount;

export interface StartPayDepositOptions {
  venueId: PredictVenueId;
  /** The Funding Wallet. Before Continue, the placeholder transfer sends it
   * nothing. */
  from: PredictHex;
  network: PredictDepositNetwork;
  /** Opens the deposit screen. Runs before the transaction exists, so the
   * screen's loader shows while it is added. */
  presentConfirmation: () => void;
  /** Leaves the deposit screen when the transaction could not be set up. */
  dismissConfirmation: () => void;
}

const readChainId = (chainId: string | undefined, fallback: number): number => {
  const parsed =
    chainId === undefined ? Number.NaN : Number.parseInt(chainId, 16);
  return Number.isNaN(parsed) ? fallback : parsed;
};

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
  const transaction = transactions.find(({ id }) => id === transactionId);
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

/**
 * Reports the submitted transfer through the deposit workflow: it checks the
 * submitted call data still pays the plan, records the transfer for the
 * session, then reports the hash. A report lost in transit leaves the
 * deposit open for the resume path, as on the deposit screen.
 */
const reportPaid = async (
  session: PayDepositSession | undefined,
  transactionMeta: TransactionMeta,
  txHash: string,
): Promise<void> => {
  if (!session?.deposit || !session.plan) {
    logPayDepositError(
      new Error('A deposit transfer was submitted without a Funding Plan'),
      'PredictNext: refused to report a deposit transfer',
    );
    return;
  }
  const submitted =
    Engine.context.TransactionController.state.transactions.find(
      (transaction) => transaction.id === transactionMeta.id,
    ) ?? transactionMeta;
  const transfer: SubmittedDepositTransfer = {
    txHash: txHash as PredictHex,
    chainId: readChainId(submitted.chainId, session.plan.chainId),
    to: submitted.txParams?.to,
    data: submitted.txParams?.data,
  };
  await payDeposit(
    createPayDepositWorkflowDeps(session, () => ({
      kind: 'submitted',
      transfer,
    })),
    session.deposit,
    session.plan.amount,
  );
};

const rejectTransaction = (transactionId: string): void => {
  try {
    Engine.context.ApprovalController.rejectRequest(
      transactionId,
      providerErrors.userRejectedRequest(),
    );
  } catch (error) {
    logPayDepositError(error, 'PredictNext: failed to reject a deposit');
  }
};

const runPayDeposit = async (
  options: StartPayDepositOptions,
  networkClientId: string,
): Promise<void> => {
  const { venueId, from, network } = options;
  let added: Awaited<
    ReturnType<typeof Engine.context.TransactionController.addTransaction>
  >;
  try {
    added = await Engine.context.TransactionController.addTransaction(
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
        type: TransactionType.predictKalshiDeposit,
      },
    );
  } catch (error) {
    logPayDepositError(error, 'PredictNext: failed to add a deposit transfer');
    options.dismissConfirmation();
    return;
  }
  const { transactionMeta, result } = added;
  addPayDepositSession({
    transactionId: transactionMeta.id,
    venueId,
    from,
    network,
    networkClientId,
  });

  try {
    // Kalshi matches the deposit by its exact amount, so the deposit address
    // must receive exactly that, with no surplus.
    Engine.context.TransactionPayController.setTransactionConfig(
      transactionMeta.id,
      (config) => {
        config.isTrueExactOutput = true;
      },
    );
  } catch (error) {
    logPayDepositError(error, 'PredictNext: failed to set exact output');
    rejectTransaction(transactionMeta.id);
    options.dismissConfirmation();
  }

  let txHash: string;
  try {
    txHash = await result;
  } catch (error) {
    const session = getPayDepositSession(transactionMeta.id);
    removePayDepositSession(transactionMeta.id);
    await settleUnpaid(session, transactionMeta.id, error);
    return;
  }
  const session = getPayDepositSession(transactionMeta.id);
  removePayDepositSession(transactionMeta.id);
  await reportPaid(session, transactionMeta, txHash);
};

/**
 * Starts a deposit paid through MetaMask Pay: opens the deposit screen, adds
 * a placeholder `transfer(fundingWallet, 0)` of the environment's USDC with
 * an exact output, and registers it so Continue can put the Funding Plan in.
 * Runs on until the transaction settles: a submitted transfer is reported,
 * anything else cancels the deposit Continue prepared.
 *
 * Answers false, and does nothing, when the wallet has no network client
 * for the deposit chain.
 */
export const startPayDeposit = (options: StartPayDepositOptions): boolean => {
  const networkClientId = findPayDepositNetworkClientId(
    options.network.chainId,
  );
  if (!networkClientId) {
    return false;
  }
  options.presentConfirmation();
  runPayDeposit(options, networkClientId).catch((error) => {
    logPayDepositError(error, 'PredictNext: the deposit flow threw');
  });
  return true;
};
