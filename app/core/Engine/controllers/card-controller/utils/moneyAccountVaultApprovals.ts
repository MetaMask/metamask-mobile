import { TransactionStatus } from '@metamask/transaction-controller';
import type { CaipChainId } from '@metamask/utils';
import { ethers } from 'ethers';

import {
  getVaultPresence,
  type MoneyVaultPositionLike,
} from '../../../../../components/UI/Money/utils/moneyVaultState';

export const MoneyAccountVault = {
  Standard: 'standard',
  Premium: 'premium',
} as const;

export type MoneyAccountVault =
  (typeof MoneyAccountVault)[keyof typeof MoneyAccountVault];

export interface MoneyAccountApprovalTarget {
  vault: MoneyAccountVault;
  tokenAddress: string;
  spender: string;
  decimals: number;
  caipChainId: CaipChainId;
}

export interface ConfirmedMoneyAccountApproval {
  vault: MoneyAccountVault;
  tokenAddress: string;
  txHash: string;
}

export interface MoneyAccountAllowanceReading {
  tokenAddress: string;
  spender: string;
  /** Raw allowance in minimal units. */
  allowance: string;
}

export type AdmittedMoneyAccountLinkDeferReason =
  | 'positions_unavailable'
  | 'both_funded';

export type AdmittedMoneyAccountLinkPlan =
  | { kind: 'single' }
  | { kind: 'defer'; reason: AdmittedMoneyAccountLinkDeferReason }
  | {
      kind: 'both';
      fundedVault: MoneyAccountVault;
    };

const PENDING_STATUSES = new Set<string>([
  TransactionStatus.unapproved,
  TransactionStatus.approved,
  TransactionStatus.signed,
  TransactionStatus.submitted,
]);

const FAILED_STATUSES = new Set<string>([
  TransactionStatus.failed,
  TransactionStatus.dropped,
  TransactionStatus.rejected,
  'cancelled',
]);

export interface ObservedApprovalCall {
  to?: string;
  data?: string;
}

export interface ObservedApprovalTransaction {
  id: string;
  status: string;
  hash?: string;
  chainId?: string;
  to?: string;
  from?: string;
  data?: string;
  /** Calls inside a sponsored EIP-7702 batch. The parent owns their status. */
  nestedTransactions?: ObservedApprovalCall[];
}

export type ApprovalObservation =
  | { kind: 'none' }
  | { kind: 'pending'; id: string; amount: string }
  | { kind: 'confirmed'; id: string; hash: string; amount: string }
  | { kind: 'failed' }
  | { kind: 'unknown'; status: string };

const sameAddress = (left: string | undefined, right: string): boolean =>
  left?.toLowerCase() === right.toLowerCase();

const isAddress = (value: string | undefined): value is string =>
  typeof value === 'string' && /^0x[a-fA-F0-9]{40}$/.test(value);

export type MoneyAccountPositionRead =
  | { kind: 'ready'; positions: MoneyVaultPositionLike[] }
  | { kind: 'unavailable' };

/**
 * Uses a confirmed positions payload. A missing or stale cache is fetched for
 * the current account; a failed or empty response is not evidence of an empty
 * account.
 */
export const readMoneyAccountPositions = async ({
  cached,
  stale = false,
  fetchPositions,
}: {
  cached: MoneyVaultPositionLike[] | undefined;
  stale?: boolean;
  fetchPositions: () => Promise<MoneyVaultPositionLike[] | undefined>;
}): Promise<MoneyAccountPositionRead> => {
  if (cached !== undefined && !stale) {
    return { kind: 'ready', positions: cached };
  }
  try {
    const positions = await fetchPositions();
    return positions === undefined
      ? { kind: 'unavailable' }
      : { kind: 'ready', positions };
  } catch {
    return { kind: 'unavailable' };
  }
};

/**
 * Chooses whether an admitted new link can approve both vaults.
 * Positions must already be confirmed. Missing positions and funds in both
 * vaults defer the link instead of guessing. An empty account uses the
 * standard vault, which is the only source today.
 */
export const planAdmittedMoneyAccountLink = ({
  positions,
  baseVaultAddress,
  premiumVaultAddress,
}: {
  positions: MoneyVaultPositionLike[] | undefined;
  baseVaultAddress?: string;
  premiumVaultAddress?: string;
}): AdmittedMoneyAccountLinkPlan => {
  if (positions === undefined) {
    return { kind: 'defer', reason: 'positions_unavailable' };
  }
  const { inBase, inPremium } = getVaultPresence({
    positions,
    baseVaultAddress,
    premiumVaultAddress,
  });
  if (inBase && inPremium) {
    return { kind: 'defer', reason: 'both_funded' };
  }
  if (inPremium) {
    return { kind: 'both', fundedVault: MoneyAccountVault.Premium };
  }
  return { kind: 'both', fundedVault: MoneyAccountVault.Standard };
};

