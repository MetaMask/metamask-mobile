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

/** All `getProfile` options are caller-owned; the authenticated viewer only namespaces the cache. */
export function useCollectiblesSocialProfile(
  request: CollectiblesSocialApiRequest<'getProfile'>,
  { enabled = true }: CollectiblesQueryOptions = {},
): UseQueryResult<CollectiblesSocialApiResult<'getProfile'>> {
  const online = useNetworkTier() !== 'NONE';
  const viewer = usePackPartnerAccount();
  return useQuery<CollectiblesSocialApiResult<'getProfile'>>({
    queryKey: collectiblesQueryKeys.social(
      'getProfile',
      collectiblesQueryScope(viewer),
      request,
    ),
    enabled: enabled && online,
  });
}
