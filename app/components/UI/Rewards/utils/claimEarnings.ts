import { ethers } from 'ethers';
import { base58 } from 'ethers/lib/utils';
import { ORIGIN_METAMASK } from '@metamask/controller-utils';
import { isSnapKeyring } from '@metamask/eth-snap-keyring/v2';
import {
  BtcAccountType,
  BtcScope,
  SolAccountType,
  SolScope,
  XlmAccountType,
  XlmScope,
} from '@metamask/keyring-api';
import {
  TransactionType,
  type TransactionMeta,
} from '@metamask/transaction-controller';
import { bytesToHex, Hex, type Json } from '@metamask/utils';
import { parse as uuidParse, v4 as uuidv4 } from 'uuid';
import type {
  ClaimDto,
  ClaimRouteSlug,
  ClaimVoucherDto,
  EarningClaimFamily,
  EarningsSummaryDto,
  InitiateClaimBody,
  InitiateClaimResult,
  LedgerEntryDto,
  ReferralLocalizedText,
  ReferralLocalizedTextKey,
} from '../../../../core/Engine/controllers/rewards-money-controller/types';
import { RewardsMoneyClaimRefusalError } from '../../../../core/Engine/controllers/rewards-money-controller/services/rewards-money-data-service';
import Engine from '../../../../core/Engine';
import {
  getKeyringByAddress,
  isHardwareAccount,
  isSnapAccount,
} from '../../../../util/address';
import { addTransactionBatch } from '../../../../util/transaction-controller';
import { isMonadMainnetChainId } from '../../../../util/networks';
import { getProviderByChainId } from '../../../../util/notifications/methods/common';
import type { MoneyAccountVaultConfig } from '../../../../selectors/featureFlagController/moneyAccount';
import {
  buildMoneyAccountDepositBatch,
  getMoneyAccountDepositAssetAddress,
} from '../../Money/utils/moneyAccountTransactions';
import { isPositiveBaseUnits } from './formatUtils';
import {
  followTradeHeldForTax,
  isTaxFlowEnabled,
  revShareHeldForTax,
} from './taxDocumentation';

const RETRY_REASONS = new Set([
  'PROOF_INVALID',
  'SIGNER_UNAVAILABLE',
  'ADDRESS_SCREENING_UNAVAILABLE',
  'PAIRING_PENDING',
  'PROOF_UNAVAILABLE',
  // The pod has no usable login keys. The token may be fine; ask again.
  'JWKS_UNAVAILABLE',
  // CHOMP did not answer. The address may still be a Money Account; ask again.
  'MONEY_ACCOUNT_CHECK_UNAVAILABLE',
  'SIGN_FAILED',
  'BATCH_NOT_SUBMITTED',
  'VOUCHER_EXPIRED',
  'CONFIRMATION_FAILED',
  'CONFIRMATION_TIMEOUT',
]);

/** Extra wait after `valid_before` so a block on the boundary is not a timeout. */
const CONFIRMATION_GRACE_MS = 30_000;

const TRANSACTION_CONFIRMED_EVENT =
  'TransactionController:transactionConfirmed' as const;
const TRANSACTION_FAILED_EVENT =
  'TransactionController:transactionFailed' as const;

const WAIT_REASONS = new Set([
  'AWAITING_RELEASE',
  'VELOCITY_LIMIT_EXCEEDED',
  // A partial claim the signature reserve held back. The message is still
  // VELOCITY_LIMIT_EXCEEDED; the body names this reason.
  'SIGNATURE_RESERVE',
  'RATE_LIMITED',
  'CLAIM_COOLDOWN',
]);

/**
 * Nothing the user does on this press will pay. The generic sentence does
 * not say "try again": a suspension, a hold, and a void are not a retry.
 */
const TERMINAL_REASONS = new Set(['SUSPENDED', 'UNDER_REVIEW', 'VOIDED']);

/**
 * A whole-claim refusal that puts money in `held` or `blocked`. `VOIDED` is
 * not one of them: it names the voided bucket, and only when both are zero.
 */
const CLAIMS_PAUSED_REASONS = new Set([
  'SUSPENDED',
  'MECHANISM_NOT_CLAIMABLE',
  'EARNING_ADDRESS_UNSCREENABLE',
  'UNDER_REVIEW',
  'EARNING_ADDRESS_MISSING',
]);

/**
 * True when nothing was paid and a route refused because tax documentation
 * is still required. That opens the tax flow. A paid claim that only names
 * the reason in `excluded[]` is not one of these.
 */
export function isTaxDeterminationRefusal(
  outcomes: ClaimRouteOutcome[],
): boolean {
  if (outcomes.some((outcome) => outcome.submitted)) {
    return false;
  }
  return outcomes.some(
    (outcome) => outcome.reason === 'TAX_DETERMINATION_REQUIRED',
  );
}

/**
 * True when nothing was submitted and every refusal is a held or blocked
 * reason. A paid claim that only names one of these in `excluded[]` is not.
 */
export function isClaimsPausedRefusal(outcomes: ClaimRouteOutcome[]): boolean {
  if (outcomes.some((outcome) => outcome.submitted)) {
    return false;
  }
  const reasons = outcomes
    .map((outcome) => outcome.reason)
    .filter((reason): reason is string => Boolean(reason));
  return (
    reasons.length > 0 &&
    reasons.every((reason) => CLAIMS_PAUSED_REASONS.has(reason))
  );
}

export type ClaimToastKey = Extract<
  ReferralLocalizedTextKey,
  | 'claimSuccessToast'
  | 'claimPartialSuccessToast'
  | 'claimFailureToast'
  | 'claimFailureRetryToast'
  | 'claimFailureWaitToast'
  | 'claimFailureWaitMinutesToast'
  | 'claimFailureMinimumToast'
  | 'claimFailureAddressBlockedToast'
  | 'claimFailureTooLargeToast'
  | 'claimFailureNoEligibleBalanceToast'
  | 'claimFailureUnavailableToast'
  | 'claimFailureContactSupportToast'
  | 'claimFailurePayoutMigratedToast'
>;

export interface ClaimRouteOutcome {
  route: ClaimRouteSlug;
  submitted: boolean;
  /** A claim row exists, so History can show it while the voucher is open. */
  opened: boolean;
  reason?: string;
  /** `excluded[].reason` from a claim that paid something. */
  excludedReasons?: string[];
  /** From `Retry-After`, so Claim stays disabled until the window reopens. */
  retryAfterSeconds?: number;
}

/**
 * True when `value` is at least the summary minimum. That minimum is
 * `minimum_musd_base_units`, the server's `claimMinimumMusdBaseUnits`.
 * A missing or unreadable minimum is not claimable.
 */
export function meetsClaimMinimum(
  value: string | undefined,
  minimumBaseUnits: string | undefined,
): boolean {
  if (!value || !minimumBaseUnits) {
    return false;
  }
  try {
    return BigInt(value) >= BigInt(minimumBaseUnits);
  } catch {
    return false;
  }
}

