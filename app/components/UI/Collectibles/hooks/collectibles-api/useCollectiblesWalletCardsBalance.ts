import type { UseQueryResult } from '@tanstack/react-query';
import { useQuery } from '@metamask/react-data-query';

import { COLLECTIBLES_API_SCOPE } from '../../services/clients/collectiblesApiScope';

import type {
  CollectiblesApiResult,
  CollectiblesQueryOptions,
} from './collectiblesApiQuery.types';

/** Raw API balance, with the last complete collection total available offline. */
export function useCollectiblesWalletCardsBalance(
  address: string,
  { enabled = true }: CollectiblesQueryOptions = {},
): UseQueryResult<CollectiblesApiResult<'getWalletCardsBalance'>> {
  return useQuery<CollectiblesApiResult<'getWalletCardsBalance'>>({
    queryKey: [
      'CollectiblesApiDataService:getWalletCardsBalance',
      COLLECTIBLES_API_SCOPE,
      address,
    ],
    enabled,
    networkMode: 'always',
    refetchOnReconnect: 'always',
  });
}
