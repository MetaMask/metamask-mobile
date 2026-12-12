import type { TransactionMeta } from '@metamask/transaction-controller';
import { PredictError, PredictErrorCode } from '../../errors';
import type {
  PredictAmount,
  PredictDepositAmountPolicy,
  PredictDepositOperation,
  PredictFundingPlan,
  PredictHex,
} from '../../types';
import {
  checkDepositPlan,
  DEFAULT_DEPOSIT_AMOUNT_POLICY,
  depositPlanCutoff,
  isDepositPlanPastCutoff,
  type DepositPlanExpectation,
  type DepositPlanVerificationDeps,
  type DepositSignatureFailureReason,
} from '../deposit/checkDepositPlan';
import {
  signatureRefusal,
  type DepositRefusal,
} from '../deposit/depositRefusal';
import { depositTransferRequestId } from '../deposit/depositTransferExecutor';
import {
  isCancellableDeposit,
  isPendingDepositAddress,
  isResumableDepositPlan,
} from '../deposit/depositLifecycle';
import {
  hasDepositDispatch,
  hasOtherDepositApproval,
} from '../deposit/reconcileDepositTransfer';
import {
  awaitFundingPlan,
  isAmbiguousDepositCreate,
  cancelDepositQuietly,
  cancelQuietly,
  paysPlan,
  readExactDeposit,
  type DepositFunding,
} from '../deposit/runDeposit';
import {
  encodeUsdcTransfer,
  isSameUsdAmount,
  meetsUsdMinimum,
} from '../deposit/usdcTransfer';
import type {
  PayDepositSession,
  PayDepositSessionUpdate,
} from './payDepositSessions';

/**
 * Why Continue could not put a Funding Plan into the transfer. The screen
 * shows each with its own copy and reopens the keypad.
 *
 * - `account_unsupported`: signing with the Funding Wallet requires MFA.
 * MetaMask Pay quotes these accounts only non-atomic, and an exact output
 * needs an atomic quote, so the deposit is never created.
 * - `minimum`: the amount is under {@link payDepositMinimumUsd}.
 * - `precision`: the amount has more than two decimals, so the transfer
 * could not pay exactly what the screen shows.
 * - `in_progress`: another deposit is open, or this one is past its transfer.
 * - `amount_rejected`: the venue refused the amount.
 * - `address_pending`: the venue has not prepared the deposit address yet.
 * Continue again resumes the same deposit.
 * - `plan_mismatch`: the Funding Plan failed `checkDepositPlan`; the deposit
 * was cancelled. When the cancel fails, the session keeps the deposit, with
 * no plan, so the next Continue or closing the screen cancels it again.
 * - `signature_unverified`: Kalshi's signature could not be verified.
 * - `address_expired`: the plan needs a fresh address before paying.
 * - `signing_refused`: the device key did not sign the deposit request.
 * - `unavailable`: the Predict API could not be reached.
 * - `dismissed`: the screen closed while Continue ran; the deposit it made
 * was cancelled, unless the transfer settled carrying its request ID.
 * - `superseded`: a later Continue replaced this one; the screen ignores it.
 * - `failed`: anything else. No funds moved.
 */
export type PayDepositFailure =
  | 'account_unsupported'
  | 'minimum'
  | 'precision'
  | 'in_progress'
  | 'amount_rejected'
  | 'address_pending'
  | DepositRefusal
  | 'cancel_failed'
  | 'signing_refused'
  | 'unavailable'
  | 'dismissed'
  | 'superseded'
  | 'failed';

export class PayDepositContinueError extends Error {
  readonly reason: PayDepositFailure;

  constructor(reason: PayDepositFailure) {
    super(`PredictNext deposit: ${reason}`);
    this.name = 'PayDepositContinueError';
    this.reason = reason;
  }
}

