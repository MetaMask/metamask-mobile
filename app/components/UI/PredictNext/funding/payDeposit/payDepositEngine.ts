import { toHex } from '@metamask/controller-utils';
import { v4 as uuidv4 } from 'uuid';
import Engine from '../../../../../core/Engine';
import ReduxService from '../../../../../core/redux';
import { selectInternalAccounts } from '../../../../../selectors/accountsController';
import { selectIsMfaKeyringAddress } from '../../../../../selectors/keyringController';
import { isUserRejectedError } from '../../../../../util/errorHandling/isUserRejectedError';
import { ensureError } from '../../../../../util/errorUtils';
import Logger from '../../../../../util/Logger';
import type { PredictHex, PredictVenueId } from '../../types';
import type {
  DepositFunding,
  DepositWorkflowDeps,
} from '../deposit/runDeposit';
import {
  clearSessionDepositTransfer,
  recordSessionDepositTransfer,
} from '../deposit/reconcileDepositTransfer';
import type { PayDepositContinueDeps } from './payDepositTransfer';
import {
  getPayDepositSession,
  updatePayDepositSession,
  type PayDepositSession,
} from './payDepositSessions';

/** Reads of a new deposit while the venue prepares its address: about ten
 * seconds, as on the deposit screen. */
const ADDRESS_POLL = { intervalMs: 2_000, attempts: 5 };

export const logPayDepositError = (error: unknown, message: string): void => {
  Logger.error(ensureError(error, 'PredictNext.deposit'), message);
};

/** The wallet's network client for a chain, or nothing when it has none. */
export const findPayDepositNetworkClientId = (
  chainId: number,
): string | undefined => {
  try {
    return (
      Engine.context.NetworkController.findNetworkClientIdByChainId(
        toHex(chainId),
      ) || undefined
    );
  } catch {
    return undefined;
  }
};

/** The deposit routes of `PredictFundingService`, bound to one Venue. The
 * Continue press is the user's approval to sign the deposit request. */
export const createEngineDepositFunding = (
  venueId: PredictVenueId,
): DepositFunding => ({
  prepareDeposit: async (params) =>
    Engine.controllerMessenger.call(
      'PredictFundingService:prepareDeposit',
      venueId,
      params,
      { kind: 'user-approved' },
    ),
  getDeposit: async (operationId) =>
    Engine.controllerMessenger.call(
      'PredictFundingService:getDeposit',
      venueId,
      operationId,
    ),
  listOpenDeposits: async () =>
    Engine.controllerMessenger.call(
      'PredictFundingService:listOpenDeposits',
      venueId,
    ),
  reportDepositTransfer: async (operationId, params) =>
    Engine.controllerMessenger.call(
      'PredictFundingService:reportDepositTransfer',
      venueId,
      operationId,
      params,
    ),
  cancelDeposit: async (operationId) =>
    Engine.controllerMessenger.call(
      'PredictFundingService:cancelDeposit',
      venueId,
      operationId,
    ),
});

const readWalletAddresses = (): string[] =>
  selectInternalAccounts(ReduxService.store.getState()).map(
    (account) => account.address,
  );

const wait = async (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

const findTransaction = (transactionId: string) =>
  Engine.context.TransactionController.state.transactions.find(
    (transaction) => transaction.id === transactionId,
  );

/**
 * A gas limit for the new call data. The placeholder's estimate priced a
 * transfer of nothing to the sender, which costs less than a transfer to a
 * new address, and a direct route (paying with USDC on the deposit chain)
 * publishes this transaction as it is. When estimation fails, as it does
 * while the wallet holds no USDC there and Pay fills it, the old limit
 * stays: a quote route never publishes this transaction.
 */
const estimateTransferGas = async (
  transactionId: string,
  data: PredictHex,
): Promise<string | undefined> => {
  const transaction = findTransaction(transactionId);
  if (!transaction) {
    return undefined;
  }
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
    logPayDepositError(error, 'PredictNext: failed to estimate deposit gas');
    return undefined;
  }
};

/**
 * Writes the deposit transfer onto the unapproved transaction. The request
 * ID goes first: the resume matchers find a transfer by it, and a transfer
 * with the request ID but the placeholder call data pays no plan, so it
 * matches nothing. `updateEditableParams` then sets the call data, which
 * also refreshes the deposit chain's L1 fee and the simulation.
 */
export const writePayDepositTransfer: PayDepositContinueDeps['writeTransfer'] =
  async ({ transactionId, data, requestId }) => {
    if (!findTransaction(transactionId)) {
      throw new Error('The deposit transfer is no longer pending');
    }
    const gas = await estimateTransferGas(transactionId, data);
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
    await TransactionController.updateEditableParams(transactionId, {
      data,
      ...(gas ? { gas } : {}),
      updateType: false,
    });
  };

export const createPayDepositContinueDeps = (
  venueId: PredictVenueId,
): PayDepositContinueDeps => ({
  funding: createEngineDepositFunding(venueId),
  walletAddresses: readWalletAddresses(),
  requiresMfa: (address) =>
    selectIsMfaKeyringAddress(ReduxService.store.getState(), address),
  now: Date.now,
  wait,
  addressPoll: ADDRESS_POLL,
  newClientOperationId: uuidv4,
  logError: logPayDepositError,
  getSession: getPayDepositSession,
  updateSession: updatePayDepositSession,
  writeTransfer: writePayDepositTransfer,
});

/** The deposit workflow's dependencies for reporting a submitted transfer.
 * No executor: the confirmation already sent the transfer. */
export const createPayDepositWorkflowDeps = (
  session: PayDepositSession,
  findExistingTransfer: DepositWorkflowDeps['findExistingTransfer'],
): DepositWorkflowDeps => ({
  funding: createEngineDepositFunding(session.venueId),
  network: session.network,
  from: session.from,
  walletAddresses: readWalletAddresses(),
  now: Date.now,
  wait,
  addressPoll: ADDRESS_POLL,
  isUserRejection: (error) => isUserRejectedError(error, ''),
  logError: logPayDepositError,
  findExistingTransfer,
  onTransferSubmitted: ({ operationId, from, plan, transfer }) => {
    recordSessionDepositTransfer(
      { venueId: session.venueId, operationId, from, plan },
      transfer,
    );
  },
  onTransferReported: ({ operationId, from, plan }) => {
    clearSessionDepositTransfer({
      venueId: session.venueId,
      operationId,
      from,
      plan,
    });
  },
});
