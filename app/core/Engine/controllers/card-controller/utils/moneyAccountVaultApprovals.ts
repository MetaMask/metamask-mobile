import { TransactionStatus } from '@metamask/transaction-controller';
import type { CaipChainId } from '@metamask/utils';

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

export type AdmittedMoneyAccountLinkPlan =
  | { kind: 'single' }
  | { kind: 'defer' }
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

export interface ObservedApprovalTransaction {
  id: string;
  status: string;
  hash?: string;
  to?: string;
  from?: string;
  data?: string;
}

export type ApprovalObservation =
  | { kind: 'none' }
  | { kind: 'pending'; id: string }
  | { kind: 'confirmed'; id: string; hash: string }
  | { kind: 'failed' }
  | { kind: 'unknown'; status: string };

const sameAddress = (left: string | undefined, right: string): boolean =>
  left?.toLowerCase() === right.toLowerCase();

const isAddress = (value: string | undefined): value is string =>
  typeof value === 'string' && /^0x[a-fA-F0-9]{40}$/.test(value);

/**
 * Chooses whether an admitted new link can approve both vaults.
 * Cached positions are required. A loading fallback is not evidence of where
 * the funds are, and funds in both vaults defer the link instead of guessing.
 * An empty account uses the standard vault, which is the only source today.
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
    return { kind: 'single' };
  }
  const { inBase, inPremium } = getVaultPresence({
    positions,
    baseVaultAddress,
    premiumVaultAddress,
  });
  if (inBase && inPremium) {
    return { kind: 'defer' };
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
    const requested = requestedByToken[target.tokenAddress.toLowerCase()];
    if (requested === undefined) {
      throw new Error(`Missing requested allowance for ${target.tokenAddress}`);
    }
    if (current === 0n) {
      submit.push(target);
      continue;
    }
    // A positive allowance is a spending limit the user already set.
    satisfied.push(target);
    if (current < requested) {
      continue;
    }
  }
  return { submit, satisfied };
};

const spenderInCalldata = (
  data: string | undefined,
  spender: string,
): boolean =>
  Boolean(data?.toLowerCase().includes(spender.slice(2).toLowerCase()));

/**
 * The newest matching approve wins. A confirmed transaction without a hash
 * stays unknown so the caller does not treat it as finished.
 */
export const observeApprovalTransaction = (
  transactions: ObservedApprovalTransaction[],
  target: { tokenAddress: string; spender: string; from: string },
): ApprovalObservation => {
  const matches = transactions.filter(
    (transaction) =>
      sameAddress(transaction.to, target.tokenAddress) &&
      sameAddress(transaction.from, target.from) &&
      spenderInCalldata(transaction.data, target.spender),
  );
  const latest = matches[matches.length - 1];
  if (!latest) {
    return { kind: 'none' };
  }
  if (latest.status === TransactionStatus.confirmed) {
    return latest.hash
      ? { kind: 'confirmed', id: latest.id, hash: latest.hash }
      : { kind: 'unknown', status: latest.status };
  }
  if (PENDING_STATUSES.has(latest.status)) {
    return { kind: 'pending', id: latest.id };
  }
  if (FAILED_STATUSES.has(latest.status)) {
    return { kind: 'failed' };
  }
  return { kind: 'unknown', status: latest.status };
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
