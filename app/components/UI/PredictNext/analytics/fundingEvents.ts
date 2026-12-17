import { signatureRefusal } from '../funding/deposit/depositRefusal';
import type { DepositOutcome } from '../funding';
import type { PredictDepositEnvironment } from '../config/depositEnvironment';
import { PredictErrorCode, type PredictError } from '../errors';
import type {
  PredictAmount,
  PredictDepositOperation,
  PredictWithdrawPreview,
  PredictWithdrawReceipt,
  PredictWithdrawReceiptStatus,
  PredictWithdrawRejectionCode,
} from '../types';
import type { PredictEventOwnProperties } from './sharedProperties';

/*
 * Properties of `Predict Deposit`, `Predict Withdraw` and `Predict Balance
 * Viewed`. Every builder here names each property it sends, so nothing from a
 * deposit or a withdrawal reaches an event unless it is listed below: never
 * a wallet or deposit address, a transaction hash, a support reference, or an
 * operation, client operation or preview ID.
 */

/** Where the user opened the deposit from. */
export type PredictDepositSourceSurface =
  | 'home_add_funds'
  | 'order_insufficient_balance';

/** A deposit step the app takes or sees. */
export type PredictDepositAppStatus =
  | 'initiated'
  | 'review_viewed'
  | 'submitted'
  | 'wallet_confirmation_rejected'
  | 'transfer_sent'
  | 'blocked_by_open_deposit'
  | 'open_deposit_continued'
  | 'open_deposit_cancelled'
  | 'open_deposit_cancel_failed'
  | 'client_failed';

export type PredictDepositFailureReason =
  | 'amount_rejected'
  | 'deposit_rejected'
  | 'plan_mismatch'
  | 'plan_expired'
  | 'request_mismatch'
  | 'transfer_mismatch'
  | 'report_failed'
  | 'pay_quote_unavailable'
  | 'pay_quote_expired'
  | 'signing_refused'
  | 'venue_unavailable'
  | 'rate_limited'
  | 'network_error'
  | 'timeout'
  | 'unknown';

export type PredictDepositFailureStage = 'prepare' | 'transfer' | 'report';

/** The API's refusal codes a failed deposit can carry, the only ones sent as
 * `backend_code`. Any other code is left out. */
const DEPOSIT_BACKEND_CODES = [
  'deposit_rejected',
  'deposit_address_invalid',
  'address_request_lost',
] as const;

export type PredictDepositBackendCode = (typeof DEPOSIT_BACKEND_CODES)[number];

/** The refusal code the API sent with a failed deposit, when it is one of
 * `DEPOSIT_BACKEND_CODES`. */
const depositBackendCode = (
  error: PredictError,
): PredictDepositBackendCode | undefined =>
  DEPOSIT_BACKEND_CODES.find((code) => code === error.metadata?.bodyCode);

/** One `Predict Deposit` step: its status and what only that step carries. */
export interface PredictDepositStep {
  status: PredictDepositAppStatus;
  failure_reason?: PredictDepositFailureReason;
  failure_stage?: PredictDepositFailureStage;
  has_funds_moved?: boolean;
  backend_code?: PredictDepositBackendCode;
}

/** What every app step of one deposit attempt carries, once known. */
export interface PredictDepositContext {
  sourceSurface?: PredictDepositSourceSurface;
  environment?: PredictDepositEnvironment;
  /** The amount the user approved; sent from `submitted` onward. */
  amount?: PredictAmount;
}

/** Kalshi deposits land as USDC on Base, mainnet or Sepolia. */
const BASE_CHAIN_IDS = new Set<number>([8453, 84532]);

/**
 * The properties of one app step. Only the in-app wallet transfer exists on
 * this screen, so `funding_method` is `wallet_transfer` and the user pays
 * USDC on the deposit chain. MetaMask Pay (`pay_with_any_token`) has no
 * screen that runs it yet.
 */
export const buildDepositStepProperties = (
  step: PredictDepositStep,
  { sourceSurface, environment, amount }: PredictDepositContext,
): PredictEventOwnProperties => ({
  status: step.status,
  source_surface: sourceSurface,
  funding_method: 'wallet_transfer',
  deposit_rail: 'base_usdc',
  transfer_mode: environment?.transferMode,
  payment_token_symbol: environment?.network.usdc.symbol,
  source_chain_id: environment?.network.chainId,
  amount_usd:
    amount !== undefined && step.status !== 'initiated'
      ? Number(amount)
      : undefined,
  failure_reason: step.failure_reason,
  failure_stage: step.failure_stage,
  has_funds_moved: step.has_funds_moved,
  backend_code: step.backend_code,
});

