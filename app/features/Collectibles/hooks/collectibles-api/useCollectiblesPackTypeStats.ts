import { useQuery } from '@metamask/react-data-query';
import type { CollectiblesApiClient } from '#app/features/Collectibles/services/clients/CollectiblesApi.types';
import { packTypeStatsQuery } from '#app/features/Collectibles/services/data-services/collectiblesQueryKeys';
import { useCollectiblesQueryOptions } from '#app/features/Collectibles/hooks/collectibles-api/useCollectiblesQueryOptions';

/** Read activity for the requested window and the pack type's current Epic streak. */
export function useCollectiblesPackTypeStats(
  request: Parameters<CollectiblesApiClient['getPackTypeStats']>[0],
  {
    enabled = true,
    refetchInterval = false,
  }: { enabled?: boolean; refetchInterval?: number | false } = {},
) {
  const options = useCollectiblesQueryOptions(enabled);

  return useQuery({
    ...packTypeStatsQuery(request),
    ...options,
    refetchInterval: options.enabled ? refetchInterval : false,
    refetchIntervalInBackground: false,
  });
}