export interface ClaimRouteOptions {
  /**
   * Follow-trade claims need the tax form and an open claim route. Omitted
   * leaves the route off.
   */
  includeFollowTrade?: boolean;
  /**
   * Revenue share needs the tax form and an open claim route. Omitted
   * leaves that route off, even when the family balance is positive.
   */
  includeRevShare?: boolean;
}

/**
 * Follow-trade and revenue share are included only when the tax form is on
 * and commissions reports that route's `claim_open`. An unknown route stays
 * off. Cashback does not use this: commissions has no cashback `claim_open`,
 * so that family follows its own claimable balance.
 */
export function claimRouteOptions(
  taxFormUrl: string | undefined,
  followTradeClaimOpen: boolean | undefined,
  revShareClaimOpen: boolean | undefined = false,
): ClaimRouteOptions {
  const taxFlowEnabled = isTaxFlowEnabled(taxFormUrl);
  return {
    includeFollowTrade: taxFlowEnabled && followTradeClaimOpen === true,
    includeRevShare: taxFlowEnabled && revShareClaimOpen === true,
  };
}

/**
 * True when cashback's own claimable balance meets the summary minimum.
 * A closed cashback mechanism is not in `claimable`, so it fails this check.
 * There is no cashback `claim_open` flag.
 */
export function cashbackMeetsClaimMinimum(
  summary: EarningsSummaryDto | null | undefined,
): boolean {
  return meetsClaimMinimum(
    summary?.self_earned?.by_claim_family?.REFERRAL_TRADE_FEE_CASHBACK
      ?.claimable,
    summary?.minimum_musd_base_units,
  );
}

const INCOME_CLAIM_ROUTES = new Set<ClaimRouteSlug>([
  'referral-rev-share',
  'social-follow-trade',
]);

/**
 * Applies a Claim press's tax decision to the open routes. Cashback-only
 * drops income. An open tax sheet drops income and leaves cashback.
 */
export function selectClaimRoutes(
  routes: ClaimRouteSlug[],
  options?: { cashbackOnly?: boolean; omitIncome?: boolean },
): ClaimRouteSlug[] {
  if (options?.cashbackOnly) {
    return routes.filter((route) => route === 'referral-trade-fee-cashback');
  }
  if (options?.omitIncome) {
    return routes.filter((route) => !INCOME_CLAIM_ROUTES.has(route));
  }
  return routes;
}

/**
 * Cashback when that family meets the minimum, then revenue share and
 * follow-trade when those routes are included. Each family must reach
 * `minimum_musd_base_units` on its own. A closed route stays off no matter
 * which persona holds the balance.
 */
export function claimRoutesForSummary(
  summary: EarningsSummaryDto | null | undefined,
  options?: ClaimRouteOptions,
): ClaimRouteSlug[] {
  const minimum = summary?.minimum_musd_base_units;
  const routes: ClaimRouteSlug[] = [];
  if (cashbackMeetsClaimMinimum(summary)) {
    routes.push('referral-trade-fee-cashback');
  }
  const revShare =
    summary?.earned_by_others?.by_claim_family?.REFERRAL_REV_SHARE?.claimable;
  if (
    options?.includeRevShare === true &&
    meetsClaimMinimum(revShare, minimum)
  ) {
    routes.push('referral-rev-share');
  }
  const followTrade =
    summary?.earned_by_others?.by_claim_family?.SOCIAL_FOLLOW_TRADE?.claimable;
  if (
    options?.includeFollowTrade === true &&
    meetsClaimMinimum(followTrade, minimum)
  ) {
    routes.push('social-follow-trade');
  }
  return routes;
}

/**
 * True when an open route's family reaches the summary minimum. A positive
 * revenue-share balance does not count while that route is closed.
 */
export function canClaimEarnings(
  summary: EarningsSummaryDto | null | undefined,
  options?: ClaimRouteOptions,
): boolean {
  return claimRoutesForSummary(summary, options).length > 0;
}

/**
 * Minutes still left in a Retry-After wait. Zero once the wait has elapsed.
 * A wait that is still running reports at least 1, so the caption does not
 * say 0 while Claim stays disabled.
 */
export function claimWaitMinutesRemaining(
  untilMs: number,
  nowMs: number,
): number {
  const remainingMs = untilMs - nowMs;
  if (remainingMs <= 0) {
    return 0;
  }
  return Math.max(1, Math.ceil(remainingMs / 60_000));
}

/**
 * The sentence under Claim during a wait. `{minutes}` is the time still
 * left. A template without that placeholder keeps the later sentence, the
 * same way a toast does.
 */
export function claimWaitCaption(
  localizedText: Pick<
    ReferralLocalizedText,
    'claimFailureWaitMinutesToast' | 'claimFailureWaitToast'
  >,
  untilMs: number,
  nowMs: number,
): string | null {
  const minutes = claimWaitMinutesRemaining(untilMs, nowMs);
  if (minutes <= 0) {
    return null;
  }
  const template = localizedText.claimFailureWaitMinutesToast;
  if (!template?.includes('{minutes}')) {
    return localizedText.claimFailureWaitToast;
  }
  return template.replaceAll('{minutes}', String(minutes));
}

/**
 * Claimable earning-address keys for a route that lists them. Revenue share
 * has no list. An empty list means this phone has nothing to compare.
 */
function addressEntriesForRoute(
  summary: EarningsSummaryDto | null | undefined,
  route: ClaimRouteSlug,
) {
  if (route === 'referral-trade-fee-cashback') {
    return summary?.self_earned?.by_claim_family?.REFERRAL_TRADE_FEE_CASHBACK
      ?.by_address;
  }
  if (route === 'social-follow-trade') {
    return summary?.earned_by_others?.by_claim_family?.SOCIAL_FOLLOW_TRADE
      ?.by_address;
  }
  return undefined;
}

function claimableAddressesForRoute(
  summary: EarningsSummaryDto | null | undefined,
  route: ClaimRouteSlug,
): string[] {
  const entries = addressEntriesForRoute(summary, route);
  if (!entries?.length) {
    return [];
  }
  return entries
    .filter((entry) => isPositiveBaseUnits(entry.claimable))
    .map((entry) => entry.address);
}

/**
 * Drops a route whose claimable addresses are all ones this phone cannot
 * sign. A route with no address list, including revenue share, stays. One
 * signable address keeps the route, and the claim runner narrows to it.
 */
export function routesSignableOnDevice(
  summary: EarningsSummaryDto | null | undefined,
  routes: ClaimRouteSlug[],
  canSign: (earningAddress: string) => boolean,
): ClaimRouteSlug[] {
  return routes.filter((route) => {
    const addresses = claimableAddressesForRoute(summary, route);
    if (addresses.length === 0) {
      return true;
    }
    return addresses.some(canSign);
  });
}