export interface PayDepositContinueDeps extends DepositPlanVerificationDeps {
  /** The deposit routes, bound to the session's Venue. `prepareDeposit`
   * carries the user's approval: the Continue press. */
  funding: Pick<
    DepositFunding,
    'prepareDeposit' | 'getDeposit' | 'cancelDeposit'
  >;
  /** Every account address in the user's wallet. */
  walletAddresses: readonly string[];
  /** Whether signing with the address requires MFA. */
  requiresMfa: (address: PredictHex) => boolean;
  wait: (ms: number) => Promise<void>;
  addressPoll: { intervalMs: number; attempts: number };
  newClientOperationId: () => string;
  logError: (error: unknown, message: string) => void;
  getSession: (transactionId: string) => PayDepositSession | undefined;
  updateSession: (
    transactionId: string,
    update: PayDepositSessionUpdate,
  ) => PayDepositSession | undefined;
  /** Writes the transfer's call data, a gas limit for it, and the deposit's
   * request ID onto the unapproved transaction. */
  writeTransfer: (write: {
    transactionId: string;
    data: PredictHex;
    requestId: string;
    canWrite: () => boolean;
  }) => Promise<void>;
  /** The request ID on the transfer, while the wallet still holds it. */
  getTransferRequestId: (transactionId: string) => string | undefined;
  getTransactions?: () => readonly TransactionMeta[];
}

const USD_INPUT = /^\d+(?:\.\d+)?$/u;

/**
 * The keypad's USD amount as the deposit routes carry it, `'10'` as
 * `'10.00'`. Answers nothing for more significant decimals than allowed: the
 * transfer must pay exactly what the screen shows.
 */
export const toPayDepositAmount = (
  amountHuman: string,
  amountDecimals = 2,
): PredictAmount | undefined => {
  if (!USD_INPUT.test(amountHuman)) {
    return undefined;
  }
  const [whole, decimals = ''] = amountHuman.split('.');
  const normalizedWhole = whole.replace(/^0+(?=\d)/u, '');
  const trimmed = decimals.replace(/0+$/u, '');
  // The signing request always uses integer cents, even if the catalog is finer.
  if (
    normalizedWhole.length > 9 ||
    trimmed.length > Math.min(amountDecimals, 2)
  ) {
    return undefined;
  }
  return `${normalizedWhole}.${trimmed.padEnd(2, '0')}` as PredictAmount;
};

/** The catalog floor for display on the MetaMask Pay confirmation. */
export const payDepositMinimumUsd = (
  policy = DEFAULT_DEPOSIT_AMOUNT_POLICY,
): number => Number(policy.minimumAmount);

const failureForPrepareError = (error: unknown): PayDepositFailure => {
  if (!(error instanceof PredictError)) {
    return 'failed';
  }
  switch (error.code) {
    case PredictErrorCode.DEPOSIT_IN_PROGRESS:
      return 'in_progress';
    case PredictErrorCode.DEPOSIT_AMOUNT_REJECTED:
      return 'amount_rejected';
    case PredictErrorCode.VENUE_SIGNING_REFUSED:
      return 'signing_refused';
    case PredictErrorCode.NETWORK_ERROR:
    case PredictErrorCode.RATE_LIMITED:
    case PredictErrorCode.SERVICE_DEGRADED:
    case PredictErrorCode.VENUE_UNAVAILABLE:
      return 'unavailable';
    default:
      return 'failed';
  }
};

/** Cancels an unpaid Pay deposit and drops its plan and client operation ID.
 * Keep the deposit if cancel failed so the next Continue can retry it. */
export async function refusePayDepositPlan(
  deps: PayDepositContinueDeps,
  transactionId: string,
  deposit: PredictDepositOperation,
  reopenAmount = false,
): Promise<boolean> {
  const cleared = deps.updateSession(transactionId, {
    deposit,
    plan: undefined,
    clientOperation: undefined,
    planInvalidated: false,
    reopenAmount,
  });
  const { cancelled: gone, latest } = await cancelDepositQuietly(
    deps,
    deposit,
    (fresh) =>
      Boolean(cleared && deps.getSession(transactionId) === cleared) &&
      !hasOtherDepositApproval(
        deps.getTransactions?.() ?? [],
        fresh.operationId,
        transactionId,
      ),
  );
  if (cleared && deps.getSession(transactionId) === cleared) {
    deps.updateSession(transactionId, {
      deposit: gone ? undefined : (latest ?? deposit),
    });
  }
  return gone;
}

/** Rechecks the latest parsed plan before reuse or submit. Keep signature
 * refusals distinct from a deposit that is no longer payable. */
export const readPayableDeposit = async (
  deps: Pick<
    PayDepositContinueDeps,
    'funding' | 'walletAddresses' | 'getTransactions'
  > &
    DepositPlanVerificationDeps,
  { deposit, plan, network }: PayDepositSession,
): Promise<
  | { deposit: PredictDepositOperation; plan: PredictFundingPlan }
  | {
      deposit: PredictDepositOperation;
      signatureReason: DepositSignatureFailureReason;
    }
  | undefined
