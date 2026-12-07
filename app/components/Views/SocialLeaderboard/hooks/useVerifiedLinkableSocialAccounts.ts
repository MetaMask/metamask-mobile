import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import { selectIsUnlocked } from '../../../../selectors/keyringController';
import { useLogSocialQueryError } from '../../../../util/social/socialServiceTelemetry';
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

export interface UseVerifiedLinkableSocialAccountsOptions {
  /**
   * EVM address of the account the profile is already linked to. Its row is
   * kept even when unverified, so the current link stays visible.
   */
  keepAddress?: string;
  /**
   * Return every row while the list loads instead of none, for a screen that
   * shows them disabled. Leave it off for one that auto-selects a row.
   */
  showWhileLoading?: boolean;
}

/**
 * {@link useLinkableSocialAccounts} (the wallet-section rows) narrowed to
 * accounts Auth has verified for the profile, which is what
 * `POST /v1/profiles` requires of every linked address.
 *
 * Call it once per screen and hand the result to the list. The list only
 * renders the rows it is given, so the screen's own selection logic and the
 * list always see the same verified rows.
 */
export const useVerifiedLinkableSocialAccounts = ({
  keepAddress,
  showWhileLoading = false,
}: UseVerifiedLinkableSocialAccountsOptions = {}): UseVerifiedLinkableSocialAccountsResult => {
  const rows = useLinkableSocialAccounts();
  const isUnlocked = useSelector(selectIsUnlocked);
  const { profileId, isLoading: isProfileIdLoading } = useSocialProfileId();

  const { data, error, isError } = useQuery({
    queryKey: verifiedAccountsQueryKey(profileId),
    queryFn: fetchVerifiedAccounts,
    enabled: isUnlocked && Boolean(profileId),
    staleTime: VERIFIED_ACCOUNTS_STALE_TIME_MS,
    retry: 1,
    // Offline, the default mode pauses the request: it never fails, so the
    // screen would wait forever instead of falling back to every account.
    // Let it run so the failure reaches the fallback.
    networkMode: 'always',
  });

  // Every row stays selectable when the list cannot be read, so report it.
  useLogSocialQueryError(error, {
    surface: 'profile_onboarding',
    operation: 'fetch_profile_accounts',
    extraMessage: 'Verified accounts fetch failed, showing all accounts',
    source: 'useVerifiedLinkableSocialAccounts',
    endpoint: 'profile_accounts',
  });

  return useMemo(() => {
    const normalizedKeepAddress = keepAddress?.toLowerCase();
    return deriveVerifiedRows(
      rows,
      toVerifiedAccountsSource({
        isProfileIdLoading,
        profileId,
        isError,
        accounts: data,
      }),
      {
        keep: normalizedKeepAddress
          ? (row) => row.address.toLowerCase() === normalizedKeepAddress
          : undefined,
        showWhileLoading,
      },
    );
  }, [
    data,
    isError,
    isProfileIdLoading,
    keepAddress,
    profileId,
    rows,
    showWhileLoading,
  ]);
};