/**
 * True when an open route lists a claimable address this phone cannot sign.
 * One such address is enough. A route with no list, including revenue share,
 * does not count.
 */
export function claimHasUnsignableAddress(
  summary: EarningsSummaryDto | null | undefined,
  options: ClaimRouteOptions | undefined,
  canSign: (earningAddress: string) => boolean,
): boolean {
  return claimRoutesForSummary(summary, options).some((route) =>
    claimableAddressesForRoute(summary, route).some(
      (address) => !canSign(address),
    ),
  );
}

/**
 * True when every open claim route needs an address this phone cannot sign.
 * No open route is false, so a tax-only Claim is left alone.
 */
export function claimBlockedOnThisDevice(
  summary: EarningsSummaryDto | null | undefined,
  options: ClaimRouteOptions | undefined,
  canSign: (earningAddress: string) => boolean,
): boolean {
  const routes = claimRoutesForSummary(summary, options);
  if (routes.length === 0) {
    return false;
  }
  return routesSignableOnDevice(summary, routes, canSign).length === 0;
}

export interface DisplayClaimTotals {
  /** Claimable that meets the minimum, plus any amount with no family to place it. */
  claimable: string;
  /** Claim-delay pending plus family claimable under the minimum. */
  pending: string;
}

/** Null when the value is missing or not an integer string. */
function readBaseUnits(value: string | undefined): bigint | null {
  if (!value) {
    return null;
  }
  try {
    return BigInt(value);
  } catch {
    return null;
  }
}

/**
 * Display totals for the earnings card and the balance sheet.
 *
 * Each family's claimable that is under a readable
 * `minimum_musd_base_units` moves to pending. A missing or unreadable minimum
 * leaves it in claimable. The server already reports a closed mechanism as
 * `blocked` with a family claimable of 0, so no route check is needed here.
 * Held and blocked are not rewritten.
 */
export function displayClaimTotals(
  summary: EarningsSummaryDto | null | undefined,
): DisplayClaimTotals {
  const minimum = readBaseUnits(summary?.minimum_musd_base_units);
  const familyAmounts = [
    summary?.self_earned?.by_claim_family?.REFERRAL_TRADE_FEE_CASHBACK
      ?.claimable,
    summary?.earned_by_others?.by_claim_family?.REFERRAL_REV_SHARE?.claimable,
    summary?.earned_by_others?.by_claim_family?.SOCIAL_FOLLOW_TRADE?.claimable,
  ];

  let claimable = 0n;
  let belowMinimum = 0n;
  let accounted = 0n;
  for (const value of familyAmounts) {
    const amount = readBaseUnits(value) ?? 0n;
    if (amount <= 0n) {
      continue;
    }
    accounted += amount;
    if (minimum === null || amount >= minimum) {
      claimable += amount;
    } else {
      belowMinimum += amount;
    }
  }

  const rootClaimable = readBaseUnits(summary?.claimable) ?? 0n;
  if (rootClaimable > accounted) {
    claimable += rootClaimable - accounted;
  }

  return {
    claimable: claimable.toString(),
    pending: (
      (readBaseUnits(summary?.pending) ?? 0n) + belowMinimum
    ).toString(),
  };
}

/** One claim family's amounts, in mUSD base units, as the family page shows them. */
export interface FamilyDisplayTotals {
  claimable: string;
  pending: string;
  held: string;
  blocked: string;
  voided: string;
  claimed: string;
}

/**
 * Display totals for one claim family. Same rule as `displayClaimTotals`: a
 * family claimable under the claim minimum is not offered as claimable, so it
 * counts as pending. A missing family or field reads as zero.
 */
export function familyDisplayTotals(
  summary: EarningsSummaryDto | null | undefined,
  branch: 'self_earned' | 'earned_by_others',
  family: EarningClaimFamily,
): FamilyDisplayTotals {
  const totals = summary?.[branch]?.by_claim_family?.[family];
  const minimum = readBaseUnits(summary?.minimum_musd_base_units);
  const claimable = readBaseUnits(totals?.claimable) ?? 0n;
  const belowMinimum =
    claimable > 0n && minimum !== null && claimable < minimum;

  return {
    claimable: (belowMinimum ? 0n : claimable).toString(),
    pending: (
      (readBaseUnits(totals?.pending) ?? 0n) + (belowMinimum ? claimable : 0n)
    ).toString(),
    held: (readBaseUnits(totals?.held) ?? 0n).toString(),
    blocked: (readBaseUnits(totals?.blocked) ?? 0n).toString(),
    voided: (readBaseUnits(totals?.voided) ?? 0n).toString(),
    claimed: (readBaseUnits(totals?.claimed) ?? 0n).toString(),
  };
}

/**
 * True when follow-trade or revenue share is held for tax and that claim
 * route is open. A closed route stays false even when its balance is held.
 */
export function incomeHeldOnOpenRoute(
  summary: EarningsSummaryDto | null | undefined,
  options?: ClaimRouteOptions,
): boolean {
  return (
    (options?.includeFollowTrade === true && followTradeHeldForTax(summary)) ||
    (options?.includeRevShare === true && revShareHeldForTax(summary))
  );
}

/**
 * True when the Earnings tab shows Claim: an open route meets the minimum,
 * or an open income route is held for tax documentation. A blocked balance
 * beside it does not turn this off.
 */
export function showEarningsIndicator(
  summary: EarningsSummaryDto | null | undefined,
  options?: ClaimRouteOptions,
): boolean {
  if (canClaimEarnings(summary, options)) {
    return true;
  }
  return (
    incomeHeldOnOpenRoute(summary, options) &&
    isPositiveBaseUnits(summary?.held)
  );
}

/**
 * Money's earning-address key is `namespace:address`, not a CAIP-10. The
 * address is everything after the first colon, so `eip155:0xab…` is the
 * account the keyring signs for. A chain reference that slipped in
 * (`eip155:1:0xab…`) stays in the address half and is not signed.
 */
export function evmAddressFromEarningAddress(
  earningAddress: string,
): string | null {
  const colon = earningAddress.indexOf(':');
  if (colon <= 0 || colon === earningAddress.length - 1) {
    return null;
  }
  const namespace = earningAddress.slice(0, colon).toLowerCase();
  if (namespace !== 'eip155') {
    return null;
  }
  const address = earningAddress.slice(colon + 1);
  if (!address.startsWith('0x')) {
    return null;
  }
  return address;
}

/** Mainnet P2WPKH (`bc1q…`, 42 characters) and P2TR (`bc1p…`, 62). */
const BITCOIN_P2WPKH = /^bc1q[qpzry9x8gf2tvdw0s3jn54khce6mua7l]{38}$/;
const BITCOIN_P2TR = /^bc1p[qpzry9x8gf2tvdw0s3jn54khce6mua7l]{58}$/;

