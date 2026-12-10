import { TransactionStatus } from '@metamask/transaction-controller';
import type { PredictDepositNetwork } from '../../config/depositEnvironment';
import { PredictError, PredictErrorCode } from '../../errors';
import type {
  PredictAmount,
  PredictDepositOperation,
  PredictDepositParams,
  PredictDepositTransferParams,
  PredictFundingPlan,
  PredictHex,
  PredictTimestamp,
} from '../../types';
import {
  checkDepositPlan,
  type DepositPlanMismatchReason,
  type DepositPlanVerificationDeps,
  type DepositSignatureFailureReason,
} from './checkDepositPlan';
import {
  readDepositSigningRefusal,
  type DepositRefusal,
} from './depositRefusal';
import type {
  DepositTransferExecutor,
  SubmittedDepositTransfer,
} from './depositTransferExecutor';
import type { ExistingDepositTransfer } from './reconcileDepositTransfer';
import { decodeUsdcTransfer, toUsdcBaseUnits } from './usdcTransfer';

/**
 * The deposit routes, already bound to one Venue. `prepareDeposit` carries
 * the user's approval: the caller binds it to the press that approved the
 * deposit.
 */
export interface DepositFunding {
  prepareDeposit: (
    params: PredictDepositParams,
  ) => Promise<PredictDepositOperation>;
  getDeposit: (operationId: string) => Promise<PredictDepositOperation>;
  listOpenDeposits: () => Promise<PredictDepositOperation[]>;
  reportDepositTransfer: (
    operationId: string,
    params: PredictDepositTransferParams,
  ) => Promise<PredictDepositOperation>;
  cancelDeposit: (operationId: string) => Promise<PredictDepositOperation>;
}

export interface DepositWorkflowDeps extends DepositPlanVerificationDeps {
  funding: DepositFunding;
  executor?: DepositTransferExecutor;
  /** The resolved deposit chain and USDC, when the catalog environment is ready. */
  network?: PredictDepositNetwork;
  /** The Funding Wallet's address. */
  from: PredictHex;
  /** Every account address in the user's wallet. */
  walletAddresses: readonly string[];
  wait: (ms: number) => Promise<void>;
  /** How often, and how many times, to read a deposit again while the venue
   * prepares its address. */
  addressPoll: { intervalMs: number; attempts: number };
  /** Whether the wallet's error means the user rejected the transfer. */
  isUserRejection: (error: unknown) => boolean;
  logError: (error: unknown, message: string) => void;
  /**
   * Looks up an already-created wallet transfer for this deposit and identity
   * (either already submitted/confirmed with a hash, or still pending
   * approval/signing) before broadcasting a new one.
   */
  findExistingTransfer?: (query: {
    operationId: string;
    from: PredictHex;
    plan: PredictFundingPlan;
    createdAt: PredictTimestamp;
  }) => ExistingDepositTransfer | undefined;
  /** Called once a transfer pays the plan and is ready to report. */
  onTransferSubmitted?: (info: {
    operationId: string;
    from: PredictHex;
    plan: PredictFundingPlan;
    transfer: SubmittedDepositTransfer;
  }) => void;
  /** Called once `reportDepositTransfer` settles the transfer on the backend. */
  onTransferReported?: (info: {
    operationId: string;
    from: PredictHex;
    plan: PredictFundingPlan;
  }) => void;
}

/**
 * How one run ended.
 *
 * - `submitted`: the transfer went out. `reported` is false when the hash
 * report failed in transit: the funds moved, so the deposit is left open
 * for the backend and the resume path to settle, never cancelled.
 * - `in_progress`: another deposit is open (or this one is still waiting
 * for its address, or a MetaMask Pay route already went out for it and may
 * still pay it). `deposit` is it, when it could be read.
 * - `plan_mismatch`: the Funding Plan was refused before any wallet call,
 * and the deposit cancelled.
 * - `signature_unverified`: the Kalshi signature or claims could not be
 * verified. `signing_refused` is a later wallet-side refusal. Both preserve
 * the unpaid deposit when cancellation fails.
 * - `rejected`: the user rejected the transfer; the deposit was cancelled.
 * - `failed`: `stage` says where. Nothing moved, with two exceptions that
 * carry `DEPOSIT_TRANSFER_MISMATCH`: at `transfer`, the wallet submitted
 * something that no longer pays the plan (never reported; the deposit is
 * cancelled), and at `report`, the backend refused a transfer that did go
 * out.
 */