const NEW_LINK_WORK = 'new-link';

/**
 * Dual approval runs only after a fresh new-link admission. A missing or
 * failing admission stays on the single-token link.
 */
export const resolveAdmittedDualLink = async ({
  resolveCardOrangeWork,
  positions,
  baseVaultAddress,
  premiumVaultAddress,
}: {
  resolveCardOrangeWork?: (request: { work: string }) => Promise<boolean>;
  positions: MoneyVaultPositionLike[] | undefined;
  baseVaultAddress?: string;
  premiumVaultAddress?: string;
}): Promise<AdmittedMoneyAccountLinkPlan> => {
  if (typeof resolveCardOrangeWork !== 'function') {
    return { kind: 'single' };
  }
  try {
    const admitted = await resolveCardOrangeWork({ work: NEW_LINK_WORK });
    if (!admitted) {
      return { kind: 'single' };
    }
  } catch {
    return { kind: 'single' };
  }
  return planAdmittedMoneyAccountLink({
    positions,
    baseVaultAddress,
    premiumVaultAddress,
  });
};

export const validateMoneyAccountApprovalTargets = (
  targets: MoneyAccountApprovalTarget[],
): string | null => {
  if (targets.length !== 2) {
    return 'A dual Money Account link needs both vault targets';
  }
  const [first, second] = targets;
  if (!first || !second) {
    return 'A dual Money Account link needs both vault targets';
  }
  if (first.vault === second.vault) {
    return 'Money Account vault targets must be the two different vaults';
  }
  if (
    !isAddress(first.tokenAddress) ||
    !isAddress(second.tokenAddress) ||
    !isAddress(first.spender) ||
    !isAddress(second.spender)
  ) {
    return 'Money Account approval targets need token and spender addresses';
  }
  if (sameAddress(first.tokenAddress, second.tokenAddress)) {
    return 'Money Account vault tokens must be different';
  }
  if (first.caipChainId !== second.caipChainId) {
    return 'Money Account vault approvals must use the same chain';
  }
  if (
    !Number.isInteger(first.decimals) ||
    !Number.isInteger(second.decimals) ||
    first.decimals < 0 ||
    second.decimals < 0
  ) {
    return 'Money Account approval targets need token decimals';
  }
  return null;
};

export const partitionMoneyAccountApprovals = ({
  targets,
  allowances,
  requestedByToken,
}: {
  targets: MoneyAccountApprovalTarget[];
  allowances: MoneyAccountAllowanceReading[];
  requestedByToken: Record<string, bigint>;
}): {
  submit: MoneyAccountApprovalTarget[];
  satisfied: MoneyAccountApprovalTarget[];
} => {
  const submit: MoneyAccountApprovalTarget[] = [];
  const satisfied: MoneyAccountApprovalTarget[] = [];
  for (const target of targets) {
    const reading = allowances.find(
      (allowance) =>
        sameAddress(allowance.tokenAddress, target.tokenAddress) &&
        sameAddress(allowance.spender, target.spender),
    );
    if (!reading || !/^\d+$/.test(reading.allowance)) {
      throw new Error(
        `Missing allowance for ${target.tokenAddress}. The approval was not sent.`,
      );
    }
    const current = BigInt(reading.allowance);
    const requested = Object.entries(requestedByToken).find(([tokenAddress]) =>
      sameAddress(tokenAddress, target.tokenAddress),
    )?.[1];
    if (requested === undefined) {
      throw new Error(`Missing requested allowance for ${target.tokenAddress}`);
    }
    if (current === 0n) {
      submit.push(target);
      continue;
    }
    // A positive allowance is a spending limit the user already set.
    satisfied.push(target);
  }
  return { submit, satisfied };
};

/**
 * Both vaults are ready only when each owner, token and spender reading is a
 * positive allowance. A missing or unreadable allowance is not ready.
 */
export const bothVaultAllowancesAreReady = ({
  targets,
  allowances,
}: {
  targets: MoneyAccountApprovalTarget[];
  allowances: MoneyAccountAllowanceReading[];
}): boolean => {
  if (validateMoneyAccountApprovalTargets(targets)) {
    return false;
  }
  const requestedByToken: Record<string, bigint> = {};
  for (const target of targets) {
    requestedByToken[target.tokenAddress.toLowerCase()] = 1n;
  }
  try {
    return (
      partitionMoneyAccountApprovals({
        targets,
        allowances,
        requestedByToken,
      }).submit.length === 0
    );
  } catch {
    return false;
  }
};