/**
 * The Bitcoin address in `bip122:<address>`. Only a mainnet `bc1q` or `bc1p`
 * address can be proven with BIP-322. Legacy and testnet addresses are not.
 */
export function bitcoinAddressFromEarningAddress(
  earningAddress: string,
): string | null {
  const colon = earningAddress.indexOf(':');
  if (colon <= 0 || colon === earningAddress.length - 1) {
    return null;
  }
  const namespace = earningAddress.slice(0, colon).toLowerCase();
  if (namespace !== 'bip122') {
    return null;
  }
  const address = earningAddress.slice(colon + 1);
  if (!BITCOIN_P2WPKH.test(address) && !BITCOIN_P2TR.test(address)) {
    return null;
  }
  return address;
}

/** Base58 without `0`, `O`, `I`, or `l`. A Solana address keeps its case. */
const SOLANA_ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

/**
 * The Solana address in `solana:<address>`. Base58 is case-sensitive, so the
 * address is returned as stored.
 */
export function solanaAddressFromEarningAddress(
  earningAddress: string,
): string | null {
  const colon = earningAddress.indexOf(':');
  if (colon <= 0 || colon === earningAddress.length - 1) {
    return null;
  }
  const namespace = earningAddress.slice(0, colon).toLowerCase();
  if (namespace !== 'solana') {
    return null;
  }
  const address = earningAddress.slice(colon + 1);
  if (!SOLANA_ADDRESS.test(address)) {
    return null;
  }
  return address;
}

/** A Stellar ed25519 StrKey: `G` plus 55 base32 characters. Case is kept. */
const STELLAR_ADDRESS = /^G[A-Z2-7]{55}$/;

/**
 * The Stellar address in `stellar:<G-address>`. A lowercase copy is not the
 * same account.
 */
export function stellarAddressFromEarningAddress(
  earningAddress: string,
): string | null {
  const colon = earningAddress.indexOf(':');
  if (colon <= 0 || colon === earningAddress.length - 1) {
    return null;
  }
  const namespace = earningAddress.slice(0, colon).toLowerCase();
  if (namespace !== 'stellar') {
    return null;
  }
  const address = earningAddress.slice(colon + 1);
  if (!STELLAR_ADDRESS.test(address)) {
    return null;
  }
  return address;
}

/** A mainnet `bc1q` or `bc1p` account this phone can BIP-322 sign. */
export function bitcoinAccountForEarningAddress(earningAddress: string) {
  const bitcoin = bitcoinAddressFromEarningAddress(earningAddress);
  if (!bitcoin) {
    return null;
  }
  const account =
    Engine.context.AccountsController.getAccountByAddress(bitcoin);
  if (account?.address.toLowerCase() !== bitcoin) {
    return null;
  }
  const typeMatches =
    (account.type === BtcAccountType.P2wpkh && bitcoin.startsWith('bc1q')) ||
    (account.type === BtcAccountType.P2tr && bitcoin.startsWith('bc1p'));
  return typeMatches ? { account, bitcoin } : null;
}

/** A Solana account on this phone. The address is compared with its case. */
export function solanaAccountForEarningAddress(earningAddress: string) {
  const address = solanaAddressFromEarningAddress(earningAddress);
  if (!address) {
    return null;
  }
  const account =
    Engine.context.AccountsController.getAccountByAddress(address);
  if (
    account?.address !== address ||
    account?.type !== SolAccountType.DataAccount
  ) {
    return null;
  }
  return { account, address };
}

/** A Stellar account on this phone. A lowercase `G` address is not a match. */
export function stellarAccountForEarningAddress(earningAddress: string) {
  const address = stellarAddressFromEarningAddress(earningAddress);
  if (!address) {
    return null;
  }
  const account =
    Engine.context.AccountsController.getAccountByAddress(address);
  if (
    account?.address !== address ||
    account?.type !== XlmAccountType.Account
  ) {
    return null;
  }
  return { account, address };
}

/**
 * Whether this phone can sign a proof for the earning-address key. EVM
 * software keys, mainnet Bitcoin, Solana, and Stellar accounts on this phone
 * can. Tron, hardware accounts, and keys that live on another device cannot.
 */
export function canSignEarningAddress(earningAddress: string): boolean {
  if (
    bitcoinAccountForEarningAddress(earningAddress) ||
    solanaAccountForEarningAddress(earningAddress) ||
    stellarAccountForEarningAddress(earningAddress)
  ) {
    return true;
  }
  const from = evmAddressFromEarningAddress(earningAddress);
  if (!from || !getKeyringByAddress(from)) {
    return false;
  }
  return !isHardwareAccount(from) && !isSnapAccount(from);
}

/**
 * The claim wire form of a Bitcoin snap signature. The snap returns the
 * BIP-322 witness as base64; the route wants those bytes as `0x` hex.
 */
export function bitcoinProofHex(signature: string): string | null {
  const trimmed = signature.trim();
  if (trimmed.startsWith('0x')) {
    return /^0x[0-9a-fA-F]+$/.test(trimmed) && trimmed.length % 2 === 0
      ? trimmed.toLowerCase()
      : null;
  }
  if (trimmed === '' || !/^[A-Za-z0-9+/]+={0,2}$/.test(trimmed)) {
    return null;
  }
  const bytes = Buffer.from(trimmed, 'base64');
  if (bytes.length === 0) {
    return null;
  }
  return `0x${bytes.toString('hex')}`;
}

function signatureFromKeyringResult(result: Json): string | null {
  if (
    typeof result !== 'object' ||
    result === null ||
    Array.isArray(result) ||
    !('signature' in result)
  ) {
    return null;
  }
  const { signature } = result;
  return typeof signature === 'string' ? bitcoinProofHex(signature) : null;
}

/** An ed25519 signature is 64 bytes. The Solana snap returns it as base58. */
const SOLANA_SIGNATURE_BYTES = 64;

function solanaProofHex(signature: string): string | null {
  try {
    const bytes = Buffer.from(base58.decode(signature));
    if (bytes.length !== SOLANA_SIGNATURE_BYTES) {
      return null;
    }
    return `0x${bytes.toString('hex')}`;
  } catch {
    return null;
  }
}

/**
 * The Stellar snap returns the SEP-53 signature as base64 on `signedMessage`.
 * An error envelope keeps that field empty.
 */
function stellarProofHex(result: Json): string | null {
  if (
    typeof result !== 'object' ||
    result === null ||
    Array.isArray(result) ||
    ('error' in result && result.error) ||
    !('signedMessage' in result)
  ) {
    return null;
  }
  const { signedMessage } = result;
  return typeof signedMessage === 'string'
    ? bitcoinProofHex(signedMessage)
    : null;
}

/**
 * Sends `signMessage` to the snap that holds `accountId`. A missing snap, a
 * refused confirmation, and any other keyring failure become `SIGN_FAILED`.
 * `account` on the request is the snap account id; chain params stay with
 * the caller.
 */
