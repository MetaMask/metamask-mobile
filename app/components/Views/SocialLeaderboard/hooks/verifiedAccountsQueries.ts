import type { ProfileAccount } from '@metamask/profile-metrics-controller';
import Engine from '../../../../core/Engine';

/** Auth's verified accounts change rarely; reuse them for a short while. */
export const VERIFIED_ACCOUNTS_STALE_TIME_MS = 30_000;

/**
 * Query key for the verified accounts of one profile. The root is the
 * messenger action that serves it, as for the other service-backed queries,
 * so `invalidateQueries({ queryKey: ['ProfileMetricsService:fetchVerifiedAccounts'] })`
 * refreshes every profile's list.
 */
export const verifiedAccountsQueryKey = (
  profileId: string | undefined,
): readonly [
  'ProfileMetricsService:fetchVerifiedAccounts',
  string | undefined,
] => ['ProfileMetricsService:fetchVerifiedAccounts', profileId] as const;

/**
 * Reads the profile's verified accounts
 * (`GET /api/v2/profile/accounts?verified_only=true`) through
 * `ProfileMetricsService`. Throws on HTTP or shape errors; messages never
 * carry addresses.
 */
export const fetchVerifiedAccounts = async (): Promise<ProfileAccount[]> =>
  Engine.controllerMessenger.call(
    'ProfileMetricsService:fetchVerifiedAccounts',
  );
