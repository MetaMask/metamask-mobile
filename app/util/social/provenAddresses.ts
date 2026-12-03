import type { ProfileAccount } from '@metamask/profile-metrics-controller';
import type { CaipAccountId } from '@metamask/utils';

/** Linkable row shape the filter needs; `LinkableSocialAccount` satisfies it. */
export interface ProvableRow {
  linkedAddresses: CaipAccountId[];
}

const BECH32_BTC = /^(bc1|tb1|bcrt1)/i;

/**
 * Comparison key for an address. EVM and bech32 BTC are case-insensitive;
 * everything else (e.g. Solana) is case-sensitive. Mirrors the Profile API's
 * `normalizeProofOfOwnershipAddress`.
 */
const normalizeAddress = (namespace: string, address: string): string =>
  namespace === 'eip155' || (namespace === 'bip122' && BECH32_BTC.test(address))
    ? address.toLowerCase()
    : address;

/** Splits `namespace:reference:address`; null when it is not CAIP-10 shaped. */
const splitCaipAccountId = (
  id: string,
): { namespace: string; reference: string; address: string } | null => {
  const parts = id.split(':');
  if (parts.length !== 3 || parts.some((part) => !part)) {
    return null;
  }
  const [namespace, reference, address] = parts;
  return { namespace, reference, address };
};

/**
 * Builds a predicate telling whether a CAIP-10 id is proven by the profile.
 *
 * Only `verified === true` records count. Scope matching follows Auth:
 * exact `namespace:reference`, `eip155:0` matching any EVM chain, and a bare
 * `namespace` scope matching every chain in it. Built once as a Map so each
 * lookup is O(scopes), not O(accounts).
 */
export const buildProvenAddressMatcher = (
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
    const parts = splitCaipAccountId(id);
    if (!parts) {
      return false;
    }
    const { namespace, reference, address } = parts;
    const scopes = scopesByAddress.get(
      `${namespace}\0${normalizeAddress(namespace, address)}`,
    );
    if (!scopes) {
      return false;
    }
    return (
      scopes.has(`${namespace}:${reference}`) ||
      scopes.has(namespace) ||
      (namespace === 'eip155' && scopes.has('eip155:0'))
    );
  };
};

/**
 * Keeps rows whose EVM id (first in `linkedAddresses`) is proven and drops
 * unproven non-EVM ids from the rest. Rows are returned unchanged when
 * nothing needed removing, so referential equality is preserved.
 */
export const filterProvenRows = <Row extends ProvableRow>(
  rows: readonly Row[],
  isProven: (id: CaipAccountId) => boolean,
): Row[] =>
  rows.flatMap((row) => {
    const [evmId, ...others] = row.linkedAddresses;
    if (!evmId || !isProven(evmId)) {
      return [];
    }
    const provenOthers = others.filter(isProven);
    return [
      provenOthers.length === others.length
        ? row
        : { ...row, linkedAddresses: [evmId, ...provenOthers] },
    ];
  });
