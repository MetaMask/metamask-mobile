import { isValidHexAddress } from '@metamask/utils';
import Logger from '../../../../../util/Logger';
import type { PredictDepositNetwork } from '../../config/depositEnvironment';
import type {
  PredictAmount,
  PredictDepositAmountPolicy,
  PredictDepositOperation,
  PredictFundingPlan,
} from '../../types';
import type { KalshiDepositSigningKeySet } from '../../selectors/predictConfig';
import { isSameUsdAmount } from './usdcTransfer';
import { isResumableDepositPlan } from './depositLifecycle';
import {
  verifyKalshiDepositSignature,
  type KalshiDepositSignatureVerification,
} from './verifyKalshiDepositSignature';

/** A plan must leave more than this before `planExpiresAt`: time to confirm
 * in the wallet and for the transfer to land. */
export const DEPOSIT_PLAN_MIN_REMAINING_MS = 2 * 60 * 1000;

/** The same cutoff expressed in the device clock, anchored on receipt. */
export const depositPlanCutoff = (
  deposit: PredictDepositOperation,
  plan: PredictFundingPlan,
): number => {
  const offset =
    deposit.serverTime !== undefined && deposit.receivedAt !== undefined
      ? deposit.receivedAt - Date.parse(deposit.serverTime)
      : 0;
  return (
    Date.parse(plan.planExpiresAt) + offset - DEPOSIT_PLAN_MIN_REMAINING_MS
  );
};

/** The smallest deposit the Predict API takes: 1 USD. It sets no maximum;
 * the venue refuses an amount it will not take. */
export const MINIMUM_DEPOSIT_USD = 1;

export const DEFAULT_DEPOSIT_AMOUNT_POLICY: PredictDepositAmountPolicy = {
  minimumAmount: String(MINIMUM_DEPOSIT_USD),
  amountCurrency: 'USD',
  amountDecimals: 2,
};

const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';

/**
 * Why a Funding Plan failed the wallet's own checks.
 *
 * - `no_plan`: the deposit does not ask for a wallet transfer.
 * - `amount`: the plan's amount is not exactly what the user typed.
 * - `chain`: the plan's chain is not the build's deposit chain.
 * - `token`: the plan's token is not the known USDC for that chain.
 * - `address`: the deposit address is not a valid EVM address.
 * - `expiry`: two minutes or less remain before `planExpiresAt`, or it
 * does not parse.
 * - `recipient_zero`: the deposit address is the zero address.
 * - `recipient_token`: the deposit address is the USDC contract itself.
 * - `recipient_own_account`: the deposit address is an account in the
 * user's wallet.
 */
export type DepositPlanMismatchReason =
  | 'no_plan'
  | 'amount'
  | 'chain'
  | 'token'
  | 'address'
  | 'expiry'
  | 'recipient_zero'
  | 'recipient_token'
  | 'recipient_own_account';

export interface DepositPlanExpectation {
  /** The USD amount the user typed and approved. */
  amount: PredictAmount;
  /** The Venue's expected deposit chain and its USDC (see `depositEnvironment`). */
  network: PredictDepositNetwork;
  /** Every account address in the user's wallet, any case. */
  walletAddresses: readonly string[];
}

export interface DepositPlanVerificationDeps {
  /** The active MetaMask Auth profile, never a subject from predict-api. */
  getExpectedSubject: () => Promise<string | undefined>;
  /** Selects the keys from the current flag state, after reading the subject. */
  getSigningKeySet: () => KalshiDepositSigningKeySet;
  now: () => number;
}

export type DepositSignatureFailureReason = Extract<
  KalshiDepositSignatureVerification,
  { status: 'unverified' }
>['reason'];

export type DepositPlanCheck =
  | { ok: true; plan: PredictFundingPlan }
  | { ok: false; reason: DepositPlanMismatchReason }
  | {
      ok: false;
      reason: 'signature_unverified';
      signatureReason: DepositSignatureFailureReason;
    };

const NON_ALERTING_SIGNATURE_REASONS = new Set<DepositSignatureFailureReason>([
  'expired',
  'flags-not-loaded',
  'venue-disabled',
  'missing-expected-subject',
]);

const sameAddress = (a: string, b: string): boolean =>
  a.toLowerCase() === b.toLowerCase();