export type DepositOutcome =
  | { kind: 'submitted'; deposit: PredictDepositOperation; reported: boolean }
  | { kind: 'in_progress'; deposit: PredictDepositOperation | null }
  | { kind: 'already_resolved'; deposit: PredictDepositOperation }
  | {
      kind: 'plan_mismatch';
      reason: DepositPlanMismatchReason;
      unpaidDeposit?: PredictDepositOperation;
    }
  | {
      kind: 'signature_unverified';
      reason: DepositSignatureFailureReason;
      unpaidDeposit?: PredictDepositOperation;
    }
  | {
      kind: 'signing_refused';
      refusal: DepositRefusal;
      unpaidDeposit?: PredictDepositOperation;
    }
  | { kind: 'rejected' }
  | {
      kind: 'failed';
      stage: 'prepare' | 'transfer' | 'report';
      error: PredictError;
    };

/** The deposit routes refuse these for good: a retry needs a new Client
 * Operation ID. */
const DEFINITIVE_PREPARE_ERRORS: readonly PredictErrorCode[] = [
  PredictErrorCode.DEPOSIT_FAILED,
  PredictErrorCode.DEPOSIT_MISMATCH,
  PredictErrorCode.DEPOSIT_AMOUNT_REJECTED,
  PredictErrorCode.STEP_UP_VERIFICATION_REQUIRED,
];

/**
 * Whether the next attempt at the same amount may reuse the Client
 * Operation ID. Only a prepare call that failed without a definitive answer
 * may: the backend answers a repeated ID with the deposit it may already
 * have created, so a lost answer never creates a second deposit. Every
 * other outcome either created and closed a deposit or was refused, and the
 * next attempt is a new deposit.
 */
export const canReuseClientOperationId = (outcome: DepositOutcome): boolean =>
  outcome.kind === 'failed' &&
  outcome.stage === 'prepare' &&
  !DEFINITIVE_PREPARE_ERRORS.includes(outcome.error.code);

const toPredictError = (error: unknown): PredictError =>
  error instanceof PredictError
    ? error
    : PredictError.from(PredictErrorCode.UNKNOWN);

const hasPlan = (deposit: PredictDepositOperation): boolean =>
  deposit.next?.kind === 'wallet_transfer';

const isRequestingAddress = (deposit: PredictDepositOperation): boolean =>
  deposit.next?.kind === 'wait' && deposit.depositAddress === null;

/** Whether a transfer pays exactly the plan: what the wallet submitted, or
 * what a confirmation is about to submit. */
export const paysPlan = (
  submitted: Pick<SubmittedDepositTransfer, 'chainId' | 'to' | 'data'>,
  plan: PredictFundingPlan,
): boolean => {
  const decoded = decodeUsdcTransfer(submitted.data);
  const planBaseUnits = toUsdcBaseUnits(plan.amount);
  return (
    decoded !== undefined &&
    planBaseUnits !== undefined &&
    submitted.chainId === plan.chainId &&
    submitted.to?.toLowerCase() === plan.tokenContract.toLowerCase() &&
    decoded.recipient === plan.depositAddress.toLowerCase() &&
    decoded.baseUnits === planBaseUnits
  );
};

/** Cancels a deposit the app will not pay, and answers whether it did. Best
 * effort: an open deposit left behind blocks only the next one, which then
 * offers Cancel. A caller that still holds the deposit keeps it when this
 * answers false, so it can cancel it again. */
export const cancelQuietly = async (
  deps: {
    funding: Pick<DepositFunding, 'cancelDeposit'>;
    logError: DepositWorkflowDeps['logError'];
  },
  deposit: PredictDepositOperation,
): Promise<boolean> => {
  try {
    await deps.funding.cancelDeposit(deposit.operationId);
    return true;
  } catch (error) {
    deps.logError(error, 'PredictNext: failed to cancel an unpaid deposit');
    return false;
  }
};