async function submitSnapSignMessage(
  accountId: string,
  scope: string,
  params: Record<string, Json>,
): Promise<Json> {
  try {
    return (await Engine.context.KeyringController.withKeyringV2(
      {
        filter: (keyring) =>
          isSnapKeyring(keyring) && keyring.hasAccount(accountId),
      },
      async ({ keyring }) => {
        if (!isSnapKeyring(keyring)) {
          throw new Error('SIGN_FAILED');
        }
        return keyring.submitRequest({
          id: uuidv4(),
          origin: 'metamask',
          scope,
          account: accountId,
          request: {
            method: 'signMessage',
            params,
          },
        });
      },
    )) as Json;
  } catch (error) {
    if (error instanceof Error && error.message === 'SIGN_FAILED') {
      throw error;
    }
    throw new Error('SIGN_FAILED');
  }
}

/**
 * BIP-322 simple signature over the claim challenge, as `0x` hex.
 *
 * The Bitcoin snap's `signMessage` shows its confirmation and returns the
 * witness as base64. The claim route wants those bytes as hex. `params.account`
 * is the address; the request's `account` is the snap account id.
 */
export async function signBitcoinClaimMessage(
  accountId: string,
  address: string,
  message: string,
): Promise<string> {
  const result = await submitSnapSignMessage(accountId, BtcScope.Mainnet, {
    account: { address },
    message,
  });
  const signature = signatureFromKeyringResult(result);
  if (!signature) {
    throw new Error('SIGN_FAILED');
  }
  return signature;
}

/**
 * ed25519 signature over the raw claim challenge, as `0x` hex.
 *
 * The Solana keyring `signMessage` takes a base64 challenge, decodes it, and
 * signs those UTF-8 bytes. `signRewardsMessage` only signs
 * `rewards,<address>,<timestamp>` and refuses a claim challenge. The snap
 * returns a base58 signature; the claim route wants those bytes as hex.
 * `params.account` is the address; the request's `account` is the snap
 * account id.
 */
export async function signSolanaClaimMessage(
  accountId: string,
  address: string,
  message: string,
): Promise<string> {
  const result = await submitSnapSignMessage(accountId, SolScope.Mainnet, {
    account: { address },
    message: Buffer.from(message, 'utf8').toString('base64'),
  });

  if (
    typeof result !== 'object' ||
    result === null ||
    Array.isArray(result) ||
    !('signature' in result) ||
    typeof result.signature !== 'string'
  ) {
    throw new Error('SIGN_FAILED');
  }
  const signature = solanaProofHex(result.signature);
  if (!signature) {
    throw new Error('SIGN_FAILED');
  }
  return signature;
}

/**
 * SEP-53 signature over the raw claim challenge, as `0x` hex.
 *
 * The Stellar snap hashes `Stellar Signed Message:\n` plus the message itself
 * and returns base64 on `signedMessage`. The challenge is sent as UTF-8, not
 * base64, and `params` is only that message. The claim route wants the
 * signature bytes as hex.
 */
export async function signStellarClaimMessage(
  accountId: string,
  message: string,
): Promise<string> {
  const result = await submitSnapSignMessage(accountId, XlmScope.Pubnet, {
    message,
  });
  const signature = stellarProofHex(result);
  if (!signature) {
    throw new Error('SIGN_FAILED');
  }
  return signature;
}

/**
 * A challenge this phone cannot prove is not a retry. Pressing Claim again
 * cannot succeed. An EVM address on a keyring this phone will not sign stays
 * a retry: the user may switch to a software account.
 */
function unsignedChallengeReason(
  challenges: { earning_address: string }[],
): 'UNSUPPORTED_EARNING_ADDRESS' | 'SIGN_FAILED' {
  const unsupported = challenges.every(
    (challenge) =>
      evmAddressFromEarningAddress(challenge.earning_address) === null,
  );
  return unsupported ? 'UNSUPPORTED_EARNING_ADDRESS' : 'SIGN_FAILED';
}

function toastKeyForReason(
  reason: string,
  retryAfterSeconds?: number,
): ClaimToastKey {
  if (reason === 'ADDRESS_BLOCKED') {
    return 'claimFailureAddressBlockedToast';
  }
  if (reason === 'BELOW_MINIMUM') {
    return 'claimFailureMinimumToast';
  }
  if (reason === 'CLAIM_TOO_LARGE') {
    return 'claimFailureTooLargeToast';
  }
  if (reason === 'NO_ELIGIBLE_BALANCE') {
    return 'claimFailureNoEligibleBalanceToast';
  }
  if (
    reason === 'EARNING_ADDRESS_UNSCREENABLE' ||
    reason === 'UNSUPPORTED_EARNING_ADDRESS' ||
    reason === 'TAX_DETERMINATION_REQUIRED' ||
    reason === 'PAYOUT_ADDRESS_NOT_MONEY_ACCOUNT'
  ) {
    return 'claimFailureUnavailableToast';
  }
  if (reason === 'EARNING_ADDRESS_MISSING') {
    return 'claimFailureContactSupportToast';
  }
  if (reason === 'PAYOUT_ADDRESS_MIGRATED') {
    return 'claimFailurePayoutMigratedToast';
  }
  if (TERMINAL_REASONS.has(reason)) {
    return 'claimFailureToast';
  }
  if (WAIT_REASONS.has(reason)) {
    // `{minutes}` is ceil(Retry-After / 60). No header keeps the later sentence.
    if (retryAfterSeconds !== undefined && retryAfterSeconds > 0) {
      return 'claimFailureWaitMinutesToast';
    }
    return 'claimFailureWaitToast';
  }
  if (RETRY_REASONS.has(reason)) {
    return 'claimFailureRetryToast';
  }
  return 'claimFailureToast';
}

/**
 * One toast for the press. A confirmed voucher wins: a group left for a later
 * refill (`VELOCITY_LIMIT_DEFERRED`) uses the partial sentence, and any other
 * paid claim uses success, including one that also left money in `excluded[]`.
 * Refusal sentences apply only when nothing was paid, and a specific one wins
 * over the generic failure sentence.
 */
export function claimToastKey(outcomes: ClaimRouteOutcome[]): ClaimToastKey {
  const submitted = outcomes.filter((outcome) => outcome.submitted);
  if (submitted.length > 0) {
    const deferred = submitted.some((outcome) =>
      outcome.excludedReasons?.includes('VELOCITY_LIMIT_DEFERRED'),
    );
    return deferred ? 'claimPartialSuccessToast' : 'claimSuccessToast';
  }

  const actionable = outcomes
    .filter((outcome): outcome is ClaimRouteOutcome & { reason: string } =>
      Boolean(outcome.reason),
    )
    .map((outcome) =>
      toastKeyForReason(outcome.reason, outcome.retryAfterSeconds),
    )
    .find((key) => key !== 'claimFailureToast');

  return actionable ?? 'claimFailureToast';
}

