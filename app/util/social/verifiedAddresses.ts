import type { ProfileAccount } from '@metamask/profile-metrics-controller';
import type { CaipAccountId } from '@metamask/utils';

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

const isEvmAccountId = (id: CaipAccountId): boolean =>
  splitCaipAccountId(id)?.namespace === 'eip155';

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
 * Keeps rows whose EVM id is verified and drops unverified ids from the rest,
 * preserving their order. Rows are returned unchanged when nothing needed
 * removing, so referential equality is preserved.
 */
export const filterVerifiedRows = <Row extends VerifiableRow>(
  rows: readonly Row[],
  isVerified: (id: CaipAccountId) => boolean,
): Row[] =>
  rows.flatMap((row) => {
    const evmId = row.linkedAddresses.find(isEvmAccountId);
    if (!evmId || !isVerified(evmId)) {
      return [];
    }
    const verifiedIds = row.linkedAddresses.filter((id) => isVerified(id));
    return [
      verifiedIds.length === row.linkedAddresses.length
        ? row
        : { ...row, linkedAddresses: verifiedIds },
    ];
  });

/** What is known about Auth's verified accounts for the signed-in profile. */
export type VerifiedAccountsSource =
  /** Still waiting on the profile id or on Auth. */
  | { status: 'loading' }
  /** Signed out or Auth failed; nothing to verify against. */
  | { status: 'unavailable' }
  | { status: 'ready'; accounts: readonly ProfileAccount[] };

/**
 * Reads the request state in the order it can fail: profile id first, then
 * sign-in, then the request itself. A pending request with a profile id
 * (fetching, or waiting for unlock) counts as loading.
 */
export const toVerifiedAccountsSource = ({
  isProfileIdLoading,
  profileId,
  isError,
  accounts,
}: {
  isProfileIdLoading: boolean;
  profileId: string | undefined;
  isError: boolean;
  accounts: readonly ProfileAccount[] | undefined;
}): VerifiedAccountsSource => {
  if (isProfileIdLoading) {
    return { status: 'loading' };
  }
  if (!profileId || isError) {
    return { status: 'unavailable' };
  }
  return accounts ? { status: 'ready', accounts } : { status: 'loading' };
};

export interface VerifiedRows<Row> {
  /** Rows to show. Empty while loading so nothing is auto-selected. */
  accounts: readonly Row[];
  isLoading: boolean;
}

/**
 * Narrows `rows` to the verified ones. While loading it returns no rows, so a
 * consumer that auto-selects the first row never picks one that is filtered
 * out afterwards. When Auth cannot be reached it returns every row, as before
 * the filter existed.
 */
export const deriveVerifiedRows = <Row extends VerifiableRow>(
  rows: readonly Row[],
  source: VerifiedAccountsSource,
): VerifiedRows<Row> => {
  switch (source.status) {
    case 'loading':
      return { accounts: [], isLoading: true };
    case 'unavailable':
      return { accounts: rows, isLoading: false };
    case 'ready':
      return {
        accounts: filterVerifiedRows(
          rows,
          buildVerifiedAddressMatcher(source.accounts),
        ),
        isLoading: false,
      };
    default:
      return source satisfies never;
  }
};