> => {
  if (!deposit || !plan) {
    return undefined;
  }
  const latest = await readExactDeposit(deps.funding, deposit.operationId);
  if (latest.status !== 'awaiting_transfer') {
    return undefined;
  }
  const check = await checkDepositPlan(
    latest,
    {
      amount: plan.amount,
      network,
      walletAddresses: deps.walletAddresses,
    },
    deps,
  );
  if (hasDepositDispatch(deps.getTransactions?.() ?? [], latest)) {
    return undefined;
  }
  if (check.ok) {
    return { deposit: latest, plan: check.plan };
  }
  return check.reason === 'signature_unverified'
    ? { deposit: latest, signatureReason: check.signatureReason }
    : undefined;
};

const continues = new Map<string, Promise<void>>();

/**
 * Continue on the deposit screen: creates the deposit in the Predict API,
 * waits for the venue's address, checks the Funding Plan against the typed
 * amount and the environment, and writes `transfer(depositAddress, amount)`
 * over the placeholder so MetaMask Pay quotes it.
 *
 * A known operation is read by ID. Continue reuses a valid plan or replaces
 * it only after confirming an unpaid cancellation. Throws
 * {@link PayDepositContinueError}; the transfer keeps no plan then, and the
 * check before submit blocks Add funds.
 *
 * Continues on one transfer run in order. One that a later Continue replaced
 * stops at its next step with `superseded` and leaves its deposit in the
 * session, so the last amount typed is written last.
 */
export const preparePayDepositTransfer = async (
  transactionId: string,
  amountHuman: string,
  deps: PayDepositContinueDeps,
): Promise<void> => {
  const run: Promise<void> = (continues.get(transactionId) ?? Promise.resolve())
    .catch(() => undefined)
    .then(async () =>
      prepareTransfer(
        transactionId,
        amountHuman,
        deps,
        () => continues.get(transactionId) !== run,
      ),
    );
  continues.set(transactionId, run);
  return run.finally(() => {
    if (continues.get(transactionId) === run) {
      continues.delete(transactionId);
    }
  });
};

async function prepareTransfer(
  transactionId: string,
  amountHuman: string,
  deps: PayDepositContinueDeps,
  isSuperseded: () => boolean,
): Promise<void> {
  if (isSuperseded()) {
    throw new PayDepositContinueError('superseded');
  }
  const session = requireOpenSession(deps, transactionId);
  const amount = requirePayableAmount(amountHuman, session.amountPolicy);
  const run = buildContinueRun(
    transactionId,
    deps,
    session,
    amount,
    isSuperseded,
  );
  const knownId = session.deposit?.operationId ?? session.knownOperationId;
  const deposit = knownId
    ? await readForContinue(run, knownId)
    : await openDeposit(run);
  const latest = await awaitFundingPlan(deps, deposit);
  await run.ensureOpen(latest);
  deps.updateSession(transactionId, {
    deposit: latest,
    knownOperationId: undefined,
    plan: undefined,
    clientOperation: undefined,
  });
  if (canReplacePlan(run, latest)) {
    const cancel = await cancelDepositQuietly(
      deps,
      latest,
      (fresh) =>
        !isSuperseded() &&
        deps.getSession(transactionId) !== undefined &&
        !hasOtherDepositApproval(
          deps.getTransactions?.() ?? [],
          fresh.operationId,
          transactionId,
        ) &&
        canReplacePlan(run, fresh),
    );
    if (!cancel.cancelled) {
      if (!deps.getSession(transactionId)) {
        throw new PayDepositContinueError('dismissed');
      }
      // Keep the deposit as it reads after the attempt, not before it.
      if (cancel.latest) {
        deps.updateSession(transactionId, { deposit: cancel.latest });
      }
      throw new PayDepositContinueError(
        cancel.requestFailed &&
        (!cancel.latest || isCancellableDeposit(cancel.latest)) &&
        !hasDepositDispatch(deps.getTransactions?.() ?? [], latest)
          ? 'cancel_failed'
          : 'in_progress',
      );
    }
    await run.ensureOpen(latest);
    if (hasDepositDispatch(deps.getTransactions?.() ?? [], latest)) {
      await readForContinue(run, latest.operationId).catch(() => undefined);
      throw new PayDepositContinueError('in_progress');
    }
    deps.updateSession(transactionId, { deposit: undefined });
    const replacement = await openDeposit(run, true);
    await acceptPlan(run, await awaitFundingPlan(deps, replacement));
    return;
  }
  // Another open deposit for a different amount is not this session's to
  // replace or pay: it is a deposit in progress, not a plan mismatch.
  if (
    !isSameUsdAmount(latest.amount, amount) &&
    deps.getSession(transactionId)?.ownsDeposit !== true
  ) {
    throw new PayDepositContinueError('in_progress');
  }
  await acceptPlan(run, latest);
}