/**
 * The sentence for one press. A wait that carried `Retry-After` fills
 * `{minutes}` with `ceil(seconds / 60)`. An older localized payload without
 * that key keeps the later sentence.
 */
export function claimToastText(
  localizedText: Pick<ReferralLocalizedText, ClaimToastKey>,
  outcomes: ClaimRouteOutcome[],
): string {
  const key = claimToastKey(outcomes);
  if (key !== 'claimFailureWaitMinutesToast') {
    // A server older than a key does not send it. The generic sentence stands in.
    return localizedText[key] || localizedText.claimFailureToast;
  }
  const template = localizedText.claimFailureWaitMinutesToast;
  if (!template?.includes('{minutes}')) {
    return localizedText.claimFailureWaitToast;
  }
  const seconds = outcomes.reduce(
    (longest, outcome) => Math.max(longest, outcome.retryAfterSeconds ?? 0),
    0,
  );
  return template.replaceAll('{minutes}', String(Math.ceil(seconds / 60)));
}

/** Segment `claim_type` for a claim route. */
export function claimTypeForRoute(route: ClaimRouteSlug): string {
  switch (route) {
    case 'referral-trade-fee-cashback':
      return 'cashback';
    case 'referral-rev-share':
      return 'rev_share';
    case 'social-follow-trade':
      return 'follow_trade';
    case 'card-cashback':
      return 'card_cashback';
    default: {
      const unhandled: never = route;
      return unhandled;
    }
  }
}

/**
 * Client bucket for a route that did not pay. `not_submittable` is decided
 * before a route runs, so it is not a member of this map.
 */
export function claimFailureReason(reason: string): string {
  if (reason === 'MECHANISM_NOT_CLAIMABLE') {
    return 'not_claimable';
  }
  if (
    reason === 'TAX_DETERMINATION_REQUIRED' ||
    CLAIMS_PAUSED_REASONS.has(reason)
  ) {
    return 'paused';
  }
  if (reason === 'UNSUPPORTED_EARNING_ADDRESS') {
    return 'unsupported';
  }
  if (reason === 'ADDRESS_BLOCKED') {
    return 'address_blocked';
  }
  if (reason === 'BELOW_MINIMUM') {
    return 'below_minimum';
  }
  if (reason === 'CLAIM_TOO_LARGE') {
    return 'too_large';
  }
  if (reason === 'NO_ELIGIBLE_BALANCE') {
    return 'nothing_to_claim';
  }
  if (reason === 'PAYOUT_ADDRESS_MIGRATED') {
    return 'payout_migrated';
  }
  if (WAIT_REASONS.has(reason)) {
    return 'wait';
  }
  if (RETRY_REASONS.has(reason) || reason === 'SERVER_BUSY') {
    return 'retry';
  }
  return 'other';
}

/** True only when a paid claim left a refill for the signing budget. */
export function claimOutcomeIsPartial(outcome: ClaimRouteOutcome): boolean {
  return outcome.excludedReasons?.includes('VELOCITY_LIMIT_DEFERRED') ?? false;
}

export interface RunEarningsClaimDeps {
  moneyAccountAddress: string;
  routes: ClaimRouteSlug[];
  initiateClaim: (
    route: ClaimRouteSlug,
    body: InitiateClaimBody,
  ) => Promise<InitiateClaimResult>;
  /**
   * Whether this handset can sign for the earning-address key. EVM software
   * keys, mainnet Bitcoin, Solana, and Stellar accounts on this phone can.
   * Tron, hardware accounts, and keys that live on another device cannot.
   */
  canSignEarningAddress: (earningAddress: string) => boolean;
  signMessage: (message: string, earningAddress: string) => Promise<string>;
  /**
   * The primary Money Account address right now, read fresh from the store. A
   * route refused with `PAYOUT_ADDRESS_MIGRATED` retries once with it, when it
   * differs from the address the press started with.
   */
  getMoneyAccountAddress: () => string | undefined;
  /** Redeems the voucher from the address it was issued for. */
  submitVoucher: (
    voucher: ClaimVoucherDto,
    moneyAccountAddress: string,
  ) => Promise<void>;
  /**
   * Optional hook invoked when `submitVoucher` throws, before the error is
   * collapsed to a `ClaimRouteOutcome.reason`.
   */
  onSubmitVoucherError?: (info: {
    error: unknown;
    route: ClaimRouteSlug;
    reason: string;
  }) => void;
}

async function claimOneRoute(
  route: ClaimRouteSlug,
  moneyAccountAddress: string,
  deps: RunEarningsClaimDeps,
): Promise<ClaimRouteOutcome> {
  const { initiateClaim, signMessage, submitVoucher } = deps;
  let result = await initiateClaim(route, {
    money_account_address: moneyAccountAddress,
  });

  if (result.kind === 'proof_required') {
    const signable = result.body.challenges.filter((challenge) =>
      deps.canSignEarningAddress(challenge.earning_address),
    );
    // Proofs are all or nothing for one intent. An address this phone cannot
    // sign has to be left off a new request, or the whole claim fails.
    if (signable.length === 0) {
      return {
        route,
        submitted: false,
        opened: false,
        reason: unsignedChallengeReason(result.body.challenges),
      };
    }

    let earningAddresses: string[] | undefined;
    if (signable.length < result.body.challenges.length) {
      earningAddresses = signable.map((challenge) => challenge.earning_address);
      result = await initiateClaim(route, {
        money_account_address: moneyAccountAddress,
        earning_addresses: earningAddresses,
      });
    }

    if (
      result.kind === 'proof_required' &&
      result.body.challenges.some(
        (challenge) => !deps.canSignEarningAddress(challenge.earning_address),
      )
    ) {
      return {
        route,
        submitted: false,
        opened: false,
        reason: unsignedChallengeReason(
          result.body.challenges.filter(
            (challenge) =>
              !deps.canSignEarningAddress(challenge.earning_address),
          ),
        ),
      };
    }

    if (result.kind === 'proof_required') {
      const proofs = [];
      for (const challenge of result.body.challenges) {
        const signature = await signMessage(
          challenge.message,
          challenge.earning_address,
        );
        proofs.push({
          earning_address: challenge.earning_address,
          signature,
        });
      }
      result = await initiateClaim(route, {
        money_account_address: moneyAccountAddress,
        ...(earningAddresses ? { earning_addresses: earningAddresses } : {}),
        claim_intent_id: result.body.claim_intent_id,
        proofs,
      });
      if (result.kind === 'proof_required') {
        return {
          route,
          submitted: false,
          opened: false,
          reason: 'PROOF_INVALID',
        };
      }
    }
  }

  const { body } = result;
  const voucher = body.voucher;
  const ready =
    (body.status === 'OPENED' || body.status === 'LIVE_VOUCHER') &&
    voucher !== null;

  if (!ready || !voucher) {
    return {
      route,
      submitted: false,
      opened: Boolean(body.claim?.id),
      reason:
        body.status === 'AWAITING_RELEASE' ? 'AWAITING_RELEASE' : 'UNKNOWN',
    };
  }

  try {
    await submitVoucher(voucher, moneyAccountAddress);
  } catch (error) {
    const reason = batchFailureReason(error);
    deps.onSubmitVoucherError?.({ error, route, reason });
    return {
      route,
      submitted: false,
      opened: true,
      reason,
    };
  }

  const excludedReasons = body.excluded.map((entry) => entry.reason);
  return {
    route,
    submitted: true,
    opened: true,
    ...(excludedReasons.length > 0 ? { excludedReasons } : {}),
  };
}

