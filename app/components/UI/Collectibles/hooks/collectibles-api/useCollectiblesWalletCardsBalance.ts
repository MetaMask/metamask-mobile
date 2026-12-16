import { useCollectiblesQueryOptions } from './useCollectiblesQueryOptions';
import type { UseQueryResult } from '@tanstack/react-query';
import { useQuery } from '@metamask/react-data-query';

import { collectiblesQueryPolicies } from '../../services/data-services/collectiblesQueryPolicies';
import { COLLECTIBLES_API_SCOPE } from '../../services/clients/collectiblesApiScope';

import type {
  CollectiblesApiResult,
  CollectiblesQueryOptions,
} from './collectiblesApiQuery.types';

/** Raw API balance, with the last complete collection total available offline. */
export function useCollectiblesWalletCardsBalance(
  address: string,
  { enabled = true, subscribed }: CollectiblesQueryOptions = {},
): UseQueryResult<CollectiblesApiResult<'getWalletCardsBalance'>> {
  const queryOptions = useCollectiblesQueryOptions(enabled);
  return useQuery<CollectiblesApiResult<'getWalletCardsBalance'>>({
    queryKey: collectiblesQueryPolicies.getWalletCardsBalance(
      COLLECTIBLES_API_SCOPE,
      address,
    ).queryKey,
    ...queryOptions,
    subscribed,
    networkMode: 'always',
  });
}
