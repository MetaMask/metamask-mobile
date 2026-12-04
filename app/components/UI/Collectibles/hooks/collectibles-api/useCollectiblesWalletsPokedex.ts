import { useCollectiblesQueryOptions } from './useCollectiblesQueryOptions';
import type { UseQueryResult } from '@tanstack/react-query';
import { useQuery } from '@metamask/react-data-query';
import { useNetworkTier } from '../../../../../hooks/useNetworkTier';

import { collectiblesQueryKeys } from '../../services/data-services/collectiblesQueryKeys';
import { collectiblesQueryScope } from '../../services/data-services/collectiblesQueryScope';

import type {
  CollectiblesApiRequest,
  CollectiblesApiResult,
  CollectiblesQueryOptions,
} from './collectiblesApiQuery.types';

/** Read `getWalletsPokedex` unchanged. Callers choose API filters and presentation. */
export function useCollectiblesWalletsPokedex(
  request: CollectiblesApiRequest<'getWalletsPokedex'>,
  {
    enabled = true,
    refetchInterval = false,
  }: CollectiblesQueryOptions & { refetchInterval?: number | false } = {},
): UseQueryResult<CollectiblesApiResult<'getWalletsPokedex'>> {
  const online = useNetworkTier() !== 'NONE';
  const queryOptions = useCollectiblesQueryOptions(enabled && online);
  return useQuery<CollectiblesApiResult<'getWalletsPokedex'>>({
    queryKey: collectiblesQueryKeys.api(
      'getWalletsPokedex',
      collectiblesQueryScope(),
      request,
    ),
    ...queryOptions,
    refetchInterval: queryOptions.enabled ? refetchInterval : false,
    refetchIntervalInBackground: false,
  });
}
