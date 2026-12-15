import { useQuery } from '@metamask/react-data-query';
import type { CollectiblesApiClient } from '../../services/clients/CollectiblesApi.types';
import { packTypeEpicIntervalsQuery } from '../../services/data-services/collectiblesQueryKeys';
import { useCollectiblesQueryOptions } from './useCollectiblesQueryOptions';

export function useCollectiblesPackTypeEpicIntervals(
  request: Parameters<CollectiblesApiClient['getPackTypeEpicIntervals']>[0],
  { enabled = true }: { enabled?: boolean } = {},
) {
  const options = useCollectiblesQueryOptions(enabled);

  return useQuery({ ...packTypeEpicIntervalsQuery(request), ...options });
}
