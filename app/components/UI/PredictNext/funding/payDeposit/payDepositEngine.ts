import {
  TransactionStatus,
  type TransactionMeta,
} from '@metamask/transaction-controller';
import { v4 as uuidv4 } from 'uuid';
import Engine from '../../../../../core/Engine';
import ReduxService from '../../../../../core/redux';
import { selectIsMfaKeyringAddress } from '../../../../../selectors/keyringController';
import type { PredictHex, PredictVenueId } from '../../types';
import {
  createEngineDepositDeps,
  type EngineDepositDeps,
  logDepositError,
  readDepositTransactions,
  readDepositWalletAddresses,
} from '../deposit/depositEngine';
import type { PayDepositContinueDeps } from './payDepositTransfer';
import {
  getPayDepositSession,
  updatePayDepositSession,
} from './payDepositSessions';

export const findPayDepositTransaction = (
  transactionId: string,
): TransactionMeta | undefined =>
  readDepositTransactions().find(({ id }) => id === transactionId);

const findPending = (transactionId: string): TransactionMeta => {
  const transaction = findPayDepositTransaction(transactionId);
  if (transaction?.status !== TransactionStatus.unapproved) {
    throw new Error('The deposit transfer is no longer pending');
  }
  return transaction;
};

/**
 * A gas limit for the new call data. The placeholder's estimate priced a
 * transfer of nothing to the sender, which costs less than a transfer to a
 * new address, and a direct route (paying with USDC on the deposit chain)
 * publishes this transaction as it is. When estimation fails, as it does
 * while the wallet holds no USDC there and Pay fills it, the old limit
 * stays: a quote route never publishes this transaction.
 */
const estimateTransferGas = async (
  transaction: TransactionMeta,
  data: PredictHex,
): Promise<string | undefined> => {
  try {
    const { gas, simulationFails } =
      await Engine.context.TransactionController.estimateGasBuffered(
        {
          from: transaction.txParams.from,
          to: transaction.txParams.to,
          data,
          value: '0x0',
        },
        undefined,
        transaction.networkClientId,
      );
    return simulationFails ? undefined : gas;
  } catch (error) {
    logDepositError(error, 'PredictNext: failed to estimate deposit gas');
    return undefined;
  }
};

const restoreRequestId = (
  transactionId: string,
  requestId: string | undefined,
): void => {
  try {
    Engine.context.TransactionController.updateTransactionMetadata({
      transactionId,
      skipResimulate: true,
      callback: (transactionMeta) => {
        transactionMeta.requestId = requestId;
      },
    });
  } catch (error) {
    logDepositError(error, 'PredictNext: failed to restore a request ID');
  }
};

/**
 * Writes the deposit transfer onto the unapproved transaction. The request
 * ID goes first: the resume matchers find a transfer by it, and a transfer
 * with the request ID but the placeholder call data pays no plan, so it
 * matches nothing. `updateEditableParams` then sets the call data, which
 * also refreshes the deposit chain's L1 fee and the simulation. When it
 * fails, the old request ID goes back, so the request ID never names a
 * deposit the call data does not pay.
 */
export const writePayDepositTransfer: PayDepositContinueDeps['writeTransfer'] =
  async ({ transactionId, data, requestId, canWrite }) => {
    const gas = await estimateTransferGas(findPending(transactionId), data);
    if (!canWrite()) {
      throw new Error('The deposit plan can no longer be quoted');
    }
    const { requestId: previousRequestId } = findPending(transactionId);
    const { TransactionController } = Engine.context;
    TransactionController.updateTransactionMetadata({
      transactionId,
      skipResimulate: true,
      callback: (transactionMeta) => {
        transactionMeta.requestId = requestId;
        if (gas) {
          transactionMeta.gasLimitNoBuffer = undefined;
        }
      },
    });
    try {
      await TransactionController.updateEditableParams(transactionId, {
        data,
        ...(gas ? { gas } : {}),
        updateType: false,
      });
    } catch (error) {
      restoreRequestId(transactionId, previousRequestId);
      throw error;
    }
  };

export const createPayDepositSharedDeps = (
  venueId: PredictVenueId,
): EngineDepositDeps =>
  createEngineDepositDeps(venueId, {
    getState: () => ReduxService.store.getState(),
  });

export const createPayDepositContinueDeps = (
  venueId: PredictVenueId,
): PayDepositContinueDeps => ({
  ...createPayDepositSharedDeps(venueId),
  walletAddresses: readDepositWalletAddresses(ReduxService.store.getState()),
  // MetaMask Pay quotes MFA accounts only non-atomic, and an exact output
  // needs an atomic quote.
  requiresMfa: (address) =>
    selectIsMfaKeyringAddress(ReduxService.store.getState(), address),
  newClientOperationId: uuidv4,
  getSession: getPayDepositSession,
  updateSession: updatePayDepositSession,
  writeTransfer: writePayDepositTransfer,
  getTransferRequestId: (transactionId) =>
    findPayDepositTransaction(transactionId)?.requestId,
});