/** Reads a deposit again while the venue prepares its address. */
export const awaitFundingPlan = async (
  deps: Pick<DepositWorkflowDeps, 'wait' | 'addressPoll' | 'logError'> & {
    funding: Pick<DepositFunding, 'getDeposit'>;
  },
  deposit: PredictDepositOperation,
): Promise<PredictDepositOperation> => {
  let current = deposit;
  for (
    let attempt = 0;
    attempt < deps.addressPoll.attempts && isRequestingAddress(current);
    attempt += 1
  ) {
    await deps.wait(deps.addressPoll.intervalMs);
    try {
      current = await deps.funding.getDeposit(current.operationId);
    } catch (error) {
      deps.logError(error, 'PredictNext: failed to read a new deposit');
      return current;
    }
  }
  return current;
};

/**
 * In-instance memory of submitted transfers keyed by `deps.funding`, so a
 * repeat `payDeposit` after a lost `reportDepositTransfer` reuses the hash
 * instead of broadcasting a second transfer.
 */
const submittedByFunding = new WeakMap<
  DepositFunding,
  Map<string, SubmittedDepositTransfer>
>();

const transferMemoryKey = (
  from: PredictHex,
  operationId: string,
  plan: PredictFundingPlan,
): string => {
  const baseUnits = toUsdcBaseUnits(plan.amount)?.toString() ?? plan.amount;
  return [
    from.toLowerCase(),
    operationId,
    plan.chainId,
    plan.tokenContract.toLowerCase(),
    plan.depositAddress.toLowerCase(),
    baseUnits,
  ].join(':');
};

const getRecordedTransfer = (
  funding: DepositFunding,
  from: PredictHex,
  operationId: string,
  plan: PredictFundingPlan,
): SubmittedDepositTransfer | undefined =>
  submittedByFunding
    .get(funding)
    ?.get(transferMemoryKey(from, operationId, plan));

const recordTransfer = (
  funding: DepositFunding,
  from: PredictHex,
  operationId: string,
  plan: PredictFundingPlan,
  transfer: SubmittedDepositTransfer,
): void => {
  let map = submittedByFunding.get(funding);
  if (!map) {
    map = new Map();
    submittedByFunding.set(funding, map);
  }
  map.set(transferMemoryKey(from, operationId, plan), transfer);
};

const extractPlan = (deposit: PredictDepositOperation): PredictFundingPlan => {
  const { next } = deposit;
  if (next?.kind !== 'wallet_transfer') {
    throw new Error('Expected wallet_transfer Funding Plan');
  }
  return {
    chainId: next.chainId,
    tokenContract: next.tokenContract,
    amount: next.amount,
    depositAddress: next.depositAddress,
    planExpiresAt: next.planExpiresAt,
  };
};

const isCommittedExistingTransfer = (
  existing: ExistingDepositTransfer | undefined,
): boolean =>
  existing !== undefined &&
  (existing.kind !== 'pending' ||
    existing.status !== TransactionStatus.unapproved);

/**
 * Pays an open deposit's Funding Plan: checks the plan against the amount
 * the user approved and the resolved catalog environment, reconciles any
 * already-created transfer for the deposit and identity before sending a new
 * one, checks the submitted call data still pays the plan, and reports the
 * hash. A refused plan, a rejection or a failed transfer cancels the deposit.
 * A MetaMask Pay route that already went out for it answers `in_progress`,
 * and nothing is sent or cancelled.
 */
