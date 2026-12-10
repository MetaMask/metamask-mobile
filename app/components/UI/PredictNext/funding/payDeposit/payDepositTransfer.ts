import type { TransactionMeta } from '@metamask/transaction-controller';
import { PredictError, PredictErrorCode } from '../../errors';
import type {
  PredictAmount,
  PredictDepositOperation,
  PredictFundingPlan,
  PredictHex,
} from '../../types';
import {
  checkDepositPlan,
  DEPOSIT_PLAN_MIN_REMAINING_MS,
  MINIMUM_DEPOSIT_USD,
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
  awaitFundingPlan,
  canReuseClientOperationId,
  cancelQuietly,
  paysPlan,
  type DepositFunding,
} from '../deposit/runDeposit';
import {
  encodeUsdcTransfer,
  isSameUsdAmount,
  toUsdcBaseUnits,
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
  }) => Promise<void>;
  /** The request ID on the transfer, while the wallet still holds it. */
  getTransferRequestId: (transactionId: string) => string | undefined;
}

const USD_INPUT = /^\d+(?:\.\d+)?$/u;

/**
 * The keypad's USD amount as the deposit routes carry it, `'10'` as
 * `'10.00'`. Answers nothing for more than two significant decimals: the
 * transfer must pay exactly what the screen shows.
 */
export const toPayDepositAmount = (
  amountHuman: string,
): PredictAmount | undefined => {
  if (!USD_INPUT.test(amountHuman)) {
    return undefined;
  }
  const [whole, decimals = ''] = amountHuman.split('.');
  const trimmed = decimals.replace(/0+$/u, '');
  if (trimmed.length > 2) {
    return undefined;
  }
  const amount = `${whole.replace(/^0+(?=\d)/u, '')}.${trimmed.padEnd(
    2,
    '0',
  )}` as PredictAmount;
  return toUsdcBaseUnits(amount) === undefined ? undefined : amount;
};

/** The smallest MetaMask Pay deposit, in USD. The Predict API refuses a
 * smaller amount but serves no minimum yet, so the phone keeps the same floor
 * until the backend serves Venue config (PRED-1662). */
export const payDepositMinimumUsd = (): number => MINIMUM_DEPOSIT_USD;

const meetsMinimum = (amount: PredictAmount): boolean => {
  const baseUnits = toUsdcBaseUnits(amount);
  return (
    baseUnits !== undefined &&
    baseUnits >= BigInt(payDepositMinimumUsd() * 1_000_000)
  );
};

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

/** Whether the next Continue at the same amount may reuse the Client
 * Operation ID after `prepareDeposit` threw: only a call that failed without
 * a definitive answer, never one refused because another deposit is open. */
const canRetryClientOperation = (error: unknown): boolean => {
  const predictError =
    error instanceof PredictError
      ? error
      : PredictError.from(PredictErrorCode.UNKNOWN);
  return (
    predictError.code !== PredictErrorCode.DEPOSIT_IN_PROGRESS &&
    canReuseClientOperationId({
      kind: 'failed',
      stage: 'prepare',
      error: predictError,
    })
  );
};

/** Cancels an unpaid deposit. Answers whether the session may forget it:
 * cancelled, unknown to the venue, or past cancelling (a new deposit then
 * answers `in_progress`). */
const cancelOrForget = async (
  deps: PayDepositContinueDeps,
  deposit: PredictDepositOperation,
): Promise<boolean> => {
  try {
    await deps.funding.cancelDeposit(deposit.operationId);
    return true;
  } catch (error) {
    if (
      error instanceof PredictError &&
      (error.code === PredictErrorCode.DEPOSIT_NOT_CANCELLABLE ||
        error.code === PredictErrorCode.DEPOSIT_NOT_FOUND)
    ) {
      return true;
    }
    deps.logError(error, 'PredictNext: failed to cancel an unpaid deposit');
    return false;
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
    reopenAmount,
  });
  const gone = await cancelOrForget(deps, deposit);
  if (gone && cleared && deps.getSession(transactionId) === cleared) {
    deps.updateSession(transactionId, { deposit: undefined });
  }
  return gone;
}