function requireOpenSession(
  deps: PayDepositContinueDeps,
  transactionId: string,
): PayDepositSession {
  const session = deps.getSession(transactionId);
  if (!session) {
    throw new PayDepositContinueError('dismissed');
  }
  if (deps.requiresMfa(session.from)) {
    throw new PayDepositContinueError('account_unsupported');
  }
  return session;
}

function requirePayableAmount(
  amountHuman: string,
  policy: PredictDepositAmountPolicy = DEFAULT_DEPOSIT_AMOUNT_POLICY,
): PredictAmount {
  const amount = toPayDepositAmount(amountHuman, policy.amountDecimals);
  if (!amount) {
    throw new PayDepositContinueError('precision');
  }
  if (!meetsUsdMinimum(amount, policy.minimumAmount)) {
    throw new PayDepositContinueError('minimum');
  }
  return amount;
}

/**
 * Cancels a deposit Continue made for a session that is gone. A transfer that
 * carries the deposit's request ID was written after the deposit went into
 * the session, so the transfer's own settlement in `startPayDeposit` owns it:
 * it reports a paying transfer and cancels the rest. Cancelling here could
 * cancel a deposit that was just paid.
 */
async function cancelUnlessSettling(
  deps: PayDepositContinueDeps,
  transactionId: string,
  deposit: PredictDepositOperation,
): Promise<void> {
  if (
    deps.getTransferRequestId(transactionId) !==
    depositTransferRequestId(deposit.operationId)
  ) {
    await cancelQuietly(deps, deposit);
  }
}

interface ContinueRun {
  /** Operations this Continue created. With the session's ownership when
   * Continue started, these are the deposits it may cancel on close. */
  created: Set<string>;
  transactionId: string;
  deps: PayDepositContinueDeps;
  session: PayDepositSession;
  amount: PredictAmount;
  expectation: () => DepositPlanExpectation;
  ensureOpen: (deposit: PredictDepositOperation) => Promise<void>;
  writePlan: (
    deposit: PredictDepositOperation,
    plan: PredictFundingPlan,
  ) => Promise<void>;
}

function buildContinueRun(
  transactionId: string,
  deps: PayDepositContinueDeps,
  session: PayDepositSession,
  amount: PredictAmount,
  isSuperseded: () => boolean,
): ContinueRun {
  const expectation = () => ({
    amount,
    network: session.network,
    walletAddresses: deps.walletAddresses,
  });

  const created = new Set<string>();
  const isOwned = (deposit: PredictDepositOperation): boolean =>
    created.has(deposit.operationId) ||
    (session.ownsDeposit === true &&
      session.deposit?.operationId === deposit.operationId);

  /** Cancels the session's own deposit when the screen closed while
   * Continue ran. A deposit adopted from a conflict stays open. */
  const ensureOpen = async (
    deposit: PredictDepositOperation,
  ): Promise<void> => {
    if (!deps.getSession(transactionId)) {
      if (isOwned(deposit)) {
        await cancelUnlessSettling(deps, transactionId, deposit);
      }
      throw new PayDepositContinueError('dismissed');
    }
    if (isSuperseded()) {
      deps.updateSession(transactionId, { deposit });
      throw new PayDepositContinueError('superseded');
    }
  };

  const writePlan = async (
    deposit: PredictDepositOperation,
    plan: PredictFundingPlan,
  ): Promise<void> => {
    try {
      await deps.writeTransfer({
        transactionId,
        data: encodeUsdcTransfer(plan.depositAddress, plan.amount),
        requestId: depositTransferRequestId(deposit.operationId),
        canWrite: () =>
          !isSuperseded() &&
          deps.getSession(transactionId) !== undefined &&
          depositPlanCutoff(deposit, plan) > deps.now() &&
          !hasDepositDispatch(deps.getTransactions?.() ?? [], deposit),
      });
    } catch (error) {
      await ensureOpen(deposit);
      deps.logError(error, 'PredictNext: failed to write the deposit transfer');
      throw new PayDepositContinueError('failed');
    }
    await ensureOpen(deposit);
  };

  return {
    created,
    transactionId,
    deps,
    session,
    amount,
    ensureOpen,
    writePlan,
    expectation,
  };
}