export const payDeposit = async (
  deps: DepositWorkflowDeps,
  deposit: PredictDepositOperation,
  approvedAmount: PredictAmount,
): Promise<DepositOutcome> => {
  const { next } = deposit;
  if (next?.kind !== 'wallet_transfer') {
    await cancelQuietly(deps, deposit);
    return { kind: 'plan_mismatch', reason: 'no_plan' };
  }

  const recorded = getRecordedTransfer(
    deps.funding,
    deps.from,
    deposit.operationId,
    next,
  );
  const lookup = {
    operationId: deposit.operationId,
    from: deps.from,
    plan: next,
    createdAt: deposit.createdAt,
  };
  const findExisting = (): ExistingDepositTransfer | undefined =>
    deps.findExistingTransfer?.(lookup) ??
    (recorded ? { kind: 'submitted', transfer: recorded } : undefined);
  let existing = findExisting();

  if (existing?.kind === 'dispatched') {
    return { kind: 'in_progress', deposit };
  }
  let checkedPlan: PredictFundingPlan | undefined;
  if (!isCommittedExistingTransfer(existing)) {
    if (!deps.network || !deps.executor) {
      return {
        kind: 'failed',
        stage: 'prepare',
        error: PredictError.from(PredictErrorCode.VENUE_UNAVAILABLE),
      };
    }
    const check = await checkDepositPlan(
      deposit,
      {
        amount: approvedAmount,
        network: deps.network,
        walletAddresses: deps.walletAddresses,
      },
      deps,
    );
    // The profile read can yield while a prior transfer advances. Do not
    // cancel or replace a transfer that has already been approved or sent.
    existing = findExisting();
    if (existing?.kind === 'dispatched') {
      return { kind: 'in_progress', deposit };
    }
    if (!check.ok && !isCommittedExistingTransfer(existing)) {
      if (
        existing?.kind === 'pending' &&
        existing.status === TransactionStatus.unapproved
      ) {
        try {
          await existing.cancel?.();
        } catch (error) {
          deps.logError(
            error,
            'PredictNext: failed to cancel an unapproved deposit transfer',
          );
        }
      }
      const cancelled = await cancelQuietly(deps, deposit);
      const unpaid = cancelled ? {} : { unpaidDeposit: deposit };
      return check.reason === 'signature_unverified'
        ? {
            kind: 'signature_unverified',
            reason: check.signatureReason,
            ...unpaid,
          }
        : { kind: 'plan_mismatch', reason: check.reason, ...unpaid };
    }
    checkedPlan = check.ok ? check.plan : undefined;
  }

  // Committed transfers are only reconciled, never sent again.
  const plan = checkedPlan ?? extractPlan(deposit);
  let submitted: SubmittedDepositTransfer;
  if (existing?.kind === 'submitted') {
    submitted = existing.transfer;
  } else {
    try {
      if (existing?.kind === 'pending') {
        submitted = await existing.wait();
      } else {
        if (!deps.executor || !checkedPlan) {
          return {
            kind: 'failed',
            stage: 'prepare',
            error: PredictError.from(PredictErrorCode.VENUE_UNAVAILABLE),
          };
        }
        submitted = await deps.executor.send({
          operationId: deposit.operationId,
          from: deps.from,
          chainId: plan.chainId,
          tokenContract: plan.tokenContract,
          recipient: plan.depositAddress,
          amount: plan.amount,
        });
      }
    } catch (error) {
      // A pending transfer can become an uncertain publish while we wait.
      if (deps.findExistingTransfer?.(lookup)?.kind === 'dispatched') {
        return { kind: 'in_progress', deposit };
      }
      const cancelled = await cancelQuietly(deps, deposit);
      const refusal = readDepositSigningRefusal(error);
      if (refusal) {
        return {
          kind: 'signing_refused',
          refusal,
          ...(cancelled ? {} : { unpaidDeposit: deposit }),
        };
      }
      if (deps.isUserRejection(error)) {
        return { kind: 'rejected' };
      }
      deps.logError(error, 'PredictNext: the deposit transfer failed');
      return {
        kind: 'failed',
        stage: 'transfer',
        error: PredictError.from(PredictErrorCode.DEPOSIT_FAILED),
      };
    }
  }

  if (!paysPlan(submitted, plan)) {
    // Never report a transfer that pays anything but the plan.
    deps.logError(
      new Error('Submitted transfer does not pay the Funding Plan'),
      'PredictNext: refused to report a deposit transfer',
    );
    await cancelQuietly(deps, deposit);
    return {
      kind: 'failed',
      stage: 'transfer',
      error: PredictError.from(PredictErrorCode.DEPOSIT_TRANSFER_MISMATCH),
    };
  }

  recordTransfer(deps.funding, deps.from, deposit.operationId, plan, submitted);
  deps.onTransferSubmitted?.({
    operationId: deposit.operationId,
    from: deps.from,
    plan,
    transfer: submitted,
  });

  try {
    const reported = await deps.funding.reportDepositTransfer(
      deposit.operationId,
      { txHash: submitted.txHash, chainId: plan.chainId },
    );
    deps.onTransferReported?.({
      operationId: deposit.operationId,
      from: deps.from,
      plan,
    });
    return { kind: 'submitted', deposit: reported, reported: true };
  } catch (error) {
    if (
      error instanceof PredictError &&
      error.code === PredictErrorCode.DEPOSIT_TRANSFER_MISMATCH
    ) {
      return { kind: 'failed', stage: 'report', error };
    }
    // The funds moved. The deposit stays open for the backend, and for the
    // resume path that matches the wallet's transfer to it.
    deps.logError(error, 'PredictNext: failed to report a deposit transfer');
    return { kind: 'submitted', deposit, reported: false };
  }
};

