import {
  COLLECTIBLES_API_SCOPE,
  type CollectiblesApiScope,
} from '../clients/collectiblesApiScope';

/**
 * Cache namespace for an API instance, optionally partitioned by a viewer.
 * Current Collectibles reads use `public`: JWT authorizes access but does not
 * personalize their payloads. Requested wallets/accounts are in the query key's
 * request parameters. `public` does not mean unauthenticated HTTP access.
 * A future viewer-dependent response must supply its viewer identity here.
 */
export const collectiblesQueryScope = (
  account?: { address: string },
  apiScope: CollectiblesApiScope = COLLECTIBLES_API_SCOPE,
): string => `${apiScope}:${account?.address ?? 'public'}`;
