import { useQuery } from '@metamask/react-data-query';
import type { CollectiblesApiClient } from '#app/features/Collectibles/services/clients/CollectiblesApi.types';
import { packTypeEpicIntervalsQuery } from '#app/features/Collectibles/services/data-services/collectiblesQueryKeys';
import { useCollectiblesQueryOptions } from '#app/features/Collectibles/hooks/collectibles-api/useCollectiblesQueryOptions';

export function useCollectiblesPackTypeEpicIntervals(
  request: Parameters<CollectiblesApiClient['getPackTypeEpicIntervals']>[0],
  {
    enabled = true,
    refetchInterval = false,
  }: { enabled?: boolean; refetchInterval?: number | false } = {},
) {
  const options = useCollectiblesQueryOptions(enabled);

  return useQuery({
    ...packTypeEpicIntervalsQuery(request),
    ...options,
    refetchInterval: options.enabled ? refetchInterval : false,
    refetchIntervalInBackground: false,
  });
}
