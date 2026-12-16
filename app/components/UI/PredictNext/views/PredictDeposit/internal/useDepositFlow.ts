import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from 'react-redux';
import { providerErrors } from '@metamask/rpc-errors';
import { TransactionStatus } from '@metamask/transaction-controller';
import { v4 as uuidv4 } from 'uuid';
import Engine from '../../../../../../core/Engine';
import { isUserRejectedError } from '../../../../../../util/errorHandling/isUserRejectedError';
import { DevLogger } from '../../../../../../core/SDKConnect/utils/DevLogger';
import type { RootState } from '../../../../../../reducers';
import { useConfirmNavigation } from '../../../../../Views/confirmations/hooks/useConfirmNavigation';
import type { PredictDepositEnvironment } from '../../../config/depositEnvironment';
import { PredictError, PredictErrorCode } from '../../../errors';
import {
  cancelQuietly,
  canReuseClientOperationId,
  clearSessionDepositTransfer,
  clearSessionDepositTransfersForOperation,
  continueDeposit,
  createSimulatedTransferExecutor,
  createWalletTransferExecutor,
  findLocalDepositTransfer,
  findMatchingUnapprovedDepositTransactions,
  getDepositPlan,
  recordSessionDepositTransfer,
  startDeposit,
  waitForPendingDepositTransaction,
  type DepositOutcome,
  type DepositTransactionMessenger,
  type DepositTransferExecutor,
  type DepositWorkflowDeps,
  type ExistingDepositTransfer,
} from '../../../funding';
import {
  createEngineDepositDeps,
  findDepositNetworkClientId,
  logDepositError,
  readDepositTransactions,
  readDepositWalletAddresses,
} from '../../../funding/deposit/depositEngine';
import type {
  PredictAmount,
  PredictDepositOperation,
  PredictHex,
  PredictVenueId,
} from '../../../types';

interface UseDepositFlowOptions {
  venueId: PredictVenueId;
  environment: PredictDepositEnvironment | undefined;
  /** The Funding Wallet's address; nothing runs without one. */
  fundingWallet: PredictHex | undefined;
  /** How often to read a new deposit while its address is prepared. */
  addressPollIntervalMs: number;
  /** Called once a transfer that pays the plan went out, before it is
   * reported, so a step sent here comes before any status the report
   * answers. */
  onTransferSent?: () => void;
}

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
    logDepositError(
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
  onTransferSent,
}: UseDepositFlowOptions) => {
  const store = useStore<RootState>();
  const onTransferSentRef = useRef(onTransferSent);
  onTransferSentRef.current = onTransferSent;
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
            findDepositNetworkClientId(Number.parseInt(chainId, 16)),
          addTransaction: (params, options) =>
            Engine.context.TransactionController.addTransaction(
              params,
              options,
            ),
          getTransaction: (id) =>
            readDepositTransactions().find(
              (transaction) => transaction.id === id,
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

  const engineDeps = useMemo(
    () =>
      createEngineDepositDeps(venueId, {
        getState: () => store.getState(),
        addressPollIntervalMs,
      }),
    [addressPollIntervalMs, store, venueId],
  );

  const buildDeps = useCallback(
    (
      from: PredictHex,
      resolvedEnvironment: PredictDepositEnvironment | undefined,
      resolvedExecutor: DepositTransferExecutor | undefined,
    ): DepositWorkflowDeps => ({
      ...engineDeps,
      executor: resolvedExecutor,
      network: resolvedEnvironment?.network,
      from,
      walletAddresses: readDepositWalletAddresses(store.getState()),
      isUserRejection: (error) => isUserRejectedError(error, ''),
      newClientOperationId: (amount) => {
        const id = uuidv4();
        clientOperationRef.current = { amount, id };
        return id;
      },
      findExistingTransfer: ({
        operationId,
        from: sender,
        plan,
        createdAt,
      }): ExistingDepositTransfer | undefined => {
        const matched = findLocalDepositTransfer({
          transactions: readDepositTransactions(),
          venueId,
          from: sender,
          plan,
          createdAt,
          operationId,
        });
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
                  readDepositTransactions().find(
                    (transaction) => transaction.id === id,
                  ),
                messenger:
                  Engine.controllerMessenger as unknown as DepositTransactionMessenger,
              }),
            cancel:
              matched.transactionMeta.status === TransactionStatus.unapproved
                ? () => rejectUnapprovedTransaction(matched.transactionMeta.id)
                : undefined,
          };
        }
        return matched;
      },
      onTransferSubmitted: ({ operationId, from: sender, plan, transfer }) => {
        recordSessionDepositTransfer(
          { venueId, operationId, from: sender, plan },
          transfer,
        );
        onTransferSentRef.current?.();
      },
      onTransferReported: ({ operationId, from: sender, plan }) => {
        clearSessionDepositTransfer({
          venueId,
          operationId,
          from: sender,
          plan,
        });
      },
    }),
    [engineDeps, navigateToConfirmation, store, venueId],
  );

  /** Whether an open deposit already has a submitted or committed transfer waiting to finish and report, or a MetaMask Pay route that went out and may still pay it. */
  const hasSubmittedTransfer = useCallback(
    (deposit: PredictDepositOperation | null): boolean => {
      if (
        !deposit ||
        !fundingWallet ||
        deposit.status !== 'awaiting_transfer'
      ) {
        return false;
      }
      const plan = getDepositPlan(deposit);
      if (!plan) {
        return false;
      }
      const matched = findLocalDepositTransfer({
        transactions: readDepositTransactions(),
        venueId,
        from: fundingWallet,
        plan,
        createdAt: deposit.createdAt,
        operationId: deposit.operationId,
      });
      return (
        matched?.kind === 'submitted' ||
        matched?.kind === 'dispatched' ||
        (matched?.kind === 'pending' &&
          matched.transactionMeta.status !== TransactionStatus.unapproved)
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
        logDepositError(error, 'PredictNext: the deposit workflow threw');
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
      const cancelled = await cancelQuietly(
        {
          funding: engineDeps.funding,
          logError: engineDeps.logError,
          getTransactions: engineDeps.getTransactions,
        },
        deposit,
      );
      if (!cancelled) {
        return false;
      }
      // Without a Funding Wallet there is no local transfer to clean up.
      if (!fundingWallet) {
        return true;
      }
      clearSessionDepositTransfersForOperation({
        venueId,
        from: fundingWallet,
        operationId: deposit.operationId,
      });
      for (const tx of findMatchingUnapprovedDepositTransactions({
        transactions: readDepositTransactions(),
        from: fundingWallet,
        operationId: deposit.operationId,
        createdAt: deposit.createdAt,
        plan: getDepositPlan(deposit),
      })) {
        rejectUnapprovedTransaction(tx.id);
      }
      return true;
    },
    [engineDeps, fundingWallet, venueId],
  );

  return {
    isWorking,
    start,
    payOpenDeposit,
    cancelOpenDeposit,
    hasSubmittedTransfer,
  };
};