function canReplacePlan(
  run: ContinueRun,
  deposit: PredictDepositOperation,
): boolean {
  if (!isCancellableDeposit(deposit)) {
    return false;
  }
  if (deposit.next?.kind === 'wait') {
    if (deposit.next.reason === 'plan_closed') {
      return (
        isSameUsdAmount(deposit.amount, run.amount) ||
        isOwnAmountEdit(run, deposit)
      );
    }
    return (
      deposit.next.reason === undefined &&
      deposit.actions === undefined &&
      deposit.serverTime === undefined &&
      !isPendingDepositAddress(deposit) &&
      isSameUsdAmount(deposit.amount, run.amount)
    );
  }
  if (deposit.next?.kind !== 'wallet_transfer') {
    return false;
  }
  if (!isSameUsdAmount(deposit.amount, run.amount)) {
    return (
      isOwnAmountEdit(run, deposit) &&
      isSameUsdAmount(deposit.next.amount, deposit.amount)
    );
  }
  return isDepositPlanPastCutoff(deposit, run.expectation(), run.deps.now());
}

/** The user changed the amount of a deposit this session created. A deposit
 * adopted from a conflict is never replaced for a different amount. */
function isOwnAmountEdit(
  run: ContinueRun,
  deposit: PredictDepositOperation,
): boolean {
  const previous = run.session.deposit;
  return (
    run.session.ownsDeposit === true &&
    previous?.operationId === deposit.operationId &&
    isSameUsdAmount(previous.amount, deposit.amount)
  );
}

async function readForContinue(
  run: ContinueRun,
  operationId: string,
): Promise<PredictDepositOperation> {
  return await readExactDeposit(run.deps.funding, operationId).catch(
    (error: unknown) => {
      run.deps.logError(error, 'PredictNext: failed to read the deposit again');
      throw new PayDepositContinueError(failureForPrepareError(error));
    },
  );
}

/** Creates a deposit or replays a lost create response without a known ID. */
async function openDeposit(
  run: ContinueRun,
  replacement = false,
): Promise<PredictDepositOperation> {
  const { transactionId, deps, session, amount, ensureOpen } = run;
  let clientOperation = replacement ? undefined : session.clientOperation;
  if (!clientOperation || !isSameUsdAmount(clientOperation.amount, amount)) {
    clientOperation = { amount, id: deps.newClientOperationId() };
  }
  deps.updateSession(transactionId, { clientOperation, plan: undefined });

  let deposit: PredictDepositOperation;
  try {
    deposit = await deps.funding.prepareDeposit({
      amount,
      clientOperationId: clientOperation.id,
    });
  } catch (error) {
    if (!isAmbiguousDepositCreate(error)) {
      deps.updateSession(transactionId, { clientOperation: undefined });
    }
    if (!(error instanceof PredictError)) {
      deps.logError(error, 'PredictNext: failed to prepare a deposit');
    }
    const operationId =
      error instanceof PredictError &&
      error.code === PredictErrorCode.DEPOSIT_IN_PROGRESS
        ? error.metadata?.depositOperationId
        : undefined;
    if (typeof operationId === 'string') {
      // The session now tracks an operation it did not create, on the
      // replacement path too. Set before `ensureOpen`, which keeps the
      // deposit when superseded.
      deps.updateSession(transactionId, {
        knownOperationId: operationId,
        ownsDeposit: false,
      });
      if (replacement) {
        throw new PayDepositContinueError('in_progress');
      }
      const existing = await readForContinue(run, operationId);
      await ensureOpen(existing);
      deps.updateSession(transactionId, { deposit: existing });
      return existing;
    }
    throw new PayDepositContinueError(failureForPrepareError(error));
  }
  run.created.add(deposit.operationId);
  // Set before `ensureOpen`, which keeps the deposit when superseded.
  deps.updateSession(transactionId, { ownsDeposit: true });
  await ensureOpen(deposit);
  deps.updateSession(transactionId, {
    deposit,
    knownOperationId: undefined,
    clientOperation: undefined,
  });

  return deposit;
}

