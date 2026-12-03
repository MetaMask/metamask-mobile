import type { UseQueryResult } from '@tanstack/react-query';
import { useQuery } from '@metamask/react-data-query';
import { usePackPartnerAccount } from '../../providers/pack-partner/hooks/usePackPartnerAccount';
import { useNetworkTier } from '../../../../../hooks/useNetworkTier';
import { collectiblesQueryKeys } from '../../services/data-services/collectiblesQueryKeys';
import { collectiblesQueryScope } from '../../services/data-services/collectiblesQueryScope';

import type { CollectiblesQueryOptions } from '../collectibles-api/collectiblesApiQuery.types';

import type {
  CollectiblesSocialApiRequest,
  CollectiblesSocialApiResult,
} from './collectiblesSocialApiQuery.types';

/** All `getProfilePokedex` options are caller-owned; the authenticated viewer only namespaces the cache. */
export function useCollectiblesSocialProfilePokedex(
  request: CollectiblesSocialApiRequest<'getProfilePokedex'>,
  { enabled = true }: CollectiblesQueryOptions = {},
): UseQueryResult<CollectiblesSocialApiResult<'getProfilePokedex'>> {
  const online = useNetworkTier() !== 'NONE';
  const viewer = usePackPartnerAccount();
  return useQuery<CollectiblesSocialApiResult<'getProfilePokedex'>>({
    queryKey: collectiblesQueryKeys.social(
      'getProfilePokedex',
      collectiblesQueryScope(viewer),
      request,
    ),
    enabled: enabled && online,
  });
}
