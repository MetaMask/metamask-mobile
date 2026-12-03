import type {
  UseInfiniteQueryResult,
  InfiniteData,
} from '@tanstack/react-query';
import { useInfiniteQuery } from '@metamask/react-data-query';
import { usePackPartnerAccount } from '../../providers/pack-partner/hooks/usePackPartnerAccount';
import { useNetworkTier } from '../../../../../hooks/useNetworkTier';
import { collectiblesQueryKeys } from '../../services/data-services/collectiblesQueryKeys';
import { collectiblesQueryScope } from '../../services/data-services/collectiblesQueryScope';

import type { CollectiblesQueryOptions } from '../collectibles-api/collectiblesApiQuery.types';

import type {
  CollectiblesSocialApiRequest,
  CollectiblesSocialApiResult,
} from './collectiblesSocialApiQuery.types';

/** All `getComments` options are caller-owned; the authenticated viewer only namespaces the cache. */
export function useCollectiblesSocialComments(
  request: CollectiblesSocialApiRequest<'getComments'>,
  { enabled = true }: CollectiblesQueryOptions = {},
): UseInfiniteQueryResult<
  InfiniteData<CollectiblesSocialApiResult<'getComments'>>
> {
  const online = useNetworkTier() !== 'NONE';
  const viewer = usePackPartnerAccount();
  return useInfiniteQuery<CollectiblesSocialApiResult<'getComments'>>({
    queryKey: collectiblesQueryKeys.social(
      'getComments',
      collectiblesQueryScope(viewer),
      request,
    ),
    enabled: enabled && online,
    initialPageParam: request.cursor ?? null,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });
}
