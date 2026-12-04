import {
  COLLECTIBLES_API_SCOPE,
  type CollectiblesApiScope,
} from '../clients/collectiblesApiScope';

/** Viewer identity is part of every optional query, including public Social lists. */
export const collectiblesQueryScope = (
  account?: { address: string },
  apiScope: CollectiblesApiScope = COLLECTIBLES_API_SCOPE,
) => `${apiScope}:${account?.address ?? 'public'}`;
