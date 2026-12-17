import type { ProfileAccount } from '@metamask/profile-metrics-controller';
import {
  isCaipAccountId,
  parseCaipAccountId,
  type CaipAccountId,
} from '@metamask/utils';

/** Linkable row shape the filter needs; `LinkableSocialAccount` satisfies it. */
export interface VerifiableRow {
  linkedAddresses: CaipAccountId[];
}

const BECH32_BTC = /^(bc1|tb1|bcrt1)/i;

/**
 * Comparison key for an address. EVM and bech32 BTC are case-insensitive;
 * everything else (e.g. Solana) is case-sensitive. Mirrors the Profile API's
 * `normalizeProofOfOwnershipAddress`, which lives server-side.
 */
const normalizeAddress = (namespace: string, address: string): string =>
  namespace === 'eip155' || (namespace === 'bip122' && BECH32_BTC.test(address))
    ? address.toLowerCase()
    : address;

/**
 * Builds a predicate telling whether a CAIP-10 id is verified for the profile.
 *
 * Only `verified === true` records count. Scope matching follows Auth:
 * exact `namespace:reference`, `eip155:0` matching any EVM chain, and a bare
 * `namespace` scope matching every chain in it. Built once as a Map so each
 * lookup is O(scopes), not O(accounts).
 */
export const buildVerifiedAddressMatcher = (
  accounts: readonly ProfileAccount[],
): ((id: CaipAccountId) => boolean) => {
  // `${namespace}\0${normalizedAddress}` -> stored scopes of verified records
  const scopesByAddress = new Map<string, Set<string>>();
  for (const record of accounts) {
    if (!record.verified) {
      continue;
    }
    for (const scope of record.scopes) {
      const namespace = scope.split(':')[0];
      const key = `${namespace}\0${normalizeAddress(namespace, record.account)}`;
      const scopes = scopesByAddress.get(key) ?? new Set<string>();
      scopes.add(scope);
      scopesByAddress.set(key, scopes);
    }
  }

  return (id) => {
    if (!isCaipAccountId(id)) {
      return false;
    }
    const {
      chain: { namespace },
      chainId,
      address,
    } = parseCaipAccountId(id);
    const scopes = scopesByAddress.get(
      `${namespace}\0${normalizeAddress(namespace, address)}`,
    );
    if (!scopes) {
      return false;
    }
    return (
      scopes.has(chainId) ||
      scopes.has(namespace) ||
      (namespace === 'eip155' && scopes.has('eip155:0'))
    );
  };
};

/**
 * Namespaces that decide whether a row is supported. A row must have an address
 * in each of them, and every such address must be verified. Addresses on other
 * namespaces are not checked and are left as they are.
 */
const REQUIRED_NAMESPACES: readonly string[] = ['eip155', 'solana'];

const isSupportedRow = <Row extends VerifiableRow>(
  row: Row,
  isVerified: (id: CaipAccountId) => boolean,
): boolean => {
  const namespacesPresent = new Set<string>();
  for (const id of row.linkedAddresses) {
    if (!isCaipAccountId(id)) {
      continue;
    }
    const { namespace } = parseCaipAccountId(id).chain;
    if (REQUIRED_NAMESPACES.includes(namespace)) {
      if (!isVerified(id)) {
        return false;
      }
      namespacesPresent.add(namespace);
    }
  }
  return namespacesPresent.size === REQUIRED_NAMESPACES.length;
};

/**
 * Splits rows into those the Profile API accepts and those it does not,
 * preserving their order.
 *
 * A row is verified when it has both an EVM and a Solana address and both are
 * verified. Other addresses are ignored and the row is returned as it is. A row for which `keep` returns true is verified regardless, so the
 * current link stays selectable.
 */
export const partitionVerifiedRows = <Row extends VerifiableRow>(
  rows: readonly Row[],
  isVerified: (id: CaipAccountId) => boolean,
  keep?: (row: Row) => boolean,
): { verified: Row[]; unverified: Row[] } => {
  const verified: Row[] = [];
  const unverified: Row[] = [];
  for (const row of rows) {
    if (keep?.(row) || isSupportedRow(row, isVerified)) {
      verified.push(row);
    } else {
      unverified.push(row);
    }
  }
  return { verified, unverified };
};
