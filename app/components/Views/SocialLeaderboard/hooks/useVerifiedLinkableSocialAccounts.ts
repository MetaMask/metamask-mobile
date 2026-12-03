import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo } from 'react';
import { useSelector } from 'react-redux';
import { selectIsUnlocked } from '../../../../selectors/keyringController';
import Logger from '../../../../util/Logger';
import { useSocialProfileId } from '../../../../util/social/useSocialProfileId';
import {
  deriveVerifiedRows,
  toVerifiedAccountsSource,
  type VerifiedRows,
} from '../../../../util/social/verifiedAddresses';
import {
  fetchVerifiedAccounts,
  VERIFIED_ACCOUNTS_STALE_TIME_MS,
  verifiedAccountsQueryKey,
} from './verifiedAccountsQueries';
import {
  useLinkableSocialAccounts,
  type LinkableSocialAccount,
} from './useLinkableSocialAccounts';

export type UseVerifiedLinkableSocialAccountsResult =
  VerifiedRows<LinkableSocialAccount>;

/**
 * {@link useLinkableSocialAccounts} (the wallet-section rows) narrowed to
 * accounts Auth has verified for the profile, which is what
 * `POST /v1/profiles` requires of every linked address.
 *
 * Call it once per screen and hand the result to the list. The list only
 * renders the rows it is given, so the screen's own selection logic and the
 * list always see the same verified rows.
 */
export const useVerifiedLinkableSocialAccounts =
  (): UseVerifiedLinkableSocialAccountsResult => {
    const rows = useLinkableSocialAccounts();
    const isUnlocked = useSelector(selectIsUnlocked);
    const { profileId, isLoading: isProfileIdLoading } = useSocialProfileId();

    const { data, isError } = useQuery({
      queryKey: verifiedAccountsQueryKey(profileId),
      queryFn: fetchVerifiedAccounts,
      enabled: isUnlocked && Boolean(profileId),
      staleTime: VERIFIED_ACCOUNTS_STALE_TIME_MS,
      retry: 1,
    });

    useEffect(() => {
      if (isError) {
        Logger.log('Verified accounts unavailable, showing all accounts');
      }
    }, [isError]);

    const result = useMemo(
      () =>
        deriveVerifiedRows(
          rows,
          toVerifiedAccountsSource({
            isProfileIdLoading,
            profileId,
            isError,
            accounts: data,
          }),
        ),
      [data, isError, isProfileIdLoading, profileId, rows],
    );

    return result;
  };
