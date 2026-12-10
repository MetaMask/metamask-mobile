import { useCollectiblesQueryOptions } from './useCollectiblesQueryOptions';
import type { UseQueryResult } from '@tanstack/react-query';
import { useQuery } from '@metamask/react-data-query';
import { useNetworkTier } from '../../../../../hooks/useNetworkTier';

import { collectiblesQueryPolicies } from '../../services/data-services/collectiblesQueryPolicies';
import { COLLECTIBLES_API_SCOPE } from '../../services/clients/collectiblesApiScope';

import type {
  CollectiblesApiResult,
  CollectiblesQueryOptions,
} from './collectiblesApiQuery.types';

/** Public card detail, independent of the selected account or owned collection. */
export function useCollectiblesCard(
  cardId: string,
  includeOffer = false,
  { enabled = true }: CollectiblesQueryOptions = {},
): UseQueryResult<CollectiblesApiResult<'getCard'>> {
  const online = useNetworkTier() !== 'NONE';
  const queryOptions = useCollectiblesQueryOptions(enabled && online);
  return useQuery<CollectiblesApiResult<'getCard'>>({
    queryKey: collectiblesQueryPolicies.getCard(
      COLLECTIBLES_API_SCOPE,
      cardId,
      includeOffer,
    ).queryKey,
    ...queryOptions,
  });
}
