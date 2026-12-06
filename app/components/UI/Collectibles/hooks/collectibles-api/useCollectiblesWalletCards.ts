import { useCollectiblesQueryOptions } from './useCollectiblesQueryOptions';
import type { UseQueryResult } from '@tanstack/react-query';
import { useQuery } from '@metamask/react-data-query';
import { useNetworkTier } from '../../../../../hooks/useNetworkTier';
import type { CollectiblesListFilters } from '../../services/clients/CollectiblesApi.types';

import { COLLECTIBLES_API_SCOPE } from '../../services/clients/collectiblesApiScope';
import { collectiblesQueryPolicies } from '../../services/data-services/collectiblesQueryPolicies';

import type {
  CollectiblesApiResult,
  CollectiblesQueryOptions,
} from './collectiblesApiQuery.types';

/** Full API response. Only unfiltered holdings use the complete offline snapshot. */
export function useCollectiblesWalletCards(
  address: string,
  filters: CollectiblesListFilters = {},
  { enabled = true }: CollectiblesQueryOptions = {},
): UseQueryResult<CollectiblesApiResult<'getWalletCards'>> {
  const online = useNetworkTier() !== 'NONE';
  const filtered = Boolean(filters.text) || Boolean(filters.category);
  const queryOptions = useCollectiblesQueryOptions(
    enabled && (!filtered || online),
  );
  return useQuery<CollectiblesApiResult<'getWalletCards'>>({
    queryKey: filtered
      ? [
          'CollectiblesApiDataService:getWalletCards',
          COLLECTIBLES_API_SCOPE,
          address,
          { ...filters },
        ]
      : collectiblesQueryPolicies.getWalletCards(
          COLLECTIBLES_API_SCOPE,
          address,
        ).queryKey,
    ...queryOptions,
    networkMode: 'always',
  });
}
