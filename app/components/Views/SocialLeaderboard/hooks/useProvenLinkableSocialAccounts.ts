import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import Engine from '../../../../core/Engine';
import { selectIsUnlocked } from '../../../../selectors/keyringController';
import { useSocialProfileId } from '../../../../util/social/useSocialProfileId';
import {
  buildProvenAddressMatcher,
  filterProvenRows,
} from '../../../../util/social/provenAddresses';
import Logger from '../../../../util/Logger';
import {
  useLinkableSocialAccounts,
  type LinkableSocialAccount,
} from './useLinkableSocialAccounts';

export type ProvenAccountsStatus =
  /** Waiting on Auth; `accounts` is empty so nothing is auto-selected. */
  | 'loading'
  /** Rows filtered by Auth's verified flag. */
  | 'filtered'
  /** Signed out or Auth unreachable; rows are unfiltered (previous behaviour). */
  | 'fallback'
  /** There were rows, but Auth has verified none of them. */
  | 'none-proven';

export interface UseProvenLinkableSocialAccountsResult {
  accounts: LinkableSocialAccount[];
  status: ProvenAccountsStatus;
  /** Rows before filtering, for analytics counts. */
  totalRows: number;
}

const STALE_TIME_MS = 30_000;

/**
 * {@link useLinkableSocialAccounts} (the wallet-section rows) narrowed to
 * accounts Auth has verified for the profile
 * (`GET /api/v2/profile/accounts?verified_only=true`), which is what
 * `POST /v1/profiles` requires of every linked address.
 *
 * Call it once per screen and hand the result to the list. The list only
 * renders the rows it is given, so the screen's own selection logic and the
 * list always see the same verified rows.
 *
 * Returns no rows while loading so consumers that auto-select the first row
 * never pick one that is filtered out afterwards.
 */
export const useProvenLinkableSocialAccounts =
  (): UseProvenLinkableSocialAccountsResult => {
    const rows = useLinkableSocialAccounts();
    const isUnlocked = useSelector(selectIsUnlocked);
    const { profileId, isLoading: isProfileIdLoading } = useSocialProfileId();

    const query = useQuery({
      queryKey: ['social', 'profileAccounts', profileId],
      queryFn: async () => {
        try {
          const accounts = await Engine.controllerMessenger.call(
            'ProfileMetricsService:getAccounts',
          );
          // Temporary diagnostic: the validated API response.
          // eslint-disable-next-line no-console
          console.log(
            'GET /api/v2/profile/accounts response',
            JSON.stringify(accounts, null, 2),
          );
          return accounts;
        } catch (error) {
          // Temporary diagnostic: error messages never carry addresses or bodies.
          // eslint-disable-next-line no-console
          console.log(
            'GET /api/v2/profile/accounts failed',
            error instanceof Error ? error.message : String(error),
          );
          throw error;
        }
      },
      enabled: isUnlocked && Boolean(profileId),
      staleTime: STALE_TIME_MS,
      retry: 1,
    });

    return useMemo(() => {
      const totalRows = rows.length;
      // Temporary diagnostic: shows why the verified-accounts request did or did
      // not run. Never log the profile id or addresses.
      // eslint-disable-next-line no-console
      console.log('proven accounts filter', {
        isUnlocked,
        hasProfileId: Boolean(profileId),
        isProfileIdLoading,
        queryStatus: query.status,
        fetchStatus: query.fetchStatus,
        error: query.error?.message,
        totalRows,
      });
      if (isProfileIdLoading || query.isPending) {
        // Signed out / locked leaves the query disabled and pending; there is
        // nothing to verify against, so keep today's behaviour.
        if (!isProfileIdLoading && !query.isFetching && !profileId) {
          return { accounts: [...rows], status: 'fallback', totalRows };
        }
        return { accounts: [], status: 'loading', totalRows };
      }
      if (query.isError || !query.data) {
        Logger.log('Proven accounts filter unavailable, showing all accounts');
        return { accounts: [...rows], status: 'fallback', totalRows };
      }
      const accounts = filterProvenRows(
        rows,
        buildProvenAddressMatcher(query.data),
      );
      // eslint-disable-next-line no-console
      console.log('filterProvenRows', accounts);
      return {
        accounts,
        status:
          totalRows > 0 && accounts.length === 0 ? 'none-proven' : 'filtered',
        totalRows,
      };
    }, [
      isProfileIdLoading,
      isUnlocked,
      profileId,
      query.data,
      query.error,
      query.fetchStatus,
      query.isError,
      query.isFetching,
      query.isPending,
      query.status,
      rows,
    ]);
  };
