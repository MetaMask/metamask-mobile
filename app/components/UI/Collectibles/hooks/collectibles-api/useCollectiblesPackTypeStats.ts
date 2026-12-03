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

/** Read `getPackTypeStats` unchanged. Callers choose API filters and presentation. */
export function useCollectiblesPackTypeStats(
  request: CollectiblesApiRequest<'getPackTypeStats'>,
  {
    enabled = true,
    refetchInterval = false,
  }: CollectiblesQueryOptions & { refetchInterval?: number | false } = {},
): UseQueryResult<CollectiblesApiResult<'getPackTypeStats'>> {
  const online = useNetworkTier() !== 'NONE';
  return useQuery<CollectiblesApiResult<'getPackTypeStats'>>({
    queryKey: collectiblesQueryKeys.api(
      'getPackTypeStats',
      collectiblesQueryScope(),
      request,
    ),
    enabled: enabled && online,
    refetchInterval: enabled && online ? refetchInterval : false,
    refetchIntervalInBackground: false,
  });
}
