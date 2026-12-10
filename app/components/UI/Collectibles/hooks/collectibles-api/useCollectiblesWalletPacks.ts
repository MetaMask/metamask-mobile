import { useCollectiblesQueryOptions } from './useCollectiblesQueryOptions';
import type {
  UseInfiniteQueryResult,
  InfiniteData,
} from '@tanstack/react-query';
import { useInfiniteQuery } from '@metamask/react-data-query';
import { useNetworkTier } from '../../../../../hooks/useNetworkTier';

import { collectiblesQueryKeys } from '../../services/data-services/collectiblesQueryKeys';
import { collectiblesQueryScope } from '../../services/data-services/collectiblesQueryScope';

import type {
  CollectiblesApiRequest,
  CollectiblesApiResult,
  CollectiblesQueryOptions,
} from './collectiblesApiQuery.types';

/** Cursor navigation for wallet history; all endpoint filters belong to the caller. */
export function useCollectiblesWalletPacks(
  request: CollectiblesApiRequest<'getWalletPacks'>,
  { enabled = true }: CollectiblesQueryOptions = {},
): UseInfiniteQueryResult<
  InfiniteData<CollectiblesApiResult<'getWalletPacks'>>
> {
  const online = useNetworkTier() !== 'NONE';
  const queryOptions = useCollectiblesQueryOptions(enabled && online);
  return useInfiniteQuery<CollectiblesApiResult<'getWalletPacks'>>({
    queryKey: collectiblesQueryKeys.api(
      'getWalletPacks',
      collectiblesQueryScope(),
      request,
    ),
    initialPageParam: request.cursor ?? null,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    ...queryOptions,
  });
}