/**
 * Checks a deposit's Funding Plan against the user's own intent and the
 * build's constants, before any wallet call. Every field is compared with
 * what the app already knows, never with another field of the same answer:
 * the plan must pay exactly the typed amount of the known USDC on the
 * expected chain, to a valid address that is not the zero address, the
 * token contract or the user's own account.
 */
const checkDepositPlanIntent = (
  deposit: PredictDepositOperation,
  expected: DepositPlanExpectation,
): DepositPlanCheck => {
  const plan = deposit.next;
  if (plan?.kind !== 'wallet_transfer' || !isResumableDepositPlan(deposit)) {
    return { ok: false, reason: 'no_plan' };
  }
  if (!isSameUsdAmount(plan.amount, expected.amount)) {
    return { ok: false, reason: 'amount' };
  }
  if (plan.chainId !== expected.network.chainId) {
    return { ok: false, reason: 'chain' };
  }
  if (!sameAddress(plan.tokenContract, expected.network.usdc.address)) {
    return { ok: false, reason: 'token' };
  }
  if (!isValidHexAddress(plan.depositAddress)) {
    return { ok: false, reason: 'address' };
  }
  if (sameAddress(plan.depositAddress, ZERO_ADDRESS)) {
    return { ok: false, reason: 'recipient_zero' };
  }
  if (sameAddress(plan.depositAddress, expected.network.usdc.address)) {
    return { ok: false, reason: 'recipient_token' };
  }
  if (
    expected.walletAddresses.some((address) =>
      sameAddress(plan.depositAddress, address),
    )
  ) {
    return { ok: false, reason: 'recipient_own_account' };
  }
  return { ok: true, plan };
};

const lacksPlanTime = (
  deposit: PredictDepositOperation,
  plan: PredictFundingPlan,
  now: number,
): boolean => {
  const cutoff = depositPlanCutoff(deposit, plan);
  return !Number.isFinite(cutoff) || cutoff <= now;
};

/** Whether a plan matches the local intent but lacks time to pay it.
 * This only informs cancellation; it never authorizes a wallet transfer. */
export const isDepositPlanPastCutoff = (
  deposit: PredictDepositOperation,
  expected: DepositPlanExpectation,
  now: number,
): boolean => {
  const check = checkDepositPlanIntent(deposit, expected);
  return check.ok && lacksPlanTime(deposit, check.plan, now);
};

/** Verify the signed step before projecting it to wallet transfer fields. */
export const checkDepositPlan = async (
  deposit: PredictDepositOperation,
  expected: DepositPlanExpectation,
  deps: DepositPlanVerificationDeps,
): Promise<DepositPlanCheck> => {
  const check = checkDepositPlanIntent(deposit, expected);
  if (!check.ok) return check;
  const { plan } = check;
  const { operationId } = deposit;
  const expectedSubject = await deps
    .getExpectedSubject()
    .catch((error: unknown) => {
      // Session errors may contain identity data. Never log the profile or message.
      Logger.log('PredictNext: failed to read deposit verification profile', {
        operationId,
        errorType: error instanceof Error ? error.name : typeof error,
      });
      return undefined;
    });
  const now = deps.now();
  const verification = verifyKalshiDepositSignature(
    plan,
    deps.getSigningKeySet(),
    {
      operationId,
      expectedSubject,
      // Predict API time adjusts the offer cutoff, never the JWT or trusted key lifetime.
      now,
    },
  );
  if (verification.status !== 'verified') {
    const { reason } = verification;
    // The verifier already alerts for unusable key configuration.
    if (NON_ALERTING_SIGNATURE_REASONS.has(reason)) {
      Logger.log('PredictNext: Kalshi deposit signature not verified', {
        operationId,
        reason,
      });
    } else if (reason !== 'no-usable-keys' && reason !== 'missing-audience') {
      Logger.error(
        new Error(
          `PredictNext: Kalshi deposit signature unverified (${reason})`,
        ),
        {
          tags: { feature: 'predict', venue: 'kalshi', reason },
          extras: { operationId },
        },
      );
    }
    return {
      ok: false,
      reason: 'signature_unverified',
      signatureReason: reason,
    };
  }

  const { amount, chainId, depositAddress, planExpiresAt, tokenContract } =
    plan;
  if (lacksPlanTime(deposit, plan, now)) {
    return { ok: false, reason: 'expiry' };
  }
  return {
    ok: true,
    plan: { amount, chainId, depositAddress, planExpiresAt, tokenContract },
  };
};