/** The open deposit to show: the one the refusal named, or the oldest. */
const readOpenDeposit = async (
  deps: DepositWorkflowDeps,
  operationId?: string,
): Promise<PredictDepositOperation | null> => {
  try {
    const open = await deps.funding.listOpenDeposits();
    if (operationId !== undefined) {
      const blocked = open.find(
        (deposit) => deposit.operationId === operationId,
      );
      if (blocked) {
        return blocked;
      }
    }
    return open[0] ?? null;
  } catch (error) {
    deps.logError(error, 'PredictNext: failed to read open deposits');
    return null;
  }
};

/**
 * Starts a deposit for the amount the user approved and pays it. Another
 * open deposit answers `in_progress` with that deposit, read from the open
 * list, so the caller can show it instead.
 */
export const startDeposit = async (
  deps: DepositWorkflowDeps,
  params: PredictDepositParams,
): Promise<DepositOutcome> => {
  if (!deps.network || !deps.executor) {
    return {
      kind: 'failed',
      stage: 'prepare',
      error: PredictError.from(PredictErrorCode.VENUE_UNAVAILABLE),
    };
  }
  let deposit: PredictDepositOperation;
  try {
    deposit = await deps.funding.prepareDeposit(params);
  } catch (error) {
    if (
      error instanceof PredictError &&
      error.code === PredictErrorCode.DEPOSIT_IN_PROGRESS
    ) {
      const operationId = error.metadata?.depositOperationId;
      return {
        kind: 'in_progress',
        deposit: await readOpenDeposit(
          deps,
          typeof operationId === 'string' ? operationId : undefined,
        ),
      };
    }
    return { kind: 'failed', stage: 'prepare', error: toPredictError(error) };
  }

  deposit = await awaitFundingPlan(deps, deposit);
  if (!hasPlan(deposit)) {
    if (deposit.next === null) {
      return {
        kind: 'failed',
        stage: 'prepare',
        error: PredictError.from(PredictErrorCode.DEPOSIT_FAILED),
      };
    }
    // Still waiting for its address, or already past the transfer step.
    return { kind: 'in_progress', deposit };
  }
  return payDeposit(deps, deposit, params.amount);
};

/**
 * Re-reads an open deposit before continuing so a deposit already completed
 * or cancelled (for example on another device) never creates a new transfer.
 */
export const continueDeposit = async (
  deps: DepositWorkflowDeps,
  deposit: PredictDepositOperation,
): Promise<DepositOutcome> => {
  let latest: PredictDepositOperation;
  try {
    latest = await deps.funding.getDeposit(deposit.operationId);
  } catch (error) {
    deps.logError(
      error,
      'PredictNext: failed to verify deposit before continue',
    );
    return {
      kind: 'failed',
      stage: 'prepare',
      error: toPredictError(error),
    };
  }
  if (latest.operationId !== deposit.operationId) {
    return { kind: 'plan_mismatch', reason: 'no_plan' };
  }
  if (latest.status !== 'awaiting_transfer') {
    if (latest.status === 'processing' || latest.status === 'under_review') {
      return { kind: 'in_progress', deposit: latest };
    }
    return { kind: 'already_resolved', deposit: latest };
  }
  latest = await awaitFundingPlan(deps, latest);
  if (!hasPlan(latest)) {
    if (latest.next === null) {
      return {
        kind: 'failed',
        stage: 'prepare',
        error: PredictError.from(PredictErrorCode.DEPOSIT_FAILED),
      };
    }
    return { kind: 'in_progress', deposit: latest };
  }
  return payDeposit(deps, latest, latest.amount);
};
