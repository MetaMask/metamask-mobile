import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from 'react-redux';
import { providerErrors } from '@metamask/rpc-errors';
import { TransactionStatus } from '@metamask/transaction-controller';
import { v4 as uuidv4 } from 'uuid';
import Engine from '../../../../../../core/Engine';
import Logger from '../../../../../../util/Logger';
import { ensureError } from '../../../../../../util/errorUtils';
import { isUserRejectedError } from '../../../../../../util/errorHandling/isUserRejectedError';
import { DevLogger } from '../../../../../../core/SDKConnect/utils/DevLogger';
import type { RootState } from '../../../../../../reducers';
import { selectInternalAccounts } from '../../../../../../selectors/accountsController';
import { useConfirmNavigation } from '../../../../../Views/confirmations/hooks/useConfirmNavigation';
import {
  BASE_DEPOSIT_NETWORK,
  getPredictDepositTestAddress,
  type PredictDepositEnvironment,
} from '../../../config/depositEnvironment';
import { PredictError, PredictErrorCode } from '../../../errors';
import {
  canReuseClientOperationId,
  clearSessionDepositTransfer,
  clearSessionDepositTransfersForOperation,
  continueDeposit,
  createSimulatedTransferExecutor,
  createWalletTransferExecutor,
  findMatchingDepositTransaction,
  findMatchingUnapprovedDepositTransactions,
  getSessionDepositTransfer,
  isKnownFailedDepositHash,
  recordSessionDepositTransfer,
  startDeposit,
  waitForPendingDepositTransaction,
  type DepositOutcome,
  type DepositTransactionMessenger,
  type DepositTransferExecutor,
  type DepositWorkflowDeps,
  type ExistingDepositTransfer,
} from '../../../funding';
import type {
  PredictAmount,
  PredictDepositOperation,
  PredictEntityId,
  PredictFundingPlan,
  PredictHex,
  PredictTimestamp,
  PredictVenueId,
} from '../../../types';
import { findNetworkClientId } from './useUsdcBalance';

/** Reads of a new deposit while the venue prepares its address: about ten
 * seconds at the default interval. */
const ADDRESS_POLL_ATTEMPTS = 5;

/** Lifetime of a synthetic Base mainnet plan in dev test-address POC mode. */
const TEST_PLAN_TTL_MS = 15 * 60_000;

/**
 * Local dev-only funding adapter used when `MM_PREDICT_DEPOSIT_TEST_ADDRESS`
 * is active. Builds a Base mainnet USDC plan targeting `testAddress` and logs
 * the submitted hash locally without calling dev `predict-api` (whose sandbox
 * routes expect Base Sepolia `84532` and reject `8453` hashes).
 */
const createTestAddressDepositFunding = (
  testAddress: PredictHex,
): DepositWorkflowDeps['funding'] => {
  const operations = new Map<string, PredictDepositOperation>();
  const makeOperation = (
    operationId: string,
    amount: PredictAmount,
  ): PredictDepositOperation => {
    const now = Date.now();
    const createdAt = new Date(now).toISOString() as PredictTimestamp;
    const planExpiresAt = new Date(
      now + TEST_PLAN_TTL_MS,
    ).toISOString() as PredictTimestamp;
    return {
      operationId: operationId as PredictEntityId,
      status: 'awaiting_transfer',
      amount,
      chainId: BASE_DEPOSIT_NETWORK.chainId,
      tokenContract: BASE_DEPOSIT_NETWORK.usdc.address,
      depositAddress: testAddress,
      planExpiresAt,
      txHash: null,
      createdAt,
      next: {
        kind: 'wallet_transfer',
        chainId: BASE_DEPOSIT_NETWORK.chainId,
        tokenContract: BASE_DEPOSIT_NETWORK.usdc.address,
        amount,
        depositAddress: testAddress,
        planExpiresAt,
      },
    };
  };

  return {
    prepareDeposit: async ({ amount, clientOperationId }) => {
      const operationId = `test-exact-output:${clientOperationId}`;
      const operation = makeOperation(operationId, amount);
      operations.set(operationId, operation);
      return operation;
    },
    getDeposit: async (operationId) => {
      const existing = operations.get(operationId);
      if (!existing) {
        throw PredictError.from(PredictErrorCode.DEPOSIT_FAILED);
      }
      return existing;
    },
    listOpenDeposits: async () => [],
    reportDepositTransfer: async (operationId, { txHash, chainId }) => {
      DevLogger.log(
        'PredictNext: test-address Base mainnet deposit transfer submitted',
        {
          operationId,
          txHash,
          chainId,
          depositAddress: testAddress,
        },
      );
      const existing =
        operations.get(operationId) ??
        makeOperation(operationId, '0.00' as PredictAmount);
      const reported: PredictDepositOperation = {
        ...existing,
        status: 'processing',
        txHash,
        next: null,
      };
      operations.set(operationId, reported);
      return reported;
    },
    cancelDeposit: async (operationId) => {
      const existing =
        operations.get(operationId) ??
        makeOperation(operationId, '0.00' as PredictAmount);
      const cancelled: PredictDepositOperation = {
        ...existing,
        status: 'cancelled',
        next: null,
      };
      operations.delete(operationId);
      return cancelled;
    },
  };
};

