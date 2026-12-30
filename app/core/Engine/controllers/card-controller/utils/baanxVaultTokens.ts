import { ethers } from 'ethers';
import type { CaipChainId } from '@metamask/utils';

import type { DelegationSettingsResponse } from '../../../../../components/UI/Card/types';
import { MONEY_ACCOUNT_DELEGATION_NETWORK } from '../../../../../components/UI/Card/util/vedaToken';

export const BaanxVaultCurrency = {
  Veda: 'veda',
  Pvmusd: 'pvmusd',
} as const;

export type BaanxVaultCurrency =
  (typeof BaanxVaultCurrency)[keyof typeof BaanxVaultCurrency];

export interface BaanxVaultToken {
  currency: BaanxVaultCurrency;
  vault: 'standard' | 'premium';
  address: string;
  decimals: number;
  caipChainId: CaipChainId;
  spender: string;
}

export type BaanxVaultTokenResult =
  | { ok: true; standard: BaanxVaultToken; premium: BaanxVaultToken }
  | { ok: false; reason: string };

/** Vault config the dual approval must match before either token is approved. */
export interface ExpectedBaanxVaultTokens {
  standard?: string;
  premium?: string;
  /** Configured standard-vault chain. A different delegation chain is rejected. */
  chainId?: string;
  /** Configured premium-vault chain, when it is stored separately. */
  premiumChainId?: string;
}

const ADDRESS = /^0x[a-fA-F0-9]{40}$/;

const parseChainId = (chainId: string): CaipChainId | null => {
  const numeric = chainId.startsWith('0x')
    ? Number.parseInt(chainId, 16)
    : Number.parseInt(chainId, 10);
  if (!Number.isInteger(numeric) || numeric <= 0) {
    return null;
  }
  return `eip155:${numeric}`;
};

const isDecimals = (value: number): boolean =>
  Number.isInteger(value) && value >= 0;

const chainReference = (value: string): bigint | null => {
  const body = value.startsWith('eip155:')
    ? value.slice('eip155:'.length)
    : value;
  try {
    const numeric = BigInt(body);
    return numeric > 0n ? numeric : null;
  } catch {
    return null;
  }
};

/**
 * An omitted chain is not a mismatch. A present chain that does not parse,
 * or that is not the delegation chain, is.
 */
const delegationChainMatches = (
  actual: CaipChainId,
  expected: string | undefined,
): boolean => {
  if (!expected) {
    return true;
  }
  const wanted = chainReference(expected);
  const got = chainReference(actual);
  return wanted !== null && got !== null && wanted === got;
};

const hasVaultAddress = (value: string | undefined): value is string =>
  Boolean(value && ADDRESS.test(value));

/**
 * Reads veda and pvmusd from the same Monad delegation row.
 * A veda-only payload is not enough for a dual approval.
 */
export const resolveBaanxVaultTokens = (
  settings: DelegationSettingsResponse | null | undefined,
  expected?: ExpectedBaanxVaultTokens,
): BaanxVaultTokenResult => {
  const row = settings?.networks?.find(
    (network) =>
      network.network?.toLowerCase() === MONEY_ACCOUNT_DELEGATION_NETWORK,
  );
  if (!row?.delegationContract || !ADDRESS.test(row.delegationContract)) {
    return { ok: false, reason: 'Monad delegation contract is missing' };
  }
  const caipChainId = parseChainId(row.chainId);
  if (!caipChainId) {
    return { ok: false, reason: 'Monad delegation chain is missing' };
  }
  const veda = row.tokens?.veda;
  const pvmusd = row.tokens?.pvmusd;
  if (
    !veda?.address ||
    !pvmusd?.address ||
    !ADDRESS.test(veda.address) ||
    !ADDRESS.test(pvmusd.address)
  ) {
    return { ok: false, reason: 'Monad delegation is missing a vault token' };
  }
  if (veda.address.toLowerCase() === pvmusd.address.toLowerCase()) {
    return { ok: false, reason: 'Monad vault tokens must be different' };
  }
  if (!isDecimals(veda.decimals) || !isDecimals(pvmusd.decimals)) {
    return { ok: false, reason: 'Monad vault token decimals are missing' };
  }
  if (
    expected &&
    (!hasVaultAddress(expected.standard) || !hasVaultAddress(expected.premium))
  ) {
    return { ok: false, reason: 'Vault token address is missing' };
  }
  if (
    expected &&
    (!delegationChainMatches(caipChainId, expected.chainId) ||
      !delegationChainMatches(caipChainId, expected.premiumChainId))
  ) {
    return {
      ok: false,
      reason: 'Monad delegation chain does not match the vault config',
    };
  }
  const matches = (actual: string, configured: string | undefined): boolean =>
    configured === undefined ||
    actual.toLowerCase() === configured.toLowerCase();
  if (!matches(veda.address, expected?.standard)) {
    return { ok: false, reason: 'Veda token does not match the vault config' };
  }
  if (!matches(pvmusd.address, expected?.premium)) {
    return {
      ok: false,
      reason: 'pvmUSD token does not match the vault config',
    };
  }
  const spender = row.delegationContract;
  return {
    ok: true,
    standard: {
      currency: BaanxVaultCurrency.Veda,
      vault: 'standard',
      address: veda.address,
      decimals: veda.decimals,
      caipChainId,
      spender,
    },
    premium: {
      currency: BaanxVaultCurrency.Pvmusd,
      vault: 'premium',
      address: pvmusd.address,
      decimals: pvmusd.decimals,
      caipChainId,
      spender,
    },
  };
};

