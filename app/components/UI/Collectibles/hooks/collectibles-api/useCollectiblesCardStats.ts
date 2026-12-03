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

/** Read `getCardStats` unchanged. Callers choose API filters and presentation. */
export function useCollectiblesCardStats(
  request: CollectiblesApiRequest<'getCardStats'>,
  {
    enabled = true,
    refetchInterval = false,
  }: CollectiblesQueryOptions & { refetchInterval?: number | false } = {},
): UseQueryResult<CollectiblesApiResult<'getCardStats'>> {
  const online = useNetworkTier() !== 'NONE';
  return useQuery<CollectiblesApiResult<'getCardStats'>>({
    queryKey: collectiblesQueryKeys.api(
      'getCardStats',
      collectiblesQueryScope(),
      request,
    ),
    enabled: enabled && online,
    refetchInterval: enabled && online ? refetchInterval : false,
    refetchIntervalInBackground: false,
  });
}