interface UseDepositFlowOptions {
  venueId: PredictVenueId;
  environment: PredictDepositEnvironment | undefined;
  /** The Funding Wallet's address; nothing runs without one. */
  fundingWallet: PredictHex | undefined;
  /** How often to read a new deposit while its address is prepared. */
  addressPollIntervalMs: number;
}

const logError = (error: unknown, message: string): void => {
  Logger.error(ensureError(error, 'PredictNext.deposit'), message);
};

const extractPlanFromDeposit = (
  deposit: PredictDepositOperation,
): PredictFundingPlan | undefined =>
  deposit.next?.kind === 'wallet_transfer'
    ? {
        chainId: deposit.next.chainId,
        tokenContract: deposit.next.tokenContract,
        amount: deposit.next.amount,
        depositAddress: deposit.next.depositAddress,
        planExpiresAt: deposit.next.planExpiresAt,
      }
    : undefined;

const rejectUnapprovedTransaction = (txId: string): void => {
  const { ApprovalController } = Engine.context;
  if (!ApprovalController?.rejectRequest) {
    return;
  }
  if (
    typeof ApprovalController.hasRequest === 'function' &&
    !ApprovalController.hasRequest({ id: txId })
  ) {
    return;
  }
  try {
    ApprovalController.rejectRequest(
      txId,
      providerErrors.userRejectedRequest(),
    );
  } catch (error) {
    logError(
      error,
      'PredictNext: failed to reject an unapproved deposit transaction',
    );
  }
};

/**
 * Connects the deposit screen to the deposit workflow (`funding/deposit`).
 * The workflow owns the order of the steps and every check; this hook
 * supplies its dependencies from the Engine and the store at the moment the
 * user acts, and answers each run's outcome to the screen.
 *
 * One Client Operation ID per deposit: a retry of the same amount after a
 * prepare that failed without an answer reuses it, so a lost answer never
 * creates a second deposit; every other retry makes a new one.
 */
