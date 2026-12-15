import { useQuery } from '@metamask/react-data-query';
import type { UseQueryResult } from '@tanstack/react-query';
import { useNetworkTier } from '../../../../../hooks/useNetworkTier';
import type {
  CollectiblesApiClient,
  OpenedPacksRequest,
} from '../../services/clients/CollectiblesApi.types';
import { openedPacksQuery } from '../../services/data-services/collectiblesQueryKeys';
import { useCollectiblesQueryOptions } from './useCollectiblesQueryOptions';

type PacksResult = Awaited<ReturnType<CollectiblesApiClient['getPacks']>>;

/** Read `GET /packs` unchanged. Keep this hook generic; screens choose filters and ordering. */
export function useCollectiblesPacks(
  request: OpenedPacksRequest,
  {
    enabled = true,
    refetchInterval = false,
  }: { enabled?: boolean; refetchInterval?: number | false } = {},
): UseQueryResult<PacksResult> {
  const online = useNetworkTier() !== 'NONE';
  const options = useCollectiblesQueryOptions(enabled && online);
  return useQuery<PacksResult>({
    ...openedPacksQuery(request),
    ...options,
    refetchInterval: options.enabled ? refetchInterval : false,
    refetchIntervalInBackground: false,
  });
}