export class ClaimVoucherExpiredError extends Error {
  constructor() {
    super('VOUCHER_EXPIRED');
    this.name = 'ClaimVoucherExpiredError';
  }
}

export class ClaimBatchConfirmationError extends Error {
  readonly reason: 'CONFIRMATION_FAILED' | 'CONFIRMATION_TIMEOUT';

  constructor(
    reason: 'CONFIRMATION_FAILED' | 'CONFIRMATION_TIMEOUT',
    message: string,
  ) {
    super(message);
    this.name = 'ClaimBatchConfirmationError';
    this.reason = reason;
  }
}

function batchFailureReason(error: unknown): string {
  if (error instanceof ClaimVoucherExpiredError) {
    return 'VOUCHER_EXPIRED';
  }
  if (error instanceof ClaimBatchConfirmationError) {
    return error.reason;
  }
  return 'BATCH_NOT_SUBMITTED';
}

/**
 * True when a claim batch can be submitted before a voucher is requested.
 * A voucher lasts about a minute, so a missing account, a non-Monad chain, or
 * sponsorship being off must refuse here rather than after the claim opens.
 */
export function isClaimSubmittable({
  moneyAccountAddress,
  chainId,
  isMonadMainnet,
  isSponsored,
}: {
  moneyAccountAddress: string | undefined;
  chainId: string | undefined;
  isMonadMainnet: boolean;
  isSponsored: boolean;
}): boolean {
  return Boolean(
    moneyAccountAddress && chainId && isMonadMainnet && isSponsored,
  );
}

/** Throws once the voucher window has closed. */
export function assertVoucherIsLive(
  voucher: ClaimVoucherDto,
  now: number = Date.now(),
): void {
  if (voucher.valid_before * 1000 <= now) {
    throw new ClaimVoucherExpiredError();
  }
}

/** Voucher time left, plus a short grace for a block landing on the boundary. */
export function confirmationTimeoutMs(
  voucher: ClaimVoucherDto,
  now: number = Date.now(),
): number {
  const remaining = voucher.valid_before * 1000 - now;
  return Math.max(0, remaining) + CONFIRMATION_GRACE_MS;
}

const RECEIVE_WITH_AUTHORIZATION_ABI = [
  'function receiveWithAuthorization(address from, address to, uint256 value, uint256 validAfter, uint256 validBefore, bytes32 nonce, bytes signature)',
];

/** EIP-3009 calldata for the voucher the claim route returned. */
export function buildReceiveWithAuthorizationData(
  voucher: ClaimVoucherDto,
): Hex {
  const iface = new ethers.utils.Interface(RECEIVE_WITH_AUTHORIZATION_ABI);
  return iface.encodeFunctionData('receiveWithAuthorization', [
    voucher.from,
    voucher.to,
    voucher.value,
    voucher.valid_after,
    voucher.valid_before,
    voucher.nonce,
    voucher.signature,
  ]) as Hex;
}

function resolveNetworkClientId(chainId: Hex): string {
  const networkClientId =
    Engine.context.NetworkController.findNetworkClientIdByChainId(chainId);
  if (!networkClientId) {
    throw new Error(`Network client not found for chain ${chainId}`);
  }
  return networkClientId;
}

/**
 * Submits the voucher, then the same mUSD approve and Teller deposit a Money
 * Account deposit uses. Sponsored on Monad mainnet. Resolves only after the
 * batch is confirmed on chain. The claim stays on the screen that started
 * it: the batch is already authorized, so this does not open a confirmation.
 *
 * The deposit call is not typed as `moneyAccountDeposit`: that type asks MM
 * Pay to quote a token the user holds, and this batch is funded by the
 * voucher instead.
 */
export async function submitClaimVoucher({
  voucher,
  vaultConfig,
  moneyAccountAddress,
  onBatchSubmitted,
  now = Date.now,
}: {
  voucher: ClaimVoucherDto;
  vaultConfig: MoneyAccountVaultConfig;
  moneyAccountAddress: string;
  /**
   * The batch id, once the wallet has accepted it. The settled trade banner
   * for this id is replaced by the rewards line.
   */
  onBatchSubmitted?: (batchId: string) => void;
  /** Clock for the voucher window. Tests inject one. */
  now?: () => number;
}): Promise<void> {
  assertVoucherIsLive(voucher, now());

  const chainIdHex = vaultConfig.chainId as Hex;
  const provider = getProviderByChainId(chainIdHex);
  if (!provider) {
    throw new Error(`No provider available for chain ${vaultConfig.chainId}`);
  }

  const musdAddress = getMoneyAccountDepositAssetAddress(chainIdHex);
  const { approveTx, depositTx } = await buildMoneyAccountDepositBatch({
    amount: BigInt(voucher.value),
    chainId: chainIdHex,
    boringVault: vaultConfig.boringVault,
    tellerAddress: vaultConfig.tellerAddress,
    accountantAddress: vaultConfig.accountantAddress,
    lensAddress: vaultConfig.lensAddress,
    provider,
  });

  // The deposit preview is an RPC round trip. A voucher that lapsed during it
  // would revert on chain instead of saying why.
  assertVoucherIsLive(voucher, now());

  const batchId = bytesToHex(new Uint8Array(uuidParse(uuidv4())));

  await awaitClaimBatchConfirmed({
    timeoutMs: confirmationTimeoutMs(voucher, now()),
    submit: async () => {
      // disableHook and disableSequential put a Money Account on the EIP-7702
      // path, where an omitted requireApproval waits for a confirmation nobody
      // accepts. False submits the batch the Claim tap already authorized.
      await addTransactionBatch({
        batchId,
        disableHook: true,
        disableSequential: true,
        disableUpgrade: true,
        from: moneyAccountAddress as Hex,
        requireApproval: false,
        isGasFeeSponsored: isMonadMainnetChainId(chainIdHex),
        isInternal: true,
        networkClientId: resolveNetworkClientId(chainIdHex),
        origin: ORIGIN_METAMASK,
        skipInitialGasEstimate: true,
        transactions: [
          {
            params: {
              to: musdAddress,
              data: buildReceiveWithAuthorizationData(voucher),
              value: '0x0' as Hex,
            },
            type: TransactionType.contractInteraction,
          },
          approveTx,
          { ...depositTx, type: TransactionType.contractInteraction },
        ],
      });
      onBatchSubmitted?.(batchId);
      return batchId;
    },
  });
}

