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
 * Namespaces that decide whether a row is supported. A row must have an address
 * in each of them, and every such address must be verified. Addresses on other
 * namespaces are not checked and are left as they are.
 */
const REQUIRED_NAMESPACES: readonly string[] = ['eip155', 'solana'];

const isSupportedRow = <Row extends VerifiableRow>(
  row: Row,
  isVerified: (id: CaipAccountId) => boolean,
): boolean => {
  const required = row.linkedAddresses.filter((id) =>
    REQUIRED_NAMESPACES.includes(splitCaipAccountId(id)?.namespace ?? ''),
  );
  const namespacesPresent = new Set(
    required.map((id) => splitCaipAccountId(id)?.namespace),
  );
  return (
    REQUIRED_NAMESPACES.every((namespace) =>
      namespacesPresent.has(namespace),
    ) && required.every(isVerified)
  );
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

/** What is known about Auth's verified accounts for the signed-in profile. */
export type VerifiedAccountsSource =
  /** Still waiting on the profile id or on Auth. */
  | { status: 'loading' }
  /** Signed out or Auth failed; nothing to verify against. */
  | { status: 'unavailable' }
  | { status: 'ready'; accounts: readonly ProfileAccount[] };

/**
 * Reads the request state in the order it can fail: profile id first, then
 * sign-in, then the request itself. A list already read stays in use even if
 * a later refetch fails, so Auth's answer is never dropped for "offer every
 * account". A pending request with a profile id (fetching, or waiting for
 * unlock) counts as loading.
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
  if (!profileId) {
    return { status: 'unavailable' };
  }
  if (accounts) {
    return { status: 'ready', accounts };
  }
  return isError ? { status: 'unavailable' } : { status: 'loading' };
};

export interface VerifiedRows<Row> {
  /** Rows to offer. Empty while loading so nothing is auto-selected. */
  accounts: readonly Row[];
  /** Rows Auth has not verified, to list as unsupported. */
  unsupportedAccounts: readonly Row[];
  isLoading: boolean;
}

export interface DeriveVerifiedRowsOptions<Row> {
  /** Rows to keep even when unverified, such as the current link. */
  keep?: (row: Row) => boolean;
  /**
   * Return every row while loading instead of none, for a consumer that shows
   * them disabled. Leave it off for one that auto-selects, which would
   * otherwise pick a row that is filtered out afterwards.
   */
  showWhileLoading?: boolean;
}

/**
 * Splits `rows` into the verified ones to offer and the unsupported rest.
 * While loading it offers no rows (see `showWhileLoading`) and lists none as
 * unsupported. When Auth cannot be reached it offers every row, as before the
 * filter existed.
 */
export const deriveVerifiedRows = <Row extends VerifiableRow>(
  rows: readonly Row[],
  source: VerifiedAccountsSource,
  { keep, showWhileLoading = false }: DeriveVerifiedRowsOptions<Row> = {},
): VerifiedRows<Row> => {
  switch (source.status) {
    case 'loading':
      return {
        accounts: showWhileLoading ? rows : [],
        unsupportedAccounts: [],
        isLoading: true,
      };
    case 'unavailable':
      return { accounts: rows, unsupportedAccounts: [], isLoading: false };
    case 'ready': {
      const { verified, unverified } = partitionVerifiedRows(
        rows,
        buildVerifiedAddressMatcher(source.accounts),
        keep,
      );
      return {
        accounts: verified,
        unsupportedAccounts: unverified,
        isLoading: false,
      };
    }
    default:
      return source satisfies never;
  }
};