const APPROVE_INTERFACE = new ethers.utils.Interface([
  'function approve(address spender, uint256 value)',
]);
const APPROVE_SELECTOR = '0x095ea7b3';

const decodeApprove = (
  data: string | undefined,
): { spender: string; amount: string } | null => {
  if (!data?.toLowerCase().startsWith(APPROVE_SELECTOR)) {
    return null;
  }
  try {
    const decoded = APPROVE_INTERFACE.decodeFunctionData('approve', data);
    const spender = decoded.spender;
    const value = decoded.value;
    if (typeof spender !== 'string' || value === undefined) {
      return null;
    }
    return { spender, amount: BigInt(value.toString()).toString() };
  } catch {
    return null;
  }
};

const sameChain = (
  left: string | undefined,
  right: string | undefined,
): boolean => {
  if (!left || !right) {
    return false;
  }
  try {
    return BigInt(left) === BigInt(right);
  } catch {
    return left.toLowerCase() === right.toLowerCase();
  }
};

const matchingApproval = (
  transaction: ObservedApprovalTransaction,
  target: {
    tokenAddress: string;
    spender: string;
    amount?: string;
  },
): { spender: string; amount: string } | null => {
  const calls = [
    { to: transaction.to, data: transaction.data },
    ...(transaction.nestedTransactions ?? []),
  ];
  for (const call of calls) {
    const decoded = decodeApprove(call.data);
    if (
      decoded &&
      sameAddress(call.to, target.tokenAddress) &&
      sameAddress(decoded.spender, target.spender) &&
      (target.amount === undefined || decoded.amount === target.amount)
    ) {
      return decoded;
    }
  }
  return null;
};

/**
 * The newest exact approve wins. A direct approve or a call nested in a
 * sponsored batch must decode as approve(spender, amount) for this owner,
 * token and chain. The parent transaction supplies the id, status and hash.
 * A confirmed transaction without a hash stays unknown.
 */
export const observeApprovalTransaction = (
  transactions: ObservedApprovalTransaction[],
  target: {
    tokenAddress: string;
    spender: string;
    from: string;
    chainId: string;
    amount?: string;
  },
): ApprovalObservation => {
  const matches = transactions.flatMap((transaction) => {
    const decoded = matchingApproval(transaction, target);
    if (
      !decoded ||
      !sameAddress(transaction.from, target.from) ||
      !sameChain(transaction.chainId, target.chainId)
    ) {
      return [];
    }
    return [{ transaction, decoded }];
  });
  const latest = matches[matches.length - 1];
  const decoded = latest?.decoded ?? null;
  if (!latest || !decoded) {
    return { kind: 'none' };
  }
  if (latest.transaction.status === TransactionStatus.confirmed) {
    return latest.transaction.hash
      ? {
          kind: 'confirmed',
          id: latest.transaction.id,
          hash: latest.transaction.hash,
          amount: decoded.amount,
        }
      : { kind: 'unknown', status: latest.transaction.status };
  }
  if (PENDING_STATUSES.has(latest.transaction.status)) {
    return {
      kind: 'pending',
      id: latest.transaction.id,
      amount: decoded.amount,
    };
  }
  if (FAILED_STATUSES.has(latest.transaction.status)) {
    return { kind: 'failed' };
  }
  return { kind: 'unknown', status: latest.transaction.status };
};

export interface VaultFundingChannelLike {
  source: string;
  fundingChannelId: string;
  tokenAddress: string;
  caipChainId: string;
}

const chainMatches = (caipChainId: string, chainId: string): boolean => {
  const reference = caipChainId.split(':')[1];
  if (!reference) {
    return false;
  }
  try {
    return BigInt(reference) === BigInt(chainId);
  } catch {
    return false;
  }
};

/**
 * One money-account channel per vault. Zero or several matches leave that
 * vault unset so the caller keeps the single-token link.
 */
export const matchMoneyAccountVaultChannels = <
  Channel extends VaultFundingChannelLike,
>(
  channels: Channel[],
  vaults: {
    standard?: { chainId: string; boringVault: string } | null;
    premium?: { chainId: string; boringVault: string } | null;
  },
): { standard: Channel | null; premium: Channel | null } => {
  const match = (
    vault: { chainId: string; boringVault: string } | null | undefined,
  ): Channel | null => {
    if (!vault?.boringVault || !vault.chainId) {
      return null;
    }
    const found = channels.filter(
      (channel) =>
        channel.source === 'moneyAccount' &&
        sameAddress(channel.tokenAddress, vault.boringVault) &&
        chainMatches(channel.caipChainId, vault.chainId),
    );
    return found.length === 1 ? (found[0] ?? null) : null;
  };
  return {
    standard: match(vaults.standard),
    premium: match(vaults.premium),
  };
};
