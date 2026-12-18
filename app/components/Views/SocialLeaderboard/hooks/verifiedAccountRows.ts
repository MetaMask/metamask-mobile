import type { ProfileAccount } from '@metamask/profile-metrics-controller';
import {
  buildVerifiedAddressMatcher,
  partitionVerifiedRows,
  type VerifiableRow,
} from '#app/core/Social';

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