/**
 * The properties of a status the Predict API reported for a deposit. The
 * API names `processing` both while the venue prepares the address and while
 * a transfer is credited; the app sends the status as the API reports it.
 */
export const buildDepositApiStatusProperties = (
  deposit: Pick<PredictDepositOperation, 'status' | 'amount' | 'chainId'>,
): PredictEventOwnProperties => ({
  status: deposit.status,
  amount_usd: Number(deposit.amount),
  deposit_rail: BASE_CHAIN_IDS.has(deposit.chainId) ? 'base_usdc' : undefined,
});

const DEPOSIT_FAILURE_REASONS: Partial<
  Record<PredictErrorCode, PredictDepositFailureReason>
> = {
  [PredictErrorCode.DEPOSIT_AMOUNT_REJECTED]: 'amount_rejected',
  [PredictErrorCode.DEPOSIT_FAILED]: 'deposit_rejected',
  [PredictErrorCode.DEPOSIT_MISMATCH]: 'request_mismatch',
  [PredictErrorCode.DEPOSIT_TRANSFER_MISMATCH]: 'transfer_mismatch',
  [PredictErrorCode.DEPOSIT_PLAN_MISMATCH]: 'plan_mismatch',
  [PredictErrorCode.VENUE_SIGNING_REFUSED]: 'signing_refused',
  [PredictErrorCode.VENUE_UNAVAILABLE]: 'venue_unavailable',
  [PredictErrorCode.RATE_LIMITED]: 'rate_limited',
  [PredictErrorCode.NETWORK_ERROR]: 'network_error',
};

/** Why a failed run failed. Any other error is `unknown`. A failed wallet
 * transfer carries `DEPOSIT_FAILED` too; the venue did not refuse it. */
export const depositFailureReason = (
  error: PredictError,
  stage: PredictDepositFailureStage,
): PredictDepositFailureReason => {
  if (stage === 'transfer' && error.code === PredictErrorCode.DEPOSIT_FAILED) {
    return 'unknown';
  }
  return DEPOSIT_FAILURE_REASONS[error.code] ?? 'unknown';
};

const planFailureReason = (
  outcome: Extract<
    DepositOutcome,
    { kind: 'plan_mismatch' | 'signature_unverified' }
  >,
): PredictDepositFailureReason => {
  if (outcome.reason === 'expiry' || outcome.reason === 'expired') {
    return 'plan_expired';
  }
  // Predict Deposit has a closed Segment enum. Keep verifier details local.
  if (
    outcome.kind === 'signature_unverified' &&
    signatureRefusal(outcome.reason) === 'verification_unavailable'
  ) {
    return 'unknown';
  }
  return 'plan_mismatch';
};

/**
 * The steps one run of the deposit workflow ends with. `transfer_sent` is not
 * one: the screen sends it when the transfer goes out, before it is reported
 * and so before any status the report answers. A report that failed after the
 * transfer went out is `client_failed` at `report` with `has_funds_moved`. A
 * deposit the API had already closed sends nothing here; its status comes
 * from the API.
 */
export const depositOutcomeSteps = (
  outcome: DepositOutcome,
): PredictDepositStep[] => {
  switch (outcome.kind) {
    case 'submitted':
      return outcome.reported
        ? []
        : [
            {
              status: 'client_failed',
              failure_reason: 'report_failed',
              failure_stage: 'report',
              has_funds_moved: true,
            },
          ];
    case 'in_progress':
      return [{ status: 'blocked_by_open_deposit' }];
    case 'already_resolved':
      return [];
    case 'plan_mismatch':
    case 'signature_unverified':
      return [
        {
          status: 'client_failed',
          failure_reason: planFailureReason(outcome),
          failure_stage: 'prepare',
        },
      ];
    case 'rejected':
      return [{ status: 'wallet_confirmation_rejected' }];
    case 'failed': {
      const backendCode = depositBackendCode(outcome.error);
      return [
        {
          status: 'client_failed',
          failure_reason: depositFailureReason(outcome.error, outcome.stage),
          failure_stage: outcome.stage,
          // At `report` the wallet sent the transfer and the API refused it.
          ...(outcome.stage === 'report' ? { has_funds_moved: true } : {}),
          ...(backendCode === undefined ? {} : { backend_code: backendCode }),
        },
      ];
    }
  }
};