async function acceptPlan(
  run: ContinueRun,
  deposit: PredictDepositOperation,
): Promise<void> {
  const { transactionId, deps, ensureOpen, expectation, writePlan } = run;
  await ensureOpen(deposit);
  deps.updateSession(transactionId, {
    deposit,
    plan: undefined,
    clientOperation: undefined,
  });
  const transactions = deps.getTransactions?.() ?? [];
  if (hasDepositDispatch(transactions, deposit)) {
    throw new PayDepositContinueError('in_progress');
  }
  if (deposit.next?.kind !== 'wallet_transfer') {
    if (deposit.next === null) {
      deps.updateSession(transactionId, {
        deposit: undefined,
        clientOperation: undefined,
      });
      throw new PayDepositContinueError('failed');
    }
    throw new PayDepositContinueError(
      isPendingDepositAddress(deposit) ? 'address_pending' : 'in_progress',
    );
  }
  if (
    !isResumableDepositPlan(deposit) ||
    hasOtherDepositApproval(transactions, deposit.operationId, transactionId)
  ) {
    throw new PayDepositContinueError('in_progress');
  }

  const check = await checkDepositPlan(deposit, expectation(), deps);
  await ensureOpen(deposit);
  const currentTransactions = deps.getTransactions?.() ?? [];
  if (
    hasDepositDispatch(currentTransactions, deposit) ||
    hasOtherDepositApproval(
      currentTransactions,
      deposit.operationId,
      transactionId,
    )
  ) {
    throw new PayDepositContinueError('in_progress');
  }
  if (!check.ok) {
    if (check.reason === 'amount') {
      throw new PayDepositContinueError('plan_mismatch');
    }
    if (check.reason !== 'signature_unverified') {
      deps.logError(
        new Error(`Funding Plan refused: ${check.reason}`),
        'PredictNext: refused a deposit Funding Plan',
      );
    }
    if (!(await refusePayDepositPlan(deps, transactionId, deposit))) {
      throw new PayDepositContinueError('cancel_failed');
    }
    if (check.reason === 'signature_unverified') {
      throw new PayDepositContinueError(
        signatureRefusal(check.signatureReason),
      );
    }
    throw new PayDepositContinueError(
      check.reason === 'expiry' ? 'address_expired' : 'plan_mismatch',
    );
  }

  await writePlan(deposit, check.plan);
  deps.updateSession(transactionId, {
    plan: check.plan,
    planInvalidated: false,
    reopenAmount: false,
  });
}

/**
 * Whether Add funds may submit the transfer.
 *
 * - `not_ready`: it does not pay the deposit's Funding Plan, or carries
 * another deposit's request ID. Before Continue it pays the placeholder.
 * - `expiring`: it pays the plan, but two minutes or less remain. Continue
 * again gets a new plan.
 * - `invalidated`: Add funds rejected the last plan. Continue must replace it.
 * - `ready`: it pays the plan with time to spare.
 */
export type PayDepositSubmitState =
  | 'not_ready'
  | 'expiring'
  | 'invalidated'
  | 'ready';

const readChainId = (chainId: string | undefined): number =>
  chainId === undefined ? Number.NaN : Number.parseInt(chainId, 16);

export const checkPayDepositSubmit = (
  session: PayDepositSession,
  transactionMeta: TransactionMeta,
  now: number,
): PayDepositSubmitState => {
  const { deposit, plan } = session;
  if (!plan && session.planInvalidated) {
    return 'invalidated';
  }
  if (
    !deposit ||
    !plan ||
    !isResumableDepositPlan(deposit) ||
    transactionMeta.requestId !==
      depositTransferRequestId(deposit.operationId) ||
    !paysPlan(
      {
        chainId: readChainId(transactionMeta.chainId),
        to: transactionMeta.txParams?.to,
        data: transactionMeta.txParams?.data,
      },
      plan,
    )
  ) {
    return 'not_ready';
  }
  const cutoff = depositPlanCutoff(deposit, plan);
  if (!Number.isFinite(cutoff) || cutoff <= now) {
    return 'expiring';
  }
  return 'ready';
};

/** When a plan stops being payable: two minutes before it expires. */
export const payDepositPlanCutoff = (
  session: PayDepositSession | undefined,
): number | undefined =>
  session?.plan && session.deposit
    ? depositPlanCutoff(session.deposit, session.plan)
    : undefined;
