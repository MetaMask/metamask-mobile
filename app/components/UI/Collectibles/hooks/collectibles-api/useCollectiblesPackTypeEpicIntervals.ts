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

/** Read Epic intervals unchanged; the API owns ordering, counts and the default limit. */
export function useCollectiblesPackTypeEpicIntervals(
  request: CollectiblesApiRequest<'getPackTypeEpicIntervals'>,
  { enabled = true }: CollectiblesQueryOptions = {},
): UseQueryResult<CollectiblesApiResult<'getPackTypeEpicIntervals'>> {
  const online = useNetworkTier() !== 'NONE';
  return useQuery<CollectiblesApiResult<'getPackTypeEpicIntervals'>>({
    queryKey: collectiblesQueryKeys.api(
      'getPackTypeEpicIntervals',
      collectiblesQueryScope(),
      request,
    ),
    enabled: enabled && online,
  });
}