/** A withdrawal step the app takes or sees. */
export type PredictWithdrawAppStatus =
  | 'initiated'
  | 'preview_requested'
  | 'preview_viewed'
  | 'preview_back'
  | 'submitted'
  | 'submit_result_unknown'
  | 'check_requested'
  | 'observation_stalled'
  | 'not_placed'
  | 'preview_failed';

/**
 * Receipt statuses this build sends. `settled` is left out on purpose:
 * Kalshi withdrawals do not complete yet, so no receipt reaches it, and this
 * build does not model a success nobody can reach. Add it, with
 * `withdrawn_amount_usd`, once a withdrawal settles end to end.
 */
const SENT_WITHDRAW_RESULT_STATUSES: Partial<
  Record<PredictWithdrawReceiptStatus, true>
> = {
  pending: true,
  processing: true,
  failed: true,
  returned: true,
  rejected: true,
};

export type PredictWithdrawFailureReason =
  | 'insufficient_balance'
  | 'amount_below_minimum'
  | 'step_up_verification_required'
  | 'venue_rejected'
  | 'preview_expired'
  | 'account_not_enabled'
  | 'venue_unavailable'
  | 'rate_limited'
  | 'unknown';

const PREVIEW_FAILURE_REASONS: Partial<
  Record<PredictErrorCode, PredictWithdrawFailureReason>
> = {
  [PredictErrorCode.PREVIEW_EXPIRED]: 'preview_expired',
  [PredictErrorCode.VENUE_ACCOUNT_NOT_ENABLED]: 'account_not_enabled',
  [PredictErrorCode.VENUE_UNAVAILABLE]: 'venue_unavailable',
  [PredictErrorCode.RATE_LIMITED]: 'rate_limited',
};

const REJECTION_FAILURE_REASONS: Record<
  PredictWithdrawRejectionCode,
  PredictWithdrawFailureReason
> = {
  insufficient_balance: 'insufficient_balance',
  amount_below_minimum: 'amount_below_minimum',
  step_up_verification_required: 'step_up_verification_required',
  venue_rejected: 'venue_rejected',
};

/** Why the venue refused a withdrawal, from a closed list. A code this
 * build does not know is `venue_rejected`, never passed through. */
export const withdrawRejectionFailureReason = (
  code: PredictWithdrawRejectionCode | undefined,
): PredictWithdrawFailureReason =>
  (code !== undefined &&
    Object.prototype.hasOwnProperty.call(REJECTION_FAILURE_REASONS, code) &&
    REJECTION_FAILURE_REASONS[code]) ||
  'venue_rejected';

export const withdrawPreviewFailureReason = (
  error: PredictError,
): PredictWithdrawFailureReason =>
  PREVIEW_FAILURE_REASONS[error.code] ?? 'unknown';

/** The properties of an app step. `amount_usd` is the requested amount,
 * once the user has entered one. */
export const buildWithdrawStepProperties = (
  status: PredictWithdrawAppStatus,
  {
    amount,
    preview,
    failureReason,
  }: {
    amount?: string;
    preview?: Pick<PredictWithdrawPreview, 'destination'>;
    failureReason?: PredictWithdrawFailureReason;
  } = {},
): PredictEventOwnProperties => {
  const amountUsd = amount ? Number(amount) : undefined;
  return {
    status,
    amount_usd:
      amountUsd !== undefined && Number.isFinite(amountUsd)
        ? amountUsd
        : undefined,
    withdraw_mode: 'fixed',
    destination_network: preview?.destination.network,
    failure_reason: failureReason,
  };
};

/**
 * The properties of a receipt status, or `undefined` for a status this build
 * does not send. Only the destination's network leaves the receipt.
 */
export const buildWithdrawResultProperties = (
  receipt: Pick<
    PredictWithdrawReceipt,
    | 'status'
    | 'requestedAmount'
    | 'needsManualReview'
    | 'rejectionCode'
    | 'destination'
  >,
): PredictEventOwnProperties | undefined => {
  if (SENT_WITHDRAW_RESULT_STATUSES[receipt.status] !== true) {
    return undefined;
  }
  return {
    status: receipt.status,
    amount_usd:
      receipt.requestedAmount === undefined
        ? undefined
        : Number(receipt.requestedAmount),
    withdraw_mode: 'fixed',
    destination_network: receipt.destination.network,
    needs_manual_review: receipt.needsManualReview,
    failure_reason:
      receipt.status === 'rejected'
        ? withdrawRejectionFailureReason(receipt.rejectionCode)
        : undefined,
  };
};