/** Rechecks the latest parsed plan before reuse or submit. Keep signature
 * refusals distinct from a deposit that is no longer payable. */
export const readPayableDeposit = async (
  deps: Pick<PayDepositContinueDeps, 'funding' | 'walletAddresses'> &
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
  const latest = await deps.funding.getDeposit(deposit.operationId);
  if (latest.operationId !== deposit.operationId) {
    throw new Error('Unexpected operation ID for Pay deposit');
  }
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
 * A plan already prepared for the same amount, with more than two minutes
 * left, is reused once {@link readPayableDeposit} confirms the venue still
 * awaits it. Any other earlier deposit is cancelled first, so it does not
 * block this one; when that cancel fails, Continue fails and the session
 * keeps the earlier deposit to cancel again. Throws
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
  const amount = requirePayableAmount(amountHuman);
  const run = buildContinueRun(
    transactionId,
    deps,
    session,
    amount,
    isSuperseded,
  );
  if (await tryReusePlan(run)) {
    return;
  }
  await acceptPlan(run, await openDeposit(run));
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

function requirePayableAmount(amountHuman: string): PredictAmount {
  const amount = toPayDepositAmount(amountHuman);
  if (!amount) {
    throw new PayDepositContinueError('precision');
  }
  if (!meetsMinimum(amount)) {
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

  /** Cancels the deposit when the screen closed while Continue ran. */
  const ensureOpen = async (
    deposit: PredictDepositOperation,
  ): Promise<void> => {
    if (!deps.getSession(transactionId)) {
      await cancelUnlessSettling(deps, transactionId, deposit);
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
      });
    } catch (error) {
      await ensureOpen(deposit);
      deps.logError(error, 'PredictNext: failed to write the deposit transfer');
      throw new PayDepositContinueError('failed');
    }
    await ensureOpen(deposit);
  };

  return {
    transactionId,
    deps,
    session,
    amount,
    ensureOpen,
    writePlan,
    expectation,
  };
}

/** When a plan stops being payable: two minutes before it expires. */
export const payDepositPlanCutoff = (
  session: PayDepositSession | undefined,
): number | undefined =>
  session?.plan
    ? Date.parse(session.plan.planExpiresAt) - DEPOSIT_PLAN_MIN_REMAINING_MS
    : undefined;

/** Rewrites the transfer when the session already holds a payable plan. */
async function tryReusePlan(run: ContinueRun): Promise<boolean> {
  const { transactionId, deps, session, amount, ensureOpen, writePlan } = run;
  const cutoff = payDepositPlanCutoff(session);
  if (
    !session.deposit ||
    !session.plan ||
    !isSameUsdAmount(session.plan.amount, amount) ||
    !(cutoff !== undefined && cutoff > deps.now())
  ) {
    return false;
  }
  const payable = await readPayableDeposit(deps, session).catch((error) => {
    deps.logError(error, 'PredictNext: failed to read the deposit again');
    throw new PayDepositContinueError(failureForPrepareError(error));
  });
  if (!payable) {
    return false;
  }
  await ensureOpen(payable.deposit);
  if ('signatureReason' in payable) {
    const gone = await refusePayDepositPlan(
      deps,
      transactionId,
      payable.deposit,
    );
    await ensureOpen(payable.deposit);
    if (!gone) {
      throw new PayDepositContinueError('cancel_failed');
    }
    if (payable.signatureReason === 'expired') {
      return false;
    }
    throw new PayDepositContinueError(
      signatureRefusal(payable.signatureReason),
    );
  }
  await writePlan(payable.deposit, payable.plan);
  deps.updateSession(transactionId, { ...payable, reopenAmount: false });
  return true;
}

/** Cancels an earlier deposit Continue cannot resume, then creates or resumes
 * the deposit and waits for its Funding Plan. */
