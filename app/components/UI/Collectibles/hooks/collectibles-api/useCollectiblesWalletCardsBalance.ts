import { useCollectiblesQueryOptions } from './useCollectiblesQueryOptions';
import type { UseQueryResult } from '@tanstack/react-query';
import { useQuery } from '@metamask/react-data-query';

import { collectiblesQueryKeys } from '../../services/data-services/collectiblesQueryKeys';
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
  const queryOptions = useCollectiblesQueryOptions(enabled);
  return useQuery<CollectiblesApiResult<'getWalletCardsBalance'>>({
    queryKey: collectiblesQueryKeys.api(
      'getWalletCardsBalance',
      COLLECTIBLES_API_SCOPE,
      { address },
    ),
    ...queryOptions,
    networkMode: 'always',
  });
}
