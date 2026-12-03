import type { ProfileAccount } from '@metamask/profile-sync-controller/sdk';
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import Engine from '../../../../core/Engine';
import { useLogSocialQueryError } from '../../../../util/social/socialServiceTelemetry';
import type { LinkableSocialAccount } from './useLinkableSocialAccounts';
export const PROFILE_ACCOUNTS_QUERY_KEY = [
  'social',
  'profileAccounts',
] as const;

export interface VerifiedSocialAccounts {
  /** Rows the Profile API accepts as a linked account. */
  verifiedAccounts: LinkableSocialAccount[];
  /** Rows without proof of ownership on the authentication API. */
  unverifiedAccounts: LinkableSocialAccount[];
}

export interface UseVerifiedSocialAccountsResult
  extends VerifiedSocialAccounts {
  /** The verification list has not been read yet, or the read is disabled. */
  isPending: boolean;
}

const PENDING: UseVerifiedSocialAccountsResult = {
  verifiedAccounts: [],
  unverifiedAccounts: [],
  isPending: true,
};

/**
 * Splits rows by whether the profile has proven ownership of the row's
 * address. A row the authentication API does not list is unverified.
 *
 * `null` means the list could not be read. Every row stays linkable then, and
 * profile creation remains the final check.
 */
export const partitionByVerification = (
  accounts: LinkableSocialAccount[],
  profileAccounts: ProfileAccount[] | null,
): VerifiedSocialAccounts => {
  if (!profileAccounts) {
    return { verifiedAccounts: accounts, unverifiedAccounts: [] };
  }
  const verifiedAddresses = new Set(
    profileAccounts
      .filter((profileAccount) => profileAccount.verified)
      .map((profileAccount) => profileAccount.account.toLowerCase()),
  );
  const verifiedAccounts: LinkableSocialAccount[] = [];
  const unverifiedAccounts: LinkableSocialAccount[] = [];
  accounts.forEach((account) => {
    if (verifiedAddresses.has(account.address.toLowerCase())) {
      verifiedAccounts.push(account);
    } else {
      unverifiedAccounts.push(account);
    }
  });
  return { verifiedAccounts, unverifiedAccounts };
};

/**
 * Splits linkable rows by proof of ownership, read from the authentication
 * API's profile accounts. Both lists are empty while `isPending`, so nothing
 * is preselected before verification is known.
 */
export const useVerifiedSocialAccounts = (
  accounts: LinkableSocialAccount[],
  { enabled = true }: { enabled?: boolean } = {},
): UseVerifiedSocialAccountsResult => {
  const { data, error, isError } = useQuery({
    queryKey: PROFILE_ACCOUNTS_QUERY_KEY,
    queryFn: async () =>
      Engine.context.AuthenticationController.getProfileAccounts(),
    enabled,
    staleTime: 0,
    refetchOnMount: 'always',
    retry: false,
  });

  useLogSocialQueryError(error, {
    surface: 'profile_onboarding',
    operation: 'fetch_profile_accounts',
    extraMessage: 'Profile accounts fetch failed',
    source: 'useVerifiedSocialAccounts',
    endpoint: 'profile_accounts',
  });

  return useMemo(() => {
    if (isError) {
      return { ...partitionByVerification(accounts, null), isPending: false };
    }
    if (!data) {
      return PENDING;
    }
    return { ...partitionByVerification(accounts, data), isPending: false };
  }, [accounts, data, isError]);
};