async function openDeposit(run: ContinueRun): Promise<PredictDepositOperation> {
  const { transactionId, deps, amount, ensureOpen } = run;
  const session = requireOpenSession(deps, transactionId);
  // A deposit still waiting for its address resumes at the same amount;
  // the backend answers its Client Operation ID with the same deposit.
  const isResumable =
    session.deposit !== undefined &&
    session.plan === undefined &&
    session.clientOperation !== undefined &&
    isSameUsdAmount(session.clientOperation.amount, amount);
  let { clientOperation } = session;
  if (session.deposit && !isResumable) {
    const gone = await cancelOrForget(deps, session.deposit);
    await ensureOpen(session.deposit);
    if (!gone) {
      deps.updateSession(transactionId, {
        plan: undefined,
        clientOperation: undefined,
      });
      throw new PayDepositContinueError('cancel_failed');
    }
    clientOperation = undefined;
    deps.updateSession(transactionId, {
      deposit: undefined,
      plan: undefined,
      clientOperation: undefined,
    });
  }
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
    if (!canRetryClientOperation(error)) {
      deps.updateSession(transactionId, { clientOperation: undefined });
    }
    if (!(error instanceof PredictError)) {
      deps.logError(error, 'PredictNext: failed to prepare a deposit');
    }
    throw new PayDepositContinueError(failureForPrepareError(error));
  }
  await ensureOpen(deposit);
  deps.updateSession(transactionId, { deposit });

  deposit = await awaitFundingPlan(deps, deposit);
  await ensureOpen(deposit);
  deps.updateSession(transactionId, { deposit });
  return deposit;
}

/** A deposit processing with its address has a transfer, so the session lets
 * it go: closing the screen must not cancel it. */
const isTakingTransfer = (deposit: PredictDepositOperation): boolean =>
  deposit.status === 'processing' && deposit.depositAddress !== null;

async function acceptPlan(
  run: ContinueRun,
  deposit: PredictDepositOperation,
): Promise<void> {
  const { transactionId, deps, expectation, ensureOpen, writePlan } = run;
  if (deposit.next?.kind !== 'wallet_transfer') {
    if (deposit.next?.kind !== 'wait' || isTakingTransfer(deposit)) {
      deps.updateSession(transactionId, {
        deposit: undefined,
        clientOperation: undefined,
      });
      throw new PayDepositContinueError(
        deposit.next === null ? 'failed' : 'in_progress',
      );
    }
    throw new PayDepositContinueError(
      deposit.depositAddress ? 'in_progress' : 'address_pending',
    );
  }

  const check = await checkDepositPlan(deposit, expectation(), deps);
  await ensureOpen(deposit);
  if (!check.ok) {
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
  deps.updateSession(transactionId, { plan: check.plan, reopenAmount: false });
}

/**
 * Whether Add funds may submit the transfer.
 *
 * - `not_ready`: it does not pay the deposit's Funding Plan, or carries
 * another deposit's request ID. Before Continue it pays the placeholder.
 * - `expiring`: it pays the plan, but two minutes or less remain. Continue
 * again gets a new plan.
 * - `ready`: it pays the plan with time to spare.
 */
export type PayDepositSubmitState = 'not_ready' | 'expiring' | 'ready';

const readChainId = (chainId: string | undefined): number =>
  chainId === undefined ? Number.NaN : Number.parseInt(chainId, 16);

export const checkPayDepositSubmit = (
  session: PayDepositSession,
  transactionMeta: TransactionMeta,
  now: number,
): PayDepositSubmitState => {
  const { deposit, plan } = session;
  if (
    !deposit ||
    !plan ||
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
  const expiresAt = Date.parse(plan.planExpiresAt);
  if (
    Number.isNaN(expiresAt) ||
    expiresAt - now <= DEPOSIT_PLAN_MIN_REMAINING_MS
  ) {
    return 'expiring';
  }
  return 'ready';
};
