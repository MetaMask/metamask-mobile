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

/** All `getProfileCollectibles` options are caller-owned; the authenticated viewer only namespaces the cache. */
export function useCollectiblesSocialProfileCollectibles(
  request: CollectiblesSocialApiRequest<'getProfileCollectibles'>,
  { enabled = true }: CollectiblesQueryOptions = {},
): UseInfiniteQueryResult<
  InfiniteData<CollectiblesSocialApiResult<'getProfileCollectibles'>>
> {
  const online = useNetworkTier() !== 'NONE';
  const viewer = usePackPartnerAccount();
  return useInfiniteQuery<
    CollectiblesSocialApiResult<'getProfileCollectibles'>
  >({
    queryKey: collectiblesQueryKeys.social(
      'getProfileCollectibles',
      collectiblesQueryScope(viewer),
      request,
    ),
    enabled: enabled && online,
    initialPageParam: request.cursor ?? null,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });
}