export const useDepositFlow = ({
  venueId,
  environment,
  fundingWallet,
  addressPollIntervalMs,
}: UseDepositFlowOptions) => {
  const store = useStore<RootState>();
  const { navigateToConfirmation } = useConfirmNavigation();
  const [isWorking, setIsWorking] = useState(false);
  const isMountedRef = useRef(true);
  const isWorkingRef = useRef(false);
  const clientOperationRef = useRef<{ amount: string; id: string } | null>(
    null,
  );

  useEffect(
    () => () => {
      isMountedRef.current = false;
    },
    [],
  );

  const executor = useMemo<DepositTransferExecutor | undefined>(() => {
    if (!environment) {
      return undefined;
    }
    return environment.transferMode === 'wallet'
      ? createWalletTransferExecutor({
          findNetworkClientId: (chainId) =>
            findNetworkClientId(Number.parseInt(chainId, 16)),
          addTransaction: (params, options) =>
            Engine.context.TransactionController.addTransaction(
              params,
              options,
            ),
          getTransaction: (id) =>
            Engine.context.TransactionController.state.transactions.find(
              (transaction) => transaction.id === id,
            ),
          // Kalshi matches the deposit by its exact amount, so the recipient
          // must receive the exact USDC amount with no surplus.
          setTransactionConfig: (transactionId) =>
            Engine.context.TransactionPayController.setTransactionConfig(
              transactionId,
              (config) => {
                config.isTrueExactOutput = true;
              },
            ),
          // The bottom-sheet confirmation goes back to this screen when
          // the user confirms or rejects; the full-screen one would leave
          // Predict for Activity.
          presentConfirmation: () =>
            navigateToConfirmation({ forceBottomSheet: true }),
        })
      : createSimulatedTransferExecutor({
          log: (message, details) => DevLogger.log(message, details),
        });
  }, [environment, navigateToConfirmation]);

  const buildDeps = useCallback(
    (
      from: PredictHex,
      resolvedEnvironment: PredictDepositEnvironment | undefined,
      resolvedExecutor: DepositTransferExecutor | undefined,
    ): DepositWorkflowDeps => {
      const testAddress = getPredictDepositTestAddress();
      const walletAddresses = selectInternalAccounts(store.getState()).map(
        (account) => account.address,
      );
      const funding: DepositWorkflowDeps['funding'] = testAddress
        ? createTestAddressDepositFunding(testAddress)
        : {
            prepareDeposit: (params) =>
              Engine.controllerMessenger.call(
                'PredictFundingService:prepareDeposit',
                venueId,
                params,
                {
                  kind: 'user-approved',
                },
              ),
            getDeposit: (operationId) =>
              Engine.controllerMessenger.call(
                'PredictFundingService:getDeposit',
                venueId,
                operationId,
              ),
            listOpenDeposits: () =>
              Engine.controllerMessenger.call(
                'PredictFundingService:listOpenDeposits',
                venueId,
              ),
            reportDepositTransfer: (operationId, params) =>
              Engine.controllerMessenger.call(
                'PredictFundingService:reportDepositTransfer',
                venueId,
                operationId,
                params,
              ),
            cancelDeposit: (operationId) =>
              Engine.controllerMessenger.call(
                'PredictFundingService:cancelDeposit',
                venueId,
                operationId,
              ),
          };
      return {
        funding,
        executor: resolvedExecutor,
        network: resolvedEnvironment?.network,
        from,
        // Allow a tester's own secondary wallet account as the POC destination
        // without relaxing checkDepositPlan's production own-account guard.
        walletAddresses: testAddress
          ? walletAddresses.filter(
              (address) => address.toLowerCase() !== testAddress.toLowerCase(),
            )
          : walletAddresses,
        now: Date.now,
        wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
        addressPoll: {
          intervalMs: addressPollIntervalMs,
          attempts: ADDRESS_POLL_ATTEMPTS,
        },
        isUserRejection: (error) => isUserRejectedError(error, ''),
        logError,
        findExistingTransfer: ({
          operationId,
          from: sender,
          plan,
          createdAt,
        }): ExistingDepositTransfer | undefined => {
          const transactions =
            Engine.context.TransactionController.state.transactions ?? [];
          const matched = findMatchingDepositTransaction({
            transactions,
            from: sender,
            plan,
            createdAt,
            operationId,
          });
          if (matched?.kind === 'submitted') {
            return matched;
          }
          if (matched?.kind === 'pending') {
            return {
              kind: 'pending',
              status: matched.transactionMeta.status,
              wait: () =>
                waitForPendingDepositTransaction({
                  txId: matched.transactionMeta.id,
                  fallbackChainId: plan.chainId,
                  shouldPresentConfirmation:
                    matched.transactionMeta.status ===
                    TransactionStatus.unapproved,
                  presentConfirmation: () =>
                    navigateToConfirmation({ forceBottomSheet: true }),
                  getTransaction: (id) =>
                    Engine.context.TransactionController.state.transactions.find(
                      (transaction) => transaction.id === id,
                    ),
                  messenger:
                    Engine.controllerMessenger as unknown as DepositTransactionMessenger,
                }),
              cancel:
                matched.transactionMeta.status === TransactionStatus.unapproved
                  ? () =>
                      rejectUnapprovedTransaction(matched.transactionMeta.id)
                  : undefined,
            };
          }
          const sessionTransfer = getSessionDepositTransfer({
            venueId,
            operationId,
            from: sender,
            plan,
          });
          if (
            sessionTransfer &&
            !isKnownFailedDepositHash(transactions, sessionTransfer.txHash)
          ) {
            return { kind: 'submitted', transfer: sessionTransfer };
          }
          return undefined;
        },
        onTransferSubmitted: ({
          operationId,
          from: sender,
          plan,
          transfer,
        }) => {
          recordSessionDepositTransfer(
            { venueId, operationId, from: sender, plan },
            transfer,
          );
        },
        onTransferReported: ({ operationId, from: sender, plan }) => {
          clearSessionDepositTransfer({
            venueId,
            operationId,
            from: sender,
            plan,
          });
        },
      };
    },
    [addressPollIntervalMs, navigateToConfirmation, store, venueId],
  );

  /** Whether an open deposit already has a submitted or committed transfer waiting to finish and report. */
  const hasSubmittedTransfer = useCallback(
    (deposit: PredictDepositOperation | null): boolean => {
      if (
        !deposit ||
        !fundingWallet ||
        deposit.status !== 'awaiting_transfer'
      ) {
        return false;
      }
      const plan = extractPlanFromDeposit(deposit);
      if (!plan) {
        return false;
      }
      const transactions =
        Engine.context.TransactionController.state.transactions ?? [];
      const matched = findMatchingDepositTransaction({
        transactions,
        from: fundingWallet,
        plan,
        createdAt: deposit.createdAt,
        operationId: deposit.operationId,
      });
      if (
        matched?.kind === 'submitted' ||
        (matched?.kind === 'pending' &&
          matched.transactionMeta.status !== TransactionStatus.unapproved)
      ) {
        return true;
      }
      const sessionTransfer = getSessionDepositTransfer({
        venueId,
        operationId: deposit.operationId,
        from: fundingWallet,
        plan,
      });
      return Boolean(
        sessionTransfer &&
          !isKnownFailedDepositHash(transactions, sessionTransfer.txHash),
      );
    },
    [fundingWallet, venueId],
  );

  const run = useCallback(
    async (
      work: (deps: DepositWorkflowDeps) => Promise<DepositOutcome>,
      { requireEnvironment = true }: { requireEnvironment?: boolean } = {},
    ): Promise<DepositOutcome | undefined> => {
      if (
        !fundingWallet ||
        isWorkingRef.current ||
        (requireEnvironment && (!environment || !executor))
      ) {
        return undefined;
      }
      isWorkingRef.current = true;
      setIsWorking(true);
      let outcome: DepositOutcome;
      try {
        outcome = await work(buildDeps(fundingWallet, environment, executor));
      } catch (error) {
        // The workflow answers every expected failure; this is a bug guard.
        logError(error, 'PredictNext: the deposit workflow threw');
        outcome = {
          kind: 'failed',
          stage: 'prepare',
          error: PredictError.from(PredictErrorCode.UNKNOWN),
        };
      } finally {
        isWorkingRef.current = false;
      }
      if (!canReuseClientOperationId(outcome)) {
        clientOperationRef.current = null;
      }
      if (isMountedRef.current) {
        setIsWorking(false);
      }
      return outcome;
    },
    [buildDeps, environment, executor, fundingWallet],
  );

  /** Starts and pays a deposit of `amount`. The press that calls it is the
   * user's approval to sign the deposit request. */
  const start = useCallback(
    (amount: PredictAmount) =>
      run(
        (deps) => {
          if (clientOperationRef.current?.amount !== amount) {
            clientOperationRef.current = { amount, id: uuidv4() };
          }
          return startDeposit(deps, {
            amount,
            clientOperationId: clientOperationRef.current.id,
          });
        },
        { requireEnvironment: true },
      ),
    [run],
  );

  /** Pays an open deposit the user chose to continue, after re-reading its live state. */
  const payOpenDeposit = useCallback(
    (deposit: PredictDepositOperation) =>
      run((deps) => continueDeposit(deps, deposit), {
        requireEnvironment: !hasSubmittedTransfer(deposit),
      }),
    [hasSubmittedTransfer, run],
  );

  /** Cancels an open deposit. Answers whether the backend cancelled it. */
  const cancelOpenDeposit = useCallback(
    async (deposit: PredictDepositOperation): Promise<boolean> => {
      try {
        await Engine.controllerMessenger.call(
          'PredictFundingService:cancelDeposit',
          venueId,
          deposit.operationId,
        );
        if (fundingWallet) {
          clearSessionDepositTransfersForOperation({
            venueId,
            from: fundingWallet,
            operationId: deposit.operationId,
          });
          const transactions =
            Engine.context.TransactionController.state.transactions ?? [];
          for (const tx of findMatchingUnapprovedDepositTransactions({
            transactions,
            from: fundingWallet,
            operationId: deposit.operationId,
            createdAt: deposit.createdAt,
            plan: extractPlanFromDeposit(deposit),
          })) {
            rejectUnapprovedTransaction(tx.id);
          }
        }
        return true;
      } catch (error) {
        logError(error, 'PredictNext: failed to cancel an open deposit');
        return false;
      }
    },
    [fundingWallet, venueId],
  );

  return {
    isWorking,
    start,
    payOpenDeposit,
    cancelOpenDeposit,
    hasSubmittedTransfer,
  };
};