const APPROVAL_IFACE = new ethers.utils.Interface([
  'event Approval(address indexed owner, address indexed spender, uint256 value)',
]);

const isSuccessStatus = (status: unknown): boolean =>
  status === 1 || status === '0x1' || status === '0x01';

/**
 * True when a successful receipt logs an Approval for every submitted token.
 * A token is not reported against a hash that did not approve it.
 */
export const receiptConfirmsApprovals = (
  receipt: unknown,
  params: {
    owner: string;
    approvals: { tokenAddress: string; spender: string; amount: string }[];
  },
): boolean => {
  if (!receipt || typeof receipt !== 'object') {
    return false;
  }
  const record = receipt as { status?: unknown; logs?: unknown };
  if (!isSuccessStatus(record.status) || !Array.isArray(record.logs)) {
    return false;
  }
  const matched = new Set<string>();
  for (const log of record.logs) {
    if (!log || typeof log !== 'object') {
      continue;
    }
    const entry = log as {
      address?: unknown;
      topics?: unknown;
      data?: unknown;
    };
    if (typeof entry.address !== 'string' || !Array.isArray(entry.topics)) {
      continue;
    }
    const logAddress = entry.address.toLowerCase();
    let parsed: ethers.utils.LogDescription;
    try {
      parsed = APPROVAL_IFACE.parseLog({
        topics: entry.topics as string[],
        data: typeof entry.data === 'string' ? entry.data : '0x',
      });
    } catch {
      continue;
    }
    if (parsed.name !== 'Approval') {
      continue;
    }
    const owner = String(parsed.args.owner);
    const spender = String(parsed.args.spender);
    const value = parsed.args.value.toString();
    const hit = params.approvals.find(
      (approval) =>
        logAddress === approval.tokenAddress.toLowerCase() &&
        owner.toLowerCase() === params.owner.toLowerCase() &&
        spender.toLowerCase() === approval.spender.toLowerCase() &&
        value === approval.amount,
    );
    if (hit) {
      matched.add(hit.tokenAddress.toLowerCase());
    }
  }
  return params.approvals.every((approval) =>
    matched.has(approval.tokenAddress.toLowerCase()),
  );
};

export interface VaultPriorityWallet {
  id: number;
  currency: string;
  priority: number;
}

/**
 * Puts the funded vault in the first slot occupied by either vault token.
 * Every other asset keeps its priority.
 */
export const reorderFundedVaultPriority = (
  wallets: VaultPriorityWallet[],
  fundedCurrency: BaanxVaultCurrency,
): { id: number; priority: number }[] | null => {
  const vaults = wallets.filter((wallet) => {
    const currency = wallet.currency.toLowerCase();
    return (
      currency === BaanxVaultCurrency.Veda ||
      currency === BaanxVaultCurrency.Pvmusd
    );
  });
  if (vaults.length !== 2 || vaults.some((wallet) => wallet.id <= 0)) {
    return null;
  }
  const funded = vaults.find(
    (wallet) => wallet.currency.toLowerCase() === fundedCurrency,
  );
  const other = vaults.find((wallet) => wallet !== funded);
  if (!funded || !other) {
    return null;
  }
  const [first, second] = [funded.priority, other.priority].sort(
    (left, right) => left - right,
  );
  if (first === undefined || second === undefined) {
    return null;
  }
  if (funded.priority === first && other.priority === second) {
    return null;
  }
  return wallets
    .filter((wallet) => wallet.id > 0)
    .map((wallet) => {
      if (wallet === funded) {
        return { id: wallet.id, priority: first };
      }
      if (wallet === other) {
        return { id: wallet.id, priority: second };
      }
      return { id: wallet.id, priority: wallet.priority };
    });
};

/**
 * Order for a card whose owner just joined Orange: premium, standard, then
 * every other asset in its current order. Null until both vault tokens of the
 * Money Account are listed.
 */
export const premiumFirstPriority = (
  wallets: (VaultPriorityWallet & { address: string })[],
  moneyAccountAddress: string,
): { id: number; priority: number }[] | null => {
  const vaultOrder: string[] = [
    BaanxVaultCurrency.Pvmusd,
    BaanxVaultCurrency.Veda,
  ];
  const rankOf = (wallet: { address: string; currency: string }): number => {
    const isOwned =
      wallet.address.toLowerCase() === moneyAccountAddress.toLowerCase();
    const rank = isOwned
      ? vaultOrder.indexOf(wallet.currency.toLowerCase())
      : -1;
    return rank === -1 ? vaultOrder.length : rank;
  };
  const listed = wallets.filter((wallet) => wallet.id > 0);
  const vaults = listed.filter((wallet) => rankOf(wallet) < vaultOrder.length);
  if (vaults.length !== vaultOrder.length) {
    return null;
  }
  return [...listed]
    .sort(
      (left, right) =>
        rankOf(left) - rankOf(right) || left.priority - right.priority,
    )
    .map((wallet, index) => ({ id: wallet.id, priority: index + 1 }));
};