type StashedBatchEvent =
  | { kind: 'confirmed'; meta: TransactionMeta }
  | { kind: 'failed'; error: string; meta: TransactionMeta };

/**
 * Subscribes before the batch is submitted, so a confirmation that lands
 * while `addTransactionBatch` is still resolving is not missed. Resolves on
 * `transactionConfirmed` for this batch and rejects on failure or timeout.
 */
async function awaitClaimBatchConfirmed({
  timeoutMs,
  submit,
}: {
  timeoutMs: number;
  submit: () => Promise<Hex>;
}): Promise<void> {
  const messenger = Engine.controllerMessenger;
  let batchId: Hex | undefined;
  let settled = false;
  const timer: { handle?: ReturnType<typeof setTimeout> } = {};
  const stashed: StashedBatchEvent[] = [];

  let resolveResult: () => void = () => undefined;
  let rejectResult: (error: Error) => void = () => undefined;
  const resultPromise = new Promise<void>((resolve, reject) => {
    resolveResult = resolve;
    rejectResult = reject;
  });

  const matches = (meta: TransactionMeta): boolean =>
    batchId !== undefined &&
    meta.batchId?.toLowerCase() === batchId.toLowerCase();

  const cleanup = () => {
    clearTimeout(timer.handle);
    messenger.unsubscribe(TRANSACTION_CONFIRMED_EVENT, onConfirmed);
    messenger.unsubscribe(TRANSACTION_FAILED_EVENT, onFailed);
  };

  const settleConfirmed = () => {
    settled = true;
    cleanup();
    resolveResult();
  };

  const settleFailed = (error: Error) => {
    settled = true;
    cleanup();
    rejectResult(error);
  };

  function onConfirmed(meta: TransactionMeta): void {
    if (settled) {
      return;
    }
    if (batchId === undefined) {
      stashed.push({ kind: 'confirmed', meta });
      return;
    }
    if (matches(meta)) {
      settleConfirmed();
    }
  }

  function onFailed(payload: {
    error: string;
    transactionMeta: TransactionMeta;
  }): void {
    if (settled) {
      return;
    }
    if (batchId === undefined) {
      stashed.push({
        kind: 'failed',
        error: payload.error,
        meta: payload.transactionMeta,
      });
      return;
    }
    if (matches(payload.transactionMeta)) {
      settleFailed(
        new ClaimBatchConfirmationError('CONFIRMATION_FAILED', payload.error),
      );
    }
  }

  messenger.subscribe(TRANSACTION_CONFIRMED_EVENT, onConfirmed);
  messenger.subscribe(TRANSACTION_FAILED_EVENT, onFailed);

  timer.handle = setTimeout(() => {
    if (settled) {
      return;
    }
    settleFailed(
      new ClaimBatchConfirmationError(
        'CONFIRMATION_TIMEOUT',
        'CONFIRMATION_TIMEOUT',
      ),
    );
  }, timeoutMs);

  try {
    batchId = await submit();
  } catch (error) {
    if (!settled) {
      settled = true;
      cleanup();
    }
    throw error;
  }

  for (const event of stashed) {
    if (settled) {
      break;
    }
    if (!matches(event.meta)) {
      continue;
    }
    if (event.kind === 'confirmed') {
      settleConfirmed();
    } else {
      settleFailed(
        new ClaimBatchConfirmationError('CONFIRMATION_FAILED', event.error),
      );
    }
  }

  return resultPromise;
}

/** One attempt at a route from one address. A throw becomes its refusal. */
async function attemptClaimRoute(
  route: ClaimRouteSlug,
  moneyAccountAddress: string,
  deps: RunEarningsClaimDeps,
): Promise<ClaimRouteOutcome> {
  try {
    return await claimOneRoute(route, moneyAccountAddress, deps);
  } catch (error) {
    const reason =
      error instanceof RewardsMoneyClaimRefusalError
        ? error.reason
        : error instanceof Error && error.message === 'SIGN_FAILED'
          ? 'SIGN_FAILED'
          : 'UNKNOWN';
    return {
      route,
      submitted: false,
      opened: false,
      reason,
      retryAfterSeconds:
        error instanceof RewardsMoneyClaimRefusalError
          ? error.retryAfterSeconds
          : undefined,
    };
  }
}

/**
 * Money Account addresses are compared without case: the store and the claim
 * route can return the same EVM address in different casing.
 */
function isSameMoneyAccountAddress(left: string, right: string): boolean {
  return left.toLowerCase() === right.toLowerCase();
}

export async function runEarningsClaim(
  deps: RunEarningsClaimDeps,
): Promise<ClaimRouteOutcome[]> {
  const outcomes: ClaimRouteOutcome[] = [];

  for (const route of deps.routes) {
    let outcome = await attemptClaimRoute(
      route,
      deps.moneyAccountAddress,
      deps,
    );
    // The payee moved to a new Money Account since this press started. Retry
    // this route once with the account the store now names. A second refusal,
    // or the same address again, stays as it is.
    if (outcome.reason === 'PAYOUT_ADDRESS_MIGRATED') {
      const current = deps.getMoneyAccountAddress();
      if (
        current &&
        !isSameMoneyAccountAddress(current, deps.moneyAccountAddress)
      ) {
        outcome = await attemptClaimRoute(route, current, deps);
      }
    }
    outcomes.push(outcome);
  }

  return outcomes;
}

export interface PendingClaimRow {
  kind: 'pending-claim';
  id: string;
  net_amount: string;
}

export type EarningsHistoryListItem = LedgerEntryDto | PendingClaimRow;

export function isPendingClaimRow(
  item: EarningsHistoryListItem,
): item is PendingClaimRow {
  return 'kind' in item && item.kind === 'pending-claim';
}

function isInFlightVoucher(claim: ClaimDto): boolean {
  return (
    claim.payout_method === 'VOUCHER' &&
    (claim.status === 'PENDING_SIGNATURE' || claim.status === 'AUTHORIZED')
  );
}

/**
 * In-flight voucher claims are not on the ledger. Prepend them, and drop one
 * once the ledger returns that claim as settled.
 */
export function mergeInFlightClaims(
  ledger: LedgerEntryDto[] | null,
  claims: ClaimDto[],
): EarningsHistoryListItem[] | null {
  if (!ledger) {
    return null;
  }

  const settledClaimIds = new Set(
    ledger.filter((entry) => entry.type === 'claim').map((entry) => entry.id),
  );
  const pending: PendingClaimRow[] = claims
    .filter(
      (claim) => isInFlightVoucher(claim) && !settledClaimIds.has(claim.id),
    )
    .map((claim) => ({
      kind: 'pending-claim',
      id: claim.id,
      net_amount: claim.net_amount,
    }));

  return [...pending, ...ledger];
}
